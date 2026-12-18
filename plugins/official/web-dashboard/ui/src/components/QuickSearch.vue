<script setup>
import { toast } from '../toast.js';
import { ref, watch, computed, onUnmounted } from 'vue';
import { store, openUser, openWorld, restoreFocusAfterModal } from '../store.js';
import { get, imgUrl } from '../api.js';
import { avatarLabel } from '../utils.js';
import { createSeqGuard } from '../utils/seq-guard.js';

const visible = computed({
  get: () => store.quickSearchOpen,
  set: (v) => { store.quickSearchOpen = v; },
});

// 关闭后把焦点还给打开它的元素（PrimeVue 在 after-hide 之后还会重设一次焦点，故延一帧）。
function returnFocus() { setTimeout(() => restoreFocusAfterModal(), 0); }

// PrimeVue Dialog 打开动画完成(after-show)后聚焦输入框——此时 Dialog 焦点管理已结束
function focusInput() {
  const el = document.querySelector('input.qs-input');
  if (el) el.focus();
}
const q = ref('');
const local = ref([]);
const remote = ref([]);
const searching = ref(false);
const searchGuard = createSeqGuard();
let timer = null;

watch(() => store.quickSearchOpen, (v) => {
  if (v) {
    clearTimeout(timer);
    searchGuard.begin('');
    searching.value = false;
    q.value = '';
    local.value = [];
    remote.value = [];
  }
});

watch(q, (v) => {
  clearTimeout(timer);
  const raw = v.trim();
  const query = raw.toLowerCase();
  if (!query) {
    searchGuard.begin('');
    searching.value = false;
    local.value = [];
    remote.value = [];
    return;
  }
  local.value = (store.friends || []).filter((f) => (f.displayName || '').toLowerCase().includes(query)).slice(0, 8);
  const rec = searchGuard.begin(raw);
  timer = setTimeout(async () => {
    if (!searchGuard.isCurrent(rec)) return;
    searching.value = true;
    try {
      const d = await get(`/api/dashboard/search?q=${encodeURIComponent(raw)}&type=users&limit=8`);
      if (!searchGuard.isCurrent(rec)) return;
      remote.value = d.items || d.users || d.results || [];
    } catch (err) {
      if (!searchGuard.isCurrent(rec)) return;
      // 2026-09-22 彻查：搜索失败不能显示成「无结果」✗ ⇒ 保持旧值 + 如实报错 ✓
      toast('远程搜索失败：' + ((err && err.message) || err), 'error');
    } finally {
      if (searchGuard.isCurrent(rec)) searching.value = false;
    }
  }, 300);
});

// unload: clear pending debounce so no request fires after the view is gone
onUnmounted(() => { clearTimeout(timer); searchGuard.begin(''); });

function pick(u) {
  store.quickSearchOpen = false;
  openUser(u.userId || u.id || u);
}
function onEnter() {
  const first = local.value[0] || remote.value[0];
  if (first) pick(first);
}
function friendImg(f) {
  return imgUrl(f.userIcon || f.avatarUrl);
}
function remoteImg(u) {
  return imgUrl(u.image || u.currentAvatarImageUrl || u.currentAvatarThumbnailImageUrl || u.userIcon || u.avatarUrl);
}
</script>

<template>
  <Dialog v-model:visible="visible" header="快速搜索" :style="{ width: 'min(560px, 92vw)' }" :dismissable-mask="true" @after-show="focusInput" @after-hide="returnFocus">
    <!-- 2026-11-17 第 122 轮：补 aria-label。
     只有 placeholder 时，读屏软件对「这是搜索框」的识别不可靠（部分读屏不读 placeholder）。
     Dialog 的 header 是对话框标题，不是输入框的可访问名。 -->
    <div class="ui-toolbar qs-toolbar">
      <div class="ui-search qs-search">
        <i class="pi pi-search ui-search-ico" aria-hidden="true"></i>
        <input v-model="q" placeholder="输入玩家名…（Enter 打开资料）" class="qs-input"
               aria-label="搜索玩家名" autocomplete="off" autofocus @keydown.enter="onEnter" />
        <button v-if="q" type="button" class="ui-search-clear" title="清空" aria-label="清空搜索" @click="q = ''; focusInput()">
          <i class="pi pi-times" aria-hidden="true"></i>
        </button>
        <kbd class="qs-kbd">ESC</kbd>
      </div>
    </div>
    <div v-if="searching" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
    <div v-else-if="!q.trim()" class="empty" style="padding:16px">输入名字搜索好友 / VRChat 用户</div>
    <div v-else>
      <div v-if="local.length" class="qs-sec">
        <div class="qs-label"><span>好友</span><span class="ui-badge-cnt">{{ local.length }}</span></div>
        <div v-for="f in local" :key="f.userId" class="qs-item" v-clickable="(e) => (pick(f))" >
          <Avatar :image="friendImg(f)" shape="circle" size="small" :label="avatarLabel(friendImg(f), f.displayName)" />
          <span class="qs-name">{{ f.displayName }}</span>
          <span class="qs-sub">{{ f.isOnline ? '在线' : '离线' }}</span>
        </div>
      </div>
      <div v-if="remote.length" class="qs-sec">
        <div class="qs-label"><span>VRChat 用户</span><span class="ui-badge-cnt">{{ remote.length }}</span></div>
        <div v-for="u in remote" :key="u.userId || u.id" class="qs-item" v-clickable="(e) => (pick(u))" >
          <Avatar :image="remoteImg(u)" shape="circle" size="small" :label="avatarLabel(remoteImg(u), u.name || u.displayName)" />
          <span class="qs-name">{{ u.name || u.displayName }}</span>
          <span class="qs-sub">{{ u.sub || u.status || '' }}</span>
        </div>
      </div>
      <div v-if="!local.length && !remote.length && !searching" class="empty" style="padding:16px">未找到匹配用户——试试完整昵称，或确认对方昵称拼写</div>
    </div>
  </Dialog>
</template>

<style scoped>
.qs-toolbar { margin-bottom: 4px; }
.qs-search { flex: 1; width: 100%; height: 38px; }
.qs-kbd {
  font-size: 10px;
  color: var(--text-dim);
  background: var(--surface-3);
  border: 1px solid var(--border);
  border-radius: 4px;
  padding: 1px 5px;
  font-family: var(--font-mono, monospace);
  line-height: 14px;
  flex: none;
}
.qs-sec { margin-top: 12px; }
.qs-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-dim);
  text-transform: uppercase;
  letter-spacing: 0.4px;
  margin-bottom: 6px;
}
.qs-item { display: flex; align-items: center; gap: 10px; padding: 7px 8px; border-radius: 8px; cursor: pointer; transition: background 0.12s; }
.qs-item:hover { background: var(--surface-2); }
.qs-name { font-weight: 600; font-size: 13px; }
.qs-sub { margin-left: auto; color: var(--text-dim); font-size: 11px; }
</style>
