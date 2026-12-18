<script setup>
import { ref, onMounted, computed, watch } from 'vue';
import { get } from '../api.js';
import { time, date, dateTime } from '../utils.js';
import { openGroup, store, copyText } from '../store.js';
import { toast } from '../toast.js';

// 群组公告历史：跨群组汇总本地公告时间线（WS 推送过的 group.announcement）
const data = ref(null);
const q = ref('');
const expanded = ref('');
// 2026-11-17 第 101 轮：加载失败不再写成空数组（会把「失败」显示成「暂无」）
const loadErr = ref('');
const loading = ref(false);
// 公告图片放大预览（lightbox）
const previewImg = ref('');
function openImage(src) { if (src) previewImg.value = src; }
function closePreview() { previewImg.value = ''; }

async function load() {
  if (loading.value) return;
  loading.value = true;
  try {
    const r = await get('/api/dashboard/group-announcements-all?limit=200');
    if (r && r.error) throw new Error(r.error);
    data.value = r;
  } catch (e) {
    loadErr.value = String((e && e.message) || e);
    toast('加载公告失败：' + (e.message || e), 'error');
  } finally {
    loading.value = false;
  }
}

const items = computed(() => {
  const list = (data.value && data.value.announcements) || [];
  const query = q.value.trim().toLowerCase();
  if (!query) return list;
  return list.filter((a) =>
    (a.groupName || '').toLowerCase().includes(query) ||
    (a.title || '').toLowerCase().includes(query) ||
    (a.text || '').toLowerCase().includes(query));
});

const total = computed(() => (data.value ? data.value.total : 0));
const groupChips = computed(() => {
  const counts = new Map();
  for (const a of (data.value && data.value.announcements) || []) {
    const g = a.groupId || '';
    if (!g) continue;
    counts.set(g, { g, name: a.groupName || g, n: (counts.get(g)?.n || 0) + 1 });
  }
  return [...counts.values()].sort((x, y) => y.n - x.n).slice(0, 8);
});
const groupFilter = ref('all');
// 新公告标记：localStorage 记录上次查看时间，新增的公告高亮「新」
const lastSeenAt = ref(localStorage.getItem('ga_last_seen') || '');
function isNew(a) {
  return !!a.createdAt && !!lastSeenAt.value && a.createdAt > lastSeenAt.value;
}
function markSeen() {
  const list = (data.value && data.value.announcements) || [];
  if (list.length && list[0].createdAt) {
    try { localStorage.setItem('ga_last_seen', list[0].createdAt); } catch { /* 隐私模式忽略 */ }
    lastSeenAt.value = list[0].createdAt;
    store.annHasNew = false;  // 同步导航徽标
  }
}
watch(() => (data.value && data.value.announcements && data.value.announcements.length) || 0, (n) => { if (n) markSeen(); });

const filtered = computed(() => {
  let list = items.value;
  if (groupFilter.value !== 'all') list = list.filter((a) => (a.groupId || '') === groupFilter.value);
  // 按日期插入分隔项
  const out = [];
  let lastDay = '';
  for (const a of list) {
    const d = date(a.createdAt);
    if (d !== lastDay) { out.push({ __day: d }); lastDay = d; }
    out.push(a);
  }
  return out;
});

function copyAnnouncement(a) {
  const head = [a.groupName, a.title].filter(Boolean).join(' · ');
  copyText((head ? head + '\n' : '') + (a.text || ''), '公告已复制');
}
function toggle(a) {
  expanded.value = expanded.value === a.eventId ? '' : a.eventId;
}
onMounted(load);
</script>

<template>
  <div class="ga">
    <div class="ga-head">
      <h2><i class="pi pi-megaphone"></i> 群组公告</h2>
      <span class="ui-badge-cnt">{{ total }} 条</span>
      <span class="ga-count">WS 推送过的群组公告历史（展开查看全文）</span>
      <div class="ui-search ga-search">
        <i class="pi pi-search ui-search-ico" aria-hidden="true"></i>
        <input v-model="q" class="ga-input" placeholder="搜索群组 / 标题 / 内容…" aria-label="搜索公告" />
        <button v-if="q" type="button" class="ui-search-clear" title="清空搜索" aria-label="清空搜索" @click="q = ''">
          <i class="pi pi-times"></i>
        </button>
      </div>
      <Button size="small" text icon="pi pi-refresh" :loading="loading" title="刷新" @click="load" aria-label="刷新" />
    </div>

    <div v-if="groupChips.length > 1" class="ga-chips" role="group" aria-label="按群组筛选">
      <button class="chip" :class="{ active: groupFilter === 'all' }" :aria-pressed="(groupFilter === 'all').toString()" @click="groupFilter = 'all'">全部</button>
      <button v-for="g in groupChips" :key="g.g" class="chip" :class="{ active: groupFilter === g.g }" :aria-pressed="(groupFilter === g.g).toString()" @click="groupFilter = g.g">{{ g.name }}<span class="chip-n">{{ g.n }}</span></button>
    </div>

    <div v-if="loading && !data" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
    <div v-else-if="loadErr && !filtered.length" role="status" class="empty" style="padding:24px">
      <i class="pi pi-exclamation-triangle empty-icon" aria-hidden="true"></i>
      公告加载失败：{{ loadErr }}
      <div style="margin-top:12px"><Button size="small" icon="pi pi-refresh" label="重试" :loading="loading" @click="load" /></div>
    </div>
    <div v-else-if="!filtered.length" class="empty" style="padding:24px">
      <i class="pi pi-megaphone empty-icon" aria-hidden="true"></i>
      {{ q || groupFilter !== 'all' ? '无匹配公告' : '暂无群组公告历史（群组发布公告后会出现在这里）' }}
    </div>
    <div v-else class="ga-list">
      <div v-for="a in filtered" :key="a.eventId || a.__day" class="ga-item">
        <div v-if="a.__day" class="ga-day"><span>{{ a.__day }}</span></div>
        <template v-else>
          <div class="ga-row" :class="{ open: expanded === a.eventId }" v-clickable="(e) => toggle(a)">
            <img v-if="a.imageUrl" class="ga-gav" :src="a.imageUrl" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
            <div v-else class="ga-gav ga-gav-empty"><i class="pi pi-megaphone"></i></div>
            <div class="ga-info">
              <div class="ga-line">
                <button v-if="a.groupId" type="button" class="ga-group" @click.stop="openGroup(a.groupId)"><i class="pi pi-sitemap"></i> {{ a.groupName || a.groupId }}</button>
                <b class="ga-title" :title="a.title || '（无标题）'">{{ a.title || '（无标题）' }}</b>
                <span v-if="isNew(a)" class="ga-new">新</span>
                <small class="ga-time mono" :title="dateTime(a.createdAt)">{{ time(a.createdAt) }} {{ date(a.createdAt) }}</small>
              </div>
              <small v-if="expanded !== a.eventId && a.text" class="ga-snippet">{{ a.text }}</small>
            </div>
            <i class="pi ga-chev" :class="expanded === a.eventId ? 'pi-chevron-up' : 'pi-chevron-down'" aria-hidden="true"></i>
          </div>
          <div v-if="expanded === a.eventId" class="ga-detail">
            <img v-if="a.imageUrl" class="ga-img" :src="a.imageUrl" alt="" loading="lazy" title="查看原图" v-clickable="(e) => (openImage(a.imageUrl))" @error="(e) => { e.target.style.display = 'none'; }" />
            <p class="ga-text">{{ a.text || '（无内容）' }}</p>
            <div class="ga-copyrow">
              <Button size="small" text icon="pi pi-copy" label="复制全文" @click="copyAnnouncement(a)" />
            </div>
          </div>
        </template>
      </div>
    </div>

    <!-- 公告图片放大预览（lightbox） -->
    <div v-if="previewImg" class="ga-preview" @click.self="closePreview" role="dialog" aria-modal="true" aria-label="图片预览">
      <img :src="previewImg" class="ga-preview-img" alt="公告图片预览" @click.self="closePreview" @error="(e) => { e.target.alt = '图片加载失败（链接可能已过期）'; }" />
      <Button icon="pi pi-times" rounded text class="ga-preview-close" aria-label="关闭预览" @click="closePreview" />
      <a class="ga-preview-open" :href="previewImg" target="_blank" rel="noopener">新标签打开</a>
    </div>
  </div>
</template>

<style scoped>
.ga { padding: 4px; }
.ga-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.ga-count { font-size: 11px; color: var(--text-dim); flex: 1; min-width: 140px; }
.ga-search { width: 210px; }
.ga-input { flex: 1; min-width: 0; height: 100%; background: transparent; border: none; outline: none; color: var(--text); font-size: 13px; font-family: inherit; }
/* 2026-11-24：群组名是用户可控文本，无空格长名会把 chip 撑出容器。允许收缩 + 长词折行 */
.ga-chips { display: flex; gap: 5px; flex-wrap: wrap; margin-bottom: 10px; }
.ga-chips .chip { max-width: 100%; min-width: 0; overflow-wrap: anywhere; white-space: normal; text-align: left; }

.ga-day { display: flex; align-items: center; gap: 10px; margin: 12px 0 4px; font-size: 11px; font-weight: 600; color: var(--text-dim); }
.ga-day span { background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 999px; padding: 2px 10px; line-height: 16px; }
.ga-day::after { content: ''; flex: 1; height: 1px; background: var(--border-soft); }
.ga-list { display: flex; flex-direction: column; gap: 6px; }
.ga-item { display: flex; flex-direction: column; gap: 5px; }
.ga-row { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; background: var(--surface); border: 1px solid var(--border-soft); cursor: pointer; text-align: left; width: 100%; color: inherit; font-family: inherit; transition: border-color 0.12s, background 0.12s; }
.ga-row:hover { border-color: var(--accent); }
.ga-row.open { border-color: var(--accent); border-left: 3px solid var(--accent); background: color-mix(in srgb, var(--accent) 4%, var(--surface)); }
.ga-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.ga-info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4px; }
.ga-line { display: flex; align-items: center; gap: 8px; min-width: 0; flex-wrap: wrap; }
/* 公告行群封面小头像（群组名左边） */
.ga-gav { width: 42px; height: 42px; border-radius: 10px; object-fit: cover; flex: none; background: var(--surface-2); }
.ga-gav-empty { display: flex; align-items: center; justify-content: center; color: var(--accent); font-size: 16px; border: 1px solid var(--border-soft); }
.ga-group { background: var(--surface-2); border: 1px solid var(--border); color: var(--accent); border-radius: 999px; padding: 2px 9px; font-size: 11px; cursor: pointer; flex: none; display: inline-flex; align-items: center; gap: 4px; font-family: inherit; }
.ga-group:hover { border-color: var(--accent); }
.ga-title { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; flex: 1 1 140px; }
.ga-new { flex: none; background: var(--danger); color: var(--on-overlay); font-size: 10px; border-radius: 4px; padding: 0 5px; line-height: 15px; font-weight: 700; }
.ga-time { font-size: 11px; color: var(--text-dim); margin-left: auto; flex: none; }
.ga-snippet { font-size: 12px; color: var(--text-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ga-chev { color: var(--text-dim); font-size: 12px; flex: none; }
.ga-detail { background: var(--surface-2); border: 1px solid var(--border-soft); border-left: 3px solid color-mix(in srgb, var(--accent) 45%, var(--border-soft)); border-radius: 10px; padding: 14px 16px; margin-left: 20px; display: flex; flex-direction: column; gap: 10px; }
.ga-text { font-size: 13px; line-height: 1.7; margin: 0; white-space: pre-wrap; word-break: break-word; color: var(--text); }
.ga-copyrow { display: flex; justify-content: flex-end; padding-top: 6px; border-top: 1px dashed var(--border-soft); }
/* 公告封面大图 + 放大预览遮罩 */
.ga-img { display: block; max-width: 100%; max-height: 260px; border-radius: 8px; object-fit: contain; cursor: zoom-in; border: 1px solid var(--border-soft); }
.ga-preview { position: fixed; inset: 0; z-index: 3000; background: var(--overlay); display: flex; align-items: center; justify-content: center; padding: 24px; }
.ga-preview-img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 6px; box-shadow: 0 8px 40px var(--shadow-strong); }
.ga-preview-close { position: fixed; top: 14px; right: 14px; color: var(--on-overlay); background: var(--on-overlay-chip); }
.ga-preview-open { position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%); color: var(--on-overlay); font-size: 12px; background: var(--on-overlay-chip-2); padding: 6px 14px; border-radius: 999px; text-decoration: none; }
.ga-preview-open:hover { background: var(--on-overlay-chip-hover); }

@media (max-width: 899px) {
  .ga-group { padding: 4px 12px; font-size: 12px; min-height: 32px; }
  .ga-search { width: 100%; order: 3; }
  .ga-detail { margin-left: 0; }
}
</style>
