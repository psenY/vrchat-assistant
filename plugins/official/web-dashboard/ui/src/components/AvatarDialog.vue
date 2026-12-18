<script setup>
import { ref, computed } from 'vue';
import { store, closeAvatar, copyText, openPreview } from '../store.js';
import { get } from '../api.js';
import { createSeqGuard } from '../utils/seq-guard.js';

const visible = computed({
  get: () => !!store.avatarModal,
  set: (v) => { if (!v) closeAvatar(); },
});

const data = ref(null);
const loadError = ref('');
const loading = ref(false);

// 弹窗打开时按 avatarId 拉详情（缓存 5 分钟）
const avatarId = computed(() => (store.avatarModal && (store.avatarModal.avatarId || store.avatarModal)) || '');

const loadGuard = createSeqGuard();
async function load() {
  if (!avatarId.value) return;
  // 竞态守卫（2026-11-17）：弹窗可切换对象（点开模型 A 的详情 → 未等响应就点开 B）。
  // 原实现 await 后直接赋值，先发出的请求后返回会把 A 的数据写进 B 的界面。
  const rec = loadGuard.begin(avatarId.value);
  loading.value = true;
  loadError.value = '';
  try {
    const r = await get(`/api/dashboard/avatar?avatarId=${encodeURIComponent(rec.key)}`);
    if (!loadGuard.isCurrent(rec) || avatarId.value !== rec.key) return;   // 过期 ⇒ 丢弃
    if (r && r.error) throw new Error(r.error);
    data.value = r && r.avatarId ? r : null;
    if (!data.value) throw new Error('模型不存在');
  } catch (e) {
    if (!loadGuard.isCurrent(rec) || avatarId.value !== rec.key) return;
    loadError.value = String(e.message || e);
    data.value = null;
  } finally {
    if (loadGuard.isCurrent(rec)) loading.value = false;
  }
}

// 打开 VRChat 模型页（网页版模型链接）
function openVrcPage() {
  window.open(`https://vrchat.com/home/avatar/${avatarId.value}`, '_blank', 'noopener');
}

function copyId() {
  copyText(avatarId.value, '模型 ID 已复制');
}
</script>

<template>
  <Dialog v-model:visible="visible" :header="data && data.name ? '模型 · ' + data.name : '模型详情'" :style="{ width: 'min(520px, 92vw)' }"
    :dismissable-mask="true" :modal="true" :closeOnEscape="true" @show="load">
    <div v-if="loading" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
    <div v-else-if="loadError" role="status" class="empty" style="padding:20px">
      <i class="pi pi-id-card empty-icon" aria-hidden="true"></i>
      模型加载失败：{{ loadError }}
      <div style="margin-top:12px"><Button size="small" icon="pi pi-refresh" label="重试" :loading="loading" @click="load" /></div>
    </div>
    <div v-else-if="data" class="avd-body">
      <button v-if="data.imageUrl" type="button" class="avd-preview" title="查看大图" @click="openPreview(data.imageUrl)">
        <img :src="data.imageUrl" :alt="data.name || '模型预览'" class="avd-img" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
        <span class="avd-zoom" aria-hidden="true"><i class="pi pi-search-plus"></i></span>
      </button>
      <div v-else class="avd-noimg"><i class="pi pi-id-card" aria-hidden="true"></i></div>
      <div v-if="data.description" class="avd-desc">{{ data.description }}</div>
      <div class="facts">
        <div class="facts-group">概览</div>
        <div class="fact"><span>作者</span><span>{{ data.authorName || '—' }}</span></div>
        <div class="fact">
          <span>公开状态</span>
          <span>
            <span v-if="data.releaseStatus" class="avd-badge" :class="data.releaseStatus === 'public' ? 'pub' : 'priv'">
              {{ data.releaseStatus === 'public' ? '公开' : (data.releaseStatus === 'private' ? '私密' : data.releaseStatus) }}
            </span>
            <span v-else>—</span>
          </span>
        </div>
        <div class="fact"><span>版本</span><span>{{ data.version ? 'v' + data.version : '—' }}</span></div>
        <div class="fact"><span>Unity</span><span class="mono">{{ data.unityVersion || '—' }}</span></div>
        <div class="fact fact-wide">
          <span>模型 ID</span>
          <span class="avd-id-cell">
            <code class="mono avd-id">{{ data.avatarId }}</code>
            <Button icon="pi pi-copy" text size="small" rounded aria-label="复制模型 ID" title="复制模型 ID" @click="copyId" />
          </span>
        </div>
        <template v-if="data.tags && data.tags.length">
          <div class="facts-group">标签</div>
          <div class="fact fact-wide">
            <span>标签</span>
            <span class="avd-tags">
              <span v-for="tg in data.tags.slice(0, 8)" :key="tg" class="chip avd-tag">{{ tg.replace(/^avatar_/, '').replace(/_/g, ' ') }}</span>
              <span v-if="data.tags.length > 8" class="avd-tmore">+{{ data.tags.length - 8 }}</span>
            </span>
          </div>
        </template>
      </div>
      <div class="avd-actions">
        <Button size="small" icon="pi pi-copy" label="复制 ID" outlined @click="copyId" />
        <Button size="small" icon="pi pi-external-link" label="打开 VRChat 页" @click="openVrcPage" />
      </div>
    </div>
  </Dialog>
</template>

<style scoped>
.avd-body { display: flex; flex-direction: column; gap: 12px; }
.avd-preview {
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  overflow: hidden;
  background: var(--surface-2);
  cursor: pointer;
  transition: border-color 0.12s;
}
.avd-preview:hover { border-color: var(--accent); }
.avd-img { width: 100%; max-height: 220px; object-fit: cover; display: block; }
.avd-zoom {
  position: absolute;
  right: 8px;
  bottom: 8px;
  width: 28px;
  height: 28px;
  border-radius: 999px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--overlay-soft);
  color: var(--on-overlay);
  font-size: 12px;
  pointer-events: none;
  transition: background 0.12s, transform 0.12s;
}
.avd-preview:hover .avd-zoom { background: var(--overlay); transform: scale(1.06); }
.avd-noimg { height: 120px; display: flex; align-items: center; justify-content: center; font-size: 28px; color: var(--text-dim); background: var(--surface-2); border-radius: var(--radius); border: 1px dashed var(--border); }
.avd-desc { font-size: 12px; color: var(--text-dim); background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 8px; padding: 10px 12px; line-height: 1.6; max-height: 96px; overflow-y: auto; white-space: pre-wrap; }
.avd-id-cell { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.avd-id { font-size: 11px; color: var(--text-dim); word-break: break-all; }
.avd-badge { display: inline-flex; align-items: center; padding: 1px 8px; border-radius: 999px; font-size: 11px; line-height: 16px; font-weight: 600; }
.avd-badge.pub { background: color-mix(in srgb, var(--ok) 18%, transparent); color: var(--ok); border: 1px solid color-mix(in srgb, var(--ok) 35%, transparent); }
.avd-badge.priv { background: color-mix(in srgb, var(--warn) 18%, transparent); color: var(--warn); border: 1px solid color-mix(in srgb, var(--warn) 35%, transparent); }
.avd-tags { display: flex; flex-wrap: wrap; gap: 4px; min-width: 0; }
.avd-tag { height: 22px; padding: 2px 8px; font-size: 10px; }
.avd-tmore { font-size: 10px; color: var(--text-dim); align-self: center; }
.avd-actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; padding-top: 8px; border-top: 1px solid var(--border-soft); }
</style>
