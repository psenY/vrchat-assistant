<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { get } from '../api.js';
import { avatarLabel } from '../utils.js';
import { openUser, openWorld, openGroup, openAvatar } from '../store.js';
import { toast } from '../toast.js';
import { cleanList } from '../utils/listShapes.js';

// 统一搜索：用户/世界/群组（search_users/search_worlds/search_groups 规范化路由）
const q = ref('');
const type = ref('users');
const results = ref(null);
const loading = ref(false);
const loadErr = ref('');   // 搜索失败与「没有匹配结果」必须区分
let debounceTimer = null;
let seq = 0;

// 搜索历史（localStorage 记忆最近 8 条，按类型）
// 2026-11-17 第 261 轮：原写法直接 JSON.parse，无 try/catch ——
// 损坏的 localStorage 值会让整个视图模块加载失败（实测：注入 '{broken json' 后
// search 视图只显示「这个页面渲染出错了 / 重试 / 刷新页面」，而重试和刷新都不会好，
// 因为损坏值还在 localStorage ⇒ 用户无法自行恢复）。
const recent = ref(readRecent());
function readRecent() {
  try {
    const raw = localStorage.getItem('sv_recent');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    // 损坏 ⇒ 丢弃（下次 rememberRecent 会写入干净的数组）
    try { localStorage.removeItem('sv_recent'); } catch { /* 隐私模式 */ }
    return [];
  }
}
function rememberRecent(t, query) {
  const q = String(query || '').trim();
  if (!q) return;
  const list = [{ type: t, q }, ...recent.value.filter((x) => !(x.type === t && x.q === q))].slice(0, 8);
  recent.value = list;
  try { localStorage.setItem('sv_recent', JSON.stringify(list)); } catch { /* 隐私模式忽略 */ }
}
function applyRecent(r) {
  if (type.value !== r.type) type.value = r.type;
  q.value = r.q;
  run();
}
function clearRecent() {
  recent.value = [];
  try { localStorage.removeItem('sv_recent'); } catch { /* 忽略 */ }
}

const TYPES = [
  { v: 'users', l: '用户', icon: 'pi-user', ph: '搜索用户名…' },
  { v: 'worlds', l: '世界', icon: 'pi-globe', ph: '搜索世界名…' },
  { v: 'groups', l: '群组', icon: 'pi-users', ph: '搜索群组名…' },
  { v: 'avatars', l: '模型', icon: 'pi-user-edit', ph: '搜索模型名…' },
];
const TYPE_LABEL = { users: '用户', worlds: '世界', groups: '群组', avatars: '模型' };
const KIND_LABEL = { user: '玩家', world: '世界', avatar: '模型', group: '群组' };
const KIND_ICON = { user: 'pi-user', world: 'pi-globe', avatar: 'pi-user-edit', group: 'pi-users' };

async function run() {
  const query = q.value.trim();
  seq++;
  const mySeq = seq;
  loadErr.value = '';
  if (!query) { results.value = []; loading.value = false; return; }
  loading.value = true;
  try {
    const r = await get('/api/dashboard/search?type=' + type.value + '&q=' + encodeURIComponent(query) + '&limit=30');
    if (mySeq !== seq) return; // 过期响应丢弃
    results.value = cleanList((r && r.results) || []);
    if ((r && r.results) || true) rememberRecent(type.value, query);
  } catch (e) {
    if (mySeq === seq) {
      // 保持旧结果，单独记录失败原因：清空 results 会让界面落到「没有找到匹配」。
      loadErr.value = String((e && e.message) || e);
      toast('搜索失败：' + loadErr.value, 'error');
    }
  } finally {
    if (mySeq === seq) loading.value = false;
  }
}
function onInput() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(run, 500); // 防抖 500ms
}
function setType(v) {
  if (type.value === v) return;
  type.value = v;
  clearTimeout(debounceTimer);
  if (q.value.trim()) run(); else results.value = [];
}
function clearQuery() {
  clearTimeout(debounceTimer);
  q.value = '';
  results.value = [];
  loadErr.value = '';
}
function openResult(x) {
  if (x.kind === 'avatar') { if (typeof openAvatar === 'function') openAvatar(x.id); return; }
  if (x.kind === 'user') openUser({ userId: x.id, displayName: x.name });
  else if (x.kind === 'world') openWorld(x.id);
  else if (x.kind === 'group') openGroup(x.id);
}
function rowAvatar(x) { return x.image || ''; }
const shown = computed(() => results.value || []);

onMounted(() => {});
onUnmounted(() => clearTimeout(debounceTimer));
</script>

<template>
  <div class="sv">
    <div class="sv-head">
      <h2><i class="pi pi-search"></i> 搜索</h2>
      <span v-if="q.trim() && results !== null && !loading && !loadErr" class="ui-badge-cnt">{{ shown.length }} 条结果</span>
      <span class="ui-page-sub">跨用户、世界、群组与公开模型检索</span>
    </div>

    <div class="ui-toolbar sv-searchbar">
      <div class="ui-seg sv-types" role="group" aria-label="搜索类型">
        <button v-for="t in TYPES" :key="t.v" type="button" class="ui-seg-btn" :class="{ active: type === t.v }" :aria-pressed="(type === t.v).toString()" @click="setType(t.v)">
          <i class="pi" :class="t.icon" aria-hidden="true"></i>
          {{ t.l }}
        </button>
      </div>
      <div class="sv-box">
        <i class="pi pi-search ui-search-ico" aria-hidden="true"></i>
        <input v-model="q" :placeholder="TYPES.find(t => t.v === type)?.ph || '搜索…'" class="sv-input" aria-label="搜索"
          @input="onInput" @keydown.enter="run" />
        <button v-if="q" type="button" class="ui-search-clear" title="清空" aria-label="清空搜索" @click="clearQuery"><i class="pi pi-times"></i></button>
      </div>
      <Button label="搜索" icon="pi pi-search" :loading="loading" @click="run" />
    </div>

    <div v-if="recent.length" class="sv-recent" role="group" aria-label="最近搜索">
      <span class="sv-rlabel">最近</span>
      <button v-for="(r, i) in recent" :key="i" type="button" class="sv-rchip" @click="applyRecent(r)">
        <i class="pi pi-clock"></i> {{ r.q }}
      </button>
      <button type="button" class="sv-rchip sv-rclear" title="清除历史" aria-label="清除搜索历史" @click="clearRecent"><i class="pi pi-trash"></i> 清空</button>
    </div>

    <div v-if="loading" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
    <div v-else-if="!q.trim()" class="empty" style="padding:24px"><i class="pi pi-search empty-icon" aria-hidden="true"></i>输入关键词开始搜索（{{ TYPE_LABEL[type] }}）</div>
    <div v-else-if="loadErr" role="status" class="empty" style="padding:24px">
      <i class="pi pi-exclamation-triangle empty-icon" aria-hidden="true"></i>
      搜索失败：{{ loadErr }}
      <div style="margin-top:8px;font-size:12px;opacity:0.8">这不代表没有匹配结果 —— 是请求本身失败了。可改关键词重试。</div>
    </div>
    <div v-else-if="!shown.length" class="empty" style="padding:24px">没有找到匹配的{{ TYPE_LABEL[type] }}——换个关键词，或确认拼写（VRChat 搜索区分完整单词）</div>
    <div v-else class="sv-list">
      <div class="sv-reshead">
        <span>匹配结果</span>
        <span class="ui-badge-cnt">{{ shown.length }}</span>
      </div>
      <div v-for="x in shown" :key="x.kind + x.id" class="sv-row" v-clickable="(e) => (openResult(x))">
        <img v-if="rowAvatar(x)" class="sv-av" :src="rowAvatar(x)" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
        <div v-else class="sv-av sv-av-empty">{{ avatarLabel('', x.name) }}</div>
        <div class="sv-body">
          <b class="sv-name" :title="x.name">{{ x.name }}</b>
          <div v-if="x.sub" class="sv-sub" :title="x.sub">{{ x.sub }}</div>
        </div>
        <span class="sv-kind" :class="'kind-' + (x.kind || 'user')">
          <i class="pi" :class="KIND_ICON[x.kind] || 'pi-tag'" aria-hidden="true"></i>
          {{ KIND_LABEL[x.kind] || TYPE_LABEL[type] || '结果' }}
        </span>
        <i class="pi pi-angle-right sv-arrow" aria-hidden="true"></i>
      </div>
    </div>
  </div>
</template>

<style scoped>
.sv { padding: 4px; }
.sv-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.sv-types { margin-bottom: 0; flex: none; }
.sv-recent { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 10px; }
.sv-rlabel { font-size: 11px; color: var(--text-dim); }
.sv-rchip { border: 1px solid var(--border); background: var(--surface-2); color: var(--text-dim); border-radius: 999px; padding: 3px 11px; font-size: 11px; cursor: pointer; transition: all 0.12s; font-family: inherit; display: inline-flex; align-items: center; gap: 4px; }
.sv-rchip:hover { border-color: var(--accent); color: var(--text); }
.sv-rchip:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.sv-rchip i { font-size: 10px; }
.sv-rclear { color: var(--text-dim); }
.sv-rclear:hover { border-color: var(--danger); color: var(--danger); }
.sv-searchbar { margin-bottom: 10px; }
.sv-box { flex: 1 1 220px; max-width: 460px; min-width: 0; display: flex; align-items: center; gap: 8px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 8px; padding: 0 10px; height: 34px; transition: border-color 0.15s, box-shadow 0.15s; }
.sv-box:focus-within { border-color: var(--accent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 22%, transparent); }
.sv-reshead { grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-dim); margin-bottom: 2px; }
.sv-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; }
.sv-row { min-width: 0; display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 8px; background: var(--surface); border: 1px solid var(--border); cursor: pointer; transition: border-color 0.12s, background 0.12s; }
.sv-row:hover { border-color: var(--accent); background: var(--surface-2); }
.sv-av { width: 38px; height: 38px; border-radius: 50%; object-fit: cover; flex: none; background: var(--surface-3); }
.sv-av-empty { display: flex; align-items: center; justify-content: center; color: var(--text-dim); font-weight: 600; }
.sv-body { min-width: 0; flex: 1; }
.sv-name { font-size: 13px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sv-sub { font-size: 11px; color: var(--text-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sv-kind { flex: none; display: inline-flex; align-items: center; gap: 4px; font-size: 10px; font-weight: 600; border-radius: 999px; padding: 2px 8px; background: var(--surface-2); border: 1px solid var(--border-soft); color: var(--text-dim); }
.sv-kind i { font-size: 10px; }
.kind-user { color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent); border-color: color-mix(in srgb, var(--accent) 28%, transparent); }
.kind-world { color: var(--accent-2); background: color-mix(in srgb, var(--accent-2) 12%, transparent); border-color: color-mix(in srgb, var(--accent-2) 28%, transparent); }
.kind-avatar { color: var(--ok); background: color-mix(in srgb, var(--ok) 12%, transparent); border-color: color-mix(in srgb, var(--ok) 28%, transparent); }
.kind-group { color: var(--warn); background: color-mix(in srgb, var(--warn) 12%, transparent); border-color: color-mix(in srgb, var(--warn) 28%, transparent); }
.sv-arrow { flex: none; color: var(--text-dim); }

@media (max-width: 899px) {
  .sv-types { max-width: 100%; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
  .sv-types::-webkit-scrollbar { display: none; }
  .sv-box { flex: 1 1 180px; max-width: none; height: 36px; }
  /* C1 触控目标：搜索历史 chips 与清除按钮移动端加大 */
  .sv-rchip { padding: 5px 13px; font-size: 12px; min-height: 32px; }
}
</style>
