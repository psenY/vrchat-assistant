<script setup>
import { ref, onMounted, computed } from 'vue';
import { get, post } from '../api.js';
import { openWorld } from '../store.js';
import { toast } from '../toast.js';

// 世界推荐（多源融合 recommend_worlds：local × PlanetVRC × 用户反馈，可解释 reasons）
const theme = ref('default');
const data = ref(null);
const loading = ref(false);
const loadErr = ref('');   // 2026-11-17 第 181 轮：持久错误态（toast 只存在 3 秒）
const ratedMap = ref({});
const visitedMap = ref({});

const THEMES = [
  { v: 'default', l: '综合' },
  { v: 'sleep', l: '睡觉' },
  { v: 'chat', l: '聊天' },
  { v: 'onsen', l: '温泉' },
  { v: 'game', l: '游戏' },
];

// seq 防竞态：加载中切换主题立即发新请求，过期响应丢弃（修复审查#5：旧 if(loading) return 会把切换丢弃）
let seq = 0;
async function load() {
  const mySeq = ++seq;
  loading.value = true;
  try {
    loadErr.value = '';
    const r = await get(`/api/dashboard/recommend-worlds?theme=${theme.value}`, 40000);
    if (mySeq !== seq) return;
    if (r && r.error) throw new Error(r.error);
    data.value = r;
  } catch (e) {
    // 2026-11-17 第 181 轮：除 toast 外还要持久错误态。
    // data=null 会让界面落到「暂无推荐（可先 rate_world / mark_world_visited 积累反馈）」——
    // 把加载失败说成了「你还没积累足够反馈」，用户会去攒反馈而不是重试。
    if (mySeq === seq) {
      data.value = null;
      loadErr.value = String(e.message || e);
      toast('加载推荐失败：' + (e.message || e), 'error');
    }
  } finally {
    if (mySeq === seq) loading.value = false;
  }
}

function setTheme(t) {
  if (theme.value === t) return;
  theme.value = t;
  load();
}

const recs = computed(() => (data.value && data.value.recommended) || []);
const fmtHeat = (h) => {
  if (!h) return '';
  const parts = [];
  if (h.occupants) parts.push('在线 ' + h.occupants);
  if (h.officialFavorites) parts.push('收藏 ' + h.officialFavorites);
  if (h.planetVisitors != null) parts.push('访问 ' + Number(h.planetVisitors).toLocaleString());
  return parts.join(' · ');
};
const reasonLabel = (r) => (typeof r === 'string' ? r : (r && r.label) || JSON.stringify(r).slice(0, 60));

// 反馈闭环：评分（👍/👎/清除）+ 标记已逛——喂给推荐引擎（rate_world / mark_world_visited）
const acting = ref('');
async function rate(w, rating) {
  if (!w.worldId || acting.value) return;
  acting.value = w.worldId + ':' + rating;
  try {
    const r = await post('/api/dashboard/world/rate', { worldId: w.worldId, rating });
    if (r && r.error) throw new Error(r.error);
    ratedMap.value = { ...ratedMap.value, [w.worldId]: rating };
    toast(rating === 1 ? '已标记为喜欢（影响后续推荐）' : rating === -1 ? '已标记为不喜欢' : '已清除评分', 'success');
    // 5 分钟后缓存过期，下次加载反映新评分
  } catch (e) {
    toast('评分失败：' + (e.message || e), 'error');
  } finally {
    acting.value = '';
  }
}
async function markVisited(w) {
  if (!w.worldId || acting.value) return;
  acting.value = w.worldId + ':v';
  try {
    const r = await post('/api/dashboard/world/visited', { worldId: w.worldId });
    if (r && r.error) throw new Error(r.error);
    visitedMap.value = { ...visitedMap.value, [w.worldId]: true };
    toast('已标记为逛过（后续推荐将减少此类）', 'success');
  } catch (e) {
    toast('标记失败：' + (e.message || e), 'error');
  } finally {
    acting.value = '';
  }
}

onMounted(load);
</script>

<template>
  <div class="rc">
    <div class="rc-head">
      <h2><i class="pi pi-compass"></i> 世界推荐</h2>
      <span class="rc-count">多源融合（本地 × PlanetVRC × 你的反馈）· 按主题筛选</span>
      <span v-if="recs.length" class="ui-badge-cnt">{{ recs.length }} 个</span>
      <Button size="small" text icon="pi pi-refresh" :loading="loading" title="刷新" @click="load" aria-label="刷新" />
    </div>

    <div class="ui-seg rc-chips" role="group" aria-label="推荐主题">
      <button v-for="t in THEMES" :key="t.v" type="button" class="ui-seg-btn" :class="{ active: theme === t.v }" :aria-pressed="(theme === t.v).toString()" @click="setTheme(t.v)">{{ t.l }}</button>
    </div>

    <div class="ui-toolbar rc-subbar">
      <div class="rc-legend" title="综合评分 = 收藏×2 + 在线人数×10 + Planet热度 + 主题加分 + 新图加分 + 作者偏好">
        <i class="pi pi-info-circle" aria-hidden="true"></i>
        <span>分数 = 收藏×2 + 在线×10 + Planet热度 + 主题/新图/作者加分</span>
      </div>
    </div>

    <div v-if="loading && !data" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
    <div v-else-if="!recs.length" role="status" class="empty" style="padding:24px">
      <template v-if="loadErr">
        加载推荐失败：{{ loadErr }}
        <div style="margin-top:8px;font-size:12px;opacity:0.8">这不代表没有推荐 —— 是请求本身失败了。可切换主题或稍后重试。</div>
      </template>
      <template v-else-if="data && data.error">推荐失败：{{ data.error }}（可稍后重试）</template>
      <!-- 2026-11-24：原文写两个 MCP 工具名（rate_world / mark_world_visited），
           界面上并没有叫这个名字的按钮 —— 用户照着找找不到。改为描述实际能做的动作。 -->
      <template v-else>暂无推荐——先给几个世界点「喜欢」或「标记已逛」，推荐会随反馈变准；也可以稍后重试。</template>
    </div>
    <div v-else class="rc-list">
      <div v-for="w in recs" :key="w.worldId || w.name" class="rc-card" :class="{ 'rc-disabled': !w.canOpen }" v-clickable="() => w.canOpen && openWorld(w.worldId)">
        <img v-if="w.imageUrl" class="rc-cover" :src="w.imageUrl" :alt="w.name" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
        <div v-else class="rc-cover rc-nocover"><i class="pi pi-globe"></i></div>
        <div class="rc-body">
          <div class="rc-top">
            <b class="rc-name" :title="w.name || w.worldId || '未知世界'">{{ w.name || w.worldId || '未知世界' }}</b>
            <span v-if="w.score != null" class="rc-score" :title="'综合评分 ' + w.score.toFixed(1)">{{ w.score.toFixed(1) }}</span>
          </div>
          <small class="rc-author">{{ w.authorName || '作者未知' }}{{ w.capacity ? ' · 容量 ' + w.capacity : '' }}</small>
          <small v-if="fmtHeat(w.heat)" class="rc-heat">{{ fmtHeat(w.heat) }}</small>
          <div v-if="w.reasons && w.reasons.length" class="rc-reasons">
            <span v-for="(r, i) in w.reasons.slice(0, 3)" :key="i" class="rc-reason">{{ reasonLabel(r) }}</span>
          </div>
          <div class="rc-foot" @click.stop>
            <div class="rc-actions">
              <Button size="small" class="rc-act-like" :class="{ 'is-active': ratedMap[w.worldId] === 1 }" :text="ratedMap[w.worldId] !== 1" :outlined="ratedMap[w.worldId] === 1" :severity="ratedMap[w.worldId] === 1 ? 'success' : undefined" icon="pi pi-thumbs-up" label="喜欢" :loading="acting === w.worldId + ':1'" :title="'喜欢（影响后续推荐）'" :aria-label="'喜欢 ' + w.name" :aria-pressed="(ratedMap[w.worldId] === 1).toString()" @click="rate(w, 1)" />
              <Button size="small" class="rc-act-dislike" :class="{ 'is-active': ratedMap[w.worldId] === -1 }" :text="ratedMap[w.worldId] !== -1" :outlined="ratedMap[w.worldId] === -1" :severity="ratedMap[w.worldId] === -1 ? 'danger' : undefined" icon="pi pi-thumbs-down" label="无感" :loading="acting === w.worldId + ':-1'" :title="'不喜欢'" :aria-label="'不喜欢 ' + w.name" :aria-pressed="(ratedMap[w.worldId] === -1).toString()" @click="rate(w, -1)" />
              <Button size="small" class="rc-act-visit" :class="{ 'is-active': !!(w.visited || visitedMap[w.worldId]) }" :text="!(w.visited || visitedMap[w.worldId])" :outlined="!!(w.visited || visitedMap[w.worldId])" icon="pi pi-check" label="已逛" :loading="acting === w.worldId + ':v'" :title="'标记已逛（后续减少推荐）'" :aria-label="'标记已逛 ' + w.name" :aria-pressed="(!!(w.visited || visitedMap[w.worldId])).toString()" @click="markVisited(w)" />
            </div>
            <span v-if="w.visited || visitedMap[w.worldId]" class="rc-visited" title="已标记为逛过"><i class="pi pi-check-circle"></i> 已逛</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rc { padding: 4px; }
.rc-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.rc-count { font-size: 11px; color: var(--text-dim); flex: 1; }
.rc-chips { flex-wrap: wrap; margin-bottom: 8px; }
.rc-subbar { background: var(--surface); border: 1px solid var(--border-soft); border-radius: 8px; padding: 6px 10px; }
.rc-legend { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--text-dim); }
.rc-legend i { font-size: 11px; color: var(--accent); flex: none; }
.rc-list { display: flex; flex-direction: column; gap: 8px; }
.rc-card { display: flex; gap: 12px; min-width: 0; padding: 10px 12px; border-radius: 10px; background: var(--surface); border: 1px solid var(--border-soft); cursor: pointer; text-align: left; width: 100%; color: inherit; font-family: inherit; transition: border-color 0.12s, background 0.12s; }
.rc-card:hover:not(.rc-disabled) { border-color: var(--accent); }
.rc-card.rc-disabled { opacity: 0.6; cursor: default; }
.rc-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.rc-cover { width: 124px; height: 70px; object-fit: cover; border-radius: 8px; flex: none; background: var(--surface-2); }
.rc-nocover { display: flex; align-items: center; justify-content: center; color: var(--text-dim); font-size: 22px; }
.rc-body { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4px; }
.rc-top { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
.rc-name { font-size: 14px; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rc-score { flex: none; font-size: 14px; font-weight: 700; color: var(--accent); font-family: var(--font-mono, monospace); background: color-mix(in srgb, var(--accent) 12%, transparent); border: 1px solid color-mix(in srgb, var(--accent) 28%, transparent); border-radius: 6px; padding: 1px 7px; }
.rc-author, .rc-heat { font-size: 11px; color: var(--text-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rc-reasons { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 1px; }
.rc-reason { font-size: 10px; color: var(--text); background: color-mix(in srgb, var(--accent) 10%, transparent); border: 1px solid color-mix(in srgb, var(--accent) 25%, transparent); border-radius: 999px; padding: 2px 8px; }
.rc-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 2px; flex-wrap: wrap; }
.rc-actions { display: flex; gap: 4px; flex-wrap: wrap; }
.rc-actions .p-button { padding: 3px 8px; font-size: 11px; }
.rc-act-like.is-active { background: color-mix(in srgb, var(--ok) 14%, transparent); border-color: color-mix(in srgb, var(--ok) 48%, transparent); color: var(--ok); font-weight: 600; }
.rc-act-dislike.is-active { background: color-mix(in srgb, var(--danger) 14%, transparent); border-color: color-mix(in srgb, var(--danger) 48%, transparent); color: var(--danger); font-weight: 600; }
.rc-act-visit.is-active { background: color-mix(in srgb, var(--accent) 14%, transparent); border-color: color-mix(in srgb, var(--accent) 48%, transparent); color: var(--accent); font-weight: 600; }
.rc-visited { font-size: 11px; color: var(--ok); display: inline-flex; align-items: center; gap: 4px; font-weight: 600; }

@media (min-width: 1160px) {
  .rc-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
}

@media (max-width: 899px) {
  .rc-cover { width: 88px; height: 58px; }
  /* C1 触控目标：卡片喜欢/不喜欢/已逛按钮加大（20px→32px） */
  .rc-actions .p-button { min-width: 32px; min-height: 32px; }
}
</style>
