<script setup>
import { ref, onMounted, computed, onUnmounted } from 'vue';
import { get, post } from '../api.js';
import { time, date, dateTime, reltime, statusLabels, trustColor, platformIcon, platformLabel } from '../utils.js';
import { statusColor } from '../composables/useFriendGroups.js';
import { openUser, openWorld } from '../store.js';
import { toast } from '../toast.js';
import { cleanList } from '../utils/listShapes.js';
import { createSeqGuard } from '../utils/seq-guard.js';
import UiPageHeader from '../components/ui/UiPageHeader.vue';
import UiButton from '../components/ui/UiButton.vue';
import UiSegmented from '../components/ui/UiSegmented.vue';
import UiChipGroup from '../components/ui/UiChipGroup.vue';
import UiSearchInput from '../components/ui/UiSearchInput.vue';
import UiAvatar from '../components/ui/UiAvatar.vue';
import UiBadge from '../components/ui/UiBadge.vue';
import UiStatePanel from '../components/ui/UiStatePanel.vue';

// 非好友追踪：历史非好友 + 手动添加追踪的用户。
// 服务端定时拉取资料并记录 bio / status / avatar 变化（events 表 friend-update + source=poll）。
// 本视图：卡片网格 + 展开变化时间线（前后值对比）+ 添加追踪面板。
// 加载失败只落持久错误态（loadErr），不覆盖旧数据，也不把失败说成「没有追踪任何人」。

const items = ref(null);
const q = ref('');
const sortBy = ref('recent');
const loading = ref(false);
const loadErr = ref('');
const expanded = ref('');
const changesMap = ref({});
const loadingChanges = ref('');
const refreshing = ref(false);

const SORT_OPTIONS = [
  { value: 'recent', label: '最近变化', icon: 'pi-clock' },
  { value: 'name', label: '名称', icon: 'pi-sort-alpha-down' },
];

// ---- 添加追踪 ----
const addOpen = ref(false);
const addQuery = ref('');
const addResults = ref(null);
const addBusy = ref(false);
const addErr = ref('');
const addGuard = createSeqGuard();
let addTimer = null;
let refreshTimer = null;

async function searchUsers() {
  const query = addQuery.value.trim();
  const rec = addGuard.begin(query);
  if (!query) {
    addResults.value = null;
    addErr.value = '';
    addBusy.value = false;
    return;
  }
  addBusy.value = true;
  try {
    const r = await get('/api/dashboard/search?type=users&q=' + encodeURIComponent(query) + '&limit=8');
    if (!addGuard.isCurrent(rec)) return;
    addErr.value = '';
    addResults.value = cleanList((r && r.results) || []);
  } catch (e) {
    if (addGuard.isCurrent(rec)) {
      addErr.value = String((e && e.message) || e);
      toast('搜索失败：' + addErr.value, 'error');
    }
  } finally {
    if (addGuard.isCurrent(rec)) addBusy.value = false;
  }
}
function onAddInput() {
  clearTimeout(addTimer);
  addTimer = setTimeout(searchUsers, 500);
}
function clearAddQuery() {
  addQuery.value = '';
  addResults.value = null;
  addErr.value = '';
  addGuard.begin('');
  addBusy.value = false;
}
function isTracked(userId) {
  return (items.value || []).some((x) => x.userId === userId);
}
async function addTracked(user) {
  // 搜索接口统一返回 id 字段，兼容旧 userId 字段
  const uid = user.id || user.userId;
  if (addBusy.value || !uid) return;
  addBusy.value = true;
  try {
    const r = await post('/api/dashboard/tracked', { userId: uid, displayName: user.name });
    if (r && r.error) throw new Error(r.error);
    toast(r.added ? `已添加追踪「${user.name}」，正在拉取资料…` : `「${user.name}」已在追踪列表中`, r.added ? 'success' : 'info');
    addOpen.value = false;
    clearAddQuery();
    await load();
  } catch (e) {
    toast('添加失败：' + ((e && e.message) || e), 'error');
  } finally {
    addBusy.value = false;
  }
}

// 直接粘贴 userId 添加（搜索结果里找不到时使用）
const directId = ref('');
const directBusy = ref(false);
const directErr = ref('');
async function addDirectId() {
  const id = directId.value.trim();
  directErr.value = '';
  if (!id) { directErr.value = '请粘贴用户 ID'; toast('请粘贴用户 ID', 'warn'); return; }
  if (!id.startsWith('usr_')) { directErr.value = '用户 ID 必须以 usr_ 开头'; toast('请输入 usr_ 开头的用户 ID', 'warn'); return; }
  if (directBusy.value) return;
  directBusy.value = true;
  try {
    const r = await post('/api/dashboard/tracked', { userId: id });
    if (r && r.error) throw new Error(r.error);
    toast(r.added ? '已添加追踪（正在拉取资料…）' : '该用户已在追踪列表中', r.added ? 'success' : 'info');
    directId.value = '';
    addOpen.value = false;
    await load();
  } catch (e) {
    directErr.value = String((e && e.message) || e);
    toast('添加失败：' + directErr.value, 'error');
  } finally {
    directBusy.value = false;
  }
}

onUnmounted(() => { clearTimeout(addTimer); clearTimeout(refreshTimer); });

// ---- 巡检 / 加载 ----
async function refreshNow() {
  if (refreshing.value) return;
  refreshing.value = true;
  try {
    const r = await post('/api/dashboard/tracked/refresh');
    if (r && r.ok) {
      toast('已触发资料巡检（限流队列中，稍后自动更新列表）', 'info');
      refreshTimer = setTimeout(async () => { await load(); refreshing.value = false; }, 6000);
    } else {
      toast((r && r.error) || '巡检触发失败', 'error');
      refreshing.value = false;
    }
  } catch (e) {
    toast('巡检触发失败：' + ((e && e.message) || e), 'error');
    refreshing.value = false;
  }
}

async function load() {
  if (loading.value) return;
  loading.value = true;
  try {
    const r = await get('/api/dashboard/tracked?limit=500');
    items.value = cleanList((r && r.tracked) || []);
    loadErr.value = '';
  } catch (e) {
    loadErr.value = String((e && e.message) || e);
    toast('加载非好友追踪失败：' + loadErr.value, 'error');
  } finally {
    loading.value = false;
  }
}

// 真实在线判定：只看 location（status 是用户偏好，离线保留）。
// offline=真离线、offline:offline=网页在线不在世界、traveling=转场，均不算在游戏中。
const isOnline = (loc) => {
  const v = String(loc || '').trim().toLowerCase();
  return v !== '' && !['offline', 'offline:offline', 'traveling'].includes(v);
};

// 最近一次真实资料变更时间（非检测时间）：展开时取已加载时间线最新一条，
// 折叠时用后端 lastChangeAt（events 表 friend-update/source=poll 的 MAX）。
const lastChangeAt = (x) => {
  const cs = changesMap.value[x.userId];
  if (cs && cs.length && cs[0].createdAt) return cs[0].createdAt;
  return x.lastChangeAt || '';
};

const nameOf = (x) => x.displayName || x.userId || '';

function sortTracked(list, mode) {
  const arr = [...list];
  if (mode === 'name') {
    return arr.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'zh-CN'));
  }
  const rank = (x) => (isOnline(x.location) ? 0 : 100) + (lastChangeAt(x) ? 0 : 10);
  return arr.sort((a, b) =>
    rank(a) - rank(b)
    || String(lastChangeAt(b)).localeCompare(String(lastChangeAt(a)))
    || String(b.lastRefreshAt || '').localeCompare(String(a.lastRefreshAt || '')));
}

const filtered = computed(() => {
  const query = q.value.trim().toLowerCase();
  const list = items.value || [];
  const matched = query
    ? list.filter((x) => (x.displayName || '').toLowerCase().includes(query) || (x.userId || '').toLowerCase().includes(query))
    : list;
  return sortTracked(matched, sortBy.value);
});

const countBadge = computed(() => (items.value && !loadErr.value ? `${items.value.length} 人` : ''));

const memoOf = (x) => String((x && x.memo) || '').trim();

// ---- 变化时间线 ----
const changeFilter = ref('all');
const CHANGE_TYPES = [
  { value: 'all', label: '全部' },
  { value: 'avatar', label: '头像' },
  { value: 'bio', label: '简介' },
  { value: 'status', label: '状态' },
  { value: 'location', label: '位置' },
];
const filteredChanges = (userId) => {
  const cs = changesMap.value[userId] || [];
  if (changeFilter.value === 'all') return cs;
  return cs.filter((c) => c.type === changeFilter.value);
};

function fmtRefresh(s) {
  if (!s) return '从未检测';
  return reltime(s) || (time(s) + ' ' + date(s));
}

const CHANGE_LABEL = { bio: '简介变更', status: '状态变更', avatar: '头像更新', user_icon: '头像图标更新', pronouns: '代词更新', trust_level: '等级变更', displayName: '改名', location: '位置/上下线' };
const locLabel = (l) => {
  const v = String(l || '');
  if (!v || v === 'offline') return '离线';
  if (v === 'offline:offline') return '网页在线';
  if (v === 'traveling') return '传送中';
  return v;
};
const statusText = (s) => statusLabels[s] || s || '—';

function toggle(userId) {
  if (expanded.value === userId) {
    expanded.value = '';
    return;
  }
  expanded.value = userId;
  if (!changesMap.value[userId]) loadChanges(userId);
}

// 按 userId 记录在飞状态（互不阻塞）；失败只提示，不写空数组（失败不等于没有变化记录）。
const inflight = ref(new Set());
async function loadChanges(userId) {
  if (inflight.value.has(userId)) return;
  inflight.value = new Set([...inflight.value, userId]);
  loadingChanges.value = userId;
  try {
    const r = await get(`/api/dashboard/tracked-changes?userId=${encodeURIComponent(userId)}&limit=30`);
    if (r && r.error) throw new Error(r.error);
    changesMap.value = { ...changesMap.value, [userId]: cleanList(r && r.changes) };
  } catch (e) {
    toast('加载变化历史失败：' + ((e && e.message) || e), 'error');
  } finally {
    const next = new Set(inflight.value);
    next.delete(userId);
    inflight.value = next;
    if (loadingChanges.value === userId) loadingChanges.value = '';
  }
}

onMounted(load);
</script>

<template>
  <div class="ui-page tk" data-view-ready="tracked">
    <UiPageHeader
      title="非好友追踪"
      icon="pi-eye"
      :badge="countBadge"
      :loading="loading"
      subtitle="定时巡检非好友公开资料，自动记录简介、状态与头像变更历史"
    >
      <template #actions>
        <UiButton
          :icon="addOpen ? 'pi-times' : 'pi-user-plus'"
          :active="addOpen"
          @click="addOpen = !addOpen"
        >{{ addOpen ? '收起' : '添加追踪' }}</UiButton>
        <UiButton
          icon="pi-sync"
          :loading="refreshing"
          title="手动触发全部追踪用户资料巡检（限流队列执行）"
          @click="refreshNow"
        >立即巡检</UiButton>
        <UiButton icon="pi-refresh" :loading="loading" title="刷新列表" @click="load">刷新</UiButton>
      </template>
      <template #toolbar>
        <div class="ui-toolbar-row">
          <UiSearchInput v-model="q" class="tk-search" placeholder="搜索昵称 / ID…" aria-label="搜索追踪用户" />
          <UiSegmented v-model="sortBy" :options="SORT_OPTIONS" aria-label="排序方式" />
        </div>
      </template>
    </UiPageHeader>

    <!-- 添加追踪面板 -->
    <section v-if="addOpen" class="ui-card tk-add" aria-label="添加追踪">
      <div class="ui-section">
        <div class="ui-section-head">
          <strong>搜索 VRChat 用户并加入追踪</strong>
          <span class="tk-hint">加入后立即拉取一次资料快照</span>
        </div>
        <UiSearchInput
          v-model="addQuery"
          :loading="addBusy"
          placeholder="搜索用户名 / ID，选择要追踪的用户…"
          aria-label="搜索要追踪的用户"
          @update:model-value="onAddInput"
          @submit="searchUsers"
          @clear="clearAddQuery"
        />
        <UiStatePanel
          v-if="addErr"
          state="error"
          compact
          title="用户搜索失败"
          :description="addErr"
          @retry="searchUsers"
        />
        <p v-if="addResults === null && !addErr" class="tk-hint">输入至少一个字符搜索 VRChat 用户；点击「追踪」即加入。</p>
        <p v-else-if="addResults && !addResults.length && !addErr" class="tk-hint">无匹配用户，试试其他关键词。</p>
        <ul v-if="addResults && addResults.length" class="tk-results">
          <li v-for="u in addResults" :key="u.id" class="tk-result">
            <UiAvatar :src="u.image || ''" :name="u.name" size="md" />
            <div class="tk-result__info">
              <strong class="tk-result__name" :title="u.name">{{ u.name }}</strong>
              <span class="tk-result__sub t-mono">{{ u.id }}{{ u.sub ? ' · ' + u.sub : '' }}</span>
            </div>
            <UiButton v-if="isTracked(u.id)" disabled>已追踪</UiButton>
            <UiButton v-else variant="primary" icon="pi-plus" @click="addTracked(u)">追踪</UiButton>
          </li>
        </ul>
        <div class="tk-direct">
          <span class="tk-hint">或直接粘贴 ID</span>
          <input
            v-model="directId"
            class="tk-input t-mono"
            type="text"
            placeholder="usr_xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
            aria-label="直接粘贴用户 ID"
            :aria-invalid="directErr ? 'true' : undefined"
            :aria-describedby="directErr ? 'tk-direct-err' : undefined"
            @input="directErr = ''"
            @keydown.enter="addDirectId"
          />
          <UiButton variant="primary" :loading="directBusy" @click="addDirectId">添加</UiButton>
          <span v-if="directErr" id="tk-direct-err" class="tk-direct__err" role="alert">{{ directErr }}</span>
        </div>
      </div>
    </section>

    <!-- 加载失败：持久错误态，保留旧数据；失败不等于「没有追踪任何人」 -->
    <UiStatePanel
      v-if="loadErr"
      state="error"
      title="加载追踪列表失败"
      :description="loadErr + '（这不代表没有追踪用户，是请求本身失败了）'"
      @retry="load"
    />
    <UiStatePanel v-else-if="items === null" state="loading" title="正在加载追踪列表..." />
    <UiStatePanel
      v-else-if="!filtered.length"
      state="empty"
      icon="pi-user-plus"
      :title="q ? '无匹配的追踪用户' : '暂无追踪用户'"
      :description="q ? '换个关键词试试。' : '好友动态中出现过的非好友会自动加入，也可点「添加追踪」手动指定。'"
    >
      <template #actions>
        <UiButton v-if="q" icon="pi-times" @click="q = ''">清除搜索</UiButton>
        <UiButton v-else variant="primary" icon="pi-user-plus" @click="addOpen = true">添加追踪</UiButton>
      </template>
    </UiStatePanel>

    <div v-if="filtered.length" class="ui-grid-cards tk-grid">
      <article
        v-for="x in filtered"
        :key="x.userId"
        class="ui-card tk-card"
        :class="{ 'is-expanded': expanded === x.userId }"
      >
        <div class="tk-card__main">
          <UiAvatar
            :src="x.userIcon || x.avatarUrl || ''"
            :name="nameOf(x)"
            size="lg"
            :status="isOnline(x.location) ? x.status : ''"
            :online="isOnline(x.location)"
          />
          <div class="tk-card__body">
            <div class="tk-card__top">
              <strong
                class="clickable-name tk-name"
                :style="{ color: trustColor(x.trustLevel) || undefined }"
                :title="nameOf(x) + (x.trustLevel ? '（信任等级：' + x.trustLevel + '）' : '')"
                v-clickable="() => openUser(x.userId)"
              >{{ nameOf(x) }}</strong>
              <UiButton
                class="tk-expand"
                size="xs"
                :icon="expanded === x.userId ? 'pi-chevron-up' : 'pi-chevron-down'"
                :title="expanded === x.userId ? '收起变化历史' : '展开变化历史'"
                :aria-label="expanded === x.userId ? '收起变化历史' : '展开变化历史'"
                @click="toggle(x.userId)"
              />
            </div>
            <div class="tk-status">
              <i
                v-if="platformIcon(x.platform)"
                class="pi tk-plat"
                :class="platformIcon(x.platform)"
                :title="platformLabel(x.platform)"
                aria-hidden="true"
              ></i>
              <span class="tk-status__text" :title="x.statusDescription || statusText(x.status)">{{ x.statusDescription || statusText(x.status) }}</span>
            </div>
            <div v-if="memoOf(x)" class="tk-memo" :title="memoOf(x)">{{ memoOf(x) }}</div>
          </div>
        </div>
        <dl class="tk-times">
          <div class="tk-times__row" :title="lastChangeAt(x) ? dateTime(lastChangeAt(x)) : '暂无变化记录'">
            <dt>变化</dt>
            <dd class="t-num">{{ lastChangeAt(x) ? reltime(lastChangeAt(x)) : '暂无记录' }}</dd>
          </div>
          <div class="tk-times__row" :title="x.lastRefreshAt ? dateTime(x.lastRefreshAt) : '从未检测'">
            <dt>检测</dt>
            <dd class="t-num">{{ fmtRefresh(x.lastRefreshAt) }}</dd>
          </div>
        </dl>

        <!-- 展开：变化时间线 -->
        <div v-if="expanded === x.userId" class="tk-detail">
          <UiStatePanel v-if="loadingChanges === x.userId" state="loading" compact title="正在加载变化历史..." />
          <p v-else-if="!changesMap[x.userId]" class="tk-hint">变化历史尚未加载，请再次展开重试。</p>
          <p v-else-if="!changesMap[x.userId].length" class="tk-hint">暂无资料变化记录（简介/状态稳定，或尚未开始定时快照）</p>
          <template v-else>
            <UiChipGroup v-model="changeFilter" :options="CHANGE_TYPES" aria-label="变化类型筛选" />
            <p v-if="!filteredChanges(x.userId).length" class="tk-hint">该类型暂无变化记录，有差异才会记录。</p>
            <ol v-else class="tk-timeline">
              <li v-for="c in filteredChanges(x.userId)" :key="c.eventId" class="tk-change">
                <div class="tk-change__rail">
                  <span class="tk-change__time t-mono t-num" :title="dateTime(c.createdAt)">{{ time(c.createdAt) }}</span>
                  <span class="tk-change__date t-num">{{ date(c.createdAt) }}</span>
                </div>
                <div class="tk-change__card">
                  <UiBadge tone="info">{{ CHANGE_LABEL[c.type] || c.type || '资料变化' }}</UiBadge>
                  <div class="tk-diff">
                    <template v-if="c.type === 'avatar'">
                      <div class="tk-diff__avatars">
                        <figure class="tk-diff__av">
                          <UiAvatar :src="c.previousAvatarImageUrl || ''" name="旧" shape="rounded" size="md" />
                          <figcaption>旧</figcaption>
                        </figure>
                        <i class="pi pi-arrow-right tk-diff__arrow" aria-hidden="true"></i>
                        <figure class="tk-diff__av">
                          <UiAvatar :src="c.avatarImageUrl || ''" name="新" shape="rounded" size="md" />
                          <figcaption>新</figcaption>
                        </figure>
                      </div>
                    </template>
                    <template v-else-if="c.type === 'bio'">
                      <p v-if="c.previousBio" class="tk-diff__old" :title="c.previousBio">{{ c.previousBio }}</p>
                      <i v-if="c.previousBio" class="pi pi-arrow-down tk-diff__arrow" aria-hidden="true"></i>
                      <p class="tk-diff__new" :title="c.bio">{{ c.bio || '（已清空）' }}</p>
                    </template>
                    <template v-else-if="c.type === 'status'">
                      <div class="tk-diff__row">
                        <template v-if="c.previousStatus && c.previousStatus !== c.status">
                          <span
                            class="tk-lamp"
                            :style="{ background: statusColor(c.previousStatus) }"
                            :title="'旧：' + statusText(c.previousStatus) + (c.previousStatusDescription ? ' · ' + c.previousStatusDescription : '')"
                          ></span>
                          <i class="pi pi-arrow-right tk-diff__arrow" aria-hidden="true"></i>
                        </template>
                        <span class="tk-lamp" :style="{ background: statusColor(c.status) }" :title="'新：' + statusText(c.status)"></span>
                        <span v-if="c.statusDescription" class="tk-diff__new" :title="c.statusDescription">{{ c.statusDescription }}</span>
                        <span v-else-if="c.status" class="tk-diff__dim">{{ statusText(c.status) }}</span>
                      </div>
                    </template>
                    <template v-else-if="c.type === 'location'">
                      <div class="tk-diff__row">
                        <span class="tk-diff__old">{{ locLabel(c.previousLocation) }}</span>
                        <i class="pi pi-arrow-right tk-diff__arrow" aria-hidden="true"></i>
                        <span class="tk-diff__new">{{ locLabel(c.location) }}</span>
                        <span
                          v-if="c.worldName"
                          class="world-link"
                          :title="'查看世界：' + c.worldName"
                          v-clickable="() => c.worldId && openWorld(c.worldId)"
                        >{{ c.worldName }}</span>
                      </div>
                    </template>
                    <span v-else class="tk-diff__new">{{ JSON.stringify(c).slice(0, 120) }}</span>
                  </div>
                </div>
              </li>
            </ol>
          </template>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.tk-search { flex: 1 1 220px; max-width: 320px; }
.tk-hint { margin: 0; font-size: 12px; color: var(--text-dim); }

/* 添加追踪面板 */
.tk-results { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; max-height: 280px; overflow-y: auto; }
.tk-result { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: var(--r-md); }
.tk-result:hover { background: var(--surface-2); }
.tk-result__info { min-width: 0; flex: 1; display: flex; flex-direction: column; }
.tk-result__name { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tk-result__sub { font-size: 11px; color: var(--text-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tk-direct { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding-top: 10px; border-top: 1px dashed var(--border); }
.tk-input {
  flex: 1 1 260px;
  min-width: 0;
  height: 30px;
  padding: 0 10px;
  font-size: 12px;
  color: var(--text);
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--r-md);
}
.tk-input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.tk-direct__err { font-size: 11px; color: var(--danger); }

/* 追踪卡片：最小 290px，元数据不裁切 */
.tk-grid { grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); align-items: start; }
.tk-card { display: flex; flex-direction: column; gap: 10px; }
.tk-card.is-expanded { grid-column: 1 / -1; }
.tk-card__main { display: flex; align-items: flex-start; gap: 12px; min-width: 0; }
.tk-card__body { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; }
.tk-card__top { display: flex; align-items: center; gap: 6px; min-width: 0; }
.tk-name { flex: 1; min-width: 0; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tk-expand { flex: none; }
.tk-status { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 12px; color: var(--text-2); }
.tk-plat { flex: none; font-size: 11px; color: var(--text-dim); cursor: help; }
.tk-status__text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tk-memo { font-size: 11px; color: var(--accent); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.tk-times { margin: 0; padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; background: var(--surface-2); border-radius: var(--r-md); }
.tk-times__row { display: flex; align-items: baseline; gap: 10px; font-size: 12px; }
.tk-times__row dt { flex: none; width: 28px; color: var(--text-dim); }
.tk-times__row dd { margin: 0; min-width: 0; color: var(--text); overflow-wrap: anywhere; }

/* 变化时间线 */
.tk-detail { display: flex; flex-direction: column; gap: 10px; padding-top: 10px; border-top: 1px solid var(--border-soft); }
.tk-timeline { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; max-height: 380px; overflow-y: auto; }
.tk-change { display: flex; gap: 12px; position: relative; }
.tk-change__rail { flex: none; width: 64px; display: flex; flex-direction: column; align-items: flex-end; padding-top: 2px; }
.tk-change__time { font-size: 12px; font-weight: 600; color: var(--text); }
.tk-change__date { font-size: 11px; color: var(--text-dim); }
.tk-change__card { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 6px; padding: 8px 10px; background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: var(--r-md); }
.tk-diff { display: flex; flex-direction: column; gap: 4px; min-width: 0; color: var(--text); font-size: 12.5px; }
.tk-diff__row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }
.tk-diff__old { margin: 0; color: var(--text-dim); text-decoration: line-through; overflow-wrap: anywhere; white-space: pre-wrap; }
.tk-diff__new { margin: 0; color: var(--text); overflow-wrap: anywhere; white-space: pre-wrap; }
.tk-diff__dim { color: var(--text-dim); }
.tk-diff__arrow { color: var(--text-dim); font-size: 11px; flex: none; }
.tk-diff__avatars { display: flex; align-items: center; gap: 10px; }
.tk-diff__av { margin: 0; display: flex; flex-direction: column; align-items: center; gap: 2px; }
.tk-diff__av figcaption { font-size: 10px; color: var(--text-dim); }
.tk-lamp { width: 12px; height: 12px; border-radius: 50%; flex: none; display: inline-block; border: 1.5px solid var(--shadow-soft); }

@media (max-width: 899px) {
  .tk-search { max-width: none; flex-basis: 100%; }
  .tk-change__rail { width: 52px; }
}
</style>
