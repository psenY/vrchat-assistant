<script setup>
import { ref, onMounted, computed } from 'vue';
import { get, post } from '../api.js';
import { trustColor, avatarLabel, statusLabels } from '../utils.js';
import { openUser } from '../store.js';
import { toast } from '../toast.js';
import { confirm } from '../confirm.js';

// 屏蔽管理（对齐 VRCX Moderation）：黑名单 / 静音列表，可解除（按 userId+type，
// VRChat 无按 moderationId 删除端点，PUT /auth/user/unplayermoderate）。
const tab = ref('blocked');
const q = ref('');
const blocked = ref([]);
const muted = ref([]);
const loading = ref(false);
const acting = ref('');
// 2026-11-17 第 55 轮：后端在 VRChat 端点失败时返回 { blocked: null, muted: null }（不是 []）。
// 上游仍可能整体失败（限流/网络/401），此时必须继续走错误态而不是空态。
const loadErr = ref('');

const list = computed(() => (tab.value === 'blocked' ? blocked.value : muted.value));
const filtered = computed(() => {
  const kw = q.value.trim().toLowerCase();
  if (!kw) return list.value;
  return list.value.filter((x) =>
    String(x.displayName || '').toLowerCase().includes(kw) ||
    String(x.userId || '').toLowerCase().includes(kw)
  );
});
const kindLabel = computed(() => (tab.value === 'blocked' ? '屏蔽' : '静音'));

async function load() {
  if (loading.value) return;
  loading.value = true;
  loadErr.value = '';
  try {
    const r = await get('/api/dashboard/moderation');
    if (r && r.error) throw new Error(String(r.error));
    // null = 上游端点失败（≠ [] 表示确实没有）⇒ 不写正常态，走错误态
    const bNull = !r || r.blocked === null || r.blocked === undefined;
    const mNull = !r || r.muted === null || r.muted === undefined;
    if (bNull && mNull) {
      loadErr.value = 'VRChat 屏蔽/静音接口暂不可用（后端返回空）';
      return;
    }
    if (!bNull) blocked.value = Array.isArray(r.blocked) ? r.blocked : [];
    if (!mNull) muted.value = Array.isArray(r.muted) ? r.muted : [];
  } catch (e) {
    loadErr.value = String((e && e.message) || e);
    toast('加载屏蔽列表失败：' + ((e && e.message) || e), 'error');
  } finally {
    loading.value = false;
  }
}

async function remove(x) {
  const type = tab.value === 'blocked' ? 'block' : 'mute';
  if (!await confirm({ message: `确认解除对「${x.displayName || x.userId}」的${kindLabel.value}？解除后需在 VRChat 里重新操作才能恢复。`, header: '解除屏蔽', acceptLabel: '解除' })) return;
  const key = x.userId + ':' + type;
  if (acting.value === key) return;
  acting.value = key;
  try {
    const r = await post('/api/dashboard/moderation/delete', { userId: x.userId, type });
    if (r && r.ok) {
      toast(`已解除${kindLabel.value}`, 'success');
      const arr = tab.value === 'blocked' ? blocked : muted;
      arr.value = arr.value.filter((i) => i.userId !== x.userId);
    } else {
      toast((r && r.error) || '解除失败', 'error');
    }
  } catch (e) {
    toast('解除失败：' + (e.message || e), 'error');
  } finally {
    acting.value = '';
  }
}

const dot = (t) => {
  const c = trustColor(t);
  return c ? { style: { background: c } } : {};
};

onMounted(load);
</script>

<template>
  <div class="md">
    <div class="md-head">
      <h2><i class="pi pi-ban"></i> 屏蔽管理</h2>
      <span class="ui-badge-cnt md-count">{{ list.length }} 条</span>
      <span class="ui-page-sub md-sub">黑名单与静音玩家列表 · 30 分钟缓存</span>
      <Button size="small" text icon="pi pi-refresh" :loading="loading" title="刷新" @click="load" aria-label="刷新" />
    </div>

    <div class="ui-toolbar">
      <div class="ui-seg md-chips" role="group" aria-label="列表筛选">
        <button type="button" class="ui-seg-btn" :class="{ active: tab === 'blocked' }" :aria-pressed="(tab === 'blocked').toString()" @click="tab = 'blocked'">黑名单 ({{ blocked.length }})</button>
        <button type="button" class="ui-seg-btn" :class="{ active: tab === 'muted' }" :aria-pressed="(tab === 'muted').toString()" @click="tab = 'muted'">静音列表 ({{ muted.length }})</button>
      </div>
      <div class="ui-search md-search">
        <i class="pi pi-search ui-search-ico" aria-hidden="true"></i>
        <input
          v-model="q"
          type="text"
          class="md-filter-input"
          placeholder="按玩家名或 usr_ ID 筛选…"
          aria-label="筛选屏蔽记录"
        />
        <button
          v-if="q"
          type="button"
          class="ui-search-clear"
          aria-label="清空筛选"
          title="清空"
          @click="q = ''"
        >
          <i class="pi pi-times"></i>
        </button>
      </div>
    </div>

    <div v-if="loading && !list.length" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
    <!-- 2026-11-17 第 55 轮：错误态插在空态之前 -->
    <div v-else-if="loadErr" role="status" class="empty" style="padding:24px">
      <i class="pi pi-exclamation-triangle empty-icon" aria-hidden="true"></i>
      屏蔽列表加载失败：{{ loadErr }}
      <div style="margin-top:12px"><Button size="small" icon="pi pi-refresh" label="重试" :loading="loading" @click="load" /></div>
    </div>
    <div v-else-if="!list.length" class="empty" style="padding:24px">暂无{{ kindLabel }}记录——在 VRChat 里{{ kindLabel === '屏蔽' ? '屏蔽' : '静音' }}玩家后会显示在这里</div>
    <div v-else-if="!filtered.length" class="empty" style="padding:24px">
      没有匹配「{{ q }}」的{{ kindLabel }}记录——请尝试更换关键词或清除筛选
      <div class="md-clear-wrap"><Button size="small" icon="pi pi-filter-slash" label="清除筛选" @click="q = ''" /></div>
    </div>
    <div v-else class="md-list">
      <div
        v-for="x in filtered"
        :key="x.userId"
        class="md-row"
        v-clickable="() => openUser(x.userId)"
      >
        <div class="md-top">
          <span class="md-dot" v-bind="dot(x.trustLevel)" :title="x.trustLevel || ''"></span>
          <Avatar :image="x.avatarImageUrl || ''" :label="avatarLabel(x.avatarImageUrl, x.displayName)" shape="circle" size="normal" />
          <div class="md-info">
            <b class="md-name" :title="x.displayName || x.userId">{{ x.displayName || x.userId }}</b>
            <small class="md-sub mono" :title="x.userId + ((statusLabels[x.status] || x.status) ? ' · ' + (statusLabels[x.status] || x.status) : '')">
              {{ x.userId }}<template v-if="statusLabels[x.status] || x.status"> · {{ statusLabels[x.status] || x.status }}</template>
            </small>
          </div>
        </div>
        <div class="md-foot">
          <span class="md-kind-badge" :class="tab === 'blocked' ? 'is-block' : 'is-mute'">
            <i class="pi" :class="tab === 'blocked' ? 'pi-ban' : 'pi-volume-off'" aria-hidden="true"></i>
            {{ tab === 'blocked' ? '已屏蔽' : '已静音' }}
          </span>
          <Button
            size="small"
            severity="danger"
            text
            :loading="acting === x.userId + ':' + (tab === 'blocked' ? 'block' : 'mute')"
            label="解除"
            @click.stop="remove(x)"
          />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.md { padding: 4px; }
.md-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.md-count { flex: none; }
.md-head .md-sub { flex: 1; min-width: 120px; }
.md-chips { overflow-x: auto; scrollbar-width: none; flex: none; }
.md-chips::-webkit-scrollbar { display: none; }
.md-search { flex: 1 1 200px; max-width: 340px; margin-left: auto; }
.md-filter-input { flex: 1; min-width: 0; }

.md-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 8px;
}
.md-row {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  cursor: pointer;
  transition: border-color 0.14s, background 0.14s, transform 0.12s, box-shadow 0.14s;
}
.md-row:hover {
  border-color: var(--accent);
  background: var(--surface-2);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px var(--shadow-soft);
}
.md-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.md-top {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}
.md-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--text-dim); }
.md-info {
  min-width: 0;
  flex: 1;
}
.md-name { font-size: 13px; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.md-info .md-sub { font-size: 11px; color: var(--text-dim); display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 2px; }
.md-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid var(--border-soft);
}

.md-kind-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 999px;
  flex: none;
  border: 1px solid var(--border-soft);
}
.md-kind-badge .pi { font-size: 10px; }
.md-kind-badge.is-block {
  color: var(--danger);
  background: color-mix(in srgb, var(--danger) 12%, var(--surface-2));
  border-color: color-mix(in srgb, var(--danger) 30%, var(--border));
}
.md-kind-badge.is-mute {
  color: var(--warn);
  background: color-mix(in srgb, var(--warn) 12%, var(--surface-2));
  border-color: color-mix(in srgb, var(--warn) 30%, var(--border));
}
.md-clear-wrap { margin-top: 10px; }

@media (max-width: 899px) {
  .md-chips { flex-wrap: nowrap; }
  .md-search { max-width: none; width: 100%; margin-left: 0; }
}
</style>
