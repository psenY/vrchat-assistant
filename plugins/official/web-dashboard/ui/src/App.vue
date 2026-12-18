<script setup>
import { computed, ref, watch, onMounted, onUnmounted, onErrorCaptured } from 'vue';
import { useToast } from 'primevue/usetoast';
import { store, setView, load, startDashboard, enableNotifications, disableNotifications, restoreFocusAfterModal, openQuickSearch } from './store.js';

// 2026-09-22 用户报障「请求正常但右边整块黑的」：全项目此前**没有任何渲染错误兜底** ✗ ⇒ 子组件报错会让那一块静默变黑 ✓。
// 捕获后代组件的渲染/生命周期错误 → 写进全局失败横幅（store.loadError ✓）+ 控制台留痕，让症状可见而非黑屏 ✓。
// 真正的「渲染错误边界」（2026-09-22 二次修正）：仅写横幅+return false 不够 ✗ ——
// 当时 App 仍会继续渲染那棵坏掉的子树 ⇒ 用户看到的是**所有页面全黑** ✓（实测反馈）。
// 正确做法：捕获后**用替代面板顶掉坏视图**，其余骨架（侧栏/右栏）继续可用，并给「重试/刷新」两条出路 ✓。
const renderErr = ref('');
const reloadPage = () => { try { location.reload(); } catch { /* 忽略 */ } };

// 2026-11-17 第 262 轮：真正能让用户恢复的出路 —— 根因是本地数据损坏时，
// 「重试」和「刷新」都会再崩（前者重渲染同一棵坏子树，后者读到同一个坏值）。
// 只清本应用的键（vrc. / lv_ / nt_ / fv_ / ws_ / bh_ / sv_ / ga_），不动别的站点数据。
const clearLocalAndReload = () => {
  try {
    // 2026-11-17 第 262 轮实测：localStorage 里有 2 个遗留脏键（theme / vrc-theme），
    // 无任何代码引用（早期版本或测试残留）。用前缀白名单会漏掉它们，
    // 所以改成「白名单 + 已知脏键」。仍然不用 clear() —— 会清掉同域其他应用的数据。
    const PREFIXES = ['vrc.', 'vrc-', 'lv_', 'nt_', 'fv_', 'ws_', 'bh_', 'sv_', 'ga_', 'theme'];
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && PREFIXES.some((p) => k.startsWith(p))) keys.push(k);
    }
    // 2026-11-17 第 263 轮：主题键单独保留 —— 用户点「清除本地缓存」是为了修崩溃，
    // 不是重置外观偏好。实测清掉 vrc.theme 后刷新会回落到 system（用户以为设置丢了）。
    const KEEP = ['vrc.theme', 'vrc.dash.theme'];
    keys.filter((k) => !KEEP.includes(k)).forEach((k) => localStorage.removeItem(k));
  } catch { /* 隐私模式忽略 */ }
  reloadPage();
};
onErrorCaptured((err) => {
  const msg = (err && err.message) ? err.message : String(err);
  console.error('[dashboard] 渲染错误：', err);
  renderErr.value = msg;
  return false;   // 阻止冒泡（替代面板由本组件渲染 ✓）
});
import { bindToast, toast } from './toast.js';
import FeedView from './views/FeedView.vue';
import FriendsView from './views/FriendsView.vue';
import FavoritesView from './views/FavoritesView.vue';
import LogsView from './views/LogsView.vue';
import NotificationsView from './views/NotificationsView.vue';
import SearchView from './views/SearchView.vue';
import WorldsView from './views/WorldsView.vue';
import TrackedView from './views/TrackedView.vue';
import PlayersView from './views/PlayersView.vue';
import AvatarsView from './views/AvatarsView.vue';
import ChartsView from './views/ChartsView.vue';
import PrintsView from './views/PrintsView.vue';
import BoothView from './views/BoothView.vue';
import AnnouncementsView from './views/AnnouncementsView.vue';
import ModerationView from './views/ModerationView.vue';
import ToolsView from './views/ToolsView.vue';
import SettingsView from './views/SettingsView.vue';
import OpenView from './views/OpenView.vue';
import WeeklyReportView from './views/WeeklyReportView.vue';
import XWorldsView from './views/XWorldsView.vue';
import RecommendView from './views/RecommendView.vue';
import GroupsView from './views/GroupsView.vue';
import EventsView from './views/EventsView.vue';
import PlaceholderView from './views/PlaceholderView.vue';
import RightBar from './components/RightBar.vue';
import QuickSearch from './components/QuickSearch.vue';
import UserDialog from './components/UserDialog.vue';
import WorldDialog from './components/WorldDialog.vue';
import GroupDialog from './components/GroupDialog.vue';
import InstanceDialog from './components/InstanceDialog.vue';
import AvatarDialog from './components/AvatarDialog.vue';
import LoginView from './components/LoginView.vue';
import { hasToken, clearToken, probeAuthRequired, verifyToken, getToken } from './api.js';
import { useConfirm } from 'primevue/useconfirm';
import { bindConfirm } from './confirm.js';

const toastInstance = useToast();
bindToast(toastInstance);
const confirmInstance = useConfirm();
bindConfirm(confirmInstance);

const NAV_GROUPS = [
  { g: '核心', items: [
    { view: 'feed', ico: 'pi pi-bolt', label: '动态' },
    { view: 'friends', ico: 'pi pi-users', label: '好友' },
    { view: 'tracked', ico: 'pi pi-user-plus', label: '非好友追踪' },
    { view: 'players', ico: 'pi pi-id-card', label: '玩家' },
    { view: 'notifications', ico: 'pi pi-bell', label: '通知' },
    { view: 'search', ico: 'pi pi-search', label: '搜索' },
  ]},
  { g: '内容', items: [
    { view: 'favorites', ico: 'pi pi-star', label: '收藏' },
    { view: 'worlds', ico: 'pi pi-globe', label: '足迹' },
    { view: 'avatars', ico: 'pi pi-user-edit', label: '模型' },
    { view: 'prints', ico: 'pi pi-images', label: '相册' },
    { view: 'booth', ico: 'pi pi-shopping-bag', label: '素材' },
    { view: 'groups', ico: 'pi pi-sitemap', label: '群组' },
    { view: 'announcements', ico: 'pi pi-megaphone', label: '公告' },
  ]},
  { g: '发现', items: [
    { view: 'recommend', ico: 'pi pi-compass', label: '推荐' },
    { view: 'xworlds', ico: 'pi pi-twitter', label: 'X推荐' },
    { view: 'events', ico: 'pi pi-calendar', label: '活动' },
    { view: 'logs', ico: 'pi pi-history', label: '日志' },
  ]},
  { g: '数据', items: [
    { view: 'charts', ico: 'pi pi-chart-bar', label: '图表' },
    { view: 'report', ico: 'pi pi-calendar-clock', label: '周报' },
  ]},
  { g: '管理', items: [
    { view: 'moderation', ico: 'pi pi-ban', label: '屏蔽' },
    { view: 'tools', ico: 'pi pi-wrench', label: '工具' },
    { view: 'settings', ico: 'pi pi-cog', label: '设置' },
    { view: 'open', ico: 'pi pi-external-link', label: '直接打开' },
  ]},
];
const navItems = NAV_GROUPS.flatMap((gr) => gr.items);

// 回到顶部：主滚动容器是 .main-viewport，用 document 捕获阶段监听任意容器滚动
const showTop = ref(false);
function onAnyScroll() {
  const el = document.querySelector('.main-viewport');
  showTop.value = !!(el && el.scrollTop > 400);
}
function scrollTopSmooth() {
  const el = document.querySelector('.main-viewport');
  if (el) el.scrollTo({ top: 0, behavior: 'smooth' });
}
onMounted(() => document.addEventListener('scroll', onAnyScroll, true));

// ── 登录页控制 ──
const loginView = ref(!hasToken());
// 两条路径都要处理，缺一不可（2026-10-16 合并上游与本仓实现）：
//  ① 本地**无** token ⇒ 先裸探测服务端是否真的要令牌（api.js probeAuthRequired）：
//     未启用鉴权（单机默认）⇒ 直接进面板，不再逼用户输入一个从未配置过的令牌（issue #213）；
//     探测失败（服务未启动 / 网络异常）⇒ 保留登录门，并把原因透出到登录页（#297 / issue #213 的 UX 项）。
//  ② 本地**有**旧 token ⇒ 必须先 verifyToken 验一次再挂主界面：
//     否则主界面会立刻把全部数据请求并发打出去、全部 401 之后才跳回登录页（用户 2026-09-22 报障：
//     「没登录为什么也发请求 + 首屏非常慢」）⇒ 失败就清 token 回登录页 ✓。
// 因此进入本组件时**统一先显示检查中**（authChecking=true），两条路径都在 onMounted 里定论 ✓。
// #297：探测失败的原因要透出到登录页 —— 此前只 console.warn，用户看到的是一个没有任何解释的登录页。
const loginReason = ref('');
const authChecking = ref(true);
// 硬兜底（2026-11-02 用户报「卡在正在检查访问鉴权」）：下面两个探测各自带 AbortSignal.timeout，
// 但部分环境会忽略该 signal（旧内核 / fetch 被 polyfill / service worker 拦截），
// 一旦 await 永不返回，finally 就永远不执行 ⇒ 界面永久停在「正在检查访问鉴权」，用户无从判断。
// 这里再加一层与 fetch 无关的计时器：超时后强制结束检查态、保留登录门并给出可读原因。
// ⚠️ 必须 > verifyToken 自身的 20000ms 超时：否则 fetch 还在正常等待时就被这层判超时，
// 把一个「慢但会成功」的冷启动误判成失败（实测首次 /api/dashboard/me 冷启动 8186ms，
// 而 12s 的旧值在更慢的公网链路上会被击穿 ⇒ 用户看到「连接鉴权服务超时」并被弹回登录页）。
const AUTH_HARD_TIMEOUT_MS = 25000;
onMounted(async () => {
  let authSettled = false;
  // 先声明后赋值：finishChecking 在 setTimeout 回调与 finally 里都会引用它（复审 Lian-Hu 💡2 ——
  // 当前调用时机都安全，但若有人把 finishChecking() 提前调用一次就是 ReferenceError）。
  let hardTimeout = null;
  const finishChecking = () => {
    if (authSettled) return true;
    authSettled = true;
    clearTimeout(hardTimeout);
    authChecking.value = false;
    return false;
  };
  hardTimeout = setTimeout(() => {
    // 硬超时只负责「别把用户永久卡在检查态」，**不武断判定鉴权失败**：
    // 结束检查态、先把登录门亮出来（用户能操作），但请求本身仍可能随后成功 ——
    // 那次成功由下面的 finally 正常收口（authSettled 已在 finishChecking 里置位，不会重复）。
    if (finishChecking()) return;
    console.warn('[auth] 鉴权探测超过 ' + AUTH_HARD_TIMEOUT_MS + 'ms 仍未返回，先结束检查态（请求仍在进行）');
    if (!store.authVerified && store.authRequired !== false) {
      loginReason.value = '鉴权服务响应较慢，已先显示登录界面；若你刚打开页面，稍等片刻会自动进入面板。';
      loginView.value = true;
    }
  }, AUTH_HARD_TIMEOUT_MS);
  try {
    if (hasToken()) {
      if (await verifyToken(getToken())) {
        store.authVerified = true;   // 🔴1：校验通过才允许数据面打开（main.js 那次调用会因此空跑、零请求）
        store.authRequired = true;
        loginView.value = false;
      } else {
        clearToken();
        loginView.value = true;
      }
    } else if (!(await probeAuthRequired())) {
      store.authRequired = false;   // 服务端不需要鉴权 => 放行数据加载（否则未启用令牌的部署会零请求）
      loginView.value = false;
    } else {
      store.authRequired = true;
    }
  } catch (e) {
    // 2026-10-16 审查 ⚠️2：这里原来完全静默 ⇒ 使用者只会「无任何解释地被弹回登录页」，且旧令牌没被清。
    // 登录页的 error 只在用户点「登录」后才赋值，所以必须在这里留痕 ✓
    console.warn('[auth] 探测/校验失败（保留登录门）:', e);
    // #297（issue #213）：失败原因还要**落到界面上**，不能只进控制台 —— 未配令牌 / 服务没起的部署，
    // 用户不知道该填什么。页面上只说中文（原始技术串已进 console.warn，避免「无法连接服务：Failed to fetch」中英混排）
    const msg = String((e && e.message) || e || '');
    // 2026-11-24：超时与「服务没起」要分开说。实测服务已经把页面送达、只是鉴权接口挂住时，
    // AbortSignal.timeout 抛的是 "signal timed out"，原来落到最后那条兜底文案
    // 「请确认服务已启动」—— 服务明明起着，用户会去白折腾重启。
    const isTimeout = /timed?\s*out|TimeoutError/i.test(msg) || (e && e.name === 'TimeoutError');
    loginReason.value = isTimeout
      ? '服务响应超时：页面能打开但鉴权接口没有回应（服务可能正在忙或重启中，稍候重试；也可查看服务端日志）。'
      : /Failed to fetch|NetworkError|Load failed/i.test(msg)
        ? '无法连接服务：网络不可达（请确认服务已启动，或检查网络/反代是否正常）。'
        : /HTTP \d{3}/.test(msg)
          ? '无法连接服务：服务返回了错误状态（请查看服务端日志；详见浏览器控制台）。'
          : '无法连接服务（请确认服务已启动后再试）。';
    // 保留登录门（frontend-catch-guard 已把这条登记为「回到登录页」的安全默认例外）
    loginView.value = true;
  } finally {
    // 统一收口：硬超时可能已结束过检查态，但这不代表鉴权结论已定 ——
    // 请求最终成功时仍要进面板（超时只是「先让界面可用」，不是判失败）。
    const alreadyDone = finishChecking();
    if (!loginView.value) startDashboard();
    if (alreadyDone && !loginView.value) console.info('[auth] 鉴权在超时后成功返回，已自动进入面板');
  }
});
function onAuth401() { loginView.value = true; }
onMounted(() => window.addEventListener('vrc-auth-401', onAuth401));

// 图片预览弹窗走 v-model:visible（PrimeVue 直接置 store.previewUrl = null），没有 close 函数，
// 因此用 watch 在它关闭时归还焦点（复审 💡3：此前 6 个弹窗只接了 5 个 open*，预览漏了）。
watch(() => store.previewUrl, (now, before) => {
  if (before && !now) restoreFocusAfterModal();
});
onUnmounted(() => window.removeEventListener('vrc-auth-401', onAuth401));
function doLogout() { clearToken(); location.reload(); }
onUnmounted(() => document.removeEventListener('scroll', onAnyScroll, true));

const mobileTabs = [
  { view: 'feed', ico: 'pi pi-bolt', label: '动态' },
  { view: 'friends', ico: 'pi pi-users', label: '好友' },
  { view: 'notifications', ico: 'pi pi-bell', label: '通知' },
  { view: 'favorites', ico: 'pi pi-star', label: '收藏' },
];

// 2026-11-24：页脚其余项都是中文（运行 N 秒），只有 SSE 这一格念英文
// connect/reconnecting —— 同一行里中英混排。改为中文，取值域仍是二态。
const sseText = computed(() => store.sseStatus === 'connected' ? '已连接' : '重连中');
const authDot = computed(() => store.authStatus === 'OK' ? 'ok' : 'warn');
const wsDot = computed(() => String(store.wsStatus).toLowerCase().includes('connect') ? 'ok' : 'warn');
const sseDot = computed(() => store.sseStatus === 'connected' ? 'ok' : 'warn');
// 运行时长（服务启动至今，页脚显示）
const uptimeText = computed(() => {
  const s = Number(store.uptime) || 0;
  if (s < 60) return s + ' 秒';
  const m = Math.floor(s / 60);
  if (m < 60) return m + ' 分钟';
  const h = Math.floor(m / 60);
  if (h < 24) return h + ' 小时 ' + (m % 60) + ' 分';
  const d = Math.floor(h / 24);
  return d + ' 天 ' + (h % 24) + ' 小时';
});

// 通知提醒开关
async function onToggleNotify() {
  if (store.notifyEnabled) {
    disableNotifications();
    toast('通知提醒已关闭');
    return;
  }
  // enableNotifications 内部已 try/catch 并返回文案，但这里是点击入口：
  // 万一它未来改成会抛，未处理的拒绝会让按钮看起来「点了没反应」。兜一层。
  try {
    const msg = await enableNotifications();
    if (msg) toast(msg, msg.includes('失败') || msg.includes('拒绝') ? 'error' : 'success');
  } catch (e) {
    toast('通知开关失败：' + ((e && e.message) || e), 'error');
  }
}

// 刷新按钮 loading 态：请求期间转圈 + 禁点，结束自动恢复
const refreshing = ref(false);
// 跳转链接的目标（2026-11-17）：把焦点送进主内容区。
// main 加了 tabindex="-1"：可编程聚焦，但不会插进 Tab 顺序。
function focusMain() {
  const el = document.getElementById('main-content');
  if (el) el.focus();
}
async function refresh() {
  if (refreshing.value) return;
  refreshing.value = true;
  try { await load(); } finally { refreshing.value = false; }
}
</script>

<template>
  <div v-if="authChecking" class="auth-probe">
    <i class="pi pi-spin pi-spinner"></i>
    <span>正在检查访问鉴权…</span>
  </div>
  <LoginView v-else-if="loginView" :initial-error="loginReason" />
  <div v-else class="app-shell">
    <!-- 跳转链接（2026-11-17）：实测键盘用户要按 13 次 Tab 才到主内容（4 个顶栏按钮 + 27 个导航项）。
         只在获得键盘焦点时出现（鼠标用户看不到），点击/回车后把焦点送进 main。 -->
    <a href="#main-content" class="skip-link" @click.prevent="focusMain">跳到主内容</a>
    <header class="app-header">
      <Button v-if="store.isMobile" icon="pi pi-bars" text rounded @click="store.navOpen = true" aria-label="打开菜单" />
      <span class="brand"><i class="pi pi-bolt brand-ico" aria-hidden="true"></i>VRChat Assistant</span>
      <div class="header-right">
        <Button v-if="store.isMobile" icon="pi pi-users" text rounded aria-label="好友列表" title="好友列表"
          @click="store.friendsOpen = true" />
        <button v-if="!store.isMobile" type="button" class="header-search-bar" aria-label="快速搜索" title="快速搜索（Ctrl+K）"
          @click="openQuickSearch()">
          <i class="pi pi-search" aria-hidden="true"></i>
          <span class="header-search-placeholder">快速搜索玩家 / 世界 / ID…</span>
          <kbd class="header-kbd">Ctrl K</kbd>
        </button>
        <Button v-else icon="pi pi-search" text rounded aria-label="快速搜索" title="快速搜索（Ctrl+K）"
          @click="openQuickSearch()" />
        <Button :icon="store.notifyEnabled ? 'pi pi-bell' : 'pi pi-bell-slash'" text rounded
          :aria-label="store.notifyEnabled ? '关闭通知提醒' : '开启通知提醒'" :title="store.notifyEnabled ? '关闭通知提醒（当前已开启）' : '开启通知提醒（好友请求/邀请时桌面弹窗）'"
          :class="{ 'notify-on': store.notifyEnabled }" @click="onToggleNotify">
          <span v-if="store.notifCount" class="header-bell-dot" :title="store.notifCount + ' 条未读通知'">{{ store.notifCount > 99 ? '99+' : store.notifCount }}</span>
        </Button>
        <Button icon="pi pi-refresh" text rounded aria-label="刷新" title="刷新"
          :loading="refreshing" @click="refresh" />
        <Button icon="pi pi-sign-out" text rounded aria-label="登出" title="登出（清除令牌）" @click="doLogout" />
      </div>
    </header>

    <div class="app-body">
      <nav class="nav-rail" aria-label="主导航">
        <template v-for="gr in NAV_GROUPS" :key="'r-' + gr.g">
          <div class="rail-group">{{ gr.g }}</div>
          <button v-for="item in gr.items" :key="item.view" class="nav-item" :class="{ active: store.view === item.view }" :aria-current="store.view === item.view ? 'page' : undefined" @click="setView(item.view)">
            <span class="ni-ico"><i :class="item.ico"></i></span>
            <span>{{ item.label }}<span v-if="item.view === 'notifications' && store.notifCount" class="nav-badge">{{ store.notifCount > 99 ? '99+' : store.notifCount }}</span><span v-else-if="item.view === 'announcements' && store.annHasNew" class="nav-badge">新</span></span>
          </button>
        </template>
      </nav>

      <main class="main-viewport" id="main-content" tabindex="-1">
        <!-- 2026-09-22：渲染错误边界——坏视图被替代面板顶掉，其余部分仍可用 ✓ -->
        <div v-if="renderErr" class="render-err">
          <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
          <b>这个页面渲染出错了</b>
          <small>{{ renderErr }}</small>
          <div class="render-err-actions">
            <Button label="重试" size="small" icon="pi pi-refresh" @click="renderErr = ''" />
            <Button label="刷新页面" size="small" severity="secondary" icon="pi pi-sync" @click="reloadPage()" />
            <!-- 2026-11-17 第 262 轮：前两个按钮在「根因是本地数据损坏」时都无效
                 （重试重新渲染同一棵坏子树、刷新读到同一个坏值）。
                 实测案例：SearchView 的 sv_recent 存了损坏 JSON ⇒ 两个按钮点了都没用。
                 这个按钮清掉本应用的 localStorage 再重载。 -->
            <Button
              label="清除本地缓存"
              size="small"
              severity="secondary"
              icon="pi pi-trash"
              title="清掉筛选/历史等本地数据后重新加载（不影响服务器数据）"
              @click="clearLocalAndReload()"
            />
          </div>
        </div>
        <template v-else>
        <!-- 2026-09-22 用户：任何页面加载失败都不能静默（此前失败被伪装成「暂无数据」）——全局横幅覆盖所有视图 -->
        <div v-if="store.loadError" class="load-error-banner">
          <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
          <span>加载失败：{{ store.loadError }}</span>
          <Button label="重试" size="small" text icon="pi pi-refresh" :loading="store.feedLoading" @click="load()" />
        </div>
        <!-- 2026-11-17 第 75 轮：去掉 Transition 包裹（修死锁）。
             实测：连续切换 3 次后 .main-viewport 变成 0 节点，永久不恢复；
             transitionstart 4 次但 transitionend 只到 2 轮，第 3 次 leave 的事件永不触发
             => out-in 状态机停在 leaving，新组件挂不上。
             卡住后即使禁用 CSS 过渡也不恢复（死锁不可自愈）。
             改用 CSS animation（不依赖 Vue 过渡状态机）。 -->
        <div class="view-anim" :key="store.view">
          <FeedView v-if="store.view === 'feed'" key="feed" />
          <FriendsView v-else-if="store.view === 'friends'" key="friends" />
          <FavoritesView v-else-if="store.view === 'favorites'" key="favorites" />
          <LogsView v-else-if="store.view === 'logs'" key="logs" />
          <NotificationsView v-else-if="store.view === 'notifications'" key="notifications" />
          <SearchView v-else-if="store.view === 'search'" key="search" />
          <WorldsView v-else-if="store.view === 'worlds'" key="worlds" />
          <XWorldsView v-else-if="store.view === 'xworlds'" key="xworlds" />
          <RecommendView v-else-if="store.view === 'recommend'" key="recommend" />
          <GroupsView v-else-if="store.view === 'groups'" key="groups" />
          <EventsView v-else-if="store.view === 'events'" key="events" />
          <TrackedView v-else-if="store.view === 'tracked'" key="tracked" />
          <PlayersView v-else-if="store.view === 'players'" key="players" />
          <AvatarsView v-else-if="store.view === 'avatars'" key="avatars" />
          <PrintsView v-else-if="store.view === 'prints'" key="prints" />
          <BoothView v-else-if="store.view === 'booth'" key="booth" />
          <AnnouncementsView v-else-if="store.view === 'announcements'" key="announcements" />
          <ChartsView v-else-if="store.view === 'charts'" key="charts" />
          <WeeklyReportView v-else-if="store.view === 'report'" key="report" />
          <ModerationView v-else-if="store.view === 'moderation'" key="moderation" />
          <ToolsView v-else-if="store.view === 'tools'" key="tools" />
          <SettingsView v-else-if="store.view === 'settings'" key="settings" />
          <OpenView v-else-if="store.view === 'open'" key="open" />
          <PlaceholderView v-else :view="store.view" key="placeholder" />
        </div>
        </template>
      </main>

      <aside v-if="!store.isMobile" class="rightbar" aria-label="好友侧栏">
        <RightBar />
      </aside>
    </div>

    <button v-if="showTop" class="to-top" :title="'回到顶部'" aria-label="回到顶部" @click="scrollTopSmooth"><i class="pi pi-arrow-up"></i></button>

    <footer class="app-footer">
      <span class="footer-item"><i class="f-dot" :class="authDot"></i>AUTH <b>{{ store.authStatus }}</b></span>
      <span class="footer-item"><i class="f-dot" :class="wsDot"></i>WS <b>{{ store.wsStatus }}</b></span>
      <span class="footer-item"><i class="f-dot" :class="sseDot"></i>实时流 <b>{{ sseText }}</b></span>
      <span class="footer-item"><i class="f-dot ok"></i>DB <b>{{ store.dbStatus }}</b></span>
      <span class="footer-item" title="服务运行时长"><i class="pi pi-clock f-dot-ico"></i>运行 <b>{{ uptimeText }}</b></span>
      <!-- 2026-11-17 第 190 轮：移动端无 hover，title 看不到 ⇒ 加点击/回车展开说明。
           桌面仍保留 title（hover 更快），移动端点一下也能知道拦了什么。 -->
      <span v-if="store.safeMode" class="footer-item safe-badge"
        title="安全模式已启用：破坏性操作（删除/移除/退出等）被拦截"
        role="button" tabindex="0" aria-label="安全模式说明"
        v-clickable="() => toast('安全模式：删除 / 移除 / 退出等破坏性操作已被拦截。要执行请先关闭 VRC_MONITOR_SAFE_MODE 并重启服务。', 'info')">
        <i class="pi pi-lock"></i>安全模式</span>
      <span class="footer-brand" style="margin-left:auto">24 小时常驻服务</span>
    </footer>

    <!-- 移动端底部导航 -->
    <nav v-if="store.isMobile" class="mobile-tabbar" aria-label="底部导航">
      <!-- 2026-11-17 第 137 轮：补徽标。桌面 nav-item 有未读数 / 「新」标记，
           而移动端底栏此前只有图标 + 文字 ⇒ 移动用户看不到「有未读通知」这个信息，
           必须点进通知页才知道。这里与桌面同源（store.notifCount / store.annHasNew）。 -->
      <button v-for="m in mobileTabs" :key="m.view" class="mtab" :class="{ active: store.view === m.view }" @click="setView(m.view)">
        <i :class="m.ico"></i>
        <!-- 2026-11-17 第 145 轮：只保留 notifications 分支。
             原稿从桌面模板整段复制，带了 announcements 分支 —— 但 mobileTabs 只有
             feed/friends/notifications/favorites 四项，**没有 announcements** ⇒ 那是死代码。
             公告只能从「更多」抽屉到达，抽屉里的徽标（桌面同款模板）已覆盖。 -->
        <span>{{ m.label }}<span v-if="m.view === 'notifications' && store.notifCount" class="nav-badge">{{ store.notifCount > 99 ? '99+' : store.notifCount }}</span></span>
      </button>
      <!-- 当前视图不属于前四个 tab 时，"更多"保持高亮（用户知道自己身在何处） -->
      <button class="mtab" :class="{ active: store.navOpen || !mobileTabs.some((m) => m.view === store.view) }" @click="store.navOpen = true">
        <i class="pi pi-th-large"></i>
        <span>更多</span>
      </button>
    </nav>

    <!-- 移动端导航抽屉 -->
    <Drawer v-model:visible="store.navOpen" position="left" header="导航">
      <div class="drawer-nav">
        <template v-for="gr in NAV_GROUPS" :key="gr.g">
          <div class="drawer-group">{{ gr.g }}</div>
          <button v-for="item in gr.items" :key="item.view" class="nav-item" :class="{ active: store.view === item.view }" :aria-current="store.view === item.view ? 'page' : undefined" @click="setView(item.view)">
            <span class="ni-ico"><i :class="item.ico"></i></span>
            <span>{{ item.label }}<span v-if="item.view === 'notifications' && store.notifCount" class="nav-badge">{{ store.notifCount > 99 ? '99+' : store.notifCount }}</span><span v-else-if="item.view === 'announcements' && store.annHasNew" class="nav-badge">新</span></span>
          </button>
        </template>
      </div>
    </Drawer>

    <!-- 移动端好友抽屉（A1：桌面右侧栏在手机上由此打开；含好友分组/收藏/状态设置） -->
    <!-- 2026-11-17 第 163 轮：去掉 header="好友列表" —— 移动端抽屉里会与内嵌 RightBar 的
         .rb-title「好友列表」重复显示两次（实测：Drawer header 1 个 + RightBar 标题 1 个）。
         RightBar 自带标题 + 在线/总数计数，语义更完整，所以保留它、去掉 Drawer 的 header。
         代价：Drawer 失去右上角关闭按钮 —— 已由遮罩点击关闭覆盖（PrimeVue 默认 dismissable-mask）。 -->
    <!-- 2026-11-17 第 163 轮补充：去掉 header 会连带去掉右上角关闭按钮。
         必须同时显式开 dismissable-mask —— 实测 PrimeVue Drawer 默认值是 false，
         第一版只删 header 没加这个属性，结果抽屉打开后点遮罩关不掉（实测 maskCloseWorks: false），
         用户只能刷新页面。原注释写「默认 dismissable-mask」是我写错了。 -->
    <Drawer v-if="store.isMobile" v-model:visible="store.friendsOpen" position="right"
      class="friends-drawer" :style="{ width: 'min(380px, 92vw)' }" :dismissable-mask="true">
      <RightBar />
    </Drawer>

    <!-- 全局弹窗 -->
    <QuickSearch />
    <UserDialog />
    <WorldDialog />
    <GroupDialog />
    <InstanceDialog />
    <AvatarDialog />
    <Dialog v-model:visible="store.previewUrl" header="图片预览" :style="{ width: 'min(720px, 92vw)' }" :dismissable-mask="true">
      <img v-if="store.previewUrl" :src="store.previewUrl" style="width:100%; border-radius:8px" alt="预览" @error="(e) => { e.target.style.display = 'none'; }" />
    </Dialog>
    <Toast position="bottom-center" />
    <ConfirmDialog />
  </div>
</template>

<style scoped>
.load-error-banner {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 8px 12px 0;
  padding: 8px 12px;
  border: 1px solid var(--border-soft);
  border-left: 3px solid var(--danger);
  border-radius: 6px;
  background: var(--surface-2);
  color: var(--text);
  font-size: 13px;
}
.load-error-banner i { color: var(--danger); }
.load-error-banner span { flex: 1; }
.header-bell-dot { position: absolute; top: 2px; right: 2px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; border: 1.5px solid var(--surface); background: var(--danger); color: var(--on-overlay); font-size: 9px; font-weight: 700; line-height: 13px; text-align: center; box-sizing: border-box; }
.header-search-bar {
  height: 32px;
  min-width: 220px;
  padding: 0 8px 0 11px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text-dim);
  font-size: 12px;
  font-family: inherit;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  transition: border-color 0.14s, background 0.14s, box-shadow 0.14s, color 0.14s;
}
.header-search-bar:hover {
  background: var(--surface-3);
  border-color: var(--accent);
  color: var(--text);
}
.header-search-bar:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.header-search-bar .pi-search { font-size: 12px; color: var(--text-dim); flex: none; }
.header-search-bar:hover .pi-search { color: var(--accent); }
.header-search-placeholder {
  flex: 1;
  text-align: left;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.header-kbd {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  color: var(--text-dim);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 5px;
  padding: 2px 5px;
  line-height: 1;
  flex: none;
}
.brand-ico { color: var(--accent); font-size: 13px; margin-right: 6px; }
.to-top { position: fixed; right: 18px; bottom: 76px; z-index: 50; width: 38px; height: 38px; border-radius: 50%; border: 1px solid var(--border); background: var(--surface-3); color: var(--text); cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 14px var(--shadow-soft); transition: transform 0.12s, border-color 0.12s; }
.to-top:hover { border-color: var(--accent); transform: translateY(-1px); }
/* 2026-11-17 第 93 轮：小屏把 .to-top 从 38px **缩小到 34px** —— 方向反了。
   移动端手指更粗、目标应更大（Apple HIG 建议 44×44，WCAG 2.2 AA 底线 24×24）。
   实测 360px 下 34×34 是全文最小的可点元素（其余均 ≥36）。改为 44×44。 */
@media (max-width: 899px) { .to-top { bottom: 70px; right: 12px; width: 44px; height: 44px; } }
.nav-badge { background: var(--danger); color: var(--on-accent); font-size: 9px; border-radius: 8px; padding: 0 4px; margin-left: 4px; line-height: 14px; display: inline-block; vertical-align: 1px; }
.drawer-nav { display: flex; flex-direction: column; gap: 2px; }
.drawer-group { font-size: 10px; font-weight: 700; color: var(--text-dim); margin: 12px 8px 4px; text-transform: uppercase; letter-spacing: 0.08em; }
.rail-group { font-size: 10px; font-weight: 700; color: var(--text-dim); margin: 12px 10px 4px; text-transform: uppercase; letter-spacing: 0.08em; opacity: 0.78; }
.rail-group:first-child { margin-top: 2px; }
.drawer-group:first-child { margin-top: 0; }
/* 移动端好友抽屉：RightBar 撑满并内部滚动（rb-inner 自带 height:100% + overflow-y:auto） */
:deep(.friends-drawer .p-drawer-content) { padding: 0; overflow: hidden; }
/* 首次进入时的鉴权裸探测占位（issue #213）：未启用鉴权时一闪而过，启用时过渡到登录门 */
.auth-probe { min-height: 100vh; display: flex; align-items: center; justify-content: center; gap: 8px; color: var(--text-dim); font-size: 13px; }

.render-err { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 40px 16px; color: var(--text); text-align: center; }
.render-err i { font-size: 26px; color: var(--danger); }
.render-err small { color: var(--text-dim); max-width: 560px; word-break: break-word; }
.render-err-actions { display: flex; gap: 8px; margin-top: 6px; }
</style>
