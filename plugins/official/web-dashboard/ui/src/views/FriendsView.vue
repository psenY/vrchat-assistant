<script setup>
import { computed } from 'vue';
import { store, openUser, openInstance, openWorld } from '../store.js';
import { trustColor, avatarLabel, platformLabel, platformIcon, locLabelFull } from '../utils.js';
import { useFriendGroups, friendDotStyle } from '../composables/useFriendGroups.js';

// 分组/折叠/签名/状态点统一走公共 composable（C5，与右侧好友栏同源）
const { collapsed, toggleGroup, isCollapsed, sameInstanceOf, sameWorldOf, groupByWorld, statusText, locText, avatarOf, groupIcon, nameFor, roomLabelOf } = useFriendGroups();

const tabOptions = [
  { label: '全部', value: 'all' },
  { label: '同实例', value: 'same' },
  { label: '同世界', value: 'sworld' },
  { label: '收藏', value: 'fav' },
  { label: '关注', value: 'watch' },
];

const sameInstance = computed(() => sameInstanceOf(store.onlineFriends));
const sameWorld = computed(() => sameWorldOf(store.onlineFriends));

const grouped = computed(() => {
  let list = store.friends;
  const q = store.friendsSearch.trim().toLowerCase();
  if (q) list = list.filter((f) => (f.displayName || '').toLowerCase().includes(q) || (f.userId || '').includes(q));
  if (store.friendsTab === 'fav') list = list.filter((f) => store.favFriendIds && store.favFriendIds.has(f.userId));
  if (store.friendsTab === 'watch') list = list.filter((f) => store.watchlistIds.has(f.userId));
  if (store.friendsTab === 'same') return { same: sameInstance.value, sworld: [], groups: [], offline: [] };
  if (store.friendsTab === 'sworld') return { same: [], sworld: sameWorld.value, groups: [], offline: [] };

  const si = new Set(sameInstance.value.map((f) => f.userId));
  const sw = new Set(sameWorld.value.map((f) => f.userId));
  const onlineList = list.filter((f) => f.isOnline && !si.has(f.userId) && !sw.has(f.userId));
  const groups = groupByWorld(onlineList);
  const offline = list.filter((f) => !f.isOnline);
  return {
    same: store.friendsTab === 'all' ? sameInstance.value : [],
    sworld: store.friendsTab === 'all' ? sameWorld.value : [],
    groups,
    offline,
  };
});

// 在线时长（服务返回 lastOnline/lastSeen；对齐 get_online_friends onlineSince 口径的近似）
function onlineSince(f) {
  if (!f.isOnline) return '';
  const t = f.lastOnline || f.lastSeen;
  if (!t) return '';
  const ms = Date.now() - new Date(t).getTime();
  if (!Number.isFinite(ms) || ms < 0) return '';
  const m = Math.floor(ms / 60000);
  if (m < 1) return '刚上线';
  if (m < 60) return m + ' 分钟';
  const h = Math.floor(m / 60);
  return h + ' 小时' + (m % 60 ? ' ' + (m % 60) + ' 分' : '');
}
// 离线时长（上次在线时刻距今）
function offlineSince(f) {
  if (f.isOnline) return '';
  const t = f.lastOffline || f.lastSeen;
  if (!t) return '';
  const ms = Date.now() - new Date(t).getTime();
  if (!Number.isFinite(ms) || ms < 0) return '';
  const h = Math.floor(ms / 3600000);
  if (h < 1) return Math.max(1, Math.floor(ms / 60000)) + ' 分钟前';
  if (h < 48) return h + ' 小时前';
  return Math.floor(h / 24) + ' 天前';
}
</script>

<template>
  <div class="friends-view">
    <div class="fv-head">
      <h2><i class="pi pi-users"></i> 好友位置</h2>
      <span class="ui-badge-cnt">在线 {{ (store.onlineFriends || []).length }} / {{ (store.friends || []).length }}</span>
      <span class="ui-page-sub">按房间与在线状态分组</span>
    </div>

    <div class="fv-toolbar">
      <div class="ui-seg fv-seg" role="group" aria-label="好友视图筛选">
        <button
          v-for="t in tabOptions"
          :key="t.value"
          type="button"
          class="ui-seg-btn"
          :class="{ active: store.friendsTab === t.value }"
          :aria-pressed="(store.friendsTab === t.value).toString()"
          @click="store.friendsTab = t.value"
        >
          <span>{{ t.label }}</span>
          <span v-if="t.value === 'same' && sameInstance.length" class="fv-seg-cnt">{{ sameInstance.length }}</span>
          <span v-else-if="t.value === 'sworld' && sameWorld.length" class="fv-seg-cnt">{{ sameWorld.length }}</span>
        </button>
      </div>
      <div class="ui-search fv-search">
        <i class="pi pi-search ui-search-ico" aria-hidden="true"></i>
        <input v-model="store.friendsSearch" placeholder="搜索好友…" class="fv-search-input" aria-label="搜索好友" />
        <button v-if="store.friendsSearch" type="button" class="ui-search-clear" title="清空" aria-label="清空搜索" @click="store.friendsSearch = ''"><i class="pi pi-times"></i></button>
      </div>
    </div>

    <div v-if="!store.friends.length" class="empty">
      <i class="pi pi-users empty-icon" aria-hidden="true"></i>
      暂无好友数据
      <small>正在同步好友列表…</small>
    </div>

    <template v-else>
      <!-- 同实例 -->
      <div v-if="grouped.same.length" class="fg">
        <div class="fg-head accent" title="折叠 / 展开" v-clickable="(e) => (toggleGroup('same'))" >
          <i class="pi pi-map-marker"></i>
          <span>同实例好友</span>
          <span v-if="locLabelFull(store.me.location)" class="fg-loc" v-clickable.stop="() => openInstance(store.me.location)" :title="'查看房间信息'">{{ locLabelFull(store.me.location) }}</span>
          <span class="fg-count">{{ grouped.same.length }}</span>
          <i class="pi fg-arrow" :class="isCollapsed('same') ? 'pi-chevron-down' : 'pi-chevron-up'"></i>
        </div>
        <div v-if="!isCollapsed('same')" class="fg-body">
          <div v-for="f in grouped.same" :key="f.userId" class="friend-card" v-clickable="(e) => (openUser(f.userId))" >
            <Avatar :image="avatarOf(f)" shape="circle" :label="avatarLabel(avatarOf(f), f.displayName)" />
            <div class="fc-text">
              <!-- 2026-11-17 第 221 轮：信任等级此前**只用颜色表达**（WCAG 1.4.1 要求不能只靠颜色）。
                   约 8% 男性有色觉缺陷，无法分辨 Known User（橙）/ Trusted User（紫）/ User（绿）。
                   加 title + aria-label 提供文字冗余，不占视觉空间。 -->
              <b :style="{ color: trustColor(f.trustLevel) }"
                 :title="nameFor(f) + (f.trustLevel ? '（信任等级：' + f.trustLevel + '）' : '')"
                 :aria-label="nameFor(f) + (f.trustLevel ? '（' + f.trustLevel + '）' : '')">{{ nameFor(f) }}</b>
              <small v-if="f.memo" class="fc-memo" :title="'备注：' + f.memo">{{ f.memo }}</small>
              <small v-if="f.worldName" class="fc-loc" @click.stop="openWorld(f.worldId)" :title="'打开世界：' + f.worldName"><i class="pi pi-globe"></i> {{ f.worldName }}</small>
              <small><span class="fc-dot" :style="friendDotStyle(f)"></span><span class="fc-st">{{ statusText(f) }}</span><i v-if="platformIcon(f.platform)" class="pi fc-plat" :class="platformIcon(f.platform)" :title="platformLabel(f.platform)"></i><template v-if="onlineSince(f)"> · {{ onlineSince(f) }}</template></small>
            </div>
          </div>
        </div>
      </div>

      <!-- 同世界（同世界不同实例） -->
      <div v-if="grouped.sworld && grouped.sworld.length" class="fg">
        <div class="fg-head" title="同世界、不同实例的在线好友（折叠 / 展开）" v-clickable="(e) => (toggleGroup('sworld'))" >
          <i class="pi pi-compass"></i>
          <span>同世界好友</span>
          <span v-if="locLabelFull(store.me.location)" class="fg-loc" v-clickable.stop="() => openInstance(store.me.location)" :title="'查看我所在房间'">{{ locLabelFull(store.me.location) }}</span>
          <span class="fg-count">{{ grouped.sworld.length }}</span>
          <i class="pi fg-arrow" :class="isCollapsed('sworld') ? 'pi-chevron-down' : 'pi-chevron-up'"></i>
        </div>
        <div v-if="!isCollapsed('sworld')" class="fg-body">
          <div v-for="f in grouped.sworld" :key="f.userId" class="friend-card" v-clickable="(e) => (openUser(f.userId))" >
            <Avatar :image="avatarOf(f)" shape="circle" :label="avatarLabel(avatarOf(f), f.displayName)" />
            <div class="fc-text">
              <!-- 2026-11-17 第 221 轮：信任等级此前**只用颜色表达**（WCAG 1.4.1 要求不能只靠颜色）。
                   约 8% 男性有色觉缺陷，无法分辨 Known User（橙）/ Trusted User（紫）/ User（绿）。
                   加 title + aria-label 提供文字冗余，不占视觉空间。 -->
              <b :style="{ color: trustColor(f.trustLevel) }"
                 :title="nameFor(f) + (f.trustLevel ? '（信任等级：' + f.trustLevel + '）' : '')"
                 :aria-label="nameFor(f) + (f.trustLevel ? '（' + f.trustLevel + '）' : '')">{{ nameFor(f) }}</b>
              <small v-if="f.memo" class="fc-memo" :title="'备注：' + f.memo">{{ f.memo }}</small>
              <small v-if="roomLabelOf(f)" class="fc-loc" @click.stop="openInstance(f.location)" :title="'查看房间信息（同一世界下的不同房间会分别标注）'"><i class="pi pi-map-marker"></i> {{ roomLabelOf(f) }}</small>
              <small><span class="fc-dot" :style="friendDotStyle(f)"></span>{{ statusText(f) }}<span v-if="locText(f)"> · {{ locText(f) }}</span><i v-if="platformIcon(f.platform)" class="pi fc-plat" :class="platformIcon(f.platform)" :title="platformLabel(f.platform)"></i><template v-if="onlineSince(f)"> · {{ onlineSince(f) }}</template></small>
            </div>
          </div>
        </div>
      </div>

      <!-- 世界分组 -->
      <div v-for="(g, gi) in grouped.groups" :key="(g.worldId || g.label) + '#' + gi" class="fg">
        <div class="fg-head" title="折叠 / 展开" v-clickable="(e) => (toggleGroup('w:' + (g.worldId || g.label)))" >
          <img v-if="groupIcon(g)" :src="groupIcon(g)" class="fg-thumb" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
          <i v-else class="pi fg-ico" :class="g.label === '私密实例' ? 'pi-lock' : (g.label === '网页端在线' ? 'pi-desktop' : 'pi-globe')" aria-hidden="true"></i>
          <span>{{ g.label }}</span>
          <span v-if="g.loc && !g.mixedRooms" class="fg-loc" v-clickable.stop="() => openInstance(g.locFrom || g.list[0].location)" :title="'查看房间信息'">{{ g.loc }}</span>
          <span v-if="g.mixedRooms" class="fg-mixed" :title="'该世界下有多个房间，成员分别在不同房间'">（{{ g.roomCount }} 个房间）</span>
          <span class="fg-count">{{ g.list.length }}</span>
          <i class="pi fg-arrow" :class="isCollapsed('w:' + (g.worldId || g.label)) ? 'pi-chevron-down' : 'pi-chevron-up'"></i>
        </div>
        <div v-if="!isCollapsed('w:' + (g.worldId || g.label))" class="fg-body">
          <div v-for="f in g.list" :key="f.userId" class="friend-card" v-clickable="(e) => (openUser(f.userId))" >
            <Avatar :image="avatarOf(f)" shape="circle" :label="avatarLabel(avatarOf(f), f.displayName)" />
            <div class="fc-text">
              <!-- 2026-11-17 第 221 轮：信任等级此前**只用颜色表达**（WCAG 1.4.1 要求不能只靠颜色）。
                   约 8% 男性有色觉缺陷，无法分辨 Known User（橙）/ Trusted User（紫）/ User（绿）。
                   加 title + aria-label 提供文字冗余，不占视觉空间。 -->
              <b :style="{ color: trustColor(f.trustLevel) }"
                 :title="nameFor(f) + (f.trustLevel ? '（信任等级：' + f.trustLevel + '）' : '')"
                 :aria-label="nameFor(f) + (f.trustLevel ? '（' + f.trustLevel + '）' : '')">{{ nameFor(f) }}</b>
              <small v-if="f.memo" class="fc-memo" :title="'备注：' + f.memo">{{ f.memo }}</small>
              <small v-if="g.mixedRooms && roomLabelOf(f)" class="fc-loc" @click.stop="openInstance(f.location)" :title="'查看房间信息（同一世界下的不同房间会分别标注）'"><i class="pi pi-map-marker"></i> {{ roomLabelOf(f) }}</small>
              <small><span class="fc-dot" :style="friendDotStyle(f)"></span><span class="fc-st">{{ statusText(f) }}</span><i v-if="platformIcon(f.platform)" class="pi fc-plat" :class="platformIcon(f.platform)" :title="platformLabel(f.platform)"></i><template v-if="onlineSince(f)"> · {{ onlineSince(f) }}</template></small>
            </div>
          </div>
        </div>
      </div>

      <!-- 离线 -->
      <div v-if="grouped.offline.length" class="fg">
        <!-- 2026-11-17 第 49 轮：离线组此前**是唯一不可折叠的分组**（其余 4 个都有 toggleGroup + 箭头）。
             生产实测 41 个离线好友，占好友页总高度的 3/4 —— 想找在线的人得先滚过一整屏离线名单。
             补上与其余分组完全一致的折叠交互（key 用 'offline'，与其它组的 key 风格一致）。 -->
        <div class="fg-head" title="折叠 / 展开" v-clickable="(e) => (toggleGroup('offline'))" >
          <i class="pi pi-moon fg-ico" aria-hidden="true"></i>
          <span>离线</span>
          <span class="fg-count">{{ grouped.offline.length }}</span>
          <i class="pi fg-arrow" :class="isCollapsed('offline') ? 'pi-chevron-down' : 'pi-chevron-up'"></i>
        </div>
        <div v-if="!isCollapsed('offline')" class="fg-body">
          <div v-for="f in grouped.offline" :key="f.userId" class="friend-card" v-clickable="(e) => (openUser(f.userId))" >
            <Avatar :image="avatarOf(f)" shape="circle" :label="avatarLabel(avatarOf(f), f.displayName)" />
            <div class="fc-text">
              <!-- 2026-11-17 第 221 轮：信任等级此前**只用颜色表达**（WCAG 1.4.1 要求不能只靠颜色）。
                   约 8% 男性有色觉缺陷，无法分辨 Known User（橙）/ Trusted User（紫）/ User（绿）。
                   加 title + aria-label 提供文字冗余，不占视觉空间。 -->
              <b :style="{ color: trustColor(f.trustLevel) }"
                 :title="nameFor(f) + (f.trustLevel ? '（信任等级：' + f.trustLevel + '）' : '')"
                 :aria-label="nameFor(f) + (f.trustLevel ? '（' + f.trustLevel + '）' : '')">{{ nameFor(f) }}</b>
              <small v-if="f.memo" class="fc-memo" :title="'备注：' + f.memo">{{ f.memo }}</small>
              <small v-if="f.worldName" class="fc-loc" @click.stop="openWorld(f.worldId)" :title="'打开世界：' + f.worldName"><i class="pi pi-globe"></i> {{ f.worldName }}</small>
              <small><span class="fc-dot" :style="friendDotStyle(f)"></span>{{ statusText(f) }}<template v-if="offlineSince(f)"> · {{ offlineSince(f) }}</template></small>
            </div>
          </div>
        </div>
      </div>

      <!-- 2026-11-17 第 71 轮：这条空态此前固定写「试试清空搜索」，但搜索框为空时它也显示
           （例如切到「关注」tab 而关注名单为空）⇒ 让用户去清空一个本来就空的框。
           按「有没有搜索词」分成两种文案。 -->
      <div v-if="!grouped.same.length && !(grouped.sworld && grouped.sworld.length) && !grouped.groups.length && !grouped.offline.length" class="empty">
        {{ store.friendsSearch ? '无匹配好友——试试清空搜索或切换分组' : (store.friendsTab === 'fav' ? '关注名单为空——在资料弹窗点「关注」加入' : '当前分组没有好友——切换到「全部」查看') }}
      </div>
    </template>
  </div>
</template>

<style scoped>
.fv-toolbar { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; flex-wrap: wrap; }
.fv-seg { flex-wrap: wrap; }
.fv-seg-cnt {
  font-size: 10px;
  font-weight: 700;
  color: var(--text-dim);
  background: var(--surface-3);
  border-radius: 999px;
  padding: 0 5px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
.ui-seg-btn.active .fv-seg-cnt {
  background: color-mix(in srgb, var(--on-accent) 22%, transparent);
  color: var(--on-accent);
}
/* 搜索框与右侧好友栏搜索统一（使用 .ui-search 原语） */
.fv-search {
  max-width: 240px;
  width: 100%;
  margin-left: auto;
}
.fv-search-input { flex: 1; min-width: 0; }
.fg { margin-bottom: 14px; }
.fg-thumb {
  width: 22px;
  height: 22px;
  object-fit: cover;
  border-radius: 5px;
  flex: none;
}
.fg-ico { font-size: 12px; color: var(--accent); flex: none; }
.fg-head {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 700;
  color: var(--text);
  padding: 6px 10px;
  margin-bottom: 6px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-left: 3px solid color-mix(in srgb, var(--accent) 55%, var(--border));
  cursor: pointer;
  user-select: none;
  border-radius: 8px;
  transition: background 0.12s, color 0.12s, border-color 0.12s;
}
.fg-head:hover { background: var(--surface-3); color: var(--text); border-color: var(--border); border-left-color: var(--accent); }
.fg-head.accent { border-left-color: var(--ok); background: color-mix(in srgb, var(--ok) 8%, var(--surface-2)); color: var(--text); }
.fg-head.accent > .pi:first-child { color: var(--ok); }
.fg-arrow { flex: none; font-size: 9px; opacity: 0.7; margin-left: auto; }
.fg-count { flex: none; font-size: 10.5px; color: var(--text-dim); background: var(--surface-3); padding: 1px 7px; border-radius: 10px; }
.fg-mixed {
  font-size: 11px;
  color: var(--text-dim);
  white-space: nowrap;
}
.fg-loc {
  font-size: 10.5px;
  color: var(--text-dim);
  background: var(--surface-3);
  border: 1px solid var(--border);
  padding: 0 7px;
  border-radius: 8px;
  flex: 0 1 auto;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 42%;
  min-width: 0;
}
/* 2026-11-17 第 84 轮：minmax 从 240px 降到 230px。
   实测 900-956px 区间主区只有 484-544px（桌面三栏下两侧栏占 416px），
   minmax(240) + gap 6 需要 486px 才能放 2 列 ⇒ 484px 时掉成 1 列，
   而主区再宽 2px 立刻变 2 列 —— 临界点抖动。降到 230px 让 484px 稳定放 2 列。
   1280px+ 不受影响（主区 >700px，本来就 2-3 列）。 */
.fg-body { display: grid; grid-template-columns: repeat(auto-fill, minmax(216px, 1fr)); gap: 6px; }
.friend-card {
  display: flex;
  align-items: center;
  gap: 10px;
  /* 2026-11-17 第 59 轮：grid 项必须 min-width:0。
     grid 的 `1fr` 默认是 minmax(auto, 1fr)，auto 最小值取内容的 min-content ——
     卡片里的 <b>/<small> 都有 white-space:nowrap，它们的 min-content 把 track 撑到 364px，
     超过 360px 视口下的容器 326px ⇒ 卡片右侧被裁 38px（实测 6 张卡片全部 right=376）。
     加 min-width:0 后 grid 回到 326px，溢出消失。 */
  min-width: 0;
  padding: 8px 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  cursor: pointer;
  transition: background 0.12s, border-color 0.12s;
}
.friend-card:hover { background: var(--surface-2); border-color: var(--accent); }
.fc-text { min-width: 0; }
.fc-text b { display: block; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fc-text small { color: var(--text-dim); font-size: 11px; display: flex; align-items: center; gap: 5px; white-space: nowrap; overflow: hidden; }
/* 2026-11-17 第 82 轮：文本必须单独成 flex item 才能截断（同 .rf-st 的修法）。
   裸文本是匿名 flex item，text-overflow 对它无效 ⇒ 长状态会把 flex:none 的平台图标挤出容器被裁。
   受控复现：120px 容器 + 长文本 ⇒ 图标溢出 146px。 */
.fc-st { min-width: 0; flex: 0 1 auto; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fc-memo { display: block; font-size: 10px; color: var(--accent); opacity: 0.85; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
.fc-loc { display: block; font-size: 10px; color: var(--text-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; cursor: pointer; }
.fc-loc:hover { color: var(--accent); }
.fc-loc i { font-size: 8px; }
.fc-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; transform: translateY(1px); }
.fc-plat {
  flex: none;
  font-size: 10px;
  color: var(--text-dim);
  line-height: 1;
  cursor: help;
}
.fc-plat:hover { color: var(--text); }
@media (max-width: 899px) {
  .fg-body { grid-template-columns: 1fr 1fr; }
  /* 移动端：tab 与搜索框换行，搜索框独占一行全宽（此前被 5 个 tab 挤压到 74px 不可用） */
  .fv-toolbar { flex-wrap: wrap; row-gap: 8px; }
  .fv-seg { width: 100%; }
  .fv-search { max-width: none; flex: 1 1 100%; order: 3; margin-left: 0; }
  /* C1/C2：触屏目标加大 + 字号提升 */
  .fg-head { padding: 8px 9px; }
  .fg-head > span:nth-child(2) { font-size: 12.5px; }
  .friend-card { padding: 10px 11px; }
  .fc-text b { font-size: 13px; }
  .fc-text small { font-size: 11.5px; }
}
@media (max-width: 560px) {
  .fg-body { grid-template-columns: 1fr; }
}
</style>
