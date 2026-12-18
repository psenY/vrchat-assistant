<script setup>
import { ref, onMounted, computed } from 'vue';
import { get } from '../api.js';
import { fmtMin } from '../utils.js';
import { openUser } from '../store.js';
// 2026-11-17 第 125 轮：需要 toast 报告「全部/部分接口失败」
import { toast } from '../toast.js';

// 图表（对齐 VRCX Charts）：活跃时段分布 + 在线热图（InstanceActivity）+ 每日/类型统计。
// 数据源：/stats（byHour/byType/byDay）、/game-sessions（游玩时长）、/activity-heatmap（24h 热图）。
const days = ref(7);
const stats = ref({});
const gameStats = ref({});
const heatmap = ref(null);
const loading = ref(false);
const loadErr = ref('');   // 2026-11-17 第 173 轮：持久错误态（toast 只存在 3 秒）

// seq 防竞态：加载中切换天数立即发新请求，过期响应丢弃（修复审查#5）
let seq = 0;
async function load() {
  const mySeq = ++seq;
  loading.value = true;
  try {
    loadErr.value = '';
    const settled = await Promise.allSettled([
      get(`/api/dashboard/stats?days=${days.value}`),
      get(`/api/dashboard/game-sessions?days=${days.value}`),
      get(`/api/dashboard/activity-heatmap?days=${Math.min(days.value, 30)}`),
    ]);
    if (mySeq !== seq) return;
    if (settled[0].status === 'fulfilled') stats.value = settled[0].value || {};
    if (settled[1].status === 'fulfilled') gameStats.value = settled[1].value || {};
    if (settled[2].status === 'fulfilled') heatmap.value = settled[2].value || null;
    // 2026-11-17 第 125 轮：allSettled 永不 reject ⇒ 下面的 catch 永远不执行。
    // 此前三个接口**全部失败**时界面毫无提示（loading 正常关闭、保留旧值/空图表）
    // ⇒ 看起来像「加载成功了但没数据」。必须显式检测全失败。
    const okCount = settled.filter((x) => x.status === 'fulfilled').length;
    if (okCount === 0) {
      // 拼上首个失败原因：用户要知道是「网络不可达」还是「HTTP 500」还是「解析失败」
      const first = settled.find((x) => x.status === 'rejected');
      const why = (first && first.reason && (first.reason.message || String(first.reason))) || '原因未知';
      // 2026-11-17 第 173 轮：除 toast 外还要持久错误态。
      // 全失败时三个图表都保留旧值/空 → 各段显示「暂无…数据（需要几天的记录）」
      // ⇒ 把加载失败说成了「你还没有足够的历史数据」。
      loadErr.value = why;
      toast('图表数据加载失败：' + why, 'error');
    } else if (okCount < settled.length) {
      // 部分失败：不打断阅读，但留痕（用户能判断图表是否完整）
      toast('部分图表数据加载失败（' + (settled.length - okCount) + '/' + settled.length + '）', 'warn');
    }
  } catch {
    /* 单接口失败保留旧值 */
  } finally {
    if (mySeq === seq) loading.value = false;
  }
}

function setDays(d) {
  if (days.value === d) return;
  days.value = d;
  load();
}

const maxHour = computed(() => Math.max(1, ...(stats.value.byHour || []).map((h) => Number(h.value) || 0)));
const dayMax = computed(() => Math.max(1, ...(stats.value.byDay || []).map((d) => Number(d.count) || 0)));
const typeTotal = computed(() => (stats.value.byType || []).reduce((a, x) => a + (Number(x.count) || 0), 0));
const maxTopCount = computed(() => Math.max(1, ...(stats.value.topFriends || []).map((f) => Number(f.count) || 0)));
const TYPE_LABEL = {
  'friend-online': '上线', 'friend-offline': '离线', 'friend-location': '位置',
  'friend-active': '状态', 'friend-update': '资料', 'friend-update-avatar': '模型',
  'friend-update-bio': '简介', 'friend-update-status': '状态', 'user-location': '我的位置',
  'user-update': '我的资料', 'notification': '通知', 'notification-v2': '通知',
  'friend-add': '加好友', 'friend-delete': '删好友', 'group-joined': '入群',
  'content-refresh': '内容库', 'unknown': '未知',
};
const typeLabel = (t) => TYPE_LABEL[t] || t;

// 热图：heatmap.days = [{ date, hours: [0/1 × 24] }]（UTC 小时，对齐 VRCX InstanceActivity）
const heatRows = computed(() => (heatmap && heatmap.value && Array.isArray(heatmap.value.days) ? heatmap.value.days : []));
const heatTotal = computed(() => heatRows.value.reduce((a, d) => a + d.hours.reduce((x, v) => x + (v ? 1 : 0), 0), 0));

onMounted(load);
</script>

<template>
  <div class="ch">
    <div class="ch-head">
      <h2><i class="pi pi-chart-bar"></i> 图表</h2>
      <span class="ch-count">活动统计 · 依据本地事件库</span>
      <span class="ui-badge-cnt">近 {{ days }} 天</span>
      <Button size="small" text icon="pi pi-refresh" :loading="loading" title="刷新" aria-label="刷新" @click="load" />
    </div>

    <div class="ui-seg ch-chips" role="group" aria-label="统计天数">
      <button v-for="d in [7, 14, 30]" :key="d" type="button" class="ui-seg-btn" :class="{ active: days === d }" :aria-pressed="(days === d).toString()" @click="setDays(d)">近 {{ d }} 天</button>
    </div>

    <div v-if="loading && !stats.totalEvents" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>

    <div v-else class="ch-body">
      <div class="stat-cards">
        <div class="stat-box"><span class="sb-label"><i class="pi pi-users kpi-ico" aria-hidden="true"></i> 当前在线好友</span><b class="sb-val">{{ stats.onlineNow || 0 }}</b></div>
        <div class="stat-box"><span class="sb-label"><i class="pi pi-bolt kpi-ico" aria-hidden="true"></i> 动态事件总数</span><b class="sb-val">{{ stats.totalEvents || 0 }}</b></div>
        <div class="stat-box"><span class="sb-label"><i class="pi pi-clock kpi-ico" aria-hidden="true"></i> 游玩总时长</span><b class="sb-val">{{ fmtMin(gameStats.totalMinutes) || '0 分钟' }}</b></div>
        <div class="stat-box"><span class="sb-label"><i class="pi pi-play kpi-ico" aria-hidden="true"></i> 游戏会话数</span><b class="sb-val">{{ gameStats.count || 0 }}</b></div>
      </div>

      <!-- 2026-11-17 第 173 轮：全失败时给出持久横幅。
           否则三个图表各显示「暂无…数据（需要几天的记录）」——
           把加载失败说成了「你还没有足够的历史数据」。 -->
      <div v-if="loadErr" role="status" class="empty" style="padding:14px;margin-bottom:12px">
        <i class="pi pi-exclamation-triangle"></i>
        图表数据加载失败：{{ loadErr }}
        <div style="margin-top:6px;font-size:12px;opacity:0.8">下面各段的「暂无数据」可能是失败的假象，不代表真的没有记录 —— 可切换天数或稍后刷新重试。</div>
      </div>

      <div class="chart-sec">
        <div class="sec-head">
          <h3 class="sec-title">在线热图（世界时 UTC · 近 {{ heatRows.length }} 天）</h3>
          <span v-if="heatTotal" class="ui-badge-cnt">{{ heatTotal }} 时段</span>
        </div>
        <!-- 2026-11-17 第 154 轮：判据从 heatRows.length 改为 heatTotal。
             heatRows 是**固定的 N 个 day 对象**（后端总会返回近 N 天，hours 全 0 也算），
             所以「有行」不等于「有数据」⇒ 原判据永远走 v-if 分支，
             用户看到一片全空网格，而 v-else 的「暂无在线时段数据」提示永远不出现。 -->
        <div v-if="heatTotal" class="hm-wrap">
          <div class="heatmap">
            <div v-for="row in heatRows" :key="row.date" class="hm-row" :title="row.date">
              <span class="hm-date">{{ String(row.date).slice(5).replace('-', '/') }}</span>
              <div class="hm-cells">
                <span v-for="(v, h) in row.hours" :key="h" class="hm-cell" :class="{ on: v }" :title="row.date + ' ' + String(h).padStart(2, '0') + ':00'"></span>
              </div>
            </div>
          </div>
          <div class="hm-legend">
            <span class="hm-axis">00:00 — 23:00 UTC</span>
            <span class="hm-scale">
              <span>空闲</span>
              <span class="hm-swatch"></span>
              <span class="hm-swatch on"></span>
              <span>在线</span>
            </span>
          </div>
        </div>
        <div v-else class="empty" style="padding:12px">暂无在线时段数据（需要几天的上下线记录）</div>
      </div>

      <div class="chart-sec">
        <div class="sec-head">
          <h3 class="sec-title">活跃时段分布（好友上线 · 小时）</h3>
        </div>
        <div v-if="(stats.byHour || []).length" class="chart-panel">
          <div class="bar-chart">
            <div v-for="h in stats.byHour" :key="h.label" class="bar-col">
              <!-- 2026-11-17 第 191 轮：数值此前只在 title（hover 可见），移动端无 hover 完全看不到。
                   加 .bar-val 显示数值；桌面用 CSS 隐藏它（保留 title hover，避免视觉拥挤）。 -->
              <span class="bar-val">{{ h.value }}</span>
              <div class="bar-fill" :style="{ height: Math.max(4, Math.round((Number(h.value) / maxHour) * 100)) + '%' }" :title="h.label + ' · ' + h.value + ' 次'"></div>
              <span class="bar-lbl">{{ h.label.slice(0, 2) }}</span>
            </div>
          </div>
        </div>
        <div v-else class="empty" style="padding:12px">暂无上线时段数据（需要几天的上下线记录）</div>
      </div>

      <div class="chart-sec">
        <div class="sec-head">
          <h3 class="sec-title">每日活动量（近 {{ days }} 天）</h3>
        </div>
        <div v-if="(stats.byDay || []).length" class="chart-panel">
          <div class="day-chart">
            <div v-for="d in stats.byDay" :key="d.day" class="day-col" :title="d.day + ' · ' + d.count + ' 条'">
              <!-- 同上：数值此前只在 title，移动端不可达 -->
              <span class="day-val">{{ d.count }}</span>
              <div class="day-bar" :style="{ height: Math.max(4, Math.round((Number(d.count) / dayMax) * 100)) + '%' }"></div>
              <span class="day-lbl">{{ String(d.day).slice(5).replace('-', '/') }}</span>
            </div>
          </div>
        </div>
        <div v-else class="empty" style="padding:12px">暂无每日数据（需要跨天的记录）</div>
      </div>

      <div class="ch-cols">
        <div class="chart-sec">
          <div class="sec-head">
            <h3 class="sec-title">活跃好友排行（近 {{ days }} 天）</h3>
            <span v-if="(stats.topFriends || []).length" class="ui-badge-cnt">{{ stats.topFriends.length }} 位</span>
          </div>
          <div v-if="(stats.topFriends || []).length" class="top-list">
            <button v-for="(f, i) in stats.topFriends" :key="f.userId" class="top-row" @click="openUser(f.userId)">
              <span class="top-bar" :style="{ width: Math.max(4, Math.round(((Number(f.count) || 0) / maxTopCount) * 100)) + '%' }" aria-hidden="true"></span>
              <span class="top-rank" :class="{ 'is-top': i < 3 }">{{ i + 1 }}</span>
              <span class="top-name">{{ f.displayName || f.userId }}</span>
              <span class="top-count">{{ f.count }} 条</span>
            </button>
          </div>
          <div v-else class="empty" style="padding:12px">暂无好友活动数据（好友有动态后自动累积）</div>
        </div>

        <div class="chart-sec">
          <div class="sec-head">
            <h3 class="sec-title">事件类型分布（共 {{ typeTotal }} 条）</h3>
            <span v-if="(stats.byType || []).length" class="ui-badge-cnt">{{ stats.byType.length }} 类</span>
          </div>
          <div v-if="(stats.byType || []).length" class="type-list">
            <div v-for="t in stats.byType.slice(0, 12)" :key="t.type" class="type-row">
              <span class="tp-name" :title="typeLabel(t.type) + '（' + t.type + '）'">{{ typeLabel(t.type) }}</span>
              <div class="tp-bar"><div class="tp-fill" :style="{ width: Math.max(2, Math.round((Number(t.count) / typeTotal) * 100)) + '%' }"></div></div>
              <span class="tp-count">{{ t.count }}</span>
            </div>
          </div>
          <div v-else class="empty" style="padding:12px">暂无事件数据（事件库为空或筛选过窄）</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ch { padding: 4px; }
.ch-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.ch-count { font-size: 11px; color: var(--text-dim); flex: 1; }
.ch-chips { margin-bottom: 12px; overflow-x: auto; scrollbar-width: none; }
.ch-chips::-webkit-scrollbar { display: none; }
.ch-body { display: flex; flex-direction: column; gap: 14px; }
.ch-cols { display: grid; grid-template-columns: 1fr; gap: 14px; }
.kpi-ico { font-size: 11px; color: var(--accent); margin-right: 2px; }
.chart-sec { min-width: 0; background: var(--surface); border: 1px solid var(--border-soft); border-radius: 10px; padding: 14px 16px; }
.sec-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.sec-title { font-size: 13px; font-weight: 700; margin: 0; }
.hm-wrap { background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
.heatmap { display: flex; flex-direction: column; gap: 3px; }
.hm-row { display: flex; align-items: center; gap: 8px; }
.hm-date { font-size: 10px; color: var(--text-dim); width: 46px; flex: none; font-family: var(--font-mono, monospace); }
.hm-cells { display: grid; grid-template-columns: repeat(24, 1fr); gap: 2px; flex: 1; }
.hm-cell { aspect-ratio: 1/1; border-radius: 2px; background: var(--surface-3); transition: opacity 0.12s; }
.hm-cell.on { background: var(--accent); }
.hm-legend { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 10px; color: var(--text-dim); padding-top: 4px; border-top: 1px solid var(--border-soft); }
.hm-axis { font-family: var(--font-mono, monospace); }
.hm-scale { display: inline-flex; align-items: center; gap: 5px; }
.hm-swatch { width: 10px; height: 10px; border-radius: 2px; background: var(--surface-3); display: inline-block; border: 1px solid var(--border); }
.hm-swatch.on { background: var(--accent); border-color: var(--accent); }
.chart-panel { background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 8px; padding: 10px 10px 8px; }
.bar-chart { display: flex; align-items: flex-end; gap: 3px; height: 112px; }
/* 2026-11-17 第 191 轮：桌面默认隐藏数值标签（title hover 已够），窄屏才显示。
   flex-wrap 让窄屏时可以换行，避免 24 个小时柱挤在一起。 */
.bar-val { display: none; font-size: 9px; color: var(--text-dim); line-height: 1; }
@media (max-width: 900px) { .bar-val { display: block; } }
.bar-col { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; gap: 3px; }
.bar-fill { width: 100%; max-width: 18px; background: var(--accent); border-radius: 3px 3px 0 0; min-height: 3px; transition: opacity 0.12s; }
.bar-fill:hover { opacity: 0.85; }
.bar-lbl { font-size: 9px; color: var(--text-dim); font-family: var(--font-mono, monospace); }
.type-list { display: flex; flex-direction: column; gap: 6px; }
.day-chart { display: flex; align-items: flex-end; gap: 3px; height: 112px; }
.day-val { display: none; font-size: 9px; color: var(--text-dim); line-height: 1; }
@media (max-width: 900px) { .day-val { display: block; } }
.day-col { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%; gap: 3px; min-width: 0; }
.day-bar { width: 100%; max-width: 22px; background: var(--accent); border-radius: 3px 3px 0 0; min-height: 3px; opacity: 0.85; transition: opacity 0.12s; }
.day-bar:hover { opacity: 1; }
.day-lbl { font-size: 9px; color: var(--text-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; font-family: var(--font-mono, monospace); }
.top-list { display: flex; flex-direction: column; gap: 6px; }
.top-row { position: relative; overflow: hidden; display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px; background: var(--surface-2); border: 1px solid var(--border-soft); cursor: pointer; text-align: left; width: 100%; color: inherit; font-family: inherit; transition: border-color 0.12s, background 0.12s; }
.top-row:hover { border-color: var(--accent); background: var(--surface-3); }
.top-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.top-bar { position: absolute; left: 0; top: 0; bottom: 0; background: color-mix(in srgb, var(--accent) 10%, transparent); pointer-events: none; transition: width 0.2s ease; }
.top-rank { position: relative; z-index: 1; font-size: 11px; font-weight: 700; color: var(--text-dim); width: 24px; height: 24px; border-radius: 6px; background: var(--surface-3); flex: none; display: inline-flex; align-items: center; justify-content: center; font-family: var(--font-mono, monospace); }
.top-rank.is-top { color: var(--accent); background: color-mix(in srgb, var(--accent) 16%, transparent); border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent); }
.top-name { position: relative; z-index: 1; font-size: 13px; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.top-count { position: relative; z-index: 1; font-size: 11px; color: var(--text-dim); flex: none; font-family: var(--font-mono, monospace); }
.type-row { display: flex; align-items: center; gap: 10px; }
.tp-name { font-size: 12px; width: 90px; flex: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tp-bar { flex: 1; height: 8px; border-radius: 4px; background: var(--surface-2); border: 1px solid var(--border-soft); overflow: hidden; }
.tp-fill { height: 100%; background: var(--accent); border-radius: 4px; }
.tp-count { font-size: 11px; color: var(--text-dim); width: 42px; text-align: right; font-family: var(--font-mono, monospace); }

@media (min-width: 1120px) {
  .ch-cols { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
}

@media (max-width: 899px) {
  .hm-cells { gap: 1px; }
  /* C1 触控目标：好友排行行移动端加大（29px→36px） */
  .top-row { padding: 9px 10px; min-height: 36px; }
}
</style>
