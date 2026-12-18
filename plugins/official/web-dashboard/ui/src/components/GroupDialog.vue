<script setup>
import { ref, computed, watch } from 'vue';
import { store, closeGroup, copyText, openWorld } from '../store.js';
import { get, imgUrl } from '../api.js';
import { date } from '../utils.js';
import { createSeqGuard } from '../utils/seq-guard.js';

const visible = computed({
  get: () => !!store.groupModal,
  set: (v) => { if (!v) closeGroup(); },
});

const g = ref({});
const announcements = ref([]);
const posts = ref([]);
const hasPosts = computed(() => posts.value.length > 0);
const loading = ref(false);
const loadErr = ref('');   // 2026-11-17 第 174 轮：持久错误态
const tab = ref('ann');

const loadGuard = createSeqGuard();
watch(() => store.groupModal, (m) => {
  if (m) loadGroup();
  else {
    loadGuard.begin('');
    loading.value = false;
  }
});

async function loadGroup() {
  const gid = typeof store.groupModal === 'string' ? store.groupModal : (store.groupModal && store.groupModal.groupId);
  if (!gid) return;
  // 竞态守卫（2026-11-17）：弹窗可切换群组，先发出的请求后返回会把 A 的数据写进 B。
  // 每次切换先重置旧字段，避免切目标时短暂残余上一群组的信息。
  g.value = {};
  announcements.value = [];
  posts.value = [];
  loadErr.value = '';
  tab.value = 'ann';
  const rec = loadGuard.begin(gid);
  loading.value = true;
  try {
    // 2026-11-17 第 53 轮：三路此前用 Promise.allSettled —— **都发出去了但都要等最慢的**。
    // 生产实测：group 6.43s、group-announcements 0.003s、group-posts 0.37s。
    // 公告 3ms 就好了，却要等群组信息 6.4s 才显示。
    // 改为各自落位（第 50-52 轮同一条线）：谁先回来谁先渲染，序号校验保留在每条里。
    const fails = [];
    const land = async (url, assign) => {
      try {
        const v = await get(url);
        if (!loadGuard.isCurrent(rec)) return;   // 已切换到别的群组 ⇒ 丢弃这一路
        // 后端失败可能以 error 字段或 message 报错表达（HTTP 仍是 200）⇒ 不写正常态
        if (v && !v.error && !(v.message && /失败|error|timeout|超时/i.test(String(v.message)))) assign(v);
        else if (v && (v.error || v.message)) fails.push(String(v.error || v.message));
      } catch (e) { fails.push(String((e && e.message) || e)); }
    };
    await Promise.all([
      land(`/api/dashboard/group?groupId=${encodeURIComponent(gid)}`,
        (v) => { g.value = v; }),
      land(`/api/dashboard/group-announcements?groupId=${encodeURIComponent(gid)}`,
        (v) => { announcements.value = (v && v.announcements) || []; }),
      land(`/api/dashboard/group-posts?groupId=${encodeURIComponent(gid)}&n=30`,
        (v) => { posts.value = (v && v.posts) || []; }),
    ]);
    if (!loadGuard.isCurrent(rec)) return;
    if ((!g.value || !g.value.groupId) && fails.length) {
      loadErr.value = fails[0];
    }
  } catch (e) {
    // 2026-11-17 第 174 轮：失败要有持久提示。
    // 此前只写最小占位 g={groupId}，界面显示原始 grp_xxx + 空公告/空帖子 ——
    // 用户以为「这个群就是空的」，实际是加载失败。
    if (!loadGuard.isCurrent(rec)) return;
    loadErr.value = String((e && e.message) || e || '加载失败');
  } finally {
    if (loadGuard.isCurrent(rec)) loading.value = false;
  }
  // 默认 tab：有公告进公告，有帖子进帖子，否则进房间
  tab.value = hasAnnouncements.value ? 'ann' : (hasPosts.value ? 'posts' : 'rooms');
}

// 当前公告（get_group_info includeAnnouncement）
const currentAnn = computed(() => (g.value.announcement && (g.value.announcement.text || g.value.announcement.title)) ? g.value.announcement : null);
// 历史公告（去重当前公告：通知 ID 相同）
const historyAnn = computed(() => announcements.value.filter((a) => !currentAnn.value || a.eventId !== currentAnn.value.id));
const hasAnnouncements = computed(() => !!currentAnn.value || historyAnn.value.length > 0);
const hasRooms = computed(() => (g.value.instances || []).length > 0);

// 群组横幅：bannerId 是 file_xxx
const bannerUrl = computed(() => {
  const b = g.value.bannerId || g.value.bannerUrl || '';
  return b.startsWith('file_') ? `https://api.vrchat.cloud/api/1/file/${b}/1/file` : b;
});

const iconUrl = computed(() => {
  const m = store.groupModal;
  const modalIcon = (m && typeof m === 'object' && m.iconUrl) ? m.iconUrl : '';
  const raw = g.value.iconUrl || modalIcon || '';
  return raw.startsWith('file_') ? `https://api.vrchat.cloud/api/1/file/${raw}/1/file` : raw;
});

function openVrcPage() {
  if (!g.value || !g.value.groupId) return;
  window.open(`https://vrchat.com/home/group/${g.value.groupId}`, '_blank', 'noopener');
}

const joinLabels = { open: '开放', invite: '邀请制', closed: '关闭', request: '申请制' };
function joinLabel(s) { return joinLabels[s] || s || ''; }

// 群组房间：从 location/instanceId 解析实例类型与区域（groupAccessType(plus) / region(eu)）
function instInfo(inst) {
  const loc = inst.location || inst.instanceId || '';
  const am = loc.match(/groupAccessType\((\w+)\)/);
  const rm = loc.match(/region\((\w+)\)/);
  const accessLabels = { plus: '会员专属', public: '公开', members: '仅成员' };
  return {
    access: am ? am[1] : '',
    accessLabel: accessLabels[am ? am[1] : ''] || '',
    region: rm ? rm[1].toUpperCase() : '',
  };
}
</script>

<template>
  <Dialog v-model:visible="visible" :header="g.name || '群组'" :style="{ width: 'min(600px, 92vw)' }" :dismissable-mask="true" :modal="true" :maximizable="!store.isMobile" :closeOnEscape="true">
    <div v-if="loading" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
    <!-- 2026-11-17 第 174 轮：错误态排在「不可用」空态之前。
         此前失败只写最小占位 g={groupId} ⇒ 界面显示原始 grp_xxx + 空公告/空帖子，
         用户以为「这个群就是空的」，实际是加载失败。 -->
    <div v-else-if="loadErr" role="status" class="empty" style="padding:20px">
      <i class="pi pi-exclamation-triangle"></i>
      群组信息加载失败：{{ loadErr }}
      <div style="margin-top:6px;font-size:12px;opacity:0.8">这不代表该群组不存在 —— 是请求失败了。可关闭后重开重试。</div>
    </div>
    <div v-else-if="!g.groupId" class="empty" style="padding:20px">群组信息不可用——VRChat 接口未返回该群组（可能已解散或无权访问）</div>
    <div v-else class="gd">
      <div class="gd-hero">
        <div v-if="bannerUrl" class="gd-banner"><img :src="imgUrl(bannerUrl)" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" /></div>
        <div class="gd-header" :class="{ 'has-banner': !!bannerUrl }">
          <div class="gd-icon">
            <img v-if="iconUrl" :src="imgUrl(iconUrl)" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
            <i v-else class="pi pi-shield" aria-hidden="true"></i>
          </div>
          <div class="gd-title">
            <h3>
              {{ g.name || g.groupId }}
              <Tag v-if="g.isVerified" value="已验证" severity="info" rounded />
            </h3>
            <div v-if="g.shortCode" class="gd-code mono text-dim">#{{ g.shortCode }}</div>
          </div>
        </div>
      </div>

      <div v-if="(g.tags || []).length" class="gd-tags">
        <span v-for="t in g.tags" :key="t" class="gd-tag">{{ t }}</span>
      </div>

      <div v-if="g.description" class="gd-desc">{{ g.description }}</div>

      <div class="facts">
        <div class="facts-group">概览</div>
        <div class="fact"><span>成员数</span><span>{{ g.memberCount != null ? Number(g.memberCount).toLocaleString() : '—' }}</span></div>
        <div class="fact"><span>加入方式</span><span>{{ g.joinState ? joinLabel(g.joinState) : '—' }}</span></div>
        <div v-if="g.shortCode" class="fact"><span>短码</span><span class="mono">{{ g.shortCode }}</span></div>
        <div v-if="g.isVerified != null" class="fact"><span>认证状态</span><span>{{ g.isVerified ? '已验证' : '未验证' }}</span></div>
        <div class="fact fact-wide">
          <span>群组 ID</span>
          <span class="gd-id-cell">
            <span class="mono">{{ g.groupId }}</span>
            <Button icon="pi pi-copy" text size="small" rounded :aria-label="'复制群组 ID'" title="复制群组 ID" @click="copyText(g.groupId)" />
          </span>
        </div>
      </div>

      <!-- 选项卡：公告 / 群组房间（无内容则隐藏对应页） -->
      <Tabs v-if="hasAnnouncements || hasRooms || hasPosts" v-model:value="tab" class="gd-tabs">
        <TabList>
          <Tab v-if="hasAnnouncements" value="ann">公告</Tab>
          <Tab v-if="hasPosts" value="posts">帖子（{{ posts.length }}）</Tab>
          <Tab v-if="hasRooms" value="rooms">群组房间（{{ (g.instances || []).length }}）</Tab>
        </TabList>
        <TabPanels>
          <!-- 公告页 -->
          <TabPanel v-if="hasAnnouncements" value="ann">
            <div class="gd-ann-wrap">
              <div v-if="currentAnn" class="gd-ann">
                <div class="gd-sec-label">当前公告</div>
                <b>{{ currentAnn.title }}</b>
                <div class="gd-ann-text">{{ currentAnn.text }}</div>
              </div>
              <div v-if="historyAnn.length" class="gd-ann-list">
                <div class="gd-sec-label">历史公告（{{ historyAnn.length }}）</div>
                <div v-for="a in historyAnn" :key="a.eventId" class="gd-ann-item">
                  <div class="gd-ann-item-head">
                    <b>{{ a.title }}</b>
                    <span class="mono text-dim">{{ date(a.createdAt) }}</span>
                  </div>
                  <div class="gd-ann-text">{{ a.text }}</div>
                </div>
              </div>
            </div>
          </TabPanel>
          <!-- 帖子页：群组通知帖流（title/text/图/时间；visibility public） -->
          <TabPanel v-if="hasPosts" value="posts">
            <div class="gd-post-list">
              <div v-for="p in posts" :key="p.id" class="gd-post">
                <div class="gd-post-head">
                  <b>{{ p.title || '（无标题）' }}</b>
                  <span class="mono text-dim">{{ date(p.createdAt) }}</span>
                  <Tag v-if="p.visibility && p.visibility !== 'public'" :value="p.visibility === 'private' ? '私密' : p.visibility" severity="warn" />
                </div>
                <img v-if="p.imageUrl" :src="p.imageUrl" class="gd-post-img" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
                <div class="gd-post-text">{{ p.text }}</div>
              </div>
            </div>
          </TabPanel>
          <!-- 房间页 -->
          <TabPanel v-if="hasRooms" value="rooms">
            <div class="gd-inst">
              <div v-for="(inst, i) in g.instances" :key="i" class="gd-inst-item" v-clickable="(e) => (inst.worldId && openWorld(inst.worldId))" :title="inst.worldId ? '打开世界' : ''">
                <img v-if="inst.worldImageUrl" :src="imgUrl(inst.worldImageUrl)" class="gd-inst-img" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
                <div class="gd-inst-body">
                  <b class="gd-inst-name">{{ inst.worldName || '群组房间' }}</b>
                  <div class="gd-inst-meta">
                    <span v-if="inst.memberCount != null"><i class="pi pi-users"></i> {{ inst.memberCount }}/{{ inst.worldCapacity || '?' }}</span>
                    <span v-if="instInfo(inst).region">{{ instInfo(inst).region }}</span>
                    <span v-if="instInfo(inst).accessLabel" class="gd-inst-access" :class="'access-' + instInfo(inst).access">{{ instInfo(inst).accessLabel }}</span>
                    <span v-if="inst.worldAuthor" class="text-dim">{{ inst.worldAuthor }}</span>
                  </div>
                </div>
                <Button v-if="inst.instanceId" icon="pi pi-copy" text size="small" rounded :aria-label="'复制实例 ID'" @click.stop="copyText(inst.instanceId)" />
              </div>
            </div>
          </TabPanel>
        </TabPanels>
      </Tabs>

      <div class="gd-actions">
        <Button size="small" icon="pi pi-copy" label="复制 ID" outlined @click="copyText(g.groupId)" />
        <Button size="small" icon="pi pi-external-link" label="打开 VRChat 页" @click="openVrcPage" />
      </div>
    </div>
  </Dialog>
</template>

<style scoped>
.gd { display: flex; flex-direction: column; gap: 12px; }
.gd-hero { display: flex; flex-direction: column; }
.gd-banner {
  border-radius: var(--radius);
  overflow: hidden;
  border: 1px solid var(--border);
  max-height: 160px;
  background: var(--surface-2);
}
.gd-banner img { width: 100%; height: 160px; object-fit: cover; display: block; }
.gd-header { display: flex; align-items: flex-end; gap: 12px; min-width: 0; }
.gd-header.has-banner { margin-top: -28px; padding: 0 12px; }
.gd-icon {
  width: 56px;
  height: 56px;
  border-radius: 12px;
  overflow: hidden;
  flex: none;
  background: var(--surface-3);
  border: 2px solid var(--surface);
  box-shadow: 0 4px 12px var(--shadow-soft);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-dim);
  font-size: 22px;
}
.gd-icon img { width: 100%; height: 100%; object-fit: cover; display: block; }
.gd-title { flex: 1; min-width: 0; padding-top: 4px; }
.gd-title h3 { margin: 0; font-size: 18px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.gd-code { font-size: 12px; margin-top: 2px; }
.gd-tags { display: flex; gap: 6px; flex-wrap: wrap; }
.gd-tag {
  font-size: 11px;
  color: var(--text-dim);
  background: var(--surface-3);
  border: 1px solid var(--border-soft);
  padding: 2px 8px;
  border-radius: 999px;
}
.gd-desc {
  color: var(--text-dim);
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  max-height: 140px;
  overflow-y: auto;
}
.gd-id-cell { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }

/* 选项卡 */
.gd-tabs { margin-top: 2px; }
.gd-tabs :deep(.p-tablist-tab) { font-size: 12px; padding: 8px 14px; }

.gd-sec-label { font-size: 11px; color: var(--text-dim); text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 6px; }

/* 公告 */
.gd-ann-wrap { display: flex; flex-direction: column; gap: 12px; }
.gd-ann {
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.gd-ann-list { display: flex; flex-direction: column; gap: 8px; }
.gd-ann-item {
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.gd-ann-item-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.gd-ann-item-head .mono { font-size: 11px; white-space: nowrap; }
.gd-ann-text { color: var(--text); font-size: 12px; line-height: 1.6; white-space: pre-wrap; max-height: 180px; overflow-y: auto; }
.gd-post-list { display: flex; flex-direction: column; gap: 8px; }
.gd-post { background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 8px; padding: 10px 12px; }
.gd-post-head { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
.gd-post-head b { font-size: 13px; }
.gd-post-img { max-width: 100%; border-radius: 6px; margin-top: 6px; }
.gd-post-text { font-size: 12px; color: var(--text); line-height: 1.7; margin-top: 5px; white-space: pre-wrap; word-break: break-word; max-height: 220px; overflow-y: auto; }

/* 群组房间 */
.gd-inst { display: flex; flex-direction: column; gap: 6px; }
.gd-inst-item {
  display: flex;
  align-items: center;
  gap: 10px;
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
  border-radius: 8px;
  padding: 8px 10px;
  font-size: 12px;
  cursor: pointer;
  transition: border-color 0.12s, background 0.12s;
}
.gd-inst-item:hover { border-color: var(--accent); background: var(--surface-3); }
.gd-inst-img {
  width: 42px;
  height: 42px;
  object-fit: cover;
  border-radius: 6px;
  border: 1px solid var(--border);
  flex: none;
}
.gd-inst-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.gd-inst-name { color: var(--text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.gd-inst-meta { display: flex; align-items: center; gap: 8px; color: var(--text-dim); font-size: 11px; flex-wrap: wrap; }
.gd-inst-meta .pi-users { font-size: 10px; }
.gd-inst-access {
  font-size: 11px;
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--surface-3);
  border: 1px solid var(--border);
}
.gd-inst-access.access-plus { color: var(--star); border-color: color-mix(in srgb, var(--star) 40%, var(--border)); }
.gd-inst-access.access-public { color: var(--ok); border-color: color-mix(in srgb, var(--ok) 40%, var(--border)); }
.gd-inst-access.access-members { color: var(--accent-2); border-color: color-mix(in srgb, var(--accent-2) 40%, var(--border)); }
.gd-actions { display: flex; gap: 8px; flex-wrap: wrap; justify-content: flex-end; padding-top: 8px; border-top: 1px solid var(--border-soft); }
</style>
