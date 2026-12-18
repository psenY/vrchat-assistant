<script setup>
import { computed, ref, watch } from 'vue';
import { store, closeInstance, openWorld, openUser, copyText } from '../store.js';
import { get } from '../api.js';
import { parseLoc, instanceLabel, locLabelFull, avatarLabel, trustColor, statusLabels } from '../utils.js';
import { createSeqGuard } from '../utils/seq-guard.js';

const visible = computed({
  get: () => !!store.instanceModal,
  set: (v) => { if (!v) closeInstance(); },
});

const inst = computed(() => {
  const m = store.instanceModal;
  if (!m || !m.location) return null;
  const p = parseLoc(m.location);
  if (!p) return null;
  // 同位置的好友（在线且 location 一致）
  const members = (store.friends || []).filter((f) => f.isOnline && f.location === m.location);
  // 世界名/图：从同位置好友或自己取
  const sample = members[0] || (store.me && store.me.location === m.location ? store.me : null);
  return {
    location: m.location,
    worldId: p.worldId || '',
    worldName: (sample && sample.worldName) || '',
    worldImageUrl: (sample && sample.worldImageUrl) || '',
    accessType: p.type || '',
    typeLabel: instanceLabel(p.type),
    region: p.region ? p.region.toUpperCase() : '',
    instanceId: p.instanceId || '',
    members,
  };
});

function accessTone(t) {
  if (t === 'public') return 'pub';
  if (t === 'group') return 'grp';
  if (t === 'private' || t === 'invite+' || t === 'invite') return 'priv';
  if (t === 'hidden' || t === 'friends+' || t === 'friends') return 'friends';
  return 'def';
}

// 实例详情（房主/容量/在线用户）
const detail = ref(null);
const detailLoading = ref(false);
const detailGuard = createSeqGuard();
const playerCount = computed(() => (detail.value && Array.isArray(detail.value.users) ? detail.value.users.length : (inst.value ? inst.value.members.length : 0)));
const capacity = computed(() => (detail.value && detail.value.capacity) || 0);
const capRatio = computed(() => (capacity.value > 0 ? Math.min(100, Math.round((playerCount.value / capacity.value) * 100)) : 0));
const capWarn = computed(() => capacity.value > 0 && capRatio.value >= 85);
watch(() => store.instanceModal, async (m) => {
  detail.value = null;
  if (!m || !m.location) {
    detailGuard.begin('');
    detailLoading.value = false;
    return;
  }
  const rec = detailGuard.begin(m.location);
  detailLoading.value = true;
  try {
    const d = await get(`/api/dashboard/instance?location=${encodeURIComponent(m.location)}`);
    if (!detailGuard.isCurrent(rec)) return;
    if (!d.error) detail.value = d;
  } catch { /* 保持空 */ }
  finally {
    if (detailGuard.isCurrent(rec)) detailLoading.value = false;
  }
});
</script>

<template>
  <Dialog v-model:visible="visible" header="房间信息" :style="{ width: 'min(480px, 92vw)' }" :dismissable-mask="true" :modal="true" :closeOnEscape="true">
    <div v-if="inst" class="inst">
      <!-- 统一头部：世界缩略图 + 权限/区域标签 + 复制位置 -->
      <div class="inst-hero">
        <div class="inst-world" v-clickable="(e) => (openWorld(inst.worldId))">
          <img v-if="inst.worldImageUrl" :src="inst.worldImageUrl" class="inst-img" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
          <div v-else class="inst-img inst-img-empty"><i class="pi pi-globe" aria-hidden="true"></i></div>
          <div class="inst-wtext">
            <!-- 2026-11-17：与侧栏分组同一口径（参照 VRCX getLocationText）——
                 有 worldId 却查不到名字时显示 worldId 本身，不乱造「未公开」标签；
                 worldId 与标题相同时不重复显示小字。 -->
            <b>{{ inst.worldName || inst.worldId || '未知世界' }}</b>
            <small v-if="inst.worldName && inst.worldId !== inst.worldName" class="mono">{{ inst.worldId }}</small>
          </div>
          <i class="pi pi-angle-right inst-go" aria-hidden="true"></i>
        </div>
        <div class="inst-meta">
          <span class="inst-badge" :class="'tone-' + accessTone(inst.accessType)">{{ inst.typeLabel || '房间' }}</span>
          <span v-if="inst.region" class="inst-tag">{{ inst.region }}</span>
          <span v-if="detail && detail.displayName && detail.displayName !== inst.instanceId" class="inst-tag inst-title-tag">{{ detail.displayName }}</span>
          <span class="inst-tag mono">房间 {{ inst.instanceId }}</span>
          <Button class="inst-copy-loc" icon="pi pi-copy" label="复制位置" text size="small" aria-label="复制房间位置" @click="copyText(inst.location, '房间位置已复制')" />
        </div>
      </div>
      <!-- 房主（实例详情） -->
      <div v-if="detail && detail.ownerId" class="inst-owner-row" v-clickable="(e) => (openUser(detail.ownerId))" >
        <img v-if="detail.ownerAvatar" :src="detail.ownerAvatar" class="io-av" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
        <i v-else class="pi pi-user io-ic" aria-hidden="true"></i>
        <div class="io-text">
          <b>{{ detail.ownerName || detail.ownerId.slice(0, 8) + '…' }}</b>
          <small class="text-dim">房主</small>
        </div>
      </div>
      <!-- 容量进度条 + 本房间用户（实例详情全量，失败兜底好友） -->
      <div class="inst-sec-row">
        <span class="inst-sec">本房间用户{{ playerCount ? '（' + playerCount + (capacity ? ' / ' + capacity : '') + '）' : '' }}</span>
        <span v-if="capacity" class="inst-cap-pct mono">{{ capRatio }}%</span>
      </div>
      <div v-if="capacity" class="inst-cap-track" :title="`房间容量 ${playerCount} / ${capacity}`">
        <div class="inst-cap-fill" :class="{ 'cap-warn': capWarn }" :style="{ width: capRatio + '%' }"></div>
      </div>
      <div v-if="detailLoading" class="inst-empty">加载中…</div>
      <div v-else-if="detail && detail.users && detail.users.length" class="mini-list inst-list-scroll">
        <div v-for="u in detail.users" :key="u.id" class="mini-row" v-clickable="(e) => (openUser(u.id))" >
          <Avatar :image="u.avatarUrl" shape="circle" size="small" :label="avatarLabel(u.avatarUrl, u.displayName)" />
          <div class="im-text">
            <b :style="{ color: trustColor(u.trustLevel) }" :title="store.nicknameMap[u.id] || u.displayName || '?'">{{ store.nicknameMap[u.id] || u.displayName || '?' }}</b>
          </div>
        </div>
      </div>
      <div v-else-if="inst.members.length" class="mini-list inst-list-scroll">
        <div v-for="f in inst.members" :key="f.userId" class="mini-row" v-clickable="(e) => (openUser(f.userId))" >
          <Avatar :image="f.userIcon || f.avatarUrl" shape="circle" size="small" :label="avatarLabel(f.userIcon || f.avatarUrl, f.displayName)" />
          <div class="im-text">
            <b :style="{ color: trustColor(f.trustLevel) }" :title="store.nicknameMap[f.userId] || f.displayName || '?'">{{ store.nicknameMap[f.userId] || f.displayName || '?' }}</b>
            <small>{{ f.statusDescription || statusLabels[f.status] || '在线' }}</small>
          </div>
        </div>
      </div>
      <div v-else class="inst-empty">暂无其他用户在此房间</div>
    </div>
  </Dialog>
</template>

<style scoped>
.inst { display: flex; flex-direction: column; gap: 10px; }
.inst-hero {
  display: flex;
  flex-direction: column;
  gap: 8px;
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
  border-radius: var(--radius);
  padding: 10px;
}
.inst-world {
  display: flex;
  align-items: center;
  gap: 10px;
  border-radius: 8px;
  padding: 4px;
  cursor: pointer;
  transition: background 0.12s;
}
.inst-world:hover { background: var(--surface-3); }
.inst-img { width: 52px; height: 52px; object-fit: cover; border-radius: 8px; flex: none; border: 1px solid var(--border); background: var(--surface-3); }
.inst-img-empty { display: flex; align-items: center; justify-content: center; color: var(--text-dim); font-size: 18px; }
.inst-wtext { min-width: 0; flex: 1; }
.inst-wtext b { display: block; font-size: 14px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.inst-wtext small { color: var(--text-dim); font-size: 11px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
.inst-go { color: var(--text-dim); flex: none; }
.inst-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.inst-badge {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 9px;
  border-radius: 999px;
  line-height: 16px;
}
.inst-badge.tone-pub { background: color-mix(in srgb, var(--ok) 18%, transparent); color: var(--ok); border: 1px solid color-mix(in srgb, var(--ok) 35%, transparent); }
.inst-badge.tone-friends { background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--accent); border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent); }
.inst-badge.tone-priv { background: color-mix(in srgb, var(--warn) 18%, transparent); color: var(--warn); border: 1px solid color-mix(in srgb, var(--warn) 35%, transparent); }
.inst-badge.tone-grp { background: color-mix(in srgb, var(--accent-2) 18%, transparent); color: var(--accent-2); border: 1px solid color-mix(in srgb, var(--accent-2) 35%, transparent); }
.inst-badge.tone-def { background: var(--surface-3); color: var(--text); border: 1px solid var(--border); }
.inst-title-tag { color: var(--accent-2); font-weight: 600; }
.inst-copy-loc { margin-left: auto; }
.inst-owner-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
  border-radius: 8px;
  cursor: pointer;
  transition: border-color 0.12s;
}
.inst-owner-row:hover { border-color: var(--accent); }
.io-av { width: 28px; height: 28px; border-radius: 50%; object-fit: cover; flex: none; }
.io-ic { color: var(--text-dim); flex: none; }
.io-text { display: flex; flex-direction: column; line-height: 1.3; }
.io-text b { font-size: 13px; }
.io-text small { font-size: 11px; }
.inst-tag {
  font-size: 11px;
  color: var(--text);
  background: var(--surface-3);
  border: 1px solid var(--border);
  padding: 2px 9px;
  border-radius: 999px;
  line-height: 16px;
}
.inst-sec-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.inst-sec { font-size: 11px; font-weight: 700; color: var(--text-dim); text-transform: uppercase; letter-spacing: 0.4px; }
.inst-cap-pct { font-size: 11px; color: var(--text-dim); }
.inst-cap-track { height: 6px; border-radius: 999px; background: var(--surface-3); overflow: hidden; }
.inst-cap-fill { height: 100%; border-radius: 999px; background: var(--accent); transition: width 0.2s ease; }
.inst-cap-fill.cap-warn { background: var(--warn); }
.inst-empty { color: var(--text-dim); font-size: 12px; padding: 6px 2px; }
.mini-list { display: flex; flex-direction: column; gap: 4px; }
.inst-list-scroll { max-height: 240px; overflow-y: auto; }
.mini-row { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 6px; cursor: pointer; font-size: 12px; }
.mini-row:hover { background: var(--surface-2); }
.im-text { min-width: 0; flex: 1; }
.im-text b { display: block; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.im-text small { display: block; color: var(--text-dim); font-size: 10px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
