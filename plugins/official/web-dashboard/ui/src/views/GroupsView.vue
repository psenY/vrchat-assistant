<script setup>
import { ref, onMounted, computed } from 'vue';
import { get } from '../api.js';
import { openGroup, copyText } from '../store.js';
import { toast } from '../toast.js';
import { cleanList } from '../utils/listShapes.js';

// 我的群组（get_user_groups；详情由 GroupDialog 走 /group 接口带缓存）
const data = ref(null);
const loading = ref(false);
// 加载错误（第 69 轮）：失败不再写成「确实没有群组」
const loadErr = ref('');
const q = ref('');

// 最新公告懒加载（每个群组一次本地查询，秒回）
const annMap = ref({});
const annLoading = ref(new Set());
async function loadAnn(g) {
  const gid = g.groupId || g.name;
  if (annLoading.value.has(gid) || annMap.value[gid] !== undefined) return;
  annLoading.value.add(gid);
  try {
    const r = await get('/api/dashboard/group-announcements?groupId=' + encodeURIComponent(gid) + '&limit=1');
    if (r && r.error) throw new Error(r.error);
    annMap.value = { ...annMap.value, [gid]: (r && r.announcements && r.announcements[0]) || null };
  } catch {
    // 失败时不把 annMap[gid] 写为 null，保留未加载/旧值以便下次点击重试
  } finally {
    annLoading.value.delete(gid);
  }
}
function copyGroupLink(g) {
  const gid = g.groupId || g.name;
  if (!String(gid).startsWith('grp_')) { toast('无群组 ID，无法生成链接', 'warn'); return; }
  copyText('https://vrchat.com/home/group/' + gid, '群组链接已复制');
}

function annText(g) {
  const a = annMap.value[g.groupId || g.name];
  return a ? (a.title || a.text || '').slice(0, 40) : '';
}

async function load() {
  if (loading.value) return;
  loading.value = true;
  loadErr.value = '';
  try {
    // 2026-11-17 第 69 轮：`get()` 默认 25s 超时，而 /my-groups 冷加载实测 **51.1s**
    // （54 个群组，逐个走限流队列）⇒ 用默认超时**必定失败**。这里放宽到 90s。
    const r = await get('/api/dashboard/my-groups', 90000);
    if (r && r.error) throw new Error(r.error);
    data.value = r;
  } catch (e) {
    // 保持旧值 + 记错误态（模板里有可重试的错误块）
    loadErr.value = String((e && e.message) || e);
    toast('加载群组失败：' + loadErr.value, 'error');
  } finally {
    loading.value = false;
  }
}

const invites = ref([]);
const invitesLoading = ref(false);
async function loadInvites() {
  invitesLoading.value = true;
  try {
    const r = await get('/api/dashboard/group-invites');
    invites.value = cleanList((r && r.invites) || []);
  } catch (err) {
    // 2026-09-22 彻查：失败不写正常态（[]=「没有邀请」✗）⇒ 保持旧值 + 如实报错 ✓
    toast('群组邀请加载失败：' + ((err && err.message) || err), 'error');
  } finally { invitesLoading.value = false; }
}

const groups = computed(() => {
  const list = (data.value && data.value.groups) || [];
  const query = q.value.trim().toLowerCase();
  if (!query) return list;
  return list.filter((g) =>
    (g.name || '').toLowerCase().includes(query) || (g.groupId || '').includes(query) || (g.shortCode || '').toLowerCase().includes(query));
});

const RANK_LABEL = { owner: '群主', admin: '管理员', moderator: '版主', member: '成员', invited: '已受邀', banned: '已封禁' };
const rankLabel = (r) => RANK_LABEL[r] || r || '';

onMounted(async () => {
  loadInvites();
  await load();
  // 首屏群组最新公告批量懒加载（限 8 个避免瞬时并发）
  const gs = (groups.value || []).slice(0, 8);
  gs.forEach((g) => loadAnn(g));
});
</script>

<template>
  <div class="mg">
    <div class="mg-head">
      <h2><i class="pi pi-sitemap"></i> 我的群组</h2>
      <span v-if="data && Number.isFinite(Number(data.count))" class="ui-badge-cnt">{{ data.count }} 个</span>
      <!-- 2026-11-24：后端未返回 count 时，原先直接拼出「共 undefined 个」 -->
      <span class="mg-count">{{ data && Number.isFinite(Number(data.count)) ? '共 ' + data.count + ' 个 · 打开群组详情' : '打开群组详情' }}</span>
      <div class="ui-search mg-search">
        <i class="pi pi-search ui-search-ico" aria-hidden="true"></i>
        <input v-model="q" class="mg-input" placeholder="搜索群组名称 / 短码 / ID…" aria-label="搜索群组" />
        <button v-if="q" type="button" class="ui-search-clear" title="清空搜索" aria-label="清空搜索" @click="q = ''">
          <i class="pi pi-times"></i>
        </button>
      </div>
      <Button size="small" text icon="pi pi-refresh" :loading="loading" title="刷新" @click="load" aria-label="刷新" />
    </div>

    <div v-if="loading && !data" class="loading-mini">
      <ProgressSpinner style="width:28px;height:28px" strokeWidth="4" />
      <div style="margin-top:8px;font-size:12px;color:var(--text-dim)">群组较多时需要几十秒（逐个查询限流），请稍候</div>
    </div>
    <div v-else-if="loadErr && !groups.length" role="status" class="empty" style="padding:24px">
      <i class="pi pi-exclamation-triangle empty-icon" aria-hidden="true"></i>
      群组加载失败：{{ loadErr }}
      <div style="margin-top:12px"><Button size="small" icon="pi pi-refresh" label="重试" :loading="loading" @click="load" /></div>
    </div>
    <div v-else-if="!groups.length" class="empty" style="padding:24px">
      {{ q ? '无匹配群组——试试清空搜索' : '暂未加入任何群组——在 VRChat 里加入群组后会出现在这里' }}
    </div>
    <div v-else class="mg-list">
      <!-- 收到的群组邀请（self-only 端点；打开群组详情） -->
      <div v-if="invites.length" class="mg-invites">
        <div class="mg-inv-head">收到的邀请（{{ invites.length }}）</div>
        <div v-for="g in invites" :key="g.groupId" class="mg-row mg-invite" v-clickable="(e) => openGroup(g.groupId)">
          <img v-if="g.iconUrl" class="mg-icon mg-icon-img" :src="g.iconUrl" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
          <div v-else class="mg-icon"><i class="pi pi-sitemap"></i></div>
          <div class="mg-info">
            <b class="mg-name" :title="g.name || g.groupId">{{ g.name || g.groupId }}</b>
            <small class="mg-sub">{{ g.memberCount != null ? g.memberCount + ' 成员' : '' }}{{ g.isVerified ? ' · 已认证' : '' }}</small>
          </div>
          <i class="pi pi-chevron-right mg-arrow" aria-hidden="true"></i>
        </div>
      </div>
      <div v-for="g in groups" :key="g.groupId || g.name" class="mg-row" v-clickable="(e) => { loadAnn(g); openGroup(g.groupId || g.name); }">
        <img v-if="g.iconUrl" class="mg-icon mg-icon-img" :src="g.iconUrl" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
        <div v-else class="mg-icon"><i class="pi pi-sitemap"></i></div>
        <div class="mg-info">
          <div class="mg-title-row">
            <b class="mg-name" :title="g.name || g.groupId">{{ g.name || g.groupId }}</b>
            <span v-if="g.isVerified" class="mg-verified" title="已认证群组"><i class="pi pi-verified"></i></span>
          </div>
          <small v-if="annText(g)" class="mg-ann" :title="'最新公告：' + annText(g)"><i class="pi pi-megaphone"></i> <span>{{ annText(g) }}</span></small>
          <div class="mg-sub">
            <span v-if="g.shortCode" class="mono">#{{ g.shortCode }}</span>
            <span v-if="g.memberCount != null">{{ g.memberCount }} 成员</span>
            <span v-if="g.myRank" class="mg-rank">{{ rankLabel(g.myRank) }}</span>
          </div>
        </div>
        <Button v-if="String(g.groupId || '').startsWith('grp_')" class="mg-copy" icon="pi pi-link" text size="small" rounded :aria-label="'复制群组链接 ' + (g.name || '')" title="复制群组链接" @click.stop="copyGroupLink(g)" />
        <i class="pi pi-chevron-right mg-arrow" aria-hidden="true"></i>
      </div>
    </div>
  </div>
</template>

<style scoped>
.mg { padding: 4px; }
.mg-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.mg-count { font-size: 11px; color: var(--text-dim); flex: 1; min-width: 120px; }
.mg-search { width: 210px; }
.mg-input { flex: 1; min-width: 0; height: 100%; background: transparent; border: none; outline: none; color: var(--text); font-size: 13px; font-family: inherit; }
.mg-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; }
.mg-row { min-width: 0; display: flex; align-items: center; gap: 10px; padding: 9px 11px; border-radius: 10px; background: var(--surface); border: 1px solid var(--border-soft); cursor: pointer; text-align: left; width: 100%; color: inherit; font-family: inherit; transition: border-color 0.12s; }
.mg-invites { grid-column: 1 / -1; display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 8px; margin-bottom: 4px; padding-bottom: 10px; border-bottom: 1px dashed var(--border-soft); }
.mg-inv-head { grid-column: 1 / -1; font-size: 11px; color: var(--text-dim); }
.mg-invite { border: 1px dashed var(--border); }
.mg-row:hover { border-color: var(--accent); }
.mg-row:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.mg-icon { width: 42px; height: 42px; border-radius: 10px; background: var(--surface-2); display: flex; align-items: center; justify-content: center; color: var(--accent); flex: none; font-size: 18px; }
.mg-icon-img { display: block; width: 42px; height: 42px; border-radius: 10px; object-fit: cover; flex: none; }
.mg-info { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 3px; }
.mg-title-row { display: flex; align-items: center; gap: 5px; min-width: 0; }
.mg-name { font-size: 13px; display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.mg-ann { display: flex; align-items: center; gap: 4px; font-size: 11px; color: var(--accent); opacity: 0.9; min-width: 0; }
.mg-ann .pi { font-size: 10px; flex: none; }
.mg-ann span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.mg-copy { flex: none; }
.mg-sub { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; font-size: 11px; color: var(--text-dim); min-width: 0; }
.mg-rank { display: inline-flex; align-items: center; font-size: 10px; font-weight: 600; color: var(--text-dim); background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 999px; padding: 0 6px; line-height: 16px; white-space: nowrap; }
.mg-verified { color: var(--accent); flex: none; font-size: 12px; }
.mg-arrow { color: var(--text-dim); flex: none; font-size: 12px; }

@media (max-width: 899px) {
  .mg-search { width: 100%; order: 3; }
}
</style>
