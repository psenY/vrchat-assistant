<script setup>
import { ref, computed, onMounted } from 'vue';
import { get } from '../api.js';
import { fmtMin } from '../utils.js';
import { store, setView, openUser, openWorld, openAvatar, openGroup, copyText } from '../store.js';
import { toast } from '../toast.js';
import { cleanList } from '../utils/listShapes.js';

// 工具：快捷入口 + 手动同步 + ID 跳转 + 本周常去世界
const syncing = ref(false);
const idInput = ref('');
const topWorlds = ref(null);
const loadingWorlds = ref(false);
const loadErr = ref('');

const onlineFriendsCount = computed(() => (Array.isArray(store.onlineFriends) ? store.onlineFriends.length : 0));
const totalFriendsCount = computed(() => (Array.isArray(store.friends) ? store.friends.length : 0));

const QUICK_NAV = [
  { view: 'open', icon: 'pi-external-link', title: '直达打开', desc: '粘贴 ID、实例串或链接直达弹窗' },
  { view: 'search', icon: 'pi-search', title: '全站搜索', desc: '搜索玩家、世界、模型与群组' },
  { view: 'logs', icon: 'pi-history', title: '服务日志', desc: '排查连接状态与运行期日志' },
  { view: 'moderation', icon: 'pi-ban', title: '屏蔽管理', desc: '管理黑名单与静音玩家列表' },
];

async function syncNow() {
  if (syncing.value) return;
  syncing.value = true;
  try {
    const f = await get('/api/dashboard/friends?limit=1000');  // issue #127：同步也全量
    if (f && Array.isArray(f.friends)) {
      store.friends = f.friends;
      toast(`已同步好友列表（${f.friends.length} 人）`, 'success');
    } else {
      throw new Error('响应格式异常');
    }
  } catch (e) {
    toast('同步失败：' + (e.message || e), 'error');
  } finally {
    syncing.value = false;
  }
}

// 从输入提取 ID（支持纯 ID 或 vrchat.com 网页链接）
const parsed = computed(() => {
  const t = idInput.value.trim();
  const m = t.match(/(usr|wrld|avtr|grp)_[a-f0-9-]+/i);
  return m ? m[0] : '';
});
const link = computed(() => {
  if (!parsed.value) return '';
  const type = parsed.value.slice(0, 4);
  const map = { usr: 'user', wrld: 'world', avtr: 'avatar', grp: 'group' };
  return `https://vrchat.com/home/${map[type]}/${parsed.value}`;
});

function openById() {
  if (!parsed.value) {
    toast('未能识别有效的 VRChat ID', 'warn');
    return;
  }
  const id = parsed.value;
  if (id.startsWith('usr_')) openUser(id);
  else if (id.startsWith('wrld_')) openWorld(id);
  else if (id.startsWith('avtr_')) openAvatar(id);
  else if (id.startsWith('grp_')) openGroup(id);
}

async function loadTopWorlds() {
  if (loadingWorlds.value) return;
  loadingWorlds.value = true;
  loadErr.value = '';
  try {
    const [wrRes, rwRes] = await Promise.allSettled([
      get('/api/dashboard/weekly-report?days=7'),
      get('/api/dashboard/recent-worlds?limit=30'),
    ]);
    const rwOk = rwRes.status === 'fulfilled' && rwRes.value && Array.isArray(rwRes.value.worlds);
    const wrOk = wrRes.status === 'fulfilled' && wrRes.value && !wrRes.value.error;
    if (!wrOk && !rwOk) {
      const reason = (wrRes.reason && wrRes.reason.message) || (rwRes.reason && rwRes.reason.message) || '接口请求失败';
      throw new Error(String(reason));
    }
    const thumbMap = new Map();
    const recentList = rwOk ? cleanList(rwRes.value.worlds) : [];
    for (const w of recentList) {
      if (w.worldId && w.imageUrl) thumbMap.set(w.worldId, w.imageUrl);
    }
    const wrList = wrOk ? cleanList(wrRes.value.topWorlds || []) : [];
    if (wrList.length) {
      topWorlds.value = wrList.slice(0, 8).map((w) => ({
        worldId: w.worldId,
        name: w.name || w.worldName || w.worldId,
        visits: w.visits || 0,
        minutes: w.minutes || 0,
        imageUrl: w.imageUrl || thumbMap.get(w.worldId) || '',
      }));
    } else {
      topWorlds.value = recentList
        .slice()
        .sort((a, b) => (b.minutes || 0) - (a.minutes || 0) || (b.visits || 0) - (a.visits || 0))
        .slice(0, 8)
        .map((w) => ({
          worldId: w.worldId,
          name: w.worldName || w.name || w.worldId,
          visits: w.visits || 0,
          minutes: w.minutes || 0,
          imageUrl: w.imageUrl || '',
        }));
    }
  } catch (e) {
    loadErr.value = String((e && e.message) || e);
  } finally {
    loadingWorlds.value = false;
  }
}

onMounted(loadTopWorlds);
</script>

<template>
  <div class="tw">
    <div class="tl-head">
      <h2><i class="pi pi-wrench"></i> 工具</h2>
      <span class="tl-sub ui-page-sub">快捷入口 · 手动同步与 ID 跳转</span>
      <span class="tl-status ui-badge-cnt">
        在线 {{ onlineFriendsCount }} / {{ totalFriendsCount }} · WS {{ store.wsStatus || '—' }} · SSE {{ store.sseStatus === 'connected' ? '已连接' : '重连中' }}
      </span>
    </div>

    <div class="tl-nav-grid" role="navigation" aria-label="快捷工具入口">
      <button
        v-for="item in QUICK_NAV"
        :key="item.view"
        type="button"
        class="tl-nav-card"
        @click="setView(item.view)"
      >
        <span class="tl-nav-ico"><i class="pi" :class="item.icon" aria-hidden="true"></i></span>
        <div class="tl-nav-body">
          <b class="tl-nav-title">{{ item.title }}</b>
          <small class="tl-nav-desc">{{ item.desc }}</small>
        </div>
        <i class="pi pi-angle-right tl-nav-arrow" aria-hidden="true"></i>
      </button>
    </div>

    <div class="tw-grid">
      <div class="tcard">
        <h3><i class="pi pi-sync"></i> 手动同步</h3>
        <p>向后端请求全量好友状态同步（刷新右侧好友栏与好友数据）。动态数据本身由实时事件推送，一般无需手动。</p>
        <Button label="立即同步" icon="pi pi-sync" size="small" :loading="syncing" @click="syncNow" />
      </div>

      <div class="tcard">
        <h3><i class="pi pi-external-link"></i> ID 跳转与链接</h3>
        <p>粘贴 VRChat ID（<code>usr_</code> / <code>wrld_</code> / <code>avtr_</code> / <code>grp_</code>）或网页链接，可打开资料弹窗或复制标准链接。</p>
        <div class="trow">
          <input v-model="idInput" placeholder="粘贴 ID 或链接…" class="t-input" aria-label="VRChat ID 输入" @keydown.enter="openById" />
          <Button label="打开" icon="pi pi-arrow-right" size="small" @click="openById" :disabled="!parsed" />
        </div>
        <div v-if="link" class="tlink">
          <code class="t-code">{{ link }}</code>
          <Button icon="pi pi-copy" text rounded size="small" aria-label="复制链接" title="复制链接" @click="copyText(link)" />
        </div>
        <div v-else class="t-hint">支持格式：usr_xxx / wrld_xxx / avtr_xxx / grp_xxx</div>
      </div>
    </div>

    <section class="tl-sec" aria-labelledby="tl-top-worlds-title">
      <div class="tl-sec-head">
        <h3 id="tl-top-worlds-title"><i class="pi pi-globe" aria-hidden="true"></i> 本周常去世界</h3>
        <span class="tl-sec-sub">近 7 天到访时长排行</span>
        <Button size="small" text icon="pi pi-refresh" :loading="loadingWorlds" title="刷新" aria-label="刷新本周常去世界" @click="loadTopWorlds" />
      </div>

      <div v-if="loadingWorlds && topWorlds === null" class="loading-mini">
        <ProgressSpinner style="width:28px;height:28px" strokeWidth="4" />
      </div>
      <div v-else-if="loadErr" role="status" class="empty">
        <i class="pi pi-exclamation-triangle empty-icon" aria-hidden="true"></i>
        加载常去世界失败：{{ loadErr }}
        <div class="tl-retry"><Button size="small" icon="pi pi-refresh" label="重试" :loading="loadingWorlds" @click="loadTopWorlds" /></div>
      </div>
      <div v-else-if="!topWorlds || !topWorlds.length" class="empty">
        <i class="pi pi-map empty-icon" aria-hidden="true"></i>
        本周暂无世界到访记录——在 VRChat 进入任意世界后会自动累计到此处
      </div>
      <div v-else class="tl-world-grid">
        <div
          v-for="(w, idx) in topWorlds"
          :key="w.worldId || idx"
          class="tw-world-card"
          v-clickable="() => w.worldId && openWorld(w.worldId)"
        >
          <div class="tw-thumb-wrap">
            <img
              v-if="w.imageUrl"
              :src="w.imageUrl"
              :alt="w.name"
              class="tw-thumb"
              loading="lazy"
              @error="(e) => { e.target.style.display = 'none'; }"
            />
            <div v-else class="tw-thumb tw-thumb-empty"><i class="pi pi-globe" aria-hidden="true"></i></div>
            <span class="tw-rank" :class="{ 'tw-rank-top': idx < 3 }">#{{ idx + 1 }}</span>
          </div>
          <div class="tw-wbody">
            <b class="tw-wname" :title="w.name">{{ w.name }}</b>
            <div class="tw-wpills">
              <span class="tw-pill">{{ w.visits || 0 }} 次</span>
              <span class="tw-pill">{{ fmtMin(w.minutes) || '0 分钟' }}</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.tw { padding: 4px; }
.tl-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.tl-sub { flex: 1; min-width: 120px; }
.tl-status { white-space: nowrap; }

.tl-nav-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 10px;
  margin-bottom: 14px;
}
.tl-nav-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  color: inherit;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.14s, background 0.14s, transform 0.12s, box-shadow 0.14s;
}
.tl-nav-card:hover {
  border-color: var(--accent);
  background: var(--surface-2);
  transform: translateY(-1px);
  box-shadow: 0 4px 12px var(--shadow-soft);
}
.tl-nav-ico {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--accent) 14%, var(--surface-2));
  color: var(--accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  font-size: 14px;
}
.tl-nav-body { min-width: 0; flex: 1; }
.tl-nav-title { display: block; font-size: 13px; font-weight: 600; }
.tl-nav-desc { display: block; font-size: 11px; color: var(--text-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tl-nav-arrow { color: var(--text-dim); font-size: 12px; flex: none; transition: color 0.12s, transform 0.12s; }
.tl-nav-card:hover .tl-nav-arrow { color: var(--accent); transform: translateX(2px); }

.tw-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; margin-bottom: 16px; }
.tcard {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 14px 16px;
  transition: border-color 0.14s, transform 0.12s, box-shadow 0.14s;
}
.tcard:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  transform: translateY(-1px);
  box-shadow: 0 4px 14px var(--shadow-soft);
}
.tcard h3 { font-size: 13px; font-weight: 700; margin: 0 0 8px; display: flex; align-items: center; gap: 6px; }
.tcard h3 .pi { color: var(--accent); }
.tcard p { font-size: 12px; color: var(--text-dim); margin: 0 0 12px; line-height: 1.6; }
.tcard code { font-family: var(--font-mono, monospace); background: var(--surface-2); padding: 1px 5px; border-radius: 4px; font-size: 11px; }
.trow {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 2px 0 10px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 8px;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.trow:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 18%, transparent);
}
.t-input { flex: 1; min-width: 0; height: 100%; padding: 0; }
.tlink { display: flex; align-items: center; gap: 6px; margin-top: 10px; }
.t-code { font-size: 11px; background: var(--surface-2); border-radius: 6px; padding: 5px 8px; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: rtl; text-align: left; }
.t-hint { font-size: 11px; color: var(--text-dim); margin-top: 10px; }

.tl-sec {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 14px 16px;
}
.tl-sec-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}
.tl-sec-head h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 6px;
}
.tl-sec-head h3 .pi { color: var(--accent); }
.tl-sec-sub { font-size: 11px; color: var(--text-dim); flex: 1; }
.tl-retry { margin-top: 10px; }

.tl-world-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
  gap: 10px;
}
.tw-world-card {
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  cursor: pointer;
  transition: border-color 0.12s, transform 0.12s;
}
.tw-world-card:hover { border-color: var(--accent); transform: translateY(-1px); }
.tw-thumb-wrap { position: relative; aspect-ratio: 16 / 9; background: var(--surface-3); overflow: hidden; }
.tw-thumb { width: 100%; height: 100%; object-fit: cover; display: block; }
.tw-thumb-empty { display: flex; align-items: center; justify-content: center; color: var(--text-dim); font-size: 20px; }
.tw-rank {
  position: absolute;
  top: 6px;
  left: 6px;
  font-size: 10px;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 999px;
  background: var(--overlay-soft);
  color: var(--on-overlay);
}
.tw-rank.tw-rank-top {
  background: var(--accent-solid);
  color: var(--on-accent);
}
.tw-wbody { padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
.tw-wname {
  font-size: 12px;
  font-weight: 600;
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.tw-wpills { display: flex; gap: 6px; flex-wrap: wrap; }
.tw-pill {
  font-size: 11px;
  color: var(--text-dim);
  background: var(--surface);
  border: 1px solid var(--border-soft);
  border-radius: 999px;
  padding: 1px 8px;
}
</style>
