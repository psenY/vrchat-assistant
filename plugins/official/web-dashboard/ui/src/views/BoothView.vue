<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { get } from '../api.js';
import { toast } from '../toast.js';
import { copyText, rememberFocusForModal, restoreFocusAfterModal } from '../store.js';
import { usePersistedRef } from '../composables/usePersistedRef.js';
import { cleanList } from '../utils/listShapes.js';
import { createSeqGuard } from '../utils/seq-guard.js';

// BOOTH 素材搜索（booth.pm，VRChat 模型/衣装/3D 素材市场）：快速列表 + 点击看详情
const q = ref('');
const results = ref(null);
const loading = ref(false);
const loadErr = ref('');   // 2026-11-17 第 173 轮：持久错误态（toast 只存在 3 秒）
const detail = ref(null);       // 当前查看的详情
const detailOpen = ref(false);
const detailLoading = ref(false);
const recent = ref([]);          // 最近搜索（get_booth_searches）
const favs = ref(new Map());      // 本地收藏（localStorage：id -> {name, price, imageUrl, url}）
/* 2026-11-17 第 259 轮："只看收藏"筛选持久化（boolean 用 json 存，避免读回字符串 "true"）。 */
const favFilter = usePersistedRef('bh_onlyfav', false, { json: true });     // 只看收藏
const searchGuard = createSeqGuard();
const detailGuard = createSeqGuard();
let timer = null;

async function search() {
  const query = q.value.trim();
  if (!query) {
    searchGuard.begin('');
    loading.value = false;
    results.value = null;
    loadErr.value = '';
    return;
  }
  const rec = searchGuard.begin(query);
  loading.value = true;
  try {
    loadErr.value = '';
    const r = await get('/api/dashboard/booth-search?q=' + encodeURIComponent(query) + '&limit=10');
    if (!searchGuard.isCurrent(rec)) return;
    if (r && r.error) throw new Error(r.error);
    results.value = cleanList((r && r.results) || []);
  } catch (e) {
    // 2026-11-17 第 173 轮：除 toast 外还要持久错误态。
    // 不再用 results=[] 覆盖旧结果：保持旧值，loadErr 分支排在空态前并带重试按钮。
    if (searchGuard.isCurrent(rec)) {
      loadErr.value = String(e.message || e);
      toast('搜索失败：' + (e.message || e), 'error');
    }
  } finally {
    if (searchGuard.isCurrent(rec)) loading.value = false;
  }
}
function onInput() {
  clearTimeout(timer);
  timer = setTimeout(search, 600);
}
function onEnter() { clearTimeout(timer); search(); }
function clearQuery() { clearTimeout(timer); q.value = ''; search(); }
onUnmounted(() => clearTimeout(timer));

// 最近搜索
async function loadRecent() {
  try {
    const r = await get('/api/dashboard/booth-searches?limit=8');
    const list = (r && r.searches) || [];
    recent.value = list.map((s) => s.query || s.q).filter(Boolean);
  } catch { /* 历史加载失败静默 */ }
}
function clearRecent() {
  try { localStorage.removeItem('bh_recent'); } catch { /* 忽略 */ }
  recent.value = [];
  toast('已清空最近搜索', 'info');
}

function applyRecent(query) {
  q.value = query;
  search();
}

// 本地收藏
function loadFavs() {
  try {
    const raw = localStorage.getItem('bh_favs');
    favs.value = new Map(raw ? JSON.parse(raw) : []);
  } catch { favs.value = new Map(); }
}
function saveFavs() {
  try { localStorage.setItem('bh_favs', JSON.stringify([...favs.value.entries()])); } catch { /* 隐私模式忽略 */ }
}
function isFav(id) { return favs.value.has(String(id)); }
function toggleFav(item) {
  const id = String(item.id);
  if (favs.value.has(id)) {
    favs.value.delete(id);
    toast('已取消收藏', 'info');
  } else {
    favs.value.set(id, { name: item.name || '', price: item.price || null, imageUrl: item.imageUrl || null, url: item.url || null });
    toast('已收藏（本地）', 'success');
  }
  saveFavs();
}
const favItems = computed(() => [...favs.value.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh')));
onMounted(() => { loadRecent(); loadFavs(); });

const fmtPrice = (p) => p || '—';
const fmtWish = (n) => (n == null ? '—' : Number(n).toLocaleString());

function exportFavs() {
  if (!favs.value.size) { toast('暂无收藏素材', 'warn'); return; }
  const lines = [...favs.value.entries()].map(([id, v]) => {
    const price = v.price ? ' ' + v.price : '';
    return (v.name || id) + price + (v.url ? ' ' + v.url : '');
  });
  copyText(lines.join('\n'), '已复制 ' + favs.value.size + ' 条收藏清单');
}

function searchTag(tag) {
  detailOpen.value = false;
  detail.value = null;
  q.value = tag;
  search();
}

function searchShop() {
  const shop = detail.value && (detail.value.shopName || detail.value.shop);
  if (!shop) return;
  detailOpen.value = false;
  detail.value = null;
  q.value = shop;
  search();
}

// PrimeVue 在 after-hide 之后还会再摆一次焦点（实测落回弹窗的 Close 按钮），
// 因此把归还排到下一帧，确保最终焦点在打开它的元素上。
function returnFocus() {
  setTimeout(() => restoreFocusAfterModal(), 0);
}

async function openDetail(item) {
  const id = item && item.id;
  if (!id) return;
  const rec = detailGuard.begin(String(id));
  // 记住打开前的焦点，关闭详情后归还（@hide 里调用），键盘用户不会掉到 body。
  rememberFocusForModal();
  detailLoading.value = true;
  detail.value = null;
  try {
    const r = await get('/api/dashboard/booth-item?itemId=' + encodeURIComponent(id));
    if (!detailGuard.isCurrent(rec)) return;
    if (r && r.error) throw new Error(r.error);
    detail.value = r;
    detailOpen.value = true;
  } catch (e) {
    if (!detailGuard.isCurrent(rec)) return;
    toast('加载详情失败：' + (e.message || e), 'error');
  } finally {
    if (detailGuard.isCurrent(rec)) detailLoading.value = false;
  }
}
</script>

<template>
  <div class="bh">
    <div class="bh-head">
      <h2><i class="pi pi-shopping-bag"></i> BOOTH 素材</h2>
      <span v-if="favs.size" class="ui-badge-cnt">收藏 {{ favs.size }}</span>
      <span class="bh-count ui-page-sub">VRChat 模型 / 衣装 / 3D 素材市场 · 收藏数=热度</span>
      <Button v-if="favs.size" size="small" severity="secondary" icon="pi pi-copy" label="导出收藏" title="复制收藏清单（名称 价格 链接）" @click="exportFavs" />
    </div>

    <div class="ui-toolbar bh-tools">
      <div class="ui-seg bh-tabs" role="group" aria-label="素材视图">
        <button type="button" class="ui-seg-btn" :class="{ active: !favFilter }" :aria-pressed="(!favFilter).toString()" @click="favFilter = false">
          <i class="pi pi-search" aria-hidden="true"></i> 搜索结果
        </button>
        <button type="button" class="ui-seg-btn" :class="{ active: favFilter }" :aria-pressed="(favFilter).toString()" @click="favFilter = true">
          <i class="pi pi-star" aria-hidden="true"></i> 本地收藏 ({{ favs.size }})
        </button>
      </div>
      <div class="bh-box">
        <i class="pi pi-search ui-search-ico" aria-hidden="true"></i>
        <input v-model="q" class="bh-input" placeholder="搜索素材（日文/英文，如 avatar、衣装、3Dモデル）…" aria-label="搜索 BOOTH 素材"
          @input="onInput" @keydown.enter="onEnter" />
        <i v-if="loading" class="pi pi-spin pi-spinner bh-spin" aria-hidden="true"></i>
        <button v-if="q" type="button" class="ui-search-clear" title="清空搜索" aria-label="清空搜索" @click="clearQuery">
          <i class="pi pi-times"></i>
        </button>
      </div>
      <Button label="搜索" icon="pi pi-search" :loading="loading" @click="onEnter" />
    </div>

    <div v-if="recent.length && !favFilter" class="bh-recent" role="group" aria-label="最近搜索">
      <span class="bh-rlabel">最近</span>
      <button v-for="(r, i) in recent" :key="i" type="button" class="bh-rchip" @click="applyRecent(r)"><i class="pi pi-clock"></i> {{ r }}</button>
      <button type="button" class="bh-rchip bh-rclear" title="清空最近搜索" aria-label="清空最近搜索" @click="clearRecent"><i class="pi pi-times"></i></button>
    </div>
    <div v-if="favFilter && !favItems.length" class="empty" style="padding:24px">
      <i class="pi pi-star empty-icon" aria-hidden="true"></i>暂无收藏素材——搜索结果点 ☆ 收藏，离线也能回看
    </div>
    <div v-else-if="favFilter" class="bh-grid">
      <div v-for="it in favItems" :key="it.id" class="bh-card">
        <div class="bh-cover" v-clickable="() => openDetail(it)" :title="'查看详情：' + it.name">
          <img v-if="it.imageUrl" :src="it.imageUrl" class="bh-img" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
          <div v-else class="bh-img bh-noimg"><i class="pi pi-box"></i></div>
        </div>
        <div class="bh-info">
          <b class="bh-name" :title="it.name" v-clickable="(e) => openDetail(it)">{{ it.name }}</b>
          <div class="bh-meta">
            <span class="bh-price">{{ fmtPrice(it.price) }}</span>
          </div>
          <div class="bh-acts">
            <Button size="small" text icon="pi pi-info-circle" label="详情" :aria-label="'详情 ' + it.name" @click="openDetail(it)" />
            <Button size="small" text icon="pi pi-star-fill" severity="warn" :aria-label="'取消收藏 ' + it.name" @click="toggleFav(it)" />
            <a v-if="it.url" class="bh-open" :href="it.url" target="_blank" rel="noopener"><i class="pi pi-external-link"></i> 打开</a>
          </div>
        </div>
      </div>
    </div>
    <!-- 2026-11-17 第 173 轮：错误态排在「无匹配素材」之前（搜索失败 ≠ 关键词不对） -->
    <div v-else-if="loadErr" role="status" class="empty" style="padding:24px">
      <i class="pi pi-exclamation-triangle empty-icon" aria-hidden="true"></i>
      搜索失败：{{ loadErr }}
      <div style="margin-top:8px;font-size:12px;opacity:0.8">这不代表没有匹配素材 —— 是请求本身失败了。可重试同一关键词。</div>
      <div style="margin-top:10px"><Button size="small" icon="pi pi-refresh" label="重试" :loading="loading" @click="search" /></div>
    </div>
    <div v-else-if="!results" class="bh-hint empty">
      <i class="pi pi-shopping-bag empty-icon" aria-hidden="true"></i>
      输入关键词搜索 BOOTH 素材
      <small>支持日文 / 英文关键词（如 avatar、衣装、3Dモデル），点击结果查看店铺与标签详情</small>
    </div>
    <div v-else-if="!results.length" class="empty" style="padding:24px">无匹配素材，试试其他关键词。</div>
    <div v-else class="bh-grid">
      <div v-for="it in results" :key="it.id" class="bh-card">
        <div class="bh-cover" v-clickable="() => openDetail(it)" :title="'查看详情：' + it.name">
          <img v-if="it.imageUrl" :src="it.imageUrl" class="bh-img" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
          <div v-else class="bh-img bh-noimg"><i class="pi pi-box"></i></div>
          <span v-if="it.wishlistCount != null" class="bh-wish" title="BOOTH 收藏热度"><i class="pi pi-heart-fill"></i> {{ fmtWish(it.wishlistCount) }}</span>
        </div>
        <div class="bh-info">
          <b class="bh-name" :title="it.name" v-clickable="(e) => openDetail(it)">{{ it.name }}</b>
          <div class="bh-meta">
            <span class="bh-price">{{ fmtPrice(it.price) }}</span>
            <span v-if="it.shopName" class="bh-shop" :title="it.shopName">{{ it.shopName }}</span>
          </div>
          <div class="bh-acts">
            <Button size="small" text :icon="isFav(it.id) ? 'pi pi-star-fill' : 'pi pi-star'" :severity="isFav(it.id) ? 'warn' : undefined" :aria-label="(isFav(it.id) ? '取消收藏 ' : '收藏 ') + it.name" @click="toggleFav(it)" />
            <Button size="small" text icon="pi pi-info-circle" label="详情" :loading="detailLoading" @click="openDetail(it)" />
            <a v-if="it.url" class="bh-open" :href="it.url" target="_blank" rel="noopener"><i class="pi pi-external-link"></i> 打开</a>
          </div>
        </div>
      </div>
    </div>

    <!-- 详情 -->
    <Dialog v-model:visible="detailOpen" :header="(detail && (detail.name || '素材详情'))" :modal="true" :style="{ width: 'min(640px, 92vw)' }" dismissable-mask @hide="detail = null" @after-hide="returnFocus()">
      <div v-if="detailLoading" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
      <div v-else-if="detail" class="bh-detail">
        <div class="bh-dfav">
          <Button :icon="isFav(detail.id) ? 'pi pi-star-fill' : 'pi pi-star'" :severity="isFav(detail.id) ? 'warn' : undefined"
            :label="isFav(detail.id) ? '已收藏' : '收藏'" size="small" @click="toggleFav({ id: detail.id, name: detail.name, price: detail.price, imageUrl: detail.imageUrl || (detail.images && detail.images[0] && detail.images[0].original), url: detail.url })" />
        </div>
        <img v-if="detail.imageUrl || (detail.images && detail.images[0])" :src="detail.imageUrl || detail.images[0].original" class="bh-big" alt="" @error="(e) => { e.target.alt = '图片加载失败（链接可能已过期）'; }" />
        <div class="facts">
          <div class="facts-group">商品信息</div>
          <div v-if="detail.price" class="fact"><span>价格</span><span><b class="bh-price">{{ detail.price }}</b></span></div>
          <div v-if="detail.wishlistCount != null" class="fact"><span>收藏热度</span><span><b>{{ fmtWish(detail.wishlistCount) }}</b></span></div>
          <div v-if="detail.shopName || detail.shop" class="fact">
            <span>店铺</span>
            <span class="bh-shopval"><b>{{ detail.shopName || detail.shop }}</b><Button size="small" text icon="pi pi-search" label="搜该店" @click="searchShop" /></span>
          </div>
          <div v-if="detail.isSoldOut != null" class="fact"><span>状态</span><span><b>{{ detail.isSoldOut ? '已售罄' : '在售' }}</b></span></div>
          <div v-if="detail.tags && detail.tags.length" class="fact fact-wide"><span>标签</span><span class="bh-tags"><button v-for="t in detail.tags.slice(0, 6)" :key="t" class="chip bh-tag" :title="'搜索标签：' + t" @click="searchTag(t)">{{ t }}</button></span></div>
          <template v-if="detail.description">
            <div class="facts-group">商品简介</div>
            <p class="bh-desc">{{ detail.description }}</p>
          </template>
        </div>
        <a v-if="detail.url" class="bh-open bh-openbig" :href="detail.url" target="_blank" rel="noopener"><i class="pi pi-external-link"></i> 在 BOOTH 打开</a>
      </div>
    </Dialog>
  </div>
</template>

<style scoped>
.bh { padding: 4px; }
.bh-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.bh-count { flex: 1; min-width: 140px; }
.bh-tabs { flex: none; }
.bh-box { flex: 1 1 240px; max-width: 480px; min-width: 0; display: flex; align-items: center; gap: 8px; height: 34px; border: 1px solid var(--border); border-radius: 8px; padding: 0 10px; margin-bottom: 0; background: var(--surface-2); transition: border-color 0.15s, box-shadow 0.15s; }
.bh-spin { color: var(--text-dim); font-size: 12px; flex: none; }
.bh-tools { margin-bottom: 10px; }
.bh-recent { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-bottom: 10px; }
.bh-rlabel { font-size: 11px; color: var(--text-dim); }
.bh-rchip { border: 1px solid var(--border); background: var(--surface-2); color: var(--text-dim); border-radius: 999px; padding: 2px 10px; font-size: 11px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; font-family: inherit; }
.bh-rchip:hover { border-color: var(--accent); color: var(--text); }
.bh-rchip i { font-size: 10px; }
.bh-rclear { color: var(--text-dim); }
.bh-hint { padding: 28px 20px; }
.bh-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.bh-card { min-width: 0; border: 1px solid var(--border); border-radius: 10px; overflow: hidden; background: var(--surface); display: flex; flex-direction: column; }
.bh-card:hover { border-color: var(--accent); }
.bh-cover { position: relative; overflow: hidden; cursor: pointer; background: var(--surface-2); }
.bh-cover:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.bh-img { width: 100%; aspect-ratio: 1/1; object-fit: cover; background: var(--surface-2); display: block; transition: transform 0.18s ease; }
.bh-cover:hover .bh-img { transform: scale(1.04); }
.bh-noimg { display: flex; align-items: center; justify-content: center; color: var(--text-dim); font-size: 22px; }
.bh-wish { position: absolute; bottom: 6px; right: 6px; display: inline-flex; align-items: center; gap: 4px; font-size: 10px; font-weight: 600; color: var(--on-overlay); background: var(--overlay-soft); border: 1px solid color-mix(in srgb, var(--on-overlay) 18%, transparent); border-radius: 999px; padding: 1px 7px; line-height: 16px; pointer-events: none; }
.bh-wish .pi { font-size: 10px; color: var(--star); }
.bh-info { padding: 8px 10px; display: flex; flex-direction: column; gap: 5px; min-width: 0; flex: 1; }
.bh-name { font-size: 12px; font-weight: 600; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer; }
.bh-name:hover { color: var(--accent); text-decoration: underline; }
.bh-meta { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; }
.bh-price { display: inline-flex; align-items: center; font-size: 11px; font-weight: 700; color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent); border-radius: 6px; padding: 1px 7px; line-height: 18px; flex: none; }
.bh-shop { font-size: 10px; color: var(--text-dim); background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 6px; padding: 1px 6px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.bh-acts { display: flex; align-items: center; gap: 4px; margin-top: auto; padding-top: 2px; }
.bh-open { font-size: 11px; color: var(--accent); text-decoration: none; display: inline-flex; align-items: center; gap: 3px; margin-left: auto; }
.bh-detail { display: flex; flex-direction: column; gap: 12px; }
.bh-dfav { display: flex; justify-content: flex-end; }
.bh-big { width: 100%; border-radius: 8px; max-height: 320px; object-fit: contain; background: var(--surface-2); border: 1px solid var(--border-soft); }
.bh-shopval { display: inline-flex; align-items: center; justify-content: flex-end; gap: 6px; flex-wrap: wrap; }
.bh-tags { display: flex; gap: 4px; flex-wrap: wrap; }
.bh-tag { padding: 1px 8px; font-size: 10px; height: 22px; cursor: pointer; }
.bh-tag:hover { border-color: var(--accent); color: var(--text); }
.bh-desc { grid-column: 1 / -1; margin: 0; font-size: 13px; color: var(--text); line-height: 1.65; white-space: pre-wrap; word-break: break-word; }
.bh-openbig { margin-top: 4px; margin-left: 0; align-self: flex-start; }

@media (max-width: 899px) {
  .bh-box { flex: 1 1 180px; max-width: none; height: 36px; }
  .bh-rchip { padding: 4px 12px; font-size: 12px; min-height: 32px; }
  .bh-grid { grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 6px; }
}
</style>
