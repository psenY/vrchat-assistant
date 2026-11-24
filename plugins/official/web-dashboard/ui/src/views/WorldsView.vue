<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { get } from '../api.js';
import { time, date, fmtMin, reltime } from '../utils.js';
import { store, openWorld, setView } from '../store.js';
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
      <h2><i class="pi pi-map"></i> 足迹</h2>
      <div class="ws-sorts" role="group" aria-label="足迹排序">
        <button v-for="s in SORTS" :key="s.v" class="chip" :class="{ active: sortBy === s.v }" :aria-pressed="(sortBy === s.v).toString()" @click="setSort(s.v)">{{ s.l }}</button>
      </div>
      <span class="ws-count">最近去过的世界</span>
      <Button size="small" text icon="pi pi-refresh" :loading="loading" title="刷新" @click="reload" aria-label="刷新" />
    </div>

    <!-- 好友地图统计：好友群体最近 N 天去过的世界热度（发现好玩的图） -->
    <div class="fws-card">
      <div class="fws-head">
        <i class="pi pi-users"></i>
        <!-- 2026-11-17 第 178 轮：由 <b> 改为 <h3>。
             <b> 只是视觉加粗，屏幕阅读器不会把它当成分组标题，
             而这是本区段的唯一标题（下面 12 个世界卡片都属于它）。
             样式由 .fws-head b 改为 .fws-head h3（字号/字重保持一致）。 -->
        <h3>好友常去的世界</h3>
        <span class="fws-sub">最近 {{ fwsDays }} 天 · 按去过的好友数排序</span>
        <span class="fws-spacer"></span>
        <button class="chip" :class="{ active: fwsDays === 7 }" :aria-pressed="(fwsDays === 7).toString()" @click="fwsDays = 7; loadFws()">7天</button>
        <button class="chip" :class="{ active: fwsDays === 30 }" :aria-pressed="(fwsDays === 30).toString()" @click="fwsDays = 30; loadFws()">30天</button>
        <button class="chip" :class="{ active: fwsDays === 90 }" :aria-pressed="(fwsDays === 90).toString()" @click="fwsDays = 90; loadFws()">90天</button>
      </div>
      <div v-if="fws === null" class="fws-empty">加载中…</div>
      <div v-else-if="!fws.length" class="fws-empty">暂无好友世界记录（统计自动累积）</div>
      <div v-else class="fws-list">
        <div v-for="s in fws" :key="s.worldId" class="fws-row">
          <img v-if="s.imageUrl" :src="s.imageUrl" class="fws-thumb" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
          <div v-else class="fws-thumb fws-thumb-empty"></div>
          <div class="fws-info">
            <b class="fws-name" :title="s.worldName || s.worldId" v-clickable="(e) => (s.worldId && openWorld(s.worldId))">{{ s.worldName || s.worldId }}</b>
            <small class="fws-meta" :title="s.visitors + ' 位好友去过 · ' + s.visits + ' 次' + ((s.friends || []).length ? ' · ' + (s.friends || []).join('、') : '')">
              {{ s.visitors }} 位好友去过 · {{ s.visits }} 次
              <template v-if="(s.friends || []).length"> · {{ (s.friends || []).join('、') }}</template>
            </small>
          </div>
          <Button size="small" text icon="pi pi-external-link" title="打开世界页" @click="openWorld(s.worldId)" aria-label="打开世界页" />
        </div>
      </div>
    </div>

    <div class="ws-toolbar">
      <div class="ws-box">
        <i class="pi pi-search"></i>
        <input v-model="q" placeholder="过滤世界名…" class="ws-input" aria-label="过滤世界名" />
        <i v-if="q" class="pi pi-times ws-clear" title="清空" @click="q = ''"></i>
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
      {{ q || onlyNoted ? '没有匹配的世界' : '暂无足迹——去逛逛，回来就有了' }}
      <div style="margin-top:10px">
        <Button v-if="q || onlyNoted" size="small" label="清除筛选" icon="pi pi-filter-slash" @click="clearFilters" />
        <Button v-else size="small" label="去动态页看看" icon="pi pi-list" @click="setView('feed')" />
      </div>
    </div>
    <div v-else class="ws-grid">
      <div v-for="(w, i) in shown" :key="w.worldId || i" class="ws-card" v-clickable="(e) => (openWorld(w.worldId))" >
        <div class="ws-imgwrap">
          <img v-if="w.imageUrl || w.thumbnailUrl" class="ws-img" :src="w.imageUrl || w.thumbnailUrl" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
          <div v-else class="ws-img ws-img-empty"><i class="pi pi-globe"></i></div>
          <span v-if="i === 0" class="ws-latest">最近</span>
        </div>
        <div class="ws-info">
          <!-- 2026-11-17 第 253 轮：原写法在 .ws-card（已有 v-clickable）内部又套了一层可点元素，
     形成嵌套 role=button；且内层只有 19px 高（WCAG 2.2 AA 2.5.8 要求 24×24）。
     整卡已是可点目标，内层去掉 v-clickable，保留 title 供悬停查看全名。 -->
<b class="ws-name" :title="w.worldName || w.name">{{ w.worldName || w.name || w.worldId }}</b>
          <div class="ws-meta">
            <span class="ws-time mono" :title="date(w.lastSeen)">{{ reltime(w.lastSeen) }}<small>{{ date(w.lastSeen) }}</small></span>
            <span v-if="w.visits" class="ws-visits">× {{ w.visits }}</span>
            <span v-if="w.minutes" class="ws-min" :title="'30 天内游玩时长'">{{ fmtMin(w.minutes) }}</span>
            <span v-if="w.minutes" class="ws-bar"><i :style="{ width: Math.round((w.minutes / maxMinutes) * 100) + '%' }"></i></span>
            <i v-if="w.favorited" class="pi pi-star-fill ws-fav" title="已收藏的世界"></i>
            <i v-if="w.note" class="pi pi-pencil ws-noted" title="有备注"></i>
            <span v-if="w.note" class="ws-note" :title="w.note">{{ w.note }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ws { padding: 4px; }
.ws-sorts { display: flex; gap: 5px; }
.ws-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.ws-count { font-size: 11px; color: var(--text-dim); flex: 1; }
.ws-toolbar { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
.ws-box { display: flex; align-items: center; gap: 7px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px; padding: 0 11px; height: 32px; flex: 1 1 200px; min-width: 140px; transition: border-color 0.15s; }
.ws-box:focus-within { border-color: var(--accent); }
.ws-box > .pi-search { font-size: 12px; color: var(--text-dim); flex: none; }
.ws-clear { font-size: 11px; color: var(--text-dim); cursor: pointer; flex: none; }




.ws-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 10px; }
.ws-card { position: relative; background: var(--surface); border: 1px solid var(--border-soft); border-radius: 10px; overflow: hidden; cursor: pointer; transition: border-color 0.12s; }
.ws-card:hover { border-color: var(--accent); }
.ws-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.ws-imgwrap { position: relative; }
.ws-img { width: 100%; height: 90px; object-fit: cover; display: block; background: var(--surface-3); }
.ws-img-empty { display: flex; align-items: center; justify-content: center; color: var(--text-dim); }
/* 2026-11-17 第 210 轮：85% 透明度的 accent 底色 + 白字 = 4.44:1，**差 0.06 到 AA 门槛**（需 4.5:1）。
   10px 小字不属于「大字」（WCAG 大字 = 18pt/24px 或 14pt/19px 粗体）⇒ 必须 4.5:1。
   改为 100% 不透明，第 215 轮进一步改用 --accent-solid
   （--accent 在深色主题下作背景时白字只有 4.07，--accent-solid 是专为此拆的令牌）⇒ 5.70:1 ✓ */
.ws-latest { position: absolute; top: 5px; left: 5px; font-size: 10px; background: var(--accent-solid); color: var(--on-accent); border-radius: 8px; padding: 0 7px; line-height: 16px; }
.ws-info { padding: 7px 9px 9px; }
.ws-name { font-size: 12.5px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
/* 2026-11-17：与 fws-name 同样补可点 + hover（同一页两个世界名，此前都不能点） */
.ws-name:hover { color: var(--accent); text-decoration: underline; }
.ws-meta { display: flex; align-items: center; gap: 8px; margin-top: 4px; font-size: 10.5px; color: var(--text-dim); }
.ws-time small { margin-left: 4px; }
.ws-noted { color: var(--accent); }
.ws-fav { color: var(--star); font-size: 11px; }
.ws-bar { display: block; height: 3px; background: var(--surface-3); border-radius: 2px; overflow: hidden; margin-top: 3px; }
.ws-bar i { display: block; height: 100%; background: linear-gradient(90deg, var(--accent), var(--accent-2)); border-radius: 2px; }
.ws-note { font-size: 10px; color: var(--accent); opacity: 0.85; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; display: block; }

@media (max-width: 899px) {
  .ws-grid { grid-template-columns: 1fr 1fr; gap: 8px; }
  .ws-img { height: 76px; }
}

/* ── 好友常去的世界（好友地图统计卡片）── */
.fws-card { border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; margin-bottom: 18px; }
.fws-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; flex-wrap: wrap; }
/* 2026-11-17 第 178 轮：h3 有默认 margin/font-size，重置为与原 <b> 一致 */
.fws-head h3 { margin: 0; font-size: inherit; font-weight: 700; }
.fws-head i { color: var(--accent); }
.fws-sub { color: var(--text-dim); font-size: 12px; }
.fws-spacer { flex: 1; }
.fws-list { display: flex; flex-direction: column; gap: 8px; }
.fws-row { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 8px; background: var(--surface-2); }
.fws-thumb { width: 64px; height: 40px; border-radius: 6px; object-fit: cover; flex: none; }
.fws-thumb-empty { background: var(--surface-3); }
.fws-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
/* 2026-11-17 第 253 轮：可点名称只有 19px 高（display:block 不享受「行内文本链接」豁免，
   WCAG 2.2 AA 2.5.8 要求 24×24）。实测 768px 下 72 个 .fws-name 全部 687×19。
   加 min-height + flex 垂直居中，让可点区域达到 24px。 */
.fws-name { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-height: 24px; display: flex; align-items: center; }
/* 2026-11-17：世界名此前不可点（只有右侧外链按钮能点），与 FeedView/TrackedView 不一致 —— 补上 */
.fws-name:hover { color: var(--accent); text-decoration: underline; }
.fws-meta { color: var(--text-dim); font-size: 11px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fws-empty { color: var(--text-dim); font-size: 12px; padding: 8px 0; }
@media (max-width: 640px) { .fws-thumb { width: 52px; height: 34px; } }

</style>