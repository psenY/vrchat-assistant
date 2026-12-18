<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { get, post } from '../api.js';
import { time, date, trustColor, avatarLabel, notificationTypeLabels } from '../utils.js';
import { store, openUser, openGroup, loadNotifCount } from '../store.js';
import { toast } from '../toast.js';
import { usePersistedRef } from '../composables/usePersistedRef.js';
import { cleanList } from '../utils/listShapes.js';

// 通知中心（对齐 VRCX Notifications）：当前可操作（好友申请接受/拒绝、已读/隐藏）+ 历史回看
// 数据：/api/dashboard/notifications（social.js 富版：get_notifications 当前通知 + notificationEvents 历史）
// 2026-11-17 第 160 轮：删掉 `const tab = ref('current')` —— 死变量。
// 它注释写着「current | history」，但全文件从未引用；
// 通知页现在是「当前 + 历史」两段同时渲染（currentShown / historyShown 各管一段），
// 不需要 tab 切换。留着会让人以为存在切换功能。
const current = ref(null);
const history = ref(null);
const loading = ref(false);
const loadErr = ref('');   // 2026-11-17 第 172 轮：持久错误态（toast 只存在 3 秒）
const acting = ref(new Set());
/* 2026-11-17 第 259 轮：通知类型筛选持久化（常驻某个类型时不用每次重选）。 */
const kindSel = usePersistedRef('nt_kind', 'all');
const onlyUnseen = ref(false);   // 只看未读
const q = ref('');
// 消息折叠：默认截断 2 行，点击展开/收起（通知消息可能很长，全部展开占屏）
const msgExpanded = ref(new Set());
function toggleMsg(x) {
  const id = x.id || x.eventId;
  if (msgExpanded.value.has(id)) msgExpanded.value.delete(id);
  else msgExpanded.value.add(id);
}
function isMsgExpanded(x) { return msgExpanded.value.has(x.id || x.eventId); }
// 通知图片（封面/活动图）点击页内放大预览（lightbox），关闭按钮/点遮罩退出
const previewImg = ref('');
function openImage(src) {
  if (src) previewImg.value = src;
}
function closePreview() { previewImg.value = ''; }
// 群组通知：senderUserId 为 grp_ 或类型以 group. 开头，头像区显示群封面图（imageUrl）
function isGroupNotif(x) {
  return String(x.senderUserId || '').startsWith('grp_') || String(x.type || x.notificationType || '').startsWith('group.');
}

const KINDS = [
  { v: 'all', l: '全部' },
  { v: 'friendRequest', l: '好友申请' },
  { v: 'invite', l: '邀请' },
  { v: 'requestInvite', l: '请求邀请' },
  { v: 'groupInvite', l: '群组邀请' },
  { v: 'group', l: '群组' },
  { v: 'message', l: '私信' },
  { v: 'other', l: '其他' },
];

function kindOf(x) {
  const t = String(x.type || x.notificationType || '').toLowerCase();
  if (t.includes('friendrequest')) return 'friendRequest';
  // 2026-11-24：群组类型必须排在邀请判断**之前**。
  // "groupinvite" 包含 "invite"，原顺序会把它判成房间邀请 ⇒ 接受时打到
  // /invite/{id}/response（房间邀请端点）必然失败，而 group-join 端点从未被调用。
  if (t.startsWith('group')) {
    return t === 'groupinvite' ? 'groupInvite' : 'group';
  }
  if (t === 'invite' || t.includes('invite')) return 'invite';
  if (t === 'requestinvite' || t.includes('requestinvite')) return 'requestInvite';
  if (t === 'message' || t === 'privatemessage') return 'message';
  return 'other';
}
function typeLabel(x) {
  const t = x.type || x.notificationType || '';
  return notificationTypeLabels[t] || KINDS.find(k => k.v === kindOf(x))?.l || '通知';
}

function matchesQuery(x, query) {
  if (!query) return true;
  const fields = [
    x.groupName,
    nameOf(x),
    x.senderUsername,
    x.displayName,
    x.title,
    x.message,
    typeof x.details === 'string' ? x.details : '',
    typeLabel(x),
  ];
  return fields.some((v) => String(v || '').toLowerCase().includes(query));
}

const currentShown = computed(() => {
  let list = current.value || [];
  if (kindSel.value !== 'all') list = list.filter(x => kindOf(x) === kindSel.value);
  if (onlyUnseen.value) list = list.filter(x => !x.seen);
  const query = q.value.trim().toLowerCase();
  if (query) list = list.filter(x => matchesQuery(x, query));
  return list;
});
const historyShown = computed(() => {
  let list = history.value || [];
  if (kindSel.value !== 'all') list = list.filter(x => kindOf(x) === kindSel.value);
  const query = q.value.trim().toLowerCase();
  if (query) list = list.filter(x => matchesQuery(x, query));
  return list;
});

// 全部已读（VRChat API 无批量端点：逐个标记未读，最多 15 条避免拖慢限流）
const seeingAll = ref(false);
async function markAllSeen() {
  if (seeingAll.value) return;
  seeingAll.value = true;
  try {
    const r = await post('/api/dashboard/notifications/see-all');
    if (r && r.error) throw new Error(r.error);
    toast(`已标记 ${r.seen || 0} 条为已读`, r.seen ? 'success' : 'info');
    await reload();
  } catch (e) {
    toast('标记失败：' + (e.message || e), 'error');
  } finally {
    seeingAll.value = false;
  }
}

async function load() {
  if (loading.value) return;
  loading.value = true;
  try {
    loadErr.value = '';
    const r = await get('/api/dashboard/notifications?limit=60');
    current.value = cleanList((r && r.notifications) || []);
    history.value = cleanList((r && r.history) || []);
  } catch (e) {
    // 2026-11-17 第 172 轮：除 toast 外还要持久错误态。
    // 断网时 toast 3 秒后消失，界面落到「暂无通知」类空态 ⇒ 把加载失败说成「你没有通知」。
    current.value = current.value || [];
    history.value = history.value || [];
    loadErr.value = String((e && e.message) || e);
    toast('加载通知失败：' + (e.message || e), 'error');
  } finally {
    loading.value = false;
    loadNotifCount();  // 查看后重算未读徽标
  }
}
function reload() { current.value = null; history.value = null; load(); }
function setKind(v) { kindSel.value = v; }

// 当前通知操作（好友申请接受/拒绝、已读、隐藏）：乐观移除 + 失败回滚
async function act(x, action) {
  const key = x.id + ':' + action;
  if (acting.value.has(key)) return;
  acting.value.add(key);
  const prev = current.value;
  if (action !== 'see') current.value = (current.value || []).filter(i => i.id !== x.id);
  try {
    // 2026-11-17 第 157 轮：邀请类通知必须走专用端点。
    // 原实现一律打 /notification-action（后端固定映射 accept_friend_request / decline_friend_request），
    // 对「邀请」通知无效 —— 而模板此前只对 friendRequest 显示接受/拒绝按钮，
    // 所以这个问题被「隐藏」了：用户看到邀请通知，只能标已读或隐藏。
    // 后端早就有 /notifications/invite-response（PUT /invite/{id}/response），前端从未调用。
    const kind = kindOf(x);
    const isInvite = kind === 'invite' || kind === 'requestInvite';
    // 2026-11-24：群组邀请不是房间邀请，不能走 /invite/{id}/response。
    // 后端早有 /notifications/group-join（→ /groups/{id}/join），前端从未调用 ⇒
    // 群组邀请点「接受」会打到房间邀请端点而失败。这里按类型分流。
    const isGroupInvite = kind === 'groupInvite';
    const groupId = x.details && (x.details.groupId || (x.details.group && x.details.group.id));
    let url; let payload;
    if (isGroupInvite) {
      if (action === 'accept') {
        if (!groupId) throw new Error('这条群组邀请没有带群组 ID，请在 VRChat 里操作');
        url = '/api/dashboard/notifications/group-join';
        payload = { groupId, notificationId: x.id };
      } else {
        url = '/api/dashboard/notification-action';
        payload = { action: 'hide', notificationId: x.id };
      }
    } else if (isInvite) {
      url = '/api/dashboard/notifications/invite-response';
      payload = { notificationId: x.id, accept: action === 'accept' };
    } else {
      url = '/api/dashboard/notification-action';
      payload = { action, notificationId: x.id };
    }
    const r = await post(url, payload);
    if (r && r.error) throw new Error(r.error);
    const okText = {
      accept: isGroupInvite ? '已加入群组' : (isInvite ? '已接受邀请' : '已接受好友申请'),
      decline: isGroupInvite ? '已忽略群组邀请' : (isInvite ? '已拒绝邀请' : '已拒绝'),
      see: '已标为已读',
      hide: '已隐藏',
    };
    toast(okText[action] || '已完成', 'success');
  } catch (e) {
    current.value = prev;
    const failText = { accept: '接受失败', decline: '拒绝失败', see: '标记已读失败', hide: '隐藏失败' };
    toast((failText[action] || '操作失败') + '：' + (e.message || e), 'error');
  } finally {
    acting.value.delete(key);
  }
}

function friendAvatarOf(userId) {
  const f = (store.friends || []).find(fr => fr.userId === userId);
  return (f && (f.userIcon || f.avatarUrl)) || '';
}
function nameOf(x) {
  const f = (store.friends || []).find(fr => fr.userId === (x.senderUserId || x.userId));
  return (f && (f.memo || f.displayName)) || x.senderUsername || x.displayName || '?';
}

// 通知标题跳转：群组通知 -> 群组；用户通知 -> 用户；两者都没有则不可点。
function openNotificationTarget(x) {
  if (!x) return;
  // 2026-11-17：这个端点是 server/routes/social.js 构造的 DTO，群组字段名是 **groupId**，
  // 而前端一直读 notiGroupId（那是 dashboard 服务的字段名）⇒ 字段名不匹配，群组通知点不开。
  // 实测：/api/dashboard/notifications 返回 50 条里 39 条有 groupId，但 notiGroupId 一条都没有。
  // 两个名字都认，兼容两种 DTO 来源。
  const gid = x.notiGroupId || x.groupId;
  if (gid && String(gid).startsWith('grp_')) return openGroup(String(gid));
  if (x.senderUserId && String(x.senderUserId).startsWith('usr_')) return openUser({ userId: x.senderUserId, displayName: nameOf(x) });
}
// 通知类型 → 图标（对齐 VRCX 通知样式：好友申请/邀请/私信/群组/系统）
function typeIcon(x) {
  const k = kindOf(x);
  if (k === 'friendRequest') return 'pi-user-plus';
  if (k === 'invite') return 'pi-arrow-right-arrow-left';
  if (k === 'requestInvite') return 'pi-arrow-right';
  if (k === 'group' || k === 'groupInvite') return 'pi-users';
  if (k === 'message') return 'pi-comment';
  return 'pi-bell';
}

onMounted(load);
let timer = null;
onMounted(() => { timer = setInterval(load, 60_000); });
onUnmounted(() => clearInterval(timer));
</script>

<template>
  <div class="nt">
    <div class="nt-head">
      <h2><i class="pi pi-bell"></i> 通知</h2>
      <span class="ui-badge-cnt nt-count">当前 {{ currentShown.length }} · 历史 {{ historyShown.length }}</span>
      <span class="ui-page-sub nt-sub">好友申请、房间邀请与群组动态</span>
      <Button size="small" icon="pi pi-check" :loading="seeingAll" label="全部已读" title="标记当前未读通知为已读（最多 15 条）" @click="markAllSeen" />
      <Button size="small" text icon="pi pi-refresh" :loading="loading" title="刷新" @click="reload" aria-label="刷新" />
    </div>

    <div class="ui-toolbar">
      <div class="nt-chips" role="group" aria-label="通知类型筛选">
        <button v-for="k in KINDS" :key="k.v" class="chip" :class="{ active: kindSel === k.v }" :aria-pressed="(kindSel === k.v).toString()" @click="setKind(k.v)">{{ k.l }}</button>
        <button class="chip nt-unseen" :class="{ active: onlyUnseen }" :aria-pressed="onlyUnseen.toString()" @click="onlyUnseen = !onlyUnseen"><i class="pi pi-bell"></i> 只看未读</button>
      </div>
      <div class="ui-search nt-search">
        <i class="pi pi-search ui-search-ico" aria-hidden="true"></i>
        <input v-model="q" placeholder="搜索发送者 / 群组 / 内容…" class="nt-input" aria-label="搜索通知" />
        <button v-if="q" type="button" class="ui-search-clear" title="清空" aria-label="清空搜索" @click="q = ''"><i class="pi pi-times"></i></button>
      </div>
    </div>

    <div v-if="loading && !current && !history" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>

    <template v-else>
      <!-- 当前通知（可操作） -->
      <h3 class="nt-sec"><i class="pi pi-bell"></i> 当前通知 <span class="ui-badge-cnt">{{ currentShown.length }}</span></h3>
      <!-- 2026-11-17 第 172 轮：错误态排在空态之前（断网时不能显示「暂无待处理通知」） -->
      <div v-if="loadErr" role="status" class="empty" style="padding:14px">
        <i class="pi pi-exclamation-triangle empty-icon" aria-hidden="true"></i>
        加载通知失败：{{ loadErr }}
        <div style="margin-top:6px;font-size:12px;opacity:0.8">这不代表没有通知 —— 是请求本身失败了。可点右上刷新重试。</div>
      </div>
      <div v-else-if="!currentShown.length" class="empty" style="padding:14px">
        <i class="pi pi-bell empty-icon" aria-hidden="true"></i>暂无待处理通知——好友请求、邀请、群组公告会出现在这里</div>
      <div v-else class="nt-list">
        <div v-for="x in currentShown" :key="x.id" class="nt-row" :class="{ unseen: !x.seen }">
        <span v-if="!x.seen" class="nt-dot" aria-hidden="true"></span>
          <img v-if="(x.isGroup ? (x.groupImageUrl || x.imageUrl) : friendAvatarOf(x.senderUserId))" class="nt-av" :src="(x.isGroup ? (x.groupImageUrl || x.imageUrl) : friendAvatarOf(x.senderUserId))" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
          <div v-else class="nt-av nt-av-empty">{{ avatarLabel('', x.groupName || nameOf(x)) }}</div>
          <div class="nt-body">
            <div class="nt-top">
              <!-- 2026-11-17: group notifications must open the group; previously always openUser -->
              <!-- 2026-11-17 第 267 轮：.nt-name 有 ellipsis（超长名字被截断）⇒ 必须有 title 显示全名。 -->
              <b
                class="nt-name"
                :class="{ 'nt-link': x.senderUserId?.startsWith('usr_') || x.notiGroupId || x.groupId }"
                :style="{ color: trustColor((store.friends || []).find(fr => fr.userId === x.senderUserId)?.trustLevel) }"
                :title="x.groupName || nameOf(x)"
                v-clickable="(e) => openNotificationTarget(x)"
              >{{ x.groupName || nameOf(x) }}</b>
              <span class="nt-type"><i class="pi nt-ico" :class="typeIcon(x)"></i>{{ typeLabel(x) }}</span>
              <span class="nt-time mono" :title="date(x.created_at)">{{ time(x.created_at) }}</span>
            </div>
            <div class="nt-msg" :class="{ 'nt-msg-clamp': !isMsgExpanded(x) }" :title="!isMsgExpanded(x) ? (x.message || x.details || '') : ''" v-clickable="(e) => (toggleMsg(x))" >{{ x.message || x.details || typeLabel(x) }}</div>
            <img v-if="x.imageUrl && !isGroupNotif(x)" class="nt-img" :src="x.imageUrl" :alt="'通知图片（点击查看原图）'" loading="lazy" title="查看原图" v-clickable="(e) => (openImage(x.imageUrl))" @error="(e) => { e.target.style.display = 'none'; }" />
          </div>
          <div class="nt-acts">
            <!-- 2026-11-17 第 157 轮：邀请类也必须有接受/拒绝。
                 原实现只有 friendRequest 分支给接受/拒绝，其余（含 invite / requestInvite）
                 只剩「标为已读 / 隐藏」⇒ 用户收到邀请无法响应。
                 后端 /notifications/invite-response（PUT /invite/{id}/response）早已存在，前端从未调用。 -->
            <template v-if="kindOf(x) === 'friendRequest' || kindOf(x) === 'invite' || kindOf(x) === 'requestInvite' || kindOf(x) === 'groupInvite'">
              <Button size="small" icon="pi pi-check" label="接受" :loading="acting.has(x.id + ':accept')"
                :aria-label="kindOf(x) === 'friendRequest' ? '接受好友申请' : (kindOf(x) === 'groupInvite' ? '接受群组邀请' : '接受邀请')"
                :title="kindOf(x) === 'friendRequest' ? '接受好友申请' : (kindOf(x) === 'groupInvite' ? '加入该群组' : '接受邀请')"
                @click.stop="act(x, 'accept')" />
              <Button size="small" icon="pi pi-times" text severity="secondary" label="拒绝" :loading="acting.has(x.id + ':decline')"
                :aria-label="kindOf(x) === 'friendRequest' ? '拒绝好友申请' : '拒绝邀请'"
                :title="kindOf(x) === 'friendRequest' ? '拒绝好友申请' : (kindOf(x) === 'groupInvite' ? '忽略群组邀请' : '拒绝邀请')"
                @click.stop="act(x, 'decline')" />
            </template>
            <template v-else>
              <Button size="small" icon="pi pi-envelope" text severity="secondary" label="已读" :loading="acting.has(x.id + ':see')" aria-label="标为已读" title="标为已读" @click.stop="act(x, 'see')" />
              <Button size="small" icon="pi pi-trash" text severity="secondary" label="隐藏" :loading="acting.has(x.id + ':hide')" aria-label="隐藏" title="隐藏" @click.stop="act(x, 'hide')" />
            </template>
          </div>
        </div>
      </div>

      <!-- 历史通知（只读回看） -->
      <h3 class="nt-sec"><i class="pi pi-history"></i> 历史通知 <span class="ui-badge-cnt">{{ historyShown.length }}</span></h3>
      <div v-if="!historyShown.length" class="empty" style="padding:14px">暂无历史通知——已处理的通知会归档到这里</div>
      <div v-else class="nt-list">
        <div v-for="x in historyShown" :key="x.eventId" class="nt-row nt-ro">
          <img v-if="isGroupNotif(x) && x.imageUrl" class="nt-av" :src="x.imageUrl" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
          <img v-else-if="friendAvatarOf(x.senderUserId)" class="nt-av" :src="friendAvatarOf(x.senderUserId)" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
          <div v-else class="nt-av nt-av-empty">{{ avatarLabel('', x.groupName || x.senderUsername || '?') }}</div>
          <div class="nt-body">
            <div class="nt-top">
              <!-- 2026-11-17：历史区此前**只**打开用户，群组通知点不开 —— 与「当前通知」区同型的分叉。
                   改为复用 openNotificationTarget（它已同时认 notiGroupId / groupId）。 -->
              <b
                class="nt-name"
                :class="{ 'nt-link': x.senderUserId?.startsWith('usr_') || x.notiGroupId || x.groupId }"
                :style="{ color: trustColor((store.friends || []).find(fr => fr.userId === x.senderUserId)?.trustLevel) }"
                :title="x.groupName || x.senderUsername || '系统'"
                v-clickable="(e) => openNotificationTarget(x)"
              >{{ x.groupName || x.senderUsername || '系统' }}</b>
              <span class="nt-type"><i class="pi nt-ico" :class="typeIcon(x)"></i>{{ typeLabel(x) }}</span>
              <span class="nt-time mono" :title="date(x.createdAt)">{{ time(x.createdAt) }}<small>{{ date(x.createdAt) }}</small></span>
            </div>
            <div class="nt-msg" :class="{ 'nt-msg-clamp': !isMsgExpanded(x) }" :title="!isMsgExpanded(x) ? (x.message || x.title || '') : ''" v-clickable="(e) => (toggleMsg(x))" >{{ x.message || x.title || typeLabel(x) }}</div>
            <img v-if="x.imageUrl && !isGroupNotif(x)" class="nt-img" :src="x.imageUrl" :alt="'通知图片（点击查看原图）'" loading="lazy" title="查看原图" v-clickable="(e) => (openImage(x.imageUrl))" @error="(e) => { e.target.style.display = 'none'; }" />
          </div>
        </div>
      </div>
    </template>

    <!-- 图片放大预览（lightbox） -->
    <div v-if="previewImg" class="nt-preview" @click.self="closePreview" role="dialog" aria-modal="true" aria-label="图片预览">
      <img :src="previewImg" class="nt-preview-img" alt="通知图片预览" @click.self="closePreview" @error="(e) => { e.target.alt = '图片加载失败（链接可能已过期）'; }" />
      <Button icon="pi pi-times" rounded text class="nt-preview-close" aria-label="关闭预览" @click="closePreview" />
      <a class="nt-preview-open" :href="previewImg" target="_blank" rel="noopener">新标签打开</a>
    </div>
  </div>
</template>

<style scoped>
.nt { padding: 4px; }
.nt-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.nt-count { font-variant-numeric: tabular-nums; }
.nt-sub { flex: 1; min-width: 120px; }
.nt-row.unseen { background: color-mix(in srgb, var(--accent) 6%, var(--surface)); border-left: 3px solid var(--accent); }
.nt-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); flex: none; }
.nt-chips { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; flex: 1 1 320px; min-width: 0; }
.nt-search { width: 220px; margin-left: auto; }
.nt-input { flex: 1; min-width: 0; }

.nt-sec { display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 700; color: var(--text-dim); margin: 14px 0 8px; text-transform: uppercase; letter-spacing: 0.4px; }
.nt-list { display: flex; flex-direction: column; gap: 6px; }
.nt-row { display: flex; align-items: flex-start; gap: 9px; padding: 9px 11px; border-radius: 8px; background: var(--surface); border: 1px solid var(--border); transition: border-color 0.12s, background 0.12s; }
.nt-row:hover { border-color: var(--accent); }
.nt-ro { opacity: 0.92; }
.nt-av { width: 34px; height: 34px; border-radius: 50%; object-fit: cover; flex: none; }
.nt-av-empty { display: flex; align-items: center; justify-content: center; background: var(--surface-3); color: var(--text-dim); font-weight: 600; }
.nt-body { min-width: 0; flex: 1; }
.nt-top { display: flex; align-items: center; gap: 7px; min-width: 0; }
/* 2026-11-17 第 254 轮：通知行里唯一的可点入口（.nt-row 不可点），实测 .nt-name 只有 19px 高。
   WCAG 2.2 AA 2.5.8 要求 24x24（display:block 不享受行内文本豁免）-> min-height 扩大可点区。 */
.nt-name { font-size: 12.5px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-height: 24px; display: flex; align-items: center; }
.nt-name:hover { text-decoration: underline; }
.nt-type { font-size: 10px; color: var(--text-dim); background: var(--surface-3); border-radius: 8px; padding: 0 6px; flex: none; }
.nt-ico { font-size: 9px; margin-right: 4px; opacity: 0.8; }
.nt-time { font-size: 10px; color: var(--text-dim); margin-left: auto; flex: none; font-family: var(--font-mono, monospace); }
.nt-time small { margin-left: 4px; }
.nt-msg { font-size: 11.5px; color: var(--text-dim); margin-top: 3px; overflow-wrap: anywhere; }
/* 同上：折叠态只有 16px 高 -> 加 min-height + padding（不改变 2 行截断）。 */
.nt-msg-clamp { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; cursor: pointer; min-height: 24px; padding: 4px 0; box-sizing: border-box; }
/* 通知图片（封面/活动图）：消息下方大图展示，点击新标签看原图；头像区仍用 nt-av 小圆 */
.nt-img { display: block; max-width: 100%; max-height: 220px; border-radius: 8px; margin-top: 7px; object-fit: contain; cursor: zoom-in; border: 1px solid var(--border-soft); }
/* 图片放大预览遮罩 */
.nt-preview { position: fixed; inset: 0; z-index: 3000; background: var(--overlay); display: flex; align-items: center; justify-content: center; padding: 24px; }
.nt-preview-img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 6px; box-shadow: 0 8px 40px var(--shadow-strong); }
.nt-preview-close { position: fixed; top: 14px; right: 14px; color: var(--on-overlay); background: var(--on-overlay-chip); }
.nt-preview-open { position: fixed; bottom: 16px; left: 50%; transform: translateX(-50%); color: var(--on-overlay); font-size: 12px; background: var(--on-overlay-chip-2); padding: 6px 14px; border-radius: 999px; text-decoration: none; }
.nt-preview-open:hover { background: var(--on-overlay-chip-hover); }
.nt-acts { display: flex; flex-direction: row; align-items: center; gap: 6px; flex: none; align-self: center; }

@media (max-width: 899px) {
  .nt-row { flex-wrap: wrap; }
  .nt-body { min-width: 180px; }
  .nt-acts { margin-left: auto; }
  .nt-chips { flex-basis: 100%; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; -webkit-overflow-scrolling: touch; padding-bottom: 2px; }
  .nt-chips::-webkit-scrollbar { display: none; }
  .nt-search { width: 100%; margin-left: 0; }
}
</style>