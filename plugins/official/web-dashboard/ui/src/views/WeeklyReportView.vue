<script setup>
import { ref, onMounted, onBeforeUnmount, computed } from 'vue';
import { get } from '../api.js';
import { fmtMin } from '../utils.js';
import { openUser, openWorld, openGroup } from '../store.js';
import { toast } from '../toast.js';
import { cleanList } from '../utils/listShapes.js';

// 周报（对齐 MCP get_weekly_report）：活跃概况 + 每日世界足迹 + 世界 Top + 同屏伙伴 Top + 群组活动 + 上线规律
const days = ref(7);
const report = ref(null);
const loading = ref(false);
const loadErr = ref('');   // 2026-11-17 第 173 轮：持久错误态（toast 只存在 3 秒）

// seq 防竞态：加载中切换天数立即发新请求，过期响应丢弃（修复审查#5）
let seq = 0;
async function load() {
  const mySeq = ++seq;
  loading.value = true;
  try {
    loadErr.value = '';
    const r = await get(`/api/dashboard/weekly-report?days=${days.value}`);
    if (mySeq !== seq) return;
    if (r && r.error) throw new Error(r.error);
    // 2026-11-24：嵌套列表同样可能含脏元素（实测 daily:[null] 会让整页崩在 d.day 上）。
    // 在赋值处统一清洗，模板与计算属性就不必逐个防御。
    report.value = r && {
      ...r,
      daily: cleanList(r.daily),
      topWorlds: cleanList(r.topWorlds),
      topCompanions: cleanList(r.topCompanions),
      groupActivities: cleanList(r.groupActivities),
    };
  } catch (e) {
    // 同范围刷新失败时保留已有报告。切换范围时已在 setDays 清除旧报告。
    if (mySeq === seq) {
      loadErr.value = String(e.message || e);
      toast('加载周报失败：' + (e.message || e), 'error');
    }
  } finally {
    if (mySeq === seq) loading.value = false;
  }
}

function setDays(d) {
  if (days.value === d) return;
  days.value = d;
  // 切换范围时，旧报告的日期和指标不再适用。
  report.value = null;
  load();
}

// 群组活动按群组合并：接口返回的是逐次进入记录，逐条渲染会出现多行同名群组，
// 且 eventCount 字段并不存在（原先显示成「0 条」）。
const groupRows = computed(() => {
  const merged = new Map();
  for (const a of report.value?.groupActivities || []) {
    const gid = a.groupId || a.groupName;
    if (!gid) continue;
    const cur = merged.get(gid) || { groupId: a.groupId, groupName: a.groupName || a.groupId, memberCount: a.memberCount || 0, count: 0, worlds: new Set() };
    cur.count += 1;
    if (a.worldId) cur.worlds.add(a.worldId);
    if (a.memberCount) cur.memberCount = a.memberCount;
    merged.set(gid, cur);
  }
  return [...merged.values()].sort((x, y) => y.count - x.count);
});

// 每小时活跃分布：接口给的是稀疏对象（只含有事件的钟点），补齐 24 格后才能画成连续柱状。
const hourBars = computed(() => {
  const src = report.value?.ownPattern?.hourly || {};
  const peak = report.value?.ownPattern?.peakHour;
  return Array.from({ length: 24 }, (_, h) => ({
    hour: h,
    label: String(h).padStart(2, '0'),
    value: Number(src[h] || src[String(h)] || 0),
    isPeak: peak != null && Number(peak) === h,
  }));
});
const hourMax = computed(() => Math.max(1, ...hourBars.value.map((b) => b.value)));
const maxWorldMinutes = computed(() => Math.max(1, ...(report.value?.topWorlds || []).slice(0, 10).map((w) => Number(w.minutes) || 0)));

const ov = computed(() => (report.value && report.value.overview) || {});
const totalHour = computed(() => fmtMin(ov.value.totalMinutes) || '0 分钟');
const periodDate = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
});
const periodLabel = computed(() => {
  const p = report.value?.period;
  if (!p?.start || !p.end) return '';
  const start = Date.parse(p.start);
  const end = Date.parse(p.end);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return '';
  return periodDate.format(start) + ' ~ ' + periodDate.format(end);
});

onMounted(load);
onBeforeUnmount(() => {
  // 离开周报后，未完成的请求不再更新状态或发出全局提示。
  seq += 1;
});
</script>

<template>
  <div class="wr">
    <div class="wr-head">
      <h2><i class="pi pi-calendar-clock"></i> 周报</h2>
      <span class="wr-count">{{ periodLabel || '我的 VRChat 活动报告' }} · 北京时间</span>
      <span class="ui-badge-cnt">近 {{ days }} 天</span>
      <Button size="small" text icon="pi pi-refresh" :loading="loading" title="刷新" @click="load" aria-label="刷新" />
    </div>

    <div class="ui-seg wr-chips" role="group" aria-label="报告天数">
      <button v-for="d in [7, 14, 30]" :key="d" type="button" class="ui-seg-btn" :class="{ active: days === d }" :aria-pressed="(days === d).toString()" @click="setDays(d)">近 {{ d }} 天</button>
    </div>

    <div v-if="loadErr" class="wr-error" role="status">
      <div>加载周报失败：{{ loadErr }}</div>
      <div v-if="report">仍显示上次成功加载的报告。可点「刷新」重试。</div>
      <div v-else>可点「刷新」重试当前范围。</div>
    </div>
    <div v-if="loading && !report" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
    <div v-else-if="!report && !loadErr" class="empty" style="padding:28px">暂无报告数据（事件库为空或未认证）</div>

    <div v-else-if="report" class="wr-body">
      <!-- 概览卡片 -->
      <div class="stat-cards">
        <div class="stat-box"><span class="sb-label"><i class="pi pi-calendar kpi-ico" aria-hidden="true"></i> 活跃天数</span><b class="sb-val">{{ ov.activeDays || 0 }}</b></div>
        <div class="stat-box"><span class="sb-label"><i class="pi pi-clock kpi-ico" aria-hidden="true"></i> 游玩总时长</span><b class="sb-val">{{ totalHour }}</b></div>
        <div class="stat-box"><span class="sb-label"><i class="pi pi-globe kpi-ico" aria-hidden="true"></i> 到访世界</span><b class="sb-val">{{ ov.worldsVisited || 0 }}</b></div>
        <div class="stat-box"><span class="sb-label"><i class="pi pi-users kpi-ico" aria-hidden="true"></i> 同屏伙伴</span><b class="sb-val">{{ ov.companionUsers || 0 }}</b></div>
        <div v-if="ov.topCompanion" class="stat-box stat-wide">
          <span class="sb-label"><i class="pi pi-star kpi-ico" aria-hidden="true"></i> 最佳玩伴</span>
          <button class="sb-link" @click="openUser(ov.topCompanion.userId)">
            <b>{{ ov.topCompanion.nickname || ov.topCompanion.displayName }}</b>
            <small>同屏 {{ ov.topCompanion.days }} 天 · {{ ov.topCompanion.matchCount }} 次</small>
          </button>
        </div>
      </div>

      <!-- 每日世界足迹 -->
      <div class="wr-sec">
        <div class="sec-head">
          <h3 class="sec-title">每日世界足迹</h3>
          <span v-if="(report.daily || []).length" class="ui-badge-cnt">{{ report.daily.length }} 天</span>
        </div>
        <div v-if="(report.daily || []).length" class="daily-list">
          <div v-for="d in report.daily" :key="d.day" class="daily-row">
            <span class="dl-day mono">{{ d.day }}</span>
            <div class="dl-content">
              <div v-if="d.worlds?.length" class="dl-worlds">
                <button v-for="w in d.worlds" :key="w.worldId" type="button" class="dl-chip" :title="w.name || w.worldId" @click="openWorld(w.worldId)">
                  {{ w.name || w.worldId }}
                </button>
              </div>
              <div v-if="d.companions?.length" class="dl-companions" role="group" :aria-label="d.day + ' 同屏伙伴'">
                <span class="dl-label">同屏伙伴</span>
                <button v-for="c in d.companions" :key="c.userId" type="button" class="dl-chip" @click="openUser(c.userId)">
                  {{ c.nickname || c.displayName || c.userId }} · {{ c.matchCount }} 次
                </button>
              </div>
            </div>
          </div>
        </div>
        <div v-else class="empty" style="padding:12px">暂无世界足迹——和好友同屏后自动累积</div>
      </div>

      <!-- 世界 Top + 同屏伙伴 Top -->
      <div class="wr-cols">
        <div class="wr-sec">
          <div class="sec-head">
            <h3 class="sec-title">游玩世界排行</h3>
            <span v-if="(report.topWorlds || []).length" class="ui-badge-cnt">{{ Math.min(report.topWorlds.length, 10) }} 个</span>
          </div>
          <div v-if="(report.topWorlds || []).length" class="tw-list">
            <button v-for="(w, i) in report.topWorlds.slice(0, 10)" :key="w.worldId" class="tw-row" @click="openWorld(w.worldId)">
              <span class="tw-bar" :style="{ width: Math.max(4, Math.round(((Number(w.minutes) || 0) / maxWorldMinutes) * 100)) + '%' }" aria-hidden="true"></span>
              <span class="tw-rank" :class="{ 'is-top': i < 3 }">{{ i + 1 }}</span>
              <span class="tw-name">{{ w.name || w.worldId }}</span>
              <span class="tw-sub">{{ w.visits }} 次</span>
              <span class="tw-min">{{ fmtMin(w.minutes) }}</span>
            </button>
          </div>
          <div v-else class="empty" style="padding:12px">暂无世界数据——和好友一起逛过世界后自动统计</div>
        </div>

        <div class="wr-sec">
          <div class="sec-head">
            <h3 class="sec-title">同屏伙伴排行</h3>
            <span v-if="(report.topCompanions || []).length" class="ui-badge-cnt">{{ Math.min(report.topCompanions.length, 10) }} 位</span>
          </div>
          <div v-if="(report.topCompanions || []).length" class="cp-list">
            <button v-for="(c, i) in report.topCompanions.slice(0, 10)" :key="c.userId" class="cp-row" @click="openUser(c.userId)">
              <span class="cp-rank" :class="{ 'is-top': i < 3 }">{{ i + 1 }}</span>
              <span class="cp-name" :title="c.nickname || c.displayName">{{ c.nickname || c.displayName }}</span>
              <span class="cp-sub">同屏 {{ c.days }} 天 · {{ c.matchCount }} 次</span>
            </button>
          </div>
          <div v-else class="empty" style="padding:12px">暂无同屏记录——与好友在同实例待过即计入</div>
        </div>
      </div>

      <!-- 群组活动 + 好友群组活跃 -->
      <div v-if="groupRows.length || (report.friendGroupCalendar || []).length" class="wr-cols">
        <div v-if="groupRows.length" class="wr-sec">
          <div class="sec-head">
            <h3 class="sec-title">群组活动</h3>
            <span class="ui-badge-cnt">{{ groupRows.length }} 个</span>
          </div>
          <div class="ga-list">
            <button v-for="a in groupRows" :key="a.groupId" class="ga-row" @click="openGroup(a.groupId)">
              <i class="pi pi-users ga-icon"></i>
              <span class="ga-name" :title="a.groupName">{{ a.groupName }}</span>
              <span class="ga-sub">{{ a.count }} 条 · {{ a.worlds.size }} 个世界 · {{ a.memberCount }} 成员</span>
            </button>
          </div>
        </div>

        <div v-if="(report.friendGroupCalendar || []).length" class="wr-sec">
          <div class="sec-head">
            <h3 class="sec-title">好友群组活跃</h3>
            <span class="ui-badge-cnt">{{ report.friendGroupCalendar.length }} 个</span>
          </div>
          <div class="ga-list">
            <button v-for="c in report.friendGroupCalendar" :key="c.groupId" class="ga-row" @click="openGroup(c.groupId)">
              <i class="pi pi-users ga-icon"></i>
              <span class="ga-name" :title="c.groupName || c.groupId">{{ c.groupName || c.groupId }}</span>
              <span class="ga-sub">{{ c.friendCount || 0 }} 位好友 · {{ c.eventCount || 0 }} 次活动 · {{ c.worldCount || 0 }} 个世界</span>
            </button>
          </div>
        </div>
      </div>

      <!-- 上线规律 -->
      <div v-if="report.ownPattern" class="wr-sec">
        <div class="sec-head">
          <h3 class="sec-title">上线规律</h3>
        </div>
        <div class="pat-grid">
          <div class="pat-box"><span class="pb-label">30 天活跃天数</span><b>{{ report.ownPattern.activeDays30 || 0 }}</b></div>
          <div class="pat-box"><span class="pb-label">活跃高峰时段（北京时间）</span><b>{{ report.ownPattern.peakHour != null ? String(report.ownPattern.peakHour).padStart(2, '0') + ':00' : '—' }}</b></div>
          <div class="pat-box"><span class="pb-label">平均间隔</span><b>{{ report.ownPattern.avgGapDays != null ? report.ownPattern.avgGapDays + ' 天' : '—' }}</b></div>
          <div class="pat-box"><span class="pb-label">最长间隔</span><b>{{ report.ownPattern.longestGapDays != null ? report.ownPattern.longestGapDays + ' 天' : '—' }}</b></div>
        </div>
        <div class="hr-panel">
          <div class="hr-chart" role="img" :aria-label="'每小时活跃次数（北京时间），峰值 ' + (report.ownPattern.peakHour != null ? String(report.ownPattern.peakHour).padStart(2, '0') + ':00' : '无')">
            <div v-for="b in hourBars" :key="b.hour" class="hr-bar" :class="{ 'hr-peak': b.isPeak }" :data-value="b.value" :data-peak="b.isPeak ? String(b.hour) : undefined" :title="b.label + ':00 · ' + b.value + ' 次'">
              <i :style="{ height: Math.max(4, Math.round((b.value / hourMax) * 100)) + '%' }"></i>
              <span class="hr-tick">{{ b.hour % 6 === 0 ? b.label : '' }}</span>
            </div>
          </div>
          <p class="hr-hint">按北京时间每小时统计活跃次数，柱高为该小时占峰值的比例。</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.wr { padding: 4px; }
.wr-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.wr-count { font-size: 11px; color: var(--text-dim); flex: 1; }
.wr-chips { margin-bottom: 12px; }
.wr-error { padding: 10px 14px; border: 1px solid var(--border); border-radius: 8px; background: var(--surface); overflow-wrap: anywhere; margin-bottom: 12px; }
.wr-body { display: flex; flex-direction: column; gap: 14px; }
.wr-cols { display: grid; grid-template-columns: 1fr; gap: 14px; }
.kpi-ico { font-size: 11px; color: var(--accent); margin-right: 2px; }
.stat-wide { grid-column: span 2; border-color: color-mix(in srgb, var(--accent) 28%, var(--border-soft)); }
.sb-link { background: none; border: none; padding: 0; text-align: left; cursor: pointer; color: inherit; font-family: inherit; display: flex; flex-direction: column; }
.sb-link b { font-size: 16px; color: var(--accent); }
.sb-link small { font-size: 11px; color: var(--text-dim); }
.sb-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
.wr-sec { min-width: 0; background: var(--surface); border: 1px solid var(--border-soft); border-radius: 10px; padding: 14px 16px; }
.sec-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.sec-title { font-size: 13px; font-weight: 700; margin: 0; }
.daily-list { display: flex; flex-direction: column; gap: 8px; }
.daily-row { display: flex; align-items: flex-start; gap: 10px; background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 8px; padding: 8px 10px; }
.dl-day { font-size: 11px; color: var(--text-dim); flex: none; padding-top: 7px; }
.dl-content { display: flex; flex-direction: column; gap: 6px; flex: 1; min-width: 0; }
.dl-worlds, .dl-companions { display: flex; flex-wrap: wrap; gap: 5px; }
.dl-companions { align-items: center; }
.dl-label { font-size: 11px; color: var(--text-dim); }
.dl-content .dl-chip { display: block; max-width: 100%; min-width: 0; overflow-wrap: anywhere; }
.dl-chip { border: 1px solid var(--border); background: var(--surface); color: var(--text); border-radius: 999px; padding: 5px 13px; font-size: 12px; cursor: pointer; transition: border-color 0.12s; font-family: inherit; min-height: 32px; display: inline-flex; align-items: center; }
.dl-chip:hover { border-color: var(--accent); }
.dl-chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.tw-list, .cp-list { display: flex; flex-direction: column; gap: 6px; }
.tw-row, .cp-row { position: relative; overflow: hidden; display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px; background: var(--surface-2); border: 1px solid var(--border-soft); cursor: pointer; text-align: left; width: 100%; color: inherit; font-family: inherit; transition: border-color 0.12s, background 0.12s; }
.tw-row:hover, .cp-row:hover { border-color: var(--accent); background: var(--surface-3); }
.tw-row:focus-visible, .cp-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.tw-bar { position: absolute; left: 0; top: 0; bottom: 0; background: color-mix(in srgb, var(--accent) 10%, transparent); pointer-events: none; transition: width 0.2s ease; }
.tw-rank, .cp-rank { position: relative; z-index: 1; font-size: 11px; font-weight: 700; color: var(--text-dim); width: 24px; height: 24px; border-radius: 6px; background: var(--surface-3); flex: none; display: inline-flex; align-items: center; justify-content: center; font-family: var(--font-mono, monospace); }
.tw-rank.is-top, .cp-rank.is-top { color: var(--accent); background: color-mix(in srgb, var(--accent) 16%, transparent); border: 1px solid color-mix(in srgb, var(--accent) 32%, transparent); }
.tw-name, .cp-name { position: relative; z-index: 1; font-size: 13px; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tw-sub, .cp-sub { position: relative; z-index: 1; font-size: 11px; color: var(--text-dim); flex: none; }
.tw-min { position: relative; z-index: 1; font-size: 12px; font-weight: 600; flex: none; width: 80px; text-align: right; font-family: var(--font-mono, monospace); color: var(--accent); }
.ga-list { display: flex; flex-direction: column; gap: 6px; }
.ga-row { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px; background: var(--surface-2); border: 1px solid var(--border-soft); cursor: pointer; text-align: left; width: 100%; color: inherit; font-family: inherit; transition: border-color 0.12s, background 0.12s; }
.ga-row:hover { border-color: var(--accent); background: var(--surface-3); }
.ga-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.ga-icon { color: var(--accent); }
.ga-name { font-size: 13px; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ga-sub { font-size: 11px; color: var(--text-dim); flex: none; }
.pat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; margin-bottom: 10px; }
.pat-box { background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 8px; padding: 10px 12px; }
.pb-label { display: block; font-size: 11px; color: var(--text-dim); margin-bottom: 4px; }
.pat-box b { font-size: 16px; }
.hr-panel { background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 8px; padding: 10px 10px 8px; }
.hr-chart { display: grid; grid-template-columns: repeat(24, 1fr); align-items: end; gap: 2px; height: 72px; }
.hr-bar { display: flex; flex-direction: column; justify-content: flex-end; align-items: center; height: 100%; min-width: 0; }
.hr-bar i { display: block; width: 100%; background: color-mix(in srgb, var(--accent) 40%, var(--surface-3)); border-radius: 2px 2px 0 0; min-height: 2px; }
.hr-peak i { background: var(--accent); }
.hr-tick { font-size: 9px; color: var(--text-dim); margin-top: 3px; font-family: var(--font-mono, monospace); }
.hr-hint { font-size: 11px; color: var(--text-dim); margin: 6px 0 0; }

@media (min-width: 1120px) {
  .wr-cols { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  .wr-cols > .wr-sec:only-child { grid-column: 1 / -1; }
}

/* 移动端：stat-wide 不再跨列、每日足迹世界 chips 换行、ga-row 子项收缩 */
@media (max-width: 899px) {
  .stat-wide { grid-column: span 1; }
  .ga-row { flex-wrap: wrap; row-gap: 4px; }
  .wr-head { flex-wrap: wrap; }
  .wr-chips { flex-wrap: wrap; }
}
</style>
