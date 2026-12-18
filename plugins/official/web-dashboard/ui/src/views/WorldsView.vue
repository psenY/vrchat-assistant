<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { get } from '../api.js';
import { date, fmtMin, reltime } from '../utils.js';
import { openWorld, setView } from '../store.js';
import { toast } from '../toast.js';
import { usePersistedRef } from '../composables/usePersistedRef.js';
import { cleanList } from '../utils/listShapes.js';

// 足迹：自己去过的世界（dashboard.recentWorlds 服务）
const worlds = ref(null);
const loading = ref(false);
const loadErr = ref('');   // 2026-11-17 第 172 轮：持久错误态（toast 只存在 3 秒）
const onlyNoted = ref(false);
const onlyFav = ref(false);
// 好友地图统计（dashboard.friendWorldStats 服务，#165 数据层）
const fws = ref(null);
const fwsDays = ref(30);
const fwsExpanded = ref(false);
const visibleFws = computed(() => {
  const list = fws.value || [];
  return fwsExpanded.value || list.length <= 6 ? list : list.slice(0, 6);
});

// 2026-11-24：加请求序号防乱序覆盖。实测快速切「7天→90天」时，
// 7 天的旧响应后到会把 90 天的结果覆盖掉 —— 界面显示的窗口与实际选择不符。
let fwsSeq = 0;
async function loadFws() {
  const mySeq = ++fwsSeq;
  try {
    const r = await get(`/api/dashboard/friend-world-stats?days=${fwsDays.value}&limit=12`);
    if (mySeq !== fwsSeq) return;   // 过期响应：丢弃，不动状态
    fws.value = cleanList((r && r.stats) || []);
  } catch (err) {
    if (mySeq !== fwsSeq) return;
    // 2026-09-22 彻查：失败不写正常态（[]=「确实没有」✗）⇒ 保持旧值 + 如实报错 ✓
    toast('好友地图统计加载失败：' + ((err && err.message) || err), 'error');
  }
}
onMounted(() => { loadFws(); });
watch(fwsDays, () => loadFws());
const maxMinutes = computed(() => Math.max(1, ...(shown.value || []).map((w) => w.minutes || 0)));
const q = ref('');
// 2026-11-24：筛选后无结果时给一键清除，否则用户只能自己回想是哪个条件卡着。
function clearFilters() {
  q.value = '';
  onlyNoted.value = false;
  onlyFav.value = false;
}

async function load() {
  if (loading.value) return;
  loading.value = true;
  try {
    loadErr.value = '';
    const r = await get('/api/dashboard/recent-worlds?limit=60');
    worlds.value = cleanList((r && r.worlds) || []);
  } catch (e) {
    // 2026-11-17 第 172 轮：除 toast 外还要持久错误态。
    // 断网时 toast 3 秒后消失，界面落到「暂无足迹——去逛逛，回来就有了」
    // ⇒ 把加载失败说成了「你没逛过任何世界」。
    worlds.value = worlds.value || [];
    loadErr.value = String((e && e.message) || e);
    toast('加载足迹失败：' + (e.message || e), 'error');
  } finally {
    loading.value = false;
  }
}
function reload() { worlds.value = null; load(); }

/* 2026-11-17 第 260 轮：改用 usePersistedRef 统一（原为手写 localStorage）。 */
const sortBy = usePersistedRef('ws_sort', 'recent');   // recent | visits | minutes
function setSort(v) { sortBy.value = v; }   // 持久化由 usePersistedRef 的 watch 负责
const SORTS = [
  { v: 'recent', l: '最近' },
  { v: 'visits', l: '次数' },
  { v: 'minutes', l: '时长' },
];
const shown = computed(() => {
  let list = worlds.value || [];
  if (q.value.trim()) {
    const query = q.value.trim().toLowerCase();
    list = list.filter(w => (w.worldName || w.name || '').toLowerCase().includes(query));
  }
  if (onlyNoted.value) list = list.filter(w => w.note);
  if (onlyFav.value) list = list.filter(w => w.favorited);
  // 排序：最近（默认服务端已按 lastSeen 倒序）/ 次数 / 游玩时长
  if (sortBy.value === 'visits') {
    list = [...list].sort((a, b) => (b.visits || 0) - (a.visits || 0));
  } else if (sortBy.value === 'minutes') {
    list = [...list].sort((a, b) => (b.minutes || 0) - (a.minutes || 0));
  }
  return list;
});

onMounted(load);
</script>

<template>
  <div class="ws">
    <div class="ws-head">
      <h2><i class="pi pi-globe"></i> 足迹</h2>
      <span v-if="worlds" class="ui-badge-cnt">{{ shown.length }} 个</span>
      <span class="ws-count ui-page-sub">最近去过的世界</span>
      <Button size="small" text icon="pi pi-refresh" :loading="loading" title="刷新" @click="reload" aria-label="刷新" />
    </div>

    <!-- 好友地图统计：好友群体最近 N 天去过的世界热度（发现好玩的图） -->
    <div class="fws-card">
      <div class="fws-head">
        <i class="pi pi-users"></i>
        <h3>好友常去的世界</h3>
        <span class="fws-sub">最近 {{ fwsDays }} 天 · 按去过的好友数排序</span>
        <span class="fws-spacer"></span>
        <div class="ui-seg fws-days" role="group" aria-label="统计天数">
          <button v-for="d in [7, 30, 90]" :key="d" type="button" class="ui-seg-btn" :class="{ active: fwsDays === d }" :aria-pressed="(fwsDays === d).toString()" @click="fwsDays = d; loadFws()">{{ d }}天</button>
        </div>
      </div>
      <div v-if="fws === null" class="fws-empty">加载中…</div>
      <div v-else-if="!fws.length" class="fws-empty">暂无好友世界记录（统计自动累积）</div>
      <template v-else>
        <div class="fws-list">
          <div v-for="(s, idx) in visibleFws" :key="s.worldId" class="fws-row" v-clickable="() => s.worldId && openWorld(s.worldId)">
            <span class="fws-rank mono">#{{ idx + 1 }}</span>
            <img v-if="s.imageUrl" :src="s.imageUrl" class="fws-thumb" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
            <div v-else class="fws-thumb fws-thumb-empty"><i class="pi pi-globe"></i></div>
            <div class="fws-info">
              <b class="fws-name" :title="s.worldName || s.worldId" v-clickable="(e) => (s.worldId && openWorld(s.worldId))">{{ s.worldName || s.worldId }}</b>
              <small class="fws-meta" :title="s.visitors + ' 位好友去过 · ' + s.visits + ' 次' + ((s.friends || []).length ? ' · ' + (s.friends || []).join('、') : '')">
                {{ s.visitors }} 位好友去过 · {{ s.visits }} 次
                <template v-if="(s.friends || []).length"> · {{ (s.friends || []).join('、') }}</template>
              </small>
            </div>
            <Button size="small" text icon="pi pi-external-link" title="打开世界页" @click.stop="openWorld(s.worldId)" aria-label="打开世界页" />
          </div>
        </div>
        <div v-if="fws.length > 6" class="fws-more">
          <Button size="small" text :icon="fwsExpanded ? 'pi pi-chevron-up' : 'pi pi-chevron-down'" :label="fwsExpanded ? '收起' : '展开全部 ' + fws.length + ' 个'" @click="fwsExpanded = !fwsExpanded" />
        </div>
      </template>
    </div>

    <div class="ui-toolbar">
      <div class="ui-seg ws-sorts" role="group" aria-label="足迹排序">
        <button v-for="s in SORTS" :key="s.v" type="button" class="ui-seg-btn" :class="{ active: sortBy === s.v }" :aria-pressed="(sortBy === s.v).toString()" @click="setSort(s.v)">{{ s.l }}</button>
      </div>
      <div class="ws-box">
        <i class="pi pi-search ui-search-ico" aria-hidden="true"></i>
        <input v-model="q" placeholder="过滤世界名…" class="ws-input" aria-label="过滤世界名" />
        <button v-if="q" type="button" class="ui-search-clear" title="清空搜索" aria-label="清空搜索" @click="q = ''">
          <i class="pi pi-times"></i>
        </button>
      </div>
      <button class="chip" :class="{ active: onlyNoted }" :aria-pressed="(onlyNoted).toString()" @click="onlyNoted = !onlyNoted">只看有备注</button>
      <button class="chip" :class="{ active: onlyFav }" :aria-pressed="(onlyFav).toString()" @click="onlyFav = !onlyFav"><i class="pi pi-star"></i> 只看收藏</button>
    </div>

    <div v-if="loading && !worlds" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
    <!-- 2026-11-17 第 172 轮：错误态排在空态之前（断网时不能显示「暂无足迹」） -->
    <div v-else-if="loadErr" role="status" class="empty" style="padding:24px">
      <i class="pi pi-exclamation-triangle empty-icon" aria-hidden="true"></i>
      加载足迹失败：{{ loadErr }}
      <div style="margin-top:8px;font-size:12px;opacity:0.8">这不代表没有足迹 —— 是请求本身失败了。可点上方刷新重试。</div>
    </div>
    <div v-else-if="!shown.length" class="empty" style="padding:24px">
      <i class="pi pi-globe empty-icon" aria-hidden="true"></i>
      {{ q || onlyNoted || onlyFav ? '没有匹配的世界' : '暂无足迹——去逛逛，回来就有了' }}
      <div style="margin-top:10px">
        <Button v-if="q || onlyNoted || onlyFav" size="small" label="清除筛选" icon="pi pi-filter-slash" @click="clearFilters" />
        <Button v-else size="small" label="去动态页看看" icon="pi pi-list" @click="setView('feed')" />
      </div>
    </div>
    <div v-else class="ws-grid">
      <div v-for="(w, i) in shown" :key="w.worldId || i" class="ws-card" v-clickable="(e) => (openWorld(w.worldId))">
        <div class="ws-imgwrap"><img v-if="w.imageUrl || w.thumbnailUrl" class="ws-img" :src="w.imageUrl || w.thumbnailUrl" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" /><div v-else class="ws-img ws-img-empty"><i class="pi pi-globe"></i></div><span v-if="i === 0" class="ws-latest">最近</span><div v-if="w.favorited || w.note" class="ws-card-actions"><span v-if="w.note" class="ws-noted" title="有备注"><i class="pi pi-pencil"></i></span><span v-if="w.favorited" class="ws-fav" title="已收藏的世界"><i class="pi pi-star-fill"></i></span></div></div>
        <div class="ws-info">
          <b class="ws-name" :title="w.worldName || w.name">{{ w.worldName || w.name || w.worldId }}</b>
          <div class="ws-meta">
            <span class="ws-time mono" :title="date(w.lastSeen)">{{ reltime(w.lastSeen) }}<small>{{ date(w.lastSeen) }}</small></span>
            <span v-if="w.visits || w.minutes" class="ws-pills">
              <span v-if="w.visits" class="ws-visits">× {{ w.visits }}</span>
              <span v-if="w.minutes" class="ws-min" :title="'30 天内游玩时长'">{{ fmtMin(w.minutes) }}</span>
            </span>
          </div>
          <div v-if="w.minutes" class="ws-bar-track" :title="'30 天内游玩 ' + fmtMin(w.minutes)">
            <span class="ws-bar" :style="{ width: Math.max(4, Math.round((w.minutes / maxMinutes) * 100)) + '%' }"></span>
          </div>
          <span v-if="w.note" class="ws-note" :title="w.note">{{ w.note }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ws { padding: 4px; }
.ws-sorts { flex: none; }
.ws-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.ws-count { flex: 1; }
.ws-box { display: flex; align-items: center; gap: 8px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 8px; padding: 0 10px; height: 34px; flex: 1 1 200px; max-width: 320px; min-width: 140px; transition: border-color 0.15s, box-shadow 0.15s; }
.ws-input { flex: 1; min-width: 0; height: 100%; background: transparent; border: none; outline: none; color: var(--text); font-size: 13px; font-family: inherit; }

.ws-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 10px; }
.ws-card { position: relative; min-width: 0; background: var(--surface); border: 1px solid var(--border); border-radius: 10px; overflow: hidden; cursor: pointer; transition: border-color 0.12s; display: flex; flex-direction: column; }
.ws-card:hover { border-color: var(--accent); }
.ws-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.ws-imgwrap { position: relative; }
.ws-img { width: 100%; height: 90px; object-fit: cover; display: block; background: var(--surface-3); }
.ws-img-empty { display: flex; align-items: center; justify-content: center; color: var(--text-dim); }
/* 2026-11-17 第 210 轮：不透明 --accent-solid + --on-accent 保 AA 5.70:1 */
.ws-latest { position: absolute; top: 6px; left: 6px; font-size: 10px; font-weight: 600; background: var(--accent-solid); color: var(--on-accent); border-radius: 8px; padding: 0 7px; line-height: 16px; }
.ws-card-actions { position: absolute; top: 6px; right: 6px; display: flex; align-items: center; gap: 4px; background: var(--overlay-soft); border-radius: 999px; padding: 2px 6px; }
.ws-noted { color: var(--on-overlay); font-size: 10px; display: inline-flex; align-items: center; }
.ws-fav { color: var(--star); font-size: 10px; display: inline-flex; align-items: center; }
.ws-info { padding: 8px 10px 10px; display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.ws-name { font-size: 12px; font-weight: 600; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.ws-name:hover { color: var(--accent); text-decoration: underline; }
.ws-meta { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 10px; color: var(--text-dim); min-width: 0; }
.ws-time { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.ws-time small { margin-left: 4px; font-size: 10px; }
.ws-pills { display: inline-flex; align-items: center; gap: 4px; flex: none; }
.ws-visits, .ws-min { background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 999px; padding: 0 6px; line-height: 16px; font-size: 10px; color: var(--text-dim); white-space: nowrap; }
.ws-bar-track { height: 3px; width: 100%; background: var(--surface-3); border-radius: 2px; overflow: hidden; }
.ws-bar { display: block; height: 100%; background: var(--accent); border-radius: 2px; }
.ws-note { font-size: 10px; color: var(--accent); opacity: 0.9; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; display: block; }

@media (max-width: 899px) {
  .ws-box { max-width: none; height: 36px; }
  .ws-grid { grid-template-columns: 1fr 1fr; gap: 8px; }
  .ws-img { height: 76px; }
}

/* ── 好友常去的世界（好友地图统计卡片）── */
.fws-card { border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; margin-bottom: 16px; background: var(--surface); }
.fws-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }
.fws-head h3 { margin: 0; font-size: inherit; font-weight: 700; }
.fws-head i { color: var(--accent); }
.fws-sub { color: var(--text-dim); font-size: 12px; }
.fws-spacer { flex: 1; }
.fws-days { flex: none; }
.fws-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(216px, 1fr)); gap: 8px; }
.fws-row { min-width: 0; display: flex; align-items: center; gap: 8px; padding: 7px 9px; border-radius: 8px; background: var(--surface-2); border: 1px solid var(--border); cursor: pointer; transition: border-color 0.12s; }
.fws-row:hover { border-color: var(--accent); }
.fws-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.fws-rank { flex: none; min-width: 22px; font-size: 11px; font-weight: 700; color: var(--text-dim); text-align: center; }
.fws-row:first-child .fws-rank { color: var(--accent); }
.fws-thumb { width: 52px; height: 34px; border-radius: 6px; object-fit: cover; flex: none; background: var(--surface-3); }
.fws-thumb-empty { display: flex; align-items: center; justify-content: center; color: var(--text-dim); font-size: 13px; }
.fws-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.fws-name { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-height: 24px; display: flex; align-items: center; cursor: pointer; }
.fws-name:hover { color: var(--accent); text-decoration: underline; }
.fws-meta { color: var(--text-dim); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fws-empty { color: var(--text-dim); font-size: 12px; padding: 8px 0; }
.fws-more { display: flex; justify-content: center; margin-top: 8px; }
@media (max-width: 640px) { .fws-thumb { width: 46px; height: 30px; } }
</style>
