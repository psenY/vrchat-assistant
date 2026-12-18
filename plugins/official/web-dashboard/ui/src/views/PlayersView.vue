<script setup>
import { ref, onMounted, onUnmounted, computed } from 'vue';
import { get } from '../api.js';
import { locLabel, platformLabel, platformIcon, trustColor, statusLabels, avatarLabel } from '../utils.js';
import { openUser, openWorld, copyText } from '../store.js';
import { toast } from '../toast.js';

const statusText = (s) => statusLabels[s] || '';

// 房间玩家列表（VRCX PlayerList）：当前所在实例 + 同房在线好友。
// 诚实限制：VRChat API 不暴露非好友玩家（VRCX 靠 Photon 抓包），服务器端仅好友可见。
const data = ref(null);
const loading = ref(false);
const loadErr = ref('');   // 加载失败与「确实不在实例中」必须区分
const q = ref('');

async function load() {
  if (loading.value) return;
  loading.value = true;
  loadErr.value = '';
  try {
    data.value = await get('/api/dashboard/player-list');
  } catch (e) {
    // 失败时保持旧数据，只记错误原因：把失败写成 inInstance:false
    // 会让界面宣称「当前不在任何实例中」，那是另一件事。
    loadErr.value = String(e.message || e);
  } finally {
    loading.value = false;
  }
}

const players = computed(() => (data.value && Array.isArray(data.value.players) ? data.value.players : []));
const filteredPlayers = computed(() => {
  const kw = q.value.trim().toLowerCase();
  if (!kw) return players.value;
  return players.value.filter((p) => {
    const name = String(p.displayName || '').toLowerCase();
    const desc = String(p.statusDescription || '').toLowerCase();
    const uid = String(p.userId || '').toLowerCase();
    return name.includes(kw) || desc.includes(kw) || uid.includes(kw);
  });
});

const trustDot = (t) => {
  const c = trustColor(t);
  return c ? { style: { background: c } } : {};
};

// 30 秒自动刷新（对齐文案；卸载时清理）
let timer = null;
function copyPlayerLink(p) {
  const uid = p.userId;
  if (!String(uid).startsWith('usr_')) { toast('无用户 ID', 'warn'); return; }
  copyText('https://vrchat.com/home/user/' + uid, '玩家链接已复制');
}

onMounted(() => {
  load();
  timer = setInterval(load, 30000);
});
onUnmounted(() => { if (timer) clearInterval(timer); });
</script>

<template>
  <div class="pl">
    <div class="pl-head">
      <h2><i class="pi pi-id-card"></i> 房间玩家</h2>
      <span v-if="data && data.inInstance" class="ui-badge-cnt">{{ players.length }} 人</span>
      <span class="pl-count ui-page-sub">当前实例同房好友 · 30 秒自动刷新</span>
      <Button size="small" text icon="pi pi-refresh" :loading="loading" title="刷新" @click="load" aria-label="刷新" />
    </div>

    <div v-if="loadErr" role="status" class="empty" style="padding:28px">
      <i class="pi pi-exclamation-triangle empty-icon" aria-hidden="true"></i>
      加载房间玩家失败：{{ loadErr }}
      <div style="margin-top:8px;font-size:12px;opacity:0.8">这不代表你不在实例中 —— 是请求本身失败了。可点「刷新」重试。</div>
    </div>
    <div v-else-if="data === null" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>

    <template v-else-if="data && data.inInstance">
      <div class="pl-world" v-clickable="() => data.world && data.world.worldId && openWorld(data.world.worldId)">
        <img
          v-if="data.world && data.world.imageUrl"
          class="pl-cover"
          :src="data.world.imageUrl"
          :alt="data.world.name || '世界封面'"
          @error="(e) => { e.target.style.display = 'none'; }"
        />
        <div v-else class="pl-cover pl-cover-empty" aria-hidden="true">
          <i class="pi pi-globe"></i>
        </div>
        <div class="pl-winfo">
          <div class="pl-wtop">
            <b class="pl-wname" :title="(data.world && data.world.name) || (data.world && data.world.worldId) || '未知世界'">
              {{ (data.world && data.world.name) || (data.world && data.world.worldId) || '未知世界' }}
            </b>
            <span class="ui-badge-cnt">同房好友 {{ players.length }} 人</span>
          </div>
          <small class="pl-wsub">
            {{ locLabel(data.location) }}
            <template v-if="data.instance && data.instance.capacity"> · 容量 {{ data.instance.capacity }}</template>
            <template v-if="data.instance && data.instance.platforms && data.instance.platforms.length"> · 平台 {{ data.instance.platforms.join('/') }}</template>
          </small>
        </div>
        <Button
          v-if="data.world && data.world.worldId"
          text
          size="small"
          icon="pi pi-external-link"
          title="查看世界资料"
          @click.stop="openWorld(data.world.worldId)"
          aria-label="查看世界资料"
        />
      </div>

      <div v-if="players.length > 0" class="ui-toolbar">
        <div class="ui-search pl-search">
          <i class="pi pi-search ui-search-ico" aria-hidden="true"></i>
          <input
            v-model="q"
            type="text"
            class="pl-filter-input"
            placeholder="按昵称、状态或 ID 筛选同房好友…"
            aria-label="筛选同房好友"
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
        <span v-if="q" class="ui-badge-cnt">匹配 {{ filteredPlayers.length }} / {{ players.length }}</span>
      </div>

      <div class="pl-list">
        <div
          v-for="p in filteredPlayers"
          :key="p.userId"
          class="pl-row"
          v-clickable="() => openUser(p)"
        >
          <span class="pl-dot" v-bind="trustDot(p.trustLevel)" :title="p.trustLevel || ''"></span>
          <Avatar
            :image="p.userIcon || p.avatarUrl || ''"
            :label="avatarLabel(p.userIcon || p.avatarUrl, p.displayName)"
            shape="circle"
            size="normal"
          />
          <div class="pl-info">
            <b class="pl-name" :title="p.displayName">{{ p.displayName }}</b>
            <small class="pl-sub" :title="p.statusDescription || statusText(p.status) || p.userId">
              {{ p.statusDescription || statusText(p.status) || p.userId }}
            </small>
          </div>
          <span class="pl-platform" :title="platformLabel(p.platform)">
            <i v-if="platformIcon(p.platform)" :class="'pi ' + platformIcon(p.platform)"></i>
            <template v-else>{{ platformLabel(p.platform) }}</template>
          </span>
          <Button
            v-if="String(p.userId || '').startsWith('usr_')"
            class="pl-copy"
            icon="pi pi-link"
            text
            size="small"
            rounded
            :aria-label="'复制玩家链接 ' + (p.displayName || '')"
            title="复制玩家链接"
            @click.stop="copyPlayerLink(p)"
          />
        </div>
        <div v-if="!players.length" class="empty" style="padding:20px">同房暂无私密好友（非好友玩家 API 不暴露）</div>
        <div v-else-if="!filteredPlayers.length" class="empty" style="padding:20px">
          没有匹配「{{ q }}」的同房好友——请尝试更换关键词或清除筛选
          <div class="pl-clear-wrap"><Button size="small" label="清除筛选" icon="pi pi-filter-slash" @click="q = ''" /></div>
        </div>
      </div>
    </template>

    <div v-else class="empty" style="padding:32px">
      <i class="pi pi-home" style="font-size:26px;display:block;margin-bottom:10px"></i>
      当前不在任何 VRChat 实例中
    </div>
  </div>
</template>

<style scoped>
.pl { padding: 4px; }
.pl-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.pl-count { flex: 1; min-width: 120px; }

.pl-world {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 12px;
  background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 8%, var(--surface)), var(--surface));
  border: 1px solid var(--border);
  margin-bottom: 12px;
  cursor: pointer;
  width: 100%;
  transition: border-color 0.14s, transform 0.12s, box-shadow 0.14s;
}
.pl-world:hover {
  border-color: var(--accent);
  transform: translateY(-1px);
  box-shadow: 0 4px 14px var(--shadow-soft);
}
.pl-world:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.pl-cover { width: 88px; height: 50px; object-fit: cover; border-radius: 8px; flex: none; background: var(--surface-3); border: 1px solid var(--border-soft); }
.pl-cover-empty { display: flex; align-items: center; justify-content: center; color: var(--text-dim); font-size: 18px; }
.pl-winfo { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 4px; }
.pl-wtop { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.pl-wname { font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.pl-wsub { font-size: 11px; color: var(--text-dim); display: block; }

.pl-search { flex: 1 1 220px; max-width: 420px; }
.pl-filter-input { flex: 1; min-width: 0; }

.pl-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 8px;
}
.pl-list .empty { grid-column: 1 / -1; }
.pl-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 9px 10px;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
  cursor: pointer;
  width: 100%;
  transition: border-color 0.14s, background 0.14s, transform 0.12s, box-shadow 0.14s;
}
.pl-row:hover {
  border-color: var(--accent);
  background: var(--surface-2);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px var(--shadow-soft);
}
.pl-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.pl-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--text-dim); }
.pl-info { min-width: 0; flex: 1; }
.pl-name { font-size: 13px; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pl-sub { font-size: 11px; color: var(--text-dim); display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.pl-platform {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  font-size: 11px;
  color: var(--text-dim);
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
  border-radius: 999px;
  padding: 2px 7px;
  min-height: 22px;
  flex: none;
  transition: border-color 0.12s, color 0.12s;
}
.pl-row:hover .pl-platform { border-color: var(--border); color: var(--text); }
.pl-copy { flex: none; margin-left: auto; }
.pl-clear-wrap { margin-top: 10px; }

@media (max-width: 899px) {
  .pl-world { flex-wrap: wrap; }
}
</style>
