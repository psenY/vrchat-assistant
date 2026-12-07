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
const blocked = ref([]);
const muted = ref([]);
const loading = ref(false);
const acting = ref('');
// 2026-11-17 第 55 轮：后端在 VRChat 端点失败时返回 { blocked: null, muted: null }（不是 []）。
// 实测 /auth/user/blocked 与 /auth/user/muted 稳定 404（VRChat 已改端点），
// 而前端 (r && r.blocked) || [] 把 null 变成 [] ⇒ 界面显示「暂无屏蔽记录」，
// 把「接口不可用」说成「你没有屏蔽任何人」。
// 2026-12-07：后端数据源已改为 GET /auth/user/playermoderations?type=block|mute
// （server/routes/avatars.js），不再请求那两个 404 端点。此处 null/undefined 判据保留——
// 上游仍可能整体失败（限流/网络/401），此时必须继续走错误态而不是空态。
const loadErr = ref('');

const list = computed(() => (tab.value === 'blocked' ? blocked.value : muted.value));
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
    // 2026-11-17 第 72 轮：acceptLabel 从「确认」改为具体动作，与其余 6 处确认弹窗一致
    // （AvatarsView/FavoritesView 用「取消收藏」、PrintsView 用「删除」、XWorldsView 用「移除」）——
    // 「确认」不告诉用户点下去会发生什么。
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
      <span class="md-count">黑名单 / 静音列表 · 后端 30 分钟缓存</span>
      <Button size="small" text icon="pi pi-refresh" :loading="loading" title="刷新" @click="load" aria-label="刷新" />
    </div>

    <div class="md-chips" role="group" aria-label="列表筛选">
      <button class="chip" :class="{ active: tab === 'blocked' }" :aria-pressed="(tab === 'blocked').toString()" @click="tab = 'blocked'">黑名单 ({{ blocked.length }})</button>
      <button class="chip" :class="{ active: tab === 'muted' }" :aria-pressed="(tab === 'muted').toString()" @click="tab = 'muted'">静音列表 ({{ muted.length }})</button>
    </div>

    <div v-if="loading && !list.length" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
    <!-- 2026-11-17 第 55 轮：错误态插在空态之前。后端返回 null（上游 404）时，
         旧代码把 null 变成 [] ⇒ 显示「暂无屏蔽记录」，把「接口不可用」说成「你没屏蔽人」。 -->
    <div v-else-if="loadErr" role="status" class="empty" style="padding:24px">
      <i class="pi pi-exclamation-triangle empty-icon" aria-hidden="true"></i>
      屏蔽列表加载失败：{{ loadErr }}
      <div style="margin-top:12px"><Button size="small" icon="pi pi-refresh" label="重试" :loading="loading" @click="load" /></div>
    </div>
    <div v-else-if="!list.length" class="empty" style="padding:24px">暂无{{ kindLabel }}记录——在 VRChat 里{{ kindLabel === '屏蔽' ? '屏蔽' : '静音' }}玩家后会显示在这里</div>
    <div v-else class="md-list">
      <div v-for="x in list" :key="x.userId" class="md-row">
        <span class="md-dot" v-bind="dot(x.trustLevel)" :title="x.trustLevel || ''"></span>
        <Avatar :image="x.avatarImageUrl || ''" :label="avatarLabel(x.avatarImageUrl, x.displayName)" shape="circle" size="normal" />
        <button class="md-info" @click="openUser(x.userId)">
          <b class="md-name" :title="x.displayName || x.userId">{{ x.displayName || x.userId }}</b>
          <small class="md-sub" :title="x.userId">{{ x.userId }} · {{ statusLabels[x.status] || x.status || '' }}</small>
        </button>
        <Button size="small" severity="danger" text :loading="acting === x.userId + ':' + (tab === 'blocked' ? 'block' : 'mute')" label="解除" @click="remove(x)" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.md { padding: 4px; }
.md-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.md-count { font-size: 11px; color: var(--text-dim); flex: 1; }
.md-chips { display: flex; align-items: center; gap: 6px; margin-bottom: 12px; overflow-x: auto; scrollbar-width: none; }
.md-chips::-webkit-scrollbar { display: none; }




.md-list { display: flex; flex-direction: column; gap: 4px; }
.md-row { display: flex; align-items: center; gap: 10px; padding: 6px 8px; border-radius: 8px; background: var(--surface); border: 1px solid var(--border-soft); }
.md-row:hover { border-color: var(--accent); }
.md-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--text-dim); }
.md-info { min-width: 0; flex: 1; text-align: left; background: none; border: none; padding: 0; color: inherit; font-family: inherit; cursor: pointer; }
.md-info:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-radius: 4px; }
.md-name { font-size: 13px; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.md-sub { font-size: 11px; color: var(--text-dim); display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }


@media (max-width: 899px) {
  .md-chips { flex-wrap: wrap; }
}
</style>
