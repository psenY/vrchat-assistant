<script setup>
// FeedView: real-time friend activity stream.
// Agent note: ground-up rewrite on top of the shared Ui* primitives. All store bindings, API routes
// (events via store.resetFeed / loadMoreFeed, /api/dashboard/tracked), privacy rules for private rooms and
// the day-separator logic are preserved from the previous implementation.
import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
import {
  store, setView, openUser, openWorld, openInstance, openPreview, loadMoreFeed, copyText, openGroup,
  resetFeed, load, loadTracked,
} from '../store.js';
import {
  time, date, locLabel, specialLocationLabel, prevLocationLabel, parseLoc, isPrivateInstance,
  statusLabels, trustColor, instanceLabel,
} from '../utils.js';
import { post } from '../api.js';
import { toast } from '../toast.js';
import { statusColor } from '../composables/useFriendGroups.js';
import {
  typeOf, isNotiUpdate, TYPE_LABELS, TYPE_ICONS, TYPE_SEVERITIES,
} from '../constants/event-types.js';
import { daySepLabel } from '../utils/feed-day-label.js';
import UiPageHeader from '../components/ui/UiPageHeader.vue';
import UiButton from '../components/ui/UiButton.vue';
import UiChipGroup from '../components/ui/UiChipGroup.vue';
import UiSearchInput from '../components/ui/UiSearchInput.vue';
import UiAvatar from '../components/ui/UiAvatar.vue';
import UiBadge from '../components/ui/UiBadge.vue';
import UiStatePanel from '../components/ui/UiStatePanel.vue';

const datePop = ref(null);
const loadErr = ref('');

/* Row expansion: click a row to expand or collapse its details (desktop only). */
const expanded = ref(null);
function rowId(x) { return x.eventId || (x.type + '|' + x.userId + '|' + x.createdAt); }
function toggleRow(x) {
  // Mobile renders rows as cards; expansion is disabled there to avoid accidental taps.
  if (store.isMobile) return;
  const id = rowId(x);
  expanded.value = expanded.value === id ? null : id;
}
function sourceLabel(s) {
  if (s === 'websocket') return 'WebSocket';
  if (s === 'poll') return '轮询';
  if (s === 'api') return 'API';
  return s || '—';
}
function hideImg(e) {
  if (e && e.target) e.target.style.display = 'none';
}

// Origin of the move: only the immediately previous location counts (rule lives in utils.prevLocationLabel).
function prevLabelOf(e) { return prevLocationLabel(e.previousLocation, e.previousWorldName); }
function curIsWorld(e) { return String(e.worldId || '').startsWith('wrld_'); }
// Both ends of a location row share the same private-instance rule (utils.isPrivateInstance).
function destPrivate(e) { return isPrivateInstance(e.location); }
function prevPrivate(e) { return isPrivateInstance(e.previousLocation); }
// Origin instance chip: type + region + room number. Deliberately yields nothing for malformed strings that
// only carry a region (a country-only chip carries no information); differs from locLabelFull on purpose.
function prevInstLabel(e) {
  const p = parseLoc(e.previousLocation || '');
  if (!p || !p.type) return '';
  return [instanceLabel(p.type), p.region ? p.region.toUpperCase() : '', p.instanceId || ''].filter(Boolean).join(' · ');
}
function destInstLabel(e) {
  if (!(e.instanceType || e.region || e.instanceId)) return '';
  return instanceLabel(e.instanceType) + (e.region ? ' · ' + e.region.toUpperCase() : '') + (e.instanceId ? ' · ' + e.instanceId : '');
}

/* Event type filter options (aligned with VRCX feed filters). Labels mirror TYPE_LABELS. */
const filterOptions = [
  { value: 'all', label: '所有' },
  { value: 'location', label: '位置变动' },
  { value: 'online', label: '上线' },
  { value: 'offline', label: '下线' },
  { value: 'status', label: '状态变动' },
  { value: 'avatar', label: '模型变动' },
  { value: 'bio', label: '简介变更' },
  { value: 'trustLevel', label: '等级变动' },
  { value: 'boop', label: '戳一戳' },
  { value: 'twitchDrop', label: 'Twitch 掉宝' },
  { value: 'hypeTrain', label: 'HypeTrain 奖励' },
  { value: 'instanceAnnouncement', label: '实例公告' },
];
const typeChipOptions = filterOptions.map((o) => ({
  value: o.value,
  label: o.value === 'all' ? o.label : (TYPE_LABELS[o.value] || o.label),
  icon: o.value === 'all' ? 'pi-list' : (TYPE_ICONS[o.value] || ''),
}));
function setTypeFilter(v) { store.feedFilter = Array.isArray(v) ? v : []; }

const TONE_OF = { success: 'success', info: 'info', warn: 'warn', danger: 'danger', secondary: 'neutral' };
function toneOf(x) { return TONE_OF[TYPE_SEVERITIES[typeOf(x)]] || 'neutral'; }

/* Date range filter (VRCX-style: pick first and last day only). */
const dateRange = ref(null); // Calendar selectionMode="range" -> [Date, Date]
const evMinDate = computed(() => (store.eventsRange && store.eventsRange.min) ? new Date(store.eventsRange.min) : null);
const dateLabel = computed(() => {
  if (!store.feedDateFrom && !store.feedDateTo) return '全部时间';
  const fmt = (iso) => (iso ? iso.slice(5, 10).replace('-', '/') : '');
  if (store.feedDateFrom && store.feedDateTo) return `${fmt(store.feedDateFrom)} - ${fmt(store.feedDateTo)}`;
  return store.feedDateFrom ? `${fmt(store.feedDateFrom)} 起` : `至 ${fmt(store.feedDateTo)}`;
});
const hasDateFilter = computed(() => !!(store.feedDateFrom || store.feedDateTo));
// Any filter active (type / date / favorites / watch / me / world / user / tracked).
const hasAnyFilter = computed(() => store.feedFilter.length > 0 || hasDateFilter.value || store.feedOnlyFav || store.feedOnlyWatch || store.feedOnlyMe || !!store.feedOnlyWorld || !!store.feedOnlyUser || store.feedOnlyTracked);
function clearAllFilters() {
  store.feedFilter = [];
  store.feedDateFrom = '';
  store.feedDateTo = '';
  store.feedOnlyFav = false;
  store.feedOnlyWatch = false;
  store.feedOnlyMe = false;
  store.feedOnlyWorld = '';
  store.feedOnlyUser = '';
  store.feedOnlyTracked = false;
  dateRange.value = [];
  setView(store.view); // sync the URL hash so a reload does not restore old filters
  // Filter changes trigger resetFeed through the watcher below (no double load).
}
const canApplyRange = computed(() => Array.isArray(dateRange.value) && dateRange.value.length === 2 && !!dateRange.value[0] && !!dateRange.value[1]);

function loadFeedRange() {
  const r = dateRange.value;
  if (r && r[0]) {
    const d0 = new Date(r[0]);
    store.feedDateFrom = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate()).toISOString();
  } else {
    store.feedDateFrom = '';
  }
  if (r && r[1]) {
    const d1 = new Date(r[1]);
    // Up to 23:59:59.999 of the selected end date.
    store.feedDateTo = new Date(d1.getFullYear(), d1.getMonth(), d1.getDate(), 23, 59, 59, 999).toISOString();
  } else {
    store.feedDateTo = '';
  }
  if (datePop.value) datePop.value.hide();
  // The watcher on feedDateFrom/feedDateTo performs the reload.
}
function clearFeedRange() {
  dateRange.value = null;
  store.feedDateFrom = '';
  store.feedDateTo = '';
  if (datePop.value) datePop.value.hide();
}
function applyPreset(days) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  dateRange.value = [start, now];
  loadFeedRange();
}
function toggleDatePop(e) {
  if (datePop.value) datePop.value.toggle(e);
}

function statusText(s) {
  return statusLabels[s] || s || '';
}

/* Scope toggles */
function toggleFav() { store.feedOnlyFav = !store.feedOnlyFav; }
function toggleWatchFilter() { store.feedOnlyWatch = !store.feedOnlyWatch; }
function toggleMeFilter() { store.feedOnlyMe = !store.feedOnlyMe; }
function toggleTrackedFilter() {
  store.feedOnlyTracked = !store.feedOnlyTracked;
  // Turning the scope on refreshes the tracked-id set from /api/dashboard/tracked.
  if (store.feedOnlyTracked) loadTracked();
}

// Quick "track" action for non-friends that are not tracked yet (reuses /api/dashboard/tracked).
const trackingId = ref('');
function canTrack(x) {
  if (!x.userId) return false;
  if ((store.friends || []).some((f) => f.userId === x.userId)) return false; // friends need no tracking
  return !store.trackedIds.has(x.userId);
}
async function trackUser(x) {
  if (!x.userId || trackingId.value) return;
  trackingId.value = x.userId;
  try {
    const r = await post('/api/dashboard/tracked', { userId: x.userId, displayName: x.displayName || x.senderUsername || '' });
    if (r && r.error) throw new Error(r.error);
    store.trackedIds = new Set([...store.trackedIds, x.userId]);
    toast('已添加追踪「' + (x.displayName || x.userId) + '」，正在拉取资料…', 'success');
  } catch (e) {
    toast('追踪失败：' + (e.message || e), 'error');
  } finally {
    trackingId.value = '';
  }
}

function filterByUser(x) {
  if (!x.userId) return;
  store.feedOnlyUser = x.userId;
  store.feedOnlyMe = false;
  expanded.value = null;
}
function filterByWorld(x) {
  store.feedOnlyWorld = x.worldId || x.previousWorldId || '';
}
function worldNameOf() {
  const wid = store.feedOnlyWorld;
  if (!wid) return '';
  const hit = rows.value.find((x) => x.worldId === wid || x.previousWorldId === wid);
  return (hit && (hit.worldName || hit.previousWorldName)) || '';
}
function clearWorldFilter() { store.feedOnlyWorld = ''; }
function clearUserFilter() { store.feedOnlyUser = ''; }

function isFav(x) {
  return store.favFriendIds && store.favFriendIds.has(x.userId);
}
function nameFor(x) {
  return store.nicknameMap[x.userId] || x.displayName || '?';
}

/* Notification events: the player column shows the sender or the group. */
function isNoti(x) {
  return x.type === 'notification' || x.type === 'notification-v2'
    || x.type === 'notification-v2-update' || x.type === 'notification-update';
}
function playerNameOf(x) {
  if (!isNoti(x)) return nameFor(x);
  if (x.senderUsername) return x.senderUsername;
  if (typeOf(x) === 'group') return x.notiGroupName || x.notiTitle || '群组通知';
  if (typeOf(x) === 'notificationUpdate') return '系统';
  return x.notiGroupName || '通知';
}
function playerAvatarOf(x) {
  if (!isNoti(x)) return x.userIcon || x.avatarUrl || '';
  if (typeOf(x) === 'group') return x.notiImageUrl || '';
  if (x.senderUserId) {
    const f = store.friends.find((fr) => fr.userId === x.senderUserId);
    if (f) return f.userIcon || f.avatarUrl || '';
  }
  return x.userIcon || x.avatarUrl || '';
}
function playerOpen(x) {
  if (isNoti(x)) {
    if (typeOf(x) === 'group' && x.notiGroupId) return openGroup(x.notiGroupId);
    if (x.senderUserId) return openUser({ userId: x.senderUserId, displayName: x.senderName || x.displayName || x.senderUserId, avatarUrl: x.avatarUrl || '' });
  }
  // Open with event info so non-friends still show a name/avatar instead of a bare userId.
  return openUser({ userId: x.userId, displayName: x.displayName || x.userId, avatarUrl: x.avatarUrl || '' });
}

const rows = computed(() => {
  let list = Array.isArray(store.feedEvents) ? store.feedEvents : [];
  if (store.feedFilter.length) {
    list = list.filter((x) => store.feedFilter.some((t) => t === typeOf(x)));
  }
  if (store.feedDateFrom || store.feedDateTo) {
    const fromT = store.feedDateFrom ? new Date(store.feedDateFrom).getTime() : 0;
    const toT = store.feedDateTo ? new Date(store.feedDateTo).getTime() : Infinity;
    list = list.filter((x) => {
      const t = new Date(x.createdAt).getTime();
      return t >= fromT && t <= toT;
    });
  }
  if (store.feedOnlyFav) list = list.filter((x) => isFav(x));
  if (store.feedOnlyWatch) list = list.filter((x) => store.watchlistIds.has(x.userId));
  if (store.feedOnlyMe) list = list.filter((x) => store.me && x.userId === store.me.userId);
  if (store.feedOnlyUser) list = list.filter((x) => x.userId === store.feedOnlyUser);
  if (store.feedOnlyTracked) list = list.filter((x) => store.trackedIds.has(x.userId));
  if (store.feedOnlyWorld) list = list.filter((x) => x.worldId === store.feedOnlyWorld || x.previousWorldId === store.feedOnlyWorld);
  const q = store.feedSearch.trim().toLowerCase();
  if (q) {
    list = list.filter((x) =>
      (x.displayName || '').toLowerCase().includes(q)
      || (x.senderUsername || '').toLowerCase().includes(q)
      || (x.worldName || '').toLowerCase().includes(q)
      || (x.summary || '').toLowerCase().includes(q)
      || (x.statusDescription || '').toLowerCase().includes(q)
      || (x.avatarName || '').toLowerCase().includes(q)
      || (x.notiMessage || '').toLowerCase().includes(q)
      || (x.notiGroupName || '').toLowerCase().includes(q),
    );
  }
  return list;
});

const filteredCountLabel = computed(() => `${rows.value.length} / ${store.feedEvents.length} / ${store.feedTotal}`);

// Group by day (today / yesterday / MM-DD). Day clock is reactive so the label flips after midnight.
const feedRows = computed(() => {
  const out = [];
  let lastDay = '';
  const nowMs = store.dayClock;
  for (const x of rows.value) {
    const d = daySepLabel(x.createdAt, nowMs);
    if (d !== lastDay) { out.push({ __sep: d }); lastDay = d; }
    out.push(x);
  }
  return out;
});

/* Auto loading */
const FEED_TARGET = 50;
// DOM protection (no virtual scroll): lower hard cap on mobile. Only the automatic bottom fill stops at the cap;
// the manual "load more" button always works.
const isMobileDev = () => (typeof window !== 'undefined' && window.innerWidth < 900);
const feedHardCap = computed(() => (isMobileDev() ? 120 : 200));

// Human-readable list of active filters, used by the empty state.
const activeFilters = computed(() => {
  const out = [];
  if (store.feedFilter.length) {
    out.push(store.feedFilter.map((t) => TYPE_LABELS[t] || t).join('/'));
  }
  if (store.feedSearch.trim()) out.push('搜索「' + store.feedSearch.trim() + '」');
  if (store.feedDateFrom || store.feedDateTo) {
    const f = store.feedDateFrom || '最早';
    const t = store.feedDateTo || '最新';
    out.push('日期 ' + f + ' ~ ' + t);
  }
  if (store.feedOnlyFav) out.push('仅星标');
  if (store.feedOnlyWorld) out.push('指定世界');
  return out;
});
function hasFilter() {
  return !!(store.feedFilter.length || store.feedSearch || store.feedDateFrom || store.feedDateTo || store.feedOnlyFav || store.feedOnlyWatch || store.feedOnlyMe || store.feedOnlyUser || store.feedOnlyTracked || store.feedOnlyWorld);
}
function fillFeed() {
  if (store.feedLoading || store.feedLoadingMore || !store.feedHasMore) return;
  if (hasFilter()) {
    // With filters: keep loading until FEED_TARGET matches (or the database ends / hard cap).
    if (rows.value.length >= FEED_TARGET) return;
    if (store.feedEvents.length >= feedHardCap.value) return;
    loadMoreFeed({ target: FEED_TARGET, countMatch: () => rows.value.length });
  } else {
    // Without filters: plain paging, one batch at a time, stopping automatically at the soft cap.
    if (store.feedEvents.length >= feedHardCap.value) return;
    loadMoreFeed();
  }
}
// Manual "load more": not limited by feedHardCap.
function loadFeedMore() {
  if (store.feedLoading || store.feedLoadingMore) return;
  loadMoreFeed();
}

async function refresh() {
  loadErr.value = '';
  try {
    if (hasFilter()) {
      await resetFeed();
      fillFeed();
    } else {
      await load(true);
    }
  } catch (e) {
    loadErr.value = String(e?.message || e);
  }
}
// Error shown only when there is nothing to display; existing rows are never dropped on failure.
const errText = computed(() => loadErr.value || (store.feedEvents.length ? '' : (store.loadError || '')));

// Top up when filtered matches are insufficient (without filters, scroll or the button load more).
watch(rows, () => { if (hasFilter()) fillFeed(); });
// Filter changes reset the list; search input is debounced 300 ms, other filters apply right away.
let filterTimer = null;
watch(() => [store.feedFilter, store.feedSearch, store.feedDateFrom, store.feedDateTo, store.feedOnlyFav, store.feedOnlyWatch, store.feedOnlyMe, store.feedOnlyUser, store.feedOnlyTracked, store.feedOnlyWorld], () => {
  clearTimeout(filterTimer);
  filterTimer = setTimeout(() => {
    if (store.feedLoading) return;
    setView(store.view); // keep URL hash in sync with the filters
    resetFeed().then(() => fillFeed());
  }, 300);
});
let observer = null;
let onScroll = null;
onMounted(() => {
  const el = document.getElementById('feed-sentinel');
  // Scrolling happens inside .main-viewport, not window.
  const rootEl = document.querySelector('.main-viewport');
  if (el && rootEl && 'IntersectionObserver' in window) {
    observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) fillFeed();
    }, { root: rootEl, rootMargin: '200px' });
    observer.observe(el);
  }
  // Scroll listener as a fallback; throttled by rAF plus a 200 ms window (at most 5 fills per screen).
  if (rootEl) {
    let scrollRaf = 0;
    let lastFill = 0;
    onScroll = () => {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        const now = Date.now();
        if (now - lastFill < 200) return;
        if (rootEl.scrollTop + rootEl.clientHeight >= rootEl.scrollHeight - 240) {
          lastFill = now;
          fillFeed();
        }
      });
    };
    rootEl.addEventListener('scroll', onScroll, { passive: true });
  }
});
onUnmounted(() => {
  if (filterTimer) clearTimeout(filterTimer);
  if (observer) observer.disconnect();
  const rootEl = document.querySelector('.main-viewport');
  if (rootEl && onScroll) rootEl.removeEventListener('scroll', onScroll);
});
</script>

<template>
  <div class="ui-page feed-view" data-view-ready="feed">
    <!-- Single calendar popover instance, anchored to the date button -->
    <Popover ref="datePop">
      <div class="date-cal">
        <div class="date-presets">
          <UiButton size="xs" icon="pi-calendar" @click="applyPreset(1)">今天</UiButton>
          <UiButton size="xs" icon="pi-calendar" @click="applyPreset(7)">近 7 天</UiButton>
        </div>
        <Calendar v-model="dateRange" selectionMode="range" :numberOfMonths="store.isMobile ? 1 : 2" :minDate="evMinDate" :maxDate="new Date()" inline />
        <div class="dc-actions">
          <UiButton v-if="hasDateFilter" size="xs" @click="clearFeedRange">清除</UiButton>
          <UiButton size="xs" variant="primary" :disabled="!canApplyRange" @click="loadFeedRange">应用</UiButton>
        </div>
      </div>
    </Popover>

    <UiPageHeader
      title="实时动态"
      icon="pi-bolt"
      :badge="filteredCountLabel"
      :loading="store.feedLoading"
      subtitle="好友上下线、房间切换、状态与模型变更实时流"
    >
      <template #actions>
        <UiButton
          :icon="hasDateFilter ? 'pi-calendar-times' : 'pi-calendar'"
          :active="hasDateFilter"
          :aria-label="'日期筛选：' + dateLabel"
          title="日期筛选"
          @click="toggleDatePop($event)"
        >{{ dateLabel }}</UiButton>
        <UiButton icon="pi-refresh" :loading="store.feedLoading" title="刷新动态" @click="refresh">刷新</UiButton>
      </template>
      <template #toolbar>
        <div class="ui-toolbar-row">
          <UiSearchInput v-model="store.feedSearch" placeholder="搜索玩家 / 世界 / 摘要…" aria-label="搜索动态" class="feed-search" />
          <div class="scope-group" role="group" aria-label="范围筛选">
            <UiButton :icon="store.feedOnlyFav ? 'pi-star-fill' : 'pi-star'" :active="store.feedOnlyFav" title="仅显示星标好友" @click="toggleFav">星标</UiButton>
            <UiButton :icon="store.feedOnlyWatch ? 'pi-eye' : 'pi-eye-slash'" :active="store.feedOnlyWatch" title="仅显示关注名单" @click="toggleWatchFilter">关注</UiButton>
            <UiButton :icon="store.feedOnlyMe ? 'pi-verified' : 'pi-user'" :active="store.feedOnlyMe" title="仅显示我的事件" @click="toggleMeFilter">我的</UiButton>
            <UiButton icon="pi-users" :active="store.feedOnlyTracked" title="仅显示追踪非好友的事件" @click="toggleTrackedFilter">追踪</UiButton>
          </div>
          <UiButton v-if="store.feedOnlyWorld" icon="pi-globe" active title="清除只看此世界筛选" @click="clearWorldFilter">只看此世界{{ worldNameOf() ? '：' + worldNameOf().slice(0, 16) : '' }}</UiButton>
          <UiButton v-if="store.feedOnlyUser" icon="pi-filter" active title="清除只看此人筛选" @click="clearUserFilter">此人 {{ store.feedOnlyUser.slice(0, 8) }}…</UiButton>
          <UiButton v-if="hasAnyFilter" icon="pi-filter-slash" title="清除全部筛选" @click="clearAllFilters">清除全部</UiButton>
        </div>
        <div class="ui-toolbar-row">
          <UiChipGroup
            :model-value="store.feedFilter"
            :options="typeChipOptions"
            multiple
            aria-label="事件类型筛选"
            @update:model-value="setTypeFilter"
          />
        </div>
      </template>
    </UiPageHeader>

    <UiStatePanel v-if="store.feedLoading && !store.feedEvents.length" state="loading" title="正在加载动态…" />
    <UiStatePanel v-else-if="errText && !rows.length" state="error" :description="errText" @retry="refresh" />
    <UiStatePanel v-else-if="!rows.length" class="empty" state="empty" icon="pi-bolt" title="暂无动态">
      <p v-if="store.feedOnlyWatch" class="empty-hint">暂无动态——关注名单为空或没有新动态，去资料弹窗点「关注」添加</p>
      <p v-else-if="store.feedOnlyMe" class="empty-hint">暂无我的事件（位置/资料变化会出现在这里）</p>
      <p v-else-if="store.feedOnlyUser" class="empty-hint">该用户暂无匹配事件，或调整筛选条件</p>
      <p v-else-if="store.feedOnlyTracked" class="empty-hint">暂无追踪用户事件——去「非好友追踪」页添加追踪，或调整筛选</p>
      <p v-else-if="activeFilters.length" class="empty-hint">当前筛选：{{ activeFilters.join(' · ') }}——试试放宽条件</p>
      <p v-else class="empty-hint">等待好友活动（上线、位置、状态、模型变化）</p>
    </UiStatePanel>

    <div v-else class="feed-table ui-card">
      <div v-if="errText" class="feed-inline-err">
        <span>刷新失败：{{ errText }}</span>
        <UiButton size="xs" icon="pi-refresh" @click="refresh">重试</UiButton>
      </div>
      <div class="ft-head">
        <span>时间</span><span>类型</span><span>玩家</span><span>详细信息</span>
      </div>

      <template v-for="x in feedRows" :key="x.__sep ? 'sep-' + x.__sep : rowId(x)">
        <div v-if="x.__sep" class="ev-daysep"><span>{{ x.__sep }}</span></div>
        <div
          v-else
          class="ev-row"
          :class="{ open: expanded === rowId(x) }"
          :aria-label="(expanded === rowId(x) ? '收起' : '展开') + '这条活动详情'"
          v-clickable="() => toggleRow(x)"
        >
          <div class="c-time t-mono"><span class="ct-hm">{{ time(x.createdAt) }}</span><small>{{ date(x.createdAt) }}</small></div>
          <div class="c-type">
            <UiBadge :tone="toneOf(x)" :icon="TYPE_ICONS[typeOf(x)] || 'pi-circle'">{{ TYPE_LABELS[typeOf(x)] }}</UiBadge>
          </div>
          <div class="c-player" :aria-label="'打开 ' + playerNameOf(x) + ' 的资料'" v-clickable.stop="() => playerOpen(x)">
            <UiAvatar :src="playerAvatarOf(x)" :name="playerNameOf(x)" size="xs" />
            <span class="pl-name" :style="{ color: trustColor(x.trustLevel) }" :title="playerNameOf(x)">{{ playerNameOf(x) }}</span>
            <i v-if="isFav(x)" class="pi pi-star-fill pl-star" title="收藏好友"></i>
            <i v-if="store.watchlistIds.has(x.userId)" class="pi pi-eye pl-watch" title="关注名单"></i>
          </div>
          <div class="c-detail" @click.stop>
            <!-- Location change -->
            <template v-if="typeOf(x) === 'location'">
              <!-- offline:offline means web-only online in VRChat (a real offline is pushed as friend-offline) -->
              <template v-if="x.location === 'offline' || x.location === 'offline:offline'">
                <span class="dim">网页端在线</span>
              </template>
              <template v-else-if="x.location === 'traveling'">
                <span class="dim">传送中</span>
              </template>
              <template v-else>
                <template v-if="prevLabelOf(x) && (curIsWorld(x) ? prevLabelOf(x) !== x.worldName : true)">
                  <span class="src-group">
                    <img v-if="x.previousWorldImageUrl" class="wthumb" :src="x.previousWorldImageUrl" alt="上一个世界缩略图" loading="lazy" @error="hideImg" />
                    <!-- Previous room was private/invite-only: always render the private-room label, even when the world name is cached -->
                    <span v-if="prevPrivate(x)" class="dim">私人房间</span>
                    <span v-else-if="x.previousWorldId" class="world-link" :title="x.previousWorldName" v-clickable="() => openWorld(x.previousWorldId)">{{ x.previousWorldName }}</span>
                    <span v-else class="dim">{{ prevLabelOf(x) }}</span>
                    <span v-if="prevInstLabel(x)" class="inst mono" :title="prevInstLabel(x)">{{ prevInstLabel(x) }}</span>
                    <span class="arr">→</span>
                  </span>
                </template>
                <span class="dest-group">
                  <img v-if="x.worldImageUrl" class="wthumb" :src="x.worldImageUrl" alt="世界缩略图" loading="lazy" @error="hideImg" />
                  <span v-if="x.worldName" class="world-link" :title="x.worldName" v-clickable="() => openWorld(x.worldId)">{{ x.worldName }}</span>
                  <!-- World name unavailable (VRChat returns 404/403 for hidden or removed worlds): show the full worldId explicitly -->
                  <span v-else-if="x.worldId && x.worldNameUnavailable" class="dim mono" :title="'VRChat 返回 404/403：该世界对当前账号不可见或已下架（可能是暂时的，服务会自动重试）—— ' + x.worldId">404世界 {{ x.worldId }}</span>
                  <span v-else-if="x.location" class="dim" :title="x.location">{{ specialLocationLabel(x.location) || locLabel(x.location) || x.location }}</span>
                  <span v-if="destInstLabel(x)" class="inst mono" :title="destInstLabel(x)" v-clickable="() => openInstance(x.location)">{{ destInstLabel(x) }}</span>
                </span>
              </template>
            </template>

            <!-- Web / app online switch (friend-active); the backend produces the summary -->
            <template v-else-if="typeOf(x) === 'status' && x.type === 'friend-active'">
              <span class="sdesc" :title="x.summary"><i class="pi pi-globe sdesc-ico" aria-hidden="true"></i>{{ x.summary }}</span>
            </template>

            <!-- Status change: old lamp -> new lamp / [lamp] current signature -->
            <template v-else-if="typeOf(x) === 'status'">
              <span v-if="x.previousStatus && x.previousStatus !== x.status" class="slamp" :style="{ background: statusColor(x.previousStatus) }" :title="statusText(x.previousStatus)"></span>
              <span v-if="x.previousStatus && x.previousStatus !== x.status" class="arr">→</span>
              <span class="slamp" :style="{ background: statusColor(x.status) }" :title="statusText(x.status)"></span>
              <span v-if="x.statusDescription" class="sdesc" :title="x.statusDescription">{{ x.statusDescription }}</span>
              <span v-else-if="x.status" class="sdesc dim">{{ statusText(x.status) }}</span>
            </template>

            <!-- Avatar change: [old thumb + old name] -> [new thumb + new name], each pair never splits -->
            <template v-else-if="typeOf(x) === 'avatar'">
              <span class="av-pair">
                <img v-if="x.previousAvatarImageUrl" class="av-thumb" :src="x.previousAvatarImageUrl" alt="旧模型" loading="lazy" @click="openPreview(x.previousAvatarImageUrl)" @error="hideImg" />
                <span v-if="x.previousAvatarName" class="av-name av-old" :title="'旧模型：' + x.previousAvatarName">{{ x.previousAvatarName }}</span>
              </span>
              <span v-if="x.previousAvatarImageUrl || x.previousAvatarName" class="av-arrow" aria-hidden="true">→</span>
              <span class="av-pair">
                <img v-if="x.avatarThumbnailUrl" class="av-thumb" :src="x.avatarThumbnailUrl" alt="新模型" loading="lazy" @click="openPreview(x.avatarThumbnailUrl)" @error="hideImg" />
                <span class="av-name" :title="'模型：' + (x.avatarName || '未知模型')">{{ x.avatarName || '未知模型' }}</span>
              </span>
              <span v-for="t in (x.avatarTags || []).slice(0, 3)" :key="t" class="av-tag">{{ t }}</span>
              <template v-if="x.avatarId">
                <span class="av-id mono" :title="x.avatarId">{{ x.avatarId }}</span>
                <UiButton size="xs" icon="pi-copy" aria-label="复制模型 ID" @click="copyText(x.avatarId)" />
              </template>
            </template>

            <!-- Bio change -->
            <template v-else-if="typeOf(x) === 'bio'">
              <span class="bio-text" :title="x.bio || '(已清空)'" v-clickable="() => openUser(x.userId)">{{ x.bio || '(已清空)' }}</span>
            </template>

            <!-- Online -->
            <template v-else-if="typeOf(x) === 'online'">
              <span class="dim">进入</span>
              <img v-if="x.worldImageUrl" class="wthumb" :src="x.worldImageUrl" alt="世界缩略图" loading="lazy" @error="hideImg" />
              <span v-if="x.worldName" class="world-link" :title="x.worldName" v-clickable="() => openWorld(x.worldId)">{{ x.worldName }}</span>
              <span v-else-if="destPrivate(x)" class="dim">私人房间</span>
              <span v-else class="dim">VRChat</span>
            </template>

            <!-- Friend request -->
            <template v-else-if="typeOf(x) === 'friendRequest'">
              <span class="dim">{{ x.senderUsername || '有人' }} 请求加你为好友</span>
            </template>

            <!-- Invite / message -->
            <template v-else-if="typeOf(x) === 'invite' || typeOf(x) === 'message'">
              <span class="dim">{{ x.notiMessage || x.notiTitle || x.summary || (x.senderUsername + ' 发来一条' + TYPE_LABELS[typeOf(x)]) }}</span>
            </template>

            <!-- Group notification; updates read "notification read: content"; click opens the group -->
            <template v-else-if="typeOf(x) === 'group'">
              <template v-if="isNotiUpdate(x)">
                <span class="noti-read-wrap" :class="{ 'noti-msg-link': x.notiGroupId }" v-clickable.stop="() => openGroup(x.notiGroupId)" :title="x.notiGroupId ? '打开群组' : ''">
                  <span class="dim">通知已读：</span>
                  <span class="noti-msg-inline">{{ x.notiMessage || x.notiTitle || '群组通知' }}</span>
                </span>
              </template>
              <span v-else class="noti-msg" :class="{ 'noti-msg-link': x.notiGroupId }" v-clickable.stop="() => openGroup(x.notiGroupId)" :title="x.notiGroupId ? '打开群组' : ''">{{ x.notiMessage || x.notiTitle }}</span>
            </template>

            <!-- Other notifications -->
            <template v-else-if="typeOf(x) === 'notification'">
              <span class="dim">{{ x.notiMessage || x.notiTitle || x.summary || '通知' }}</span>
            </template>

            <!-- Notification state updates (read / expired) -->
            <template v-else-if="typeOf(x) === 'notificationUpdate'">
              <span class="dim">{{ x.summary || '通知状态更新' }}</span>
            </template>

            <!-- User icon change: old -> new -->
            <template v-else-if="typeOf(x) === 'userIcon'">
              <span class="dim">更新了头像图标</span>
              <img v-if="x.previousUserIcon" class="uicon" :src="x.previousUserIcon" alt="旧头像图标" loading="lazy" @error="hideImg" />
              <span v-if="x.previousUserIcon && x.userIcon" class="av-arrow" aria-hidden="true">→</span>
              <img v-if="x.userIcon" class="uicon" :src="x.userIcon" alt="新头像图标" loading="lazy" @error="hideImg" />
              <span v-if="!x.previousUserIcon && !x.userIcon" class="dim">（图片未取到）</span>
            </template>

            <!-- Pronouns -->
            <template v-else-if="typeOf(x) === 'pronouns'">
              <span class="dim">代词：</span><span>{{ x.previousPronouns || '(空)' }} → {{ x.pronouns || '(空)' }}</span>
            </template>

            <!-- Trust level -->
            <template v-else-if="typeOf(x) === 'trustLevel'">
              <span class="dim">信任等级：</span><span>{{ x.previousTrustLevel || '(空)' }} → {{ x.trustLevel || '(空)' }}</span>
            </template>

            <!-- Rename -->
            <template v-else-if="typeOf(x) === 'displayName'">
              <span class="dim">改名：</span><span>{{ x.previousDisplayName || '?' }}</span>
              <span class="av-arrow" aria-hidden="true">→</span>
              <span>{{ x.displayName }}</span>
            </template>

            <!-- Friend added / removed -->
            <template v-else-if="typeOf(x) === 'friendAdd'">
              <span class="dim">与 {{ x.displayName }} 成为好友</span>
            </template>
            <template v-else-if="typeOf(x) === 'friendDelete'">
              <span class="dim">已与 {{ x.displayName }} 解除好友</span>
            </template>

            <!-- Content library (VRC+ inventory) add / remove -->
            <template v-else-if="typeOf(x) === 'contentRefresh'">
              <img v-if="x.contentItemImageUrl" class="wthumb" :src="x.contentItemImageUrl" alt="物品缩略图" loading="lazy" @click="openPreview(x.contentItemImageUrl)" @error="hideImg" />
              <span class="dim">{{ (x.contentActionType === 'add' ? '获得' : x.contentActionType === 'delete' ? '移除' : x.contentActionType || '更新') }}{{ x.contentItemTypeLabel }}</span>
              <span v-if="x.contentItemName" :title="x.contentItemName">{{ x.contentItemName }}</span>
              <span v-if="!x.contentItemName && x.contentItemId" class="mono" :title="x.contentItemId">{{ x.contentItemId }}</span>
              <UiButton v-if="x.contentItemId" size="xs" icon="pi-copy" aria-label="复制物品 ID" :title="x.contentItemName ? '物品 ID：' + x.contentItemId : '复制物品 ID'" @click="copyText(x.contentItemId)" />
            </template>

            <!-- Group joined: group name opens the group -->
            <template v-else-if="typeOf(x) === 'groupJoined'">
              <span class="dim">加入了</span>
              <span v-if="x.notiGroupName" class="world-link" :title="x.notiGroupName" v-clickable="() => openGroup(x.groupId || x.notiGroupId)">{{ x.notiGroupName }}</span>
              <span v-if="x.groupId && !x.notiGroupName" class="mono" :title="x.groupId">{{ x.groupId }}</span>
              <UiButton v-if="x.groupId" size="xs" icon="pi-copy" aria-label="复制群组 ID" :title="x.notiGroupName ? '复制群组 ID：' + x.groupId : '复制群组 ID'" @click="copyText(x.groupId)" />
            </template>

            <!-- Group member info updated -->
            <template v-else-if="typeOf(x) === 'groupMemberUpdated'">
              <span class="dim">群组成员信息更新<span v-if="x.notiGroupName">：{{ x.notiGroupName }}</span></span>
            </template>

            <!-- Group role updated: group name (clickable) + role name -->
            <template v-else-if="typeOf(x) === 'groupRoleUpdated'">
              <span class="dim">群组角色更新</span>
              <span v-if="x.notiGroupName" class="world-link" :title="x.notiGroupName" v-clickable="() => openGroup(x.groupId || x.notiGroupId)">{{ x.notiGroupName }}</span>
              <span v-if="x.roleName" class="dim" :title="x.roleName">（角色：{{ x.roleName }}）</span>
            </template>

            <!-- Unknown event -->
            <template v-else-if="typeOf(x) === 'unknown'">
              <span class="dim">未识别的 VRChat 事件（无可解析内容）</span>
            </template>

            <!-- Offline reconciled after a gap (not a real-time push) -->
            <template v-else-if="typeOf(x) === 'offline' && x.reconcile">
              <span v-if="x.offlineWindowStart" class="dim">API 掉线期间离线（{{ time(x.offlineWindowStart) }} ~ {{ time(x.reconcileDetectedAt) }}）</span>
              <span v-else class="dim">对账确认离线（{{ time(x.reconcileDetectedAt) }}）</span>
            </template>

            <!-- Offline / other -->
            <template v-else>
              <span class="dim" :title="x.summary || ''">{{ x.summary || '—' }}</span>
            </template>
          </div>

          <i class="pi ev-chev" :class="expanded === rowId(x) ? 'pi-chevron-up' : 'pi-chevron-down'" aria-hidden="true"></i>

          <!-- Expanded details: full time / source / world / instance / avatar / status before-after, all copyable -->
          <div v-if="expanded === rowId(x)" class="ev-detail" @click.stop>
            <div class="ed-cell"><span>事件 ID</span><b class="mono ed-id" :title="String(x.eventId)">{{ x.eventId }}</b>
              <UiButton size="xs" icon="pi-copy" aria-label="复制事件 ID" @click="copyText(String(x.eventId))" /></div>
            <div class="ed-cell"><span>完整时间</span><b>{{ date(x.createdAt) }} {{ time(x.createdAt) }}</b></div>
            <div class="ed-cell"><span>来源</span><b>{{ sourceLabel(x.source) }}</b></div>
            <div v-if="x.worldId" class="ed-cell"><span>世界</span>
              <b class="ed-link" :title="x.worldName || x.worldId" v-clickable.stop="() => openWorld(x.worldId)">{{ x.worldName || x.worldId }}</b>
              <UiButton size="xs" icon="pi-filter" title="只看此世界" @click.stop="filterByWorld(x)">只看此世界</UiButton>
              <UiButton size="xs" icon="pi-copy" aria-label="复制世界 ID" @click="copyText(x.worldId)" /></div>
            <div v-if="x.location && !['offline', 'offline:offline', 'traveling'].includes(x.location)" class="ed-cell"><span>实例</span>
              <b class="mono ed-id" :title="x.location">{{ locLabel(x.location) || x.location }}</b>
              <UiButton size="xs" icon="pi-copy" aria-label="复制实例位置" @click="copyText(x.location)" /></div>
            <div v-if="x.avatarName || x.avatarId" class="ed-cell"><span>模型</span>
              <b class="ed-ellip" :title="x.avatarName || '未知模型'">{{ x.avatarName || '未知模型' }}</b>
              <b v-if="x.avatarId" class="mono ed-id" :title="x.avatarId">{{ x.avatarId }}</b>
              <UiButton v-if="x.avatarId" size="xs" icon="pi-copy" aria-label="复制模型 ID" @click="copyText(x.avatarId)" /></div>
            <div v-if="x.reconcile" class="ed-cell"><span>下线判定</span>
              <b class="ed-ellip" :title="'断线窗口对账（非实时推送）'">断线窗口对账（非实时推送）<template v-if="x.offlineWindowStart">：{{ time(x.offlineWindowStart) }} ~ {{ time(x.reconcileDetectedAt) }}</template></b></div>
            <div v-if="x.reconcile && x.lastSeenAt" class="ed-cell"><span>最后在线</span>
              <b>{{ time(x.lastSeenAt) }}</b></div>
            <div v-if="x.type === 'unknown' && x.unknownContent" class="ed-cell"><span>事件内容</span>
              <b class="mono ed-id" :title="x.unknownContent">{{ x.unknownContent }}</b>
              <UiButton size="xs" icon="pi-copy" aria-label="复制事件内容" @click="copyText(x.unknownContent)" /></div>
            <div v-if="x.updateType === 'displayName'" class="ed-cell"><span>改名</span>
              <b class="ed-ellip" :title="(x.previousDisplayName || '?') + ' → ' + x.displayName">{{ x.previousDisplayName || '?' }} → {{ x.displayName }}</b></div>
            <div v-if="x.updateType === 'pronouns'" class="ed-cell"><span>代词</span>
              <b class="ed-ellip" :title="(x.previousPronouns || '(空)') + ' → ' + (x.pronouns || '(空)')">{{ x.previousPronouns || '(空)' }} → {{ x.pronouns || '(空)' }}</b></div>
            <div v-if="x.updateType === 'user_icon'" class="ed-cell"><span>头像图标</span>
              <b class="ed-ellip" :title="x.previousUserIcon ? '已更换' : '已设置'">{{ x.previousUserIcon ? '已更换' : '已设置' }}</b>
              <img v-if="x.userIcon" class="uicon" :src="x.userIcon" alt="头像图标" loading="lazy" @error="hideImg" /></div>
            <div v-if="x.previousStatus && x.previousStatus !== x.status" class="ed-cell"><span>状态</span>
              <span class="slamp" :style="{ background: statusColor(x.previousStatus) }" :title="statusText(x.previousStatus)"></span>
              <span class="arr">→</span>
              <span class="slamp" :style="{ background: statusColor(x.status) }" :title="statusText(x.status)"></span>
              <b class="ed-ellip" :title="(x.previousStatusDescription || statusText(x.previousStatus)) + ' → ' + (x.statusDescription || statusText(x.status))">{{ x.previousStatusDescription || statusText(x.previousStatus) }} → {{ x.statusDescription || statusText(x.status) }}</b></div>
            <div v-else-if="x.status" class="ed-cell"><span>状态</span>
              <span class="slamp" :style="{ background: statusColor(x.status) }" :title="statusText(x.status)"></span>
              <b class="ed-ellip" :title="x.statusDescription || statusText(x.status)">{{ x.statusDescription || statusText(x.status) }}</b></div>
            <div v-if="isNoti(x) && x.senderUsername" class="ed-cell"><span>发送者</span><b class="ed-ellip" :title="x.senderUsername">{{ x.senderUsername }}</b></div>
            <div v-if="x.summary && !['location', 'status'].includes(typeOf(x))" class="ed-cell"><span>摘要</span><b class="ed-ellip" :title="x.summary">{{ x.summary }}</b></div>
            <div v-if="typeOf(x) === 'groupRoleUpdated' && (x.roleName || (x.rolePermissions && x.rolePermissions.length))" class="ed-cell">
              <span>角色权限</span>
              <b v-if="x.roleName" class="ed-ellip" :title="x.roleName">{{ x.roleName }}</b>
              <span v-if="x.rolePermissions && x.rolePermissions.length" class="ed-perms">{{ x.rolePermissions.join(' / ') }}</span>
            </div>
            <div class="ed-cell ed-actions">
              <UiButton size="xs" icon="pi-copy" title="复制完整事件 JSON（排查/分享）" @click="copyText(JSON.stringify(x, null, 2))">复制JSON</UiButton>
              <UiButton size="xs" icon="pi-filter" :title="'筛选出 ' + (x.displayName || '') + ' 的全部事件'" @click="filterByUser(x)">只看此人</UiButton>
              <UiButton v-if="store.feedOnlyUser === x.userId" size="xs" icon="pi-times" @click="clearUserFilter">清除此人筛选</UiButton>
              <UiButton v-if="canTrack(x)" size="xs" icon="pi-user-plus" title="添加到非好友追踪（每小时刷新资料）" :loading="trackingId === x.userId" @click="trackUser(x)">追踪此人</UiButton>
            </div>
          </div>
        </div>
      </template>

      <div class="feed-more">
        <!-- The automatic bottom fill is capped silently; the manual button is always available. -->
        <div v-if="store.feedMoreError" class="feed-more-err">
          <span>加载更多失败：{{ store.feedMoreError }}</span>
          <UiButton size="xs" icon="pi-refresh" :loading="store.feedLoadingMore" @click="loadFeedMore()">重试</UiButton>
        </div>
        <UiButton v-else-if="store.feedHasMore" icon="pi-angle-down" :loading="store.feedLoadingMore" @click="loadFeedMore()">{{ store.feedLoadingMore ? '加载中…' : '加载更多' }}</UiButton>
        <span v-else-if="store.feedEvents.length" class="feed-end">— 已加载全部动态 —</span>
      </div>
    </div>

    <!-- The sentinel always renders (even while loading / empty) so onMounted can attach the observer. -->
    <div id="feed-sentinel" class="feed-sentinel"></div>
  </div>
</template>

<style scoped>
.feed-view { min-width: 0; }
.feed-search { flex: 1 1 220px; max-width: 320px; min-width: 160px; }
.scope-group { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.date-cal { padding: 6px; }
.date-presets { display: flex; gap: 6px; padding: 0 6px 8px; }
.dc-actions { display: flex; justify-content: flex-end; align-items: center; gap: 8px; padding: 8px 6px 2px 0; }
.empty-hint { margin: 0; color: var(--text-dim); font-size: 12.5px; }

/* Table: percentage column widths keep column edges at fixed ratios on any resolution */
.feed-table { display: flex; flex-direction: column; width: 100%; padding: 0; overflow: clip; }
.feed-inline-err { display: flex; align-items: center; gap: 8px; padding: 8px 12px; color: var(--danger); font-size: 12.5px; border-bottom: 1px solid var(--border-soft); }
.ev-daysep { display: flex; align-items: center; gap: 8px; padding: 8px 12px 4px; font-size: 11px; font-weight: 700; color: var(--text-dim); position: sticky; top: 0; z-index: 4; background: var(--surface); }
.ev-daysep::after { content: ''; flex: 1; height: 1px; background: var(--border-soft); }
.ev-daysep span { flex: none; }
.ft-head {
  display: grid;
  grid-template-columns: minmax(56px, 7%) minmax(72px, 8%) minmax(130px, 18%) minmax(0, 1fr) 18px;
  gap: 10px;
  padding: 7px 12px;
  font-size: 11px;
  font-weight: 700;
  color: var(--text-dim);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  border-bottom: 1px solid var(--border);
  background: var(--surface-2);
}
.ev-row {
  display: grid;
  grid-template-columns: minmax(56px, 7%) minmax(72px, 8%) minmax(130px, 18%) minmax(0, 1fr) 18px;
  gap: 10px;
  align-items: center;
  padding: 7px 12px;
  border-bottom: 1px solid var(--border-soft);
  cursor: pointer;
  transition: background 0.1s;
  position: relative;
}
.ev-row:hover { background: var(--surface-2); }
.ev-row.open { background: color-mix(in srgb, var(--accent) 5%, var(--surface)); box-shadow: inset 2px 0 0 var(--accent); }

.c-time { font-size: 12px; color: var(--text-dim); line-height: 1.25; }
.c-time small { display: block; font-size: 10px; opacity: 0.7; }
.ct-hm { font-size: 13.5px; color: var(--text); font-weight: 600; }
.c-type { display: flex; align-items: center; min-width: 0; }
.c-player {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  cursor: pointer;
  padding: 2px 4px;
  border-radius: 6px;
}
.c-player:hover { background: var(--surface-3); }
.pl-name { font-weight: 600; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.pl-star { font-size: 9px; color: var(--star); flex: none; }
.pl-watch { font-size: 9px; color: var(--text-dim); flex: none; margin-left: 3px; }

/* Detail column: single line with ellipsis on desktop; wraps on mobile cards */
.c-detail { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 12px; flex-wrap: nowrap; overflow: hidden; }
.c-detail > * { min-width: 0; flex: none; }
.c-detail > *:last-child, .c-detail > .bio-text, .c-detail > .noti-msg, .c-detail > .noti-read-wrap { flex: 0 1 auto; }
.dim { color: var(--text-dim); white-space: nowrap; }
.arr { color: var(--text-dim); opacity: 0.6; font-size: 11px; }
.world-link {
  color: var(--accent-2);
  cursor: pointer;
  padding: 1px 5px;
  border-radius: 5px;
  /* Neutral surface keeps the foreground contrast above AA while still hinting that the name is clickable */
  background: var(--surface-3);
  white-space: nowrap;
}
.uicon { width: 26px; height: 26px; border-radius: 50%; object-fit: cover; flex: none; }
.world-link:hover { background: color-mix(in srgb, var(--accent-2) 22%, var(--surface-3)); text-decoration: none; }
/* Destination / origin each bind into one group so the room info never wraps below the world name */
.dest-group, .src-group { display: inline-flex; align-items: center; gap: 6px; min-width: 0; flex: 0 1 auto; }
/* Must not use flex: none, otherwise long content breaks out of the container; min-width: 0 enables the ellipsis. */
.inst { color: var(--text-dim); font-size: 10.5px; background: var(--surface-3); padding: 1px 6px; border-radius: 5px; flex: 0 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.sdesc-ico { font-size: 11px; margin-right: 4px; }

/* Status lamp */
.slamp {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  display: inline-block;
  flex: none;
  box-shadow: 0 0 0 2px color-mix(in srgb, currentColor 12%, transparent);
  border: 1.5px solid var(--shadow-soft);
}
.sdesc { color: var(--text); font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* Avatar thumbnail + name stay together (name ellipsizes) */
.av-pair { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; flex: none; min-width: 0; max-width: 100%; }
.av-pair .av-thumb { flex: none; }
.av-pair .av-name { overflow: hidden; text-overflow: ellipsis; }
.av-thumb { width: 26px; height: 26px; object-fit: cover; border-radius: 5px; cursor: zoom-in; border: 1px solid var(--border); flex: none; }
.av-name { font-weight: 600; color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.av-old { color: var(--text-dim); font-weight: 500; }
.av-arrow { color: var(--text-dim); flex: none; font-size: 13px; }
.av-id { color: var(--text-dim); font-size: 10.5px; }
.av-tag { font-size: 10px; color: var(--text-dim); background: var(--surface-3); border: 1px solid var(--border); padding: 0 6px; border-radius: 999px; white-space: nowrap; }

.wthumb { width: 26px; height: 26px; object-fit: cover; border-radius: 5px; border: 1px solid var(--border); flex: none; vertical-align: middle; }

.bio-text { color: var(--text-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; min-width: 0; flex: 0 1 auto; cursor: pointer; }

.noti-msg { color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.noti-msg-link { color: var(--accent-2); cursor: pointer; padding: 1px 6px; border-radius: 5px; background: color-mix(in srgb, var(--accent-2) 8%, transparent); }
.noti-msg-link:hover { background: color-mix(in srgb, var(--accent-2) 20%, transparent); }
.noti-read-wrap { display: inline-flex; align-items: center; gap: 4px; min-width: 0; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; padding: 1px 6px; border-radius: 5px; }
.noti-read-wrap .dim { flex: none; }
.noti-msg-inline { color: var(--text); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.noti-read-wrap.noti-msg-link { color: var(--accent-2); background: color-mix(in srgb, var(--accent-2) 8%, transparent); }
.noti-read-wrap.noti-msg-link:hover { background: color-mix(in srgb, var(--accent-2) 20%, transparent); }
.noti-read-wrap.noti-msg-link .noti-msg-inline { color: var(--accent-2); }

.feed-more { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 12px 0; }
.feed-end { font-size: 11px; color: var(--text-dim); opacity: 0.7; }
.feed-more-err { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 10px 0; color: var(--text-dim); font-size: 12.5px; }
.feed-sentinel { height: 1px; width: 100%; }

/* Expanded detail */
.ev-chev { display: inline-flex; align-items: center; justify-content: center; font-size: 11px; color: var(--text-dim); opacity: 0.28; transition: opacity 0.14s, color 0.14s; }
.ev-row:hover .ev-chev { opacity: 0.85; color: var(--text); }
.ev-row.open .ev-chev { opacity: 1; color: var(--accent); }
.ev-detail {
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 5px 20px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 9px 12px;
  margin: 4px 0 2px;
  font-size: 11.5px;
  cursor: default;
}
.ed-cell { display: flex; align-items: center; gap: 5px; min-width: 0; }
.ed-cell > span { color: var(--text-dim); font-size: 10.5px; flex: none; }
.ed-cell > b { font-weight: 600; min-width: 0; }
.ed-ellip { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ed-id { font-size: 10.5px; color: var(--text-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ed-perms { font-size: 10.5px; color: var(--text-dim); line-height: 1.6; overflow-wrap: anywhere; }
.ed-link { color: var(--accent-2); cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ed-actions { grid-column: 1 / -1; display: flex; align-items: center; flex-wrap: wrap; gap: 6px; padding-top: 6px; margin-top: 2px; border-top: 1px dashed var(--border-soft); }

@media (max-width: 899px) {
  .ft-head { display: none; }
  .feed-search { max-width: none; flex-basis: 100%; }
  .feed-table { background: transparent; border: 0; padding: 0; overflow: visible; }
  .c-detail { flex-wrap: wrap; overflow: visible; padding-top: 3px; border-top: 1px dashed var(--border-soft); grid-area: detail; }
  .c-detail > * { flex: 0 1 auto; }
  .bio-text { white-space: normal; overflow: visible; text-overflow: clip; word-break: break-word; }
  .world-link { display: inline-flex; align-items: center; padding: 4px 8px; min-height: 32px; }
  .ev-row {
    grid-template-columns: 1fr auto auto;
    grid-template-areas:
      'player time type'
      'detail detail detail';
    gap: 5px 8px;
    padding: 9px 10px;
    border: 1px solid var(--border-soft);
    border-radius: var(--r-md);
    margin-bottom: 7px;
    background: var(--surface);
    cursor: default;
  }
  .c-time { grid-area: time; align-self: center; white-space: nowrap; text-align: center; }
  .c-type { grid-area: type; justify-self: end; align-self: center; }
  .c-player { grid-area: player; align-self: center; min-height: 32px; }
  .ev-chev { display: none; }
  .ev-row.open { background: var(--surface); box-shadow: none; }
}
</style>
