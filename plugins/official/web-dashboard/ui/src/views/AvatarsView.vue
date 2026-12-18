<script setup>
import { ref, onMounted, computed } from 'vue';
import { get, post } from '../api.js';
import { toast } from '../toast.js';
import { confirm } from '../confirm.js';
import { openAvatar, openUser } from '../store.js';
import { cleanList } from '../utils/listShapes.js';

// 我的模型 + 收藏模型（对齐 VRCX Avatars）：/avatars?userId=me（更新排序）
// + /favorites?type=avatar；后端 30min 缓存 + stale-while-revalidate。
const tab = ref('my');
const q = ref('');
const myAvatars = ref([]);
const favAvatars = ref([]);
const currentAvatarId = ref('');
const loading = ref(false);
const loadErr = ref('');   // 2026-11-17 第 172 轮：持久错误态（toast 只存在 3 秒）

async function load() {
  if (loading.value) return;
  loading.value = true;
  try {
    loadErr.value = '';
    const r = await get('/api/dashboard/avatars?limit=40');
    myAvatars.value = cleanList((r && r.avatars) || []);
    favAvatars.value = cleanList((r && r.favoriteAvatars) || []);
    if (r && r.current && r.current.avatarId) currentAvatarId.value = r.current.avatarId;
  } catch (e) {
    // 2026-11-17 第 172 轮：除 toast 外还要持久错误态。
    // 断网时 toast 3 秒后消失，界面落到「暂无模型数据 —— VRChat 只返回你自己创建的模型」
    // ⇒ 把网络失败说成了「你确实没有模型」。
    loadErr.value = String((e && e.message) || e);
    toast('加载模型失败：' + (e.message || e), 'error');
  } finally {
    loading.value = false;
  }
}

const filteredList = computed(() => {
  const list = tab.value === 'my' ? myAvatars.value : favAvatars.value;
  const query = q.value.trim().toLowerCase();
  if (!query) return list;
  return list.filter((a) =>
    (a.name || '').toLowerCase().includes(query) ||
    (a.authorName || '').toLowerCase().includes(query) ||
    (a.avatarId || a.id || '').toLowerCase().includes(query));
});

const idOf = (a) => a.avatarId || a.id || '';
const isCurrent = (a) => !!(currentAvatarId.value && idOf(a) === currentAvatarId.value);
const releaseLabel = (s) => (s === 'public' ? '公开' : s === 'private' ? '私有' : s || '');

// 收藏模型操作（收藏/取消收藏；走 /favorites avatar API）
function isFav(a) {
  const id = a.avatarId || a.id;
  return favAvatars.value.some((f) => (f.avatarId || f.id) === id);
}
const favBusy = ref('');
async function toggleFav(a) {
  const id = a.avatarId || a.id;
  if (!id) return;
  // 2026-11-24：同一模型在请求飞行期间不接受第二次点击 —— 否则会发出两条相反的收藏请求。
  if (favBusy.value === id) return;
  const fav = isFav(a);
  // #162：取消收藏=云端不可逆，UI 二次确认（收藏添加无需确认）
  if (fav && !await confirm({ message: '确认取消收藏该模型？不可恢复。', header: '取消收藏', acceptLabel: '取消收藏' })) return;
  favBusy.value = id;
  try {
    const r = await post('/api/dashboard/avatar/favorite', { avatarId: id, favorite: !fav });
    if (r && r.error) throw new Error(r.error);
    if (fav) favAvatars.value = favAvatars.value.filter((f) => (f.avatarId || f.id) !== id);
    else favAvatars.value = [a, ...favAvatars.value];
    toast(fav ? '已取消收藏' : '已收藏', 'success');
  } catch (e) {
    toast((fav ? '取消收藏失败：' : '收藏失败：') + (e.message || e), 'error');
  } finally {
    favBusy.value = '';
  }
}

// 设为当前模型（selectAvatar；仅我的模型 tab 显示）
const selecting = ref('');
async function selectAvatar(a) {
  const id = a.avatarId || a.id;
  if (!id || selecting.value) return;
  selecting.value = id;
  try {
    const r = await post('/api/dashboard/avatar/select', { avatarId: id });
    if (r && r.error) throw new Error(r.error);
    currentAvatarId.value = id;
    toast('已切换当前模型：' + (a.name || id), 'success');
  } catch (e) {
    toast('切换失败：' + (e.message || e), 'error');
  } finally {
    selecting.value = '';
  }
}

onMounted(load);
</script>

<template>
  <div class="av">
    <div class="av-head">
      <h2><i class="pi pi-user-edit"></i> 我的模型</h2>
      <span class="ui-badge-cnt">{{ (tab === 'my' ? myAvatars : favAvatars).length }} 个</span>
      <span class="av-count">上传与收藏 · 后端 30 分钟缓存</span>
      <Button size="small" text icon="pi pi-refresh" :loading="loading" title="刷新" @click="load" aria-label="刷新" />
    </div>

    <div class="ui-toolbar">
      <div class="ui-seg av-chips" role="group" aria-label="模型类别筛选">
        <button type="button" class="ui-seg-btn" :class="{ active: tab === 'my' }" :aria-pressed="(tab === 'my').toString()" @click="tab = 'my'">我的模型 ({{ myAvatars.length }})</button>
        <button type="button" class="ui-seg-btn" :class="{ active: tab === 'fav' }" :aria-pressed="(tab === 'fav').toString()" @click="tab = 'fav'">收藏模型 ({{ favAvatars.length }})</button>
      </div>
      <div class="ui-search av-search">
        <i class="pi pi-search ui-search-ico" aria-hidden="true"></i>
        <input v-model="q" class="av-input" placeholder="搜索模型名称 / 作者 / ID…" aria-label="搜索模型" />
        <button v-if="q" type="button" class="ui-search-clear" title="清空搜索" aria-label="清空搜索" @click="q = ''">
          <i class="pi pi-times"></i>
        </button>
      </div>
    </div>

    <div v-if="loading && !myAvatars.length" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
    <!-- 2026-11-17 第 172 轮：错误态排在空态之前（断网时不能显示「暂无模型数据」） -->
    <div v-else-if="loadErr" role="status" class="empty" style="padding:24px">
      <i class="pi pi-exclamation-triangle empty-icon" aria-hidden="true"></i>
      加载模型失败：{{ loadErr }}
      <div style="margin-top:8px;font-size:12px;opacity:0.8">这不代表你没有模型 —— 是请求本身失败了。可点刷新重试。</div>
    </div>
    <div v-else-if="!filteredList.length" class="empty" style="padding:24px">{{ q ? '无匹配模型——试试清空搜索' : '暂无模型数据——VRChat 只返回你自己创建的模型；在游戏里上传后会出现在这里' }}</div>
    <div v-else class="av-grid">
      <div v-for="a in filteredList" :key="idOf(a)" class="av-card" v-clickable="(e) => openAvatar(idOf(a))">
        <div class="av-cover-wrap"><img v-if="a.imageUrl" class="av-cover" :src="a.imageUrl" :alt="a.name" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" /><div v-else class="av-cover av-nocover"><i class="pi pi-user-edit"></i></div><span v-if="isCurrent(a)" class="ac-current-badge">当前</span></div>
        <div class="ac-body">
          <b class="ac-name" :title="a.name || a.avatarId || a.id">{{ a.name || a.avatarId || a.id }}</b>
          <div class="ac-meta">
            <small v-if="a.authorName" class="ac-sub"><span
              v-if="a.authorId && a.authorId.startsWith('usr_')"
              class="av-author"
              role="button"
              tabindex="0"
              :title="'查看作者：' + a.authorName"
              v-clickable.stop="(e) => openUser({ userId: a.authorId, displayName: a.authorName })"
            >{{ a.authorName }}</span><span v-else>{{ a.authorName }}</span></small>
            <span v-if="a.releaseStatus" class="ac-rel" :class="a.releaseStatus === 'public' ? 'ac-rel-pub' : 'ac-rel-priv'">{{ releaseLabel(a.releaseStatus) }}</span>
          </div>
        </div>
        <div class="ac-actions" @click.stop>
          <button v-if="tab === 'my'" type="button" class="ac-act-btn ac-select" :class="{ current: isCurrent(a) }" :title="isCurrent(a) ? '当前使用中' : '设为当前模型'" :aria-label="'设为当前模型 ' + (a.name || '')" @click.stop="selectAvatar(a)">
            <i :class="selecting === idOf(a) ? 'pi pi-spin pi-spinner' : 'pi pi-check-circle'"></i>
          </button>
          <button type="button" class="ac-act-btn ac-fav" :class="{ on: isFav(a) }" :title="isFav(a) ? '取消收藏' : '收藏'" :aria-label="(isFav(a) ? '取消收藏 ' : '收藏 ') + (a.name || '')" @click.stop="toggleFav(a)">
            <i :class="isFav(a) ? 'pi pi-star-fill' : 'pi pi-star'"></i>
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.av { padding: 4px; }
.av-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.av-count { font-size: 11px; color: var(--text-dim); flex: 1; min-width: 120px; }
.av-search { flex: 1 1 180px; max-width: 280px; margin-left: auto; }
.av-input { flex: 1; min-width: 0; height: 100%; background: transparent; border: none; outline: none; color: var(--text); font-size: 13px; font-family: inherit; }
/* 2026-11-17 第 76 轮：补 overflow-x。此前只有 flex + nowrap，标签一多就会溢出到视口外
   与 .ft-chips / .nt-chips 等保持一致：横向滚动而非溢出。 */
.av-chips { overflow-x: auto; scrollbar-width: none; }
.av-chips::-webkit-scrollbar { display: none; }

.av-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.av-card { position: relative; min-width: 0; border: 1px solid var(--border-soft); border-radius: 10px; overflow: hidden; background: var(--surface); cursor: pointer; padding: 0; text-align: left; color: inherit; font-family: inherit; transition: border-color 0.12s; }
.av-card:hover { border-color: var(--accent); }
.av-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.av-cover-wrap { position: relative; width: 100%; }
.av-cover { width: 100%; aspect-ratio: 1/1; object-fit: cover; display: block; background: var(--surface-2); }
.av-nocover { display: flex; align-items: center; justify-content: center; color: var(--text-dim); font-size: 28px; }
.ac-current-badge { position: absolute; top: 6px; left: 6px; z-index: 2; padding: 1px 7px; border-radius: 999px; font-size: 10px; font-weight: 600; background: var(--accent-solid); color: var(--on-accent); line-height: 16px; }
.ac-actions { position: absolute; top: 6px; right: 6px; display: flex; gap: 6px; z-index: 2; }
.ac-act-btn { background: var(--overlay-soft); border: 1px solid color-mix(in srgb, var(--on-overlay) 18%, transparent); border-radius: 50%; width: 28px; height: 28px; color: var(--on-overlay); cursor: pointer; display: flex; align-items: center; justify-content: center; font-size: 12px; transition: transform 0.12s, background 0.12s; }
.ac-act-btn:hover { transform: scale(1.08); background: var(--overlay); }
.ac-act-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.ac-fav.on { color: var(--star); }
.ac-select { color: var(--ok); }
.ac-select.current { background: var(--accent-solid); color: var(--on-accent); border-color: var(--accent-solid); }
.ac-body { padding: 8px 10px 9px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.ac-name { font-size: 12px; font-weight: 600; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ac-name:hover { color: var(--accent); text-decoration: underline; }
.ac-meta { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; }
.ac-sub { font-size: 11px; color: var(--text-dim); display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1; }
.ac-rel { flex: none; font-size: 10px; font-weight: 600; border-radius: 999px; padding: 0 7px; line-height: 16px; border: 1px solid var(--border-soft); background: var(--surface-2); color: var(--text-dim); }
.ac-rel-pub { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 35%, var(--border-soft)); background: color-mix(in srgb, var(--ok) 10%, transparent); }
.ac-rel-priv { color: var(--text-dim); }

@media (max-width: 899px) {
  .av-search { max-width: none; width: 100%; margin-left: 0; }
  .av-grid { grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); }
  /* C1 触控目标：模型卡片收藏/选中按钮 28px→34px */
  .ac-act-btn { width: 34px; height: 34px; font-size: 14px; }
}
/* 2026-11-17 第 255 轮：可点的作者名只有 15px 高（WCAG 2.2 AA 2.5.8 要求 24x24）。 */
.av-author { color: var(--accent); cursor: pointer; display: inline-flex; align-items: center; min-height: 24px; }
.av-author:hover { text-decoration: underline; }
.av-author:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-radius: 3px; }
</style>
