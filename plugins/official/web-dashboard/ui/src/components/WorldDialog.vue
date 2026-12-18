<script setup>
import { ref, computed, watch } from 'vue';
import { store, closeWorld, openUser, copyText, openPreview, openInstance, openGroup, openWorld } from '../store.js';
import { get, post, imgUrl } from '../api.js';
import { date, dateTime, time, trustColor, parseLoc, instanceLabel } from '../utils.js';
import { createSeqGuard } from '../utils/seq-guard.js';
import { toast } from '../toast.js';
import { confirm } from '../confirm.js';
import { cleanList } from '../utils/listShapes.js';

const visible = computed({
  get: () => !!store.worldModal,
  set: (v) => { if (!v) closeWorld(); },
});
const world = ref(null);
const history = ref(null);
const liveInst = ref(null);   // 实时实例（world-instances 端点；在线实例是实时数据不缓存）
const loading = ref(false);
const loadErr = ref('');   // 2026-11-17 第 174 轮：持久错误态（主数据未落位时用）
const activeTab = ref('info');
const noteText = ref('');
const noteSaving = ref(false);
const favBusy = ref(false);
const faved = ref(false);

const w = computed(() => world.value || store.worldModal || {});

function platformLabel(p) {
  const v = String(p || '').toLowerCase();
  if (v.includes('standalone')) return 'PC';
  if (v.includes('android')) return '安卓';
  if (v.includes('ios')) return 'iOS';
  return v || '';
}

async function load() {
  const modal = store.worldModal;
  if (!modal || !modal.worldId) return;
  loading.value = true;
  loadErr.value = '';
  world.value = null;
  history.value = null;
  liveInst.value = null;
  activeTab.value = 'info';
  authorWorlds.value = [];
  authorLoaded = false;
  authorLoading.value = false;
  worldPrints.value = [];
  printsLoaded = false;
  photosLoading.value = false;
  instResult.value = null;
  noteText.value = '';
  faved.value = false;
  printsGuard.begin('');
  authorGuard.begin('');
  // 复审 💡3：切换世界时旧响应可能晚到并覆盖新世界的数据（UserDialog 已修，这里同步）。
  // rec 同时校验序号与业务键 worldId：过期响应直接丢弃，loading 只由最新一次收尾。
  const rec = worldGuard.begin(modal.worldId);
  // 2026-11-17 第 52 轮：三个请求此前是**串行**，实测 world 10.0s → history 0.12s → instances 9.1s，
  // 合计 ~19.2s 才关闭 loading。三者都只依赖 worldId、互不依赖 ⇒ 可并发，
  // 理论上限从 19.2s 降到 max(10.0, 0.12, 9.1) ≈ 10.0s。
  // 每个请求自己落位（不用 allSettled —— 它要等全部 settle，等于没并行；第 50/51 轮踩过）。
  const wq = `/api/dashboard/world?worldId=${encodeURIComponent(modal.worldId)}`;
  const wqId = encodeURIComponent(modal.worldId);
  // 2026-11-17 第 174 轮：记录每路失败原因。
  // 此前 land 的 catch 完全静默 ⇒ 三路全失败时 world=null，界面显示
  // 「世界信息不可用——VRChat 接口未返回该世界（可能已下架）」——
  // 把网络失败说成「这个世界可能下架了」（比空态更误导：用户会以为世界没了）。
  const fails = [];
  const land = async (url, assign) => {
    try {
      const d = await get(url);
      if (!worldGuard.isCurrent(rec)) return;
      // 后端失败也返回 HTTP 200（error 字段或 message 报错）⇒ 不写正常态，避免把「加载失败」说成「确实没有」
      if (d && !d.error && !(d.message && /失败|error|timeout|超时/i.test(String(d.message)))) assign(d);
      else if (d && (d.error || d.message)) fails.push(String(d.error || d.message));
    } catch (e) { fails.push(String((e && e.message) || e)); }
  };
  await Promise.all([
    land(wq, (d) => {
      world.value = d;
      noteText.value = d.note || '';
    }),
    land(`/api/dashboard/world-history?worldId=${wqId}`, (d) => { history.value = d; }),
    // 实时实例（在线实例变化频繁，走独立实时端点）
    land(`/api/dashboard/world-instances?worldId=${wqId}`, (d) => { liveInst.value = d; }),
  ]);
  if (worldGuard.isCurrent(rec)) {
    // 只有主数据（world）真的没落位时才报错 —— history/instances 失败不影响主体可读
    if (!world.value || !world.value.worldId) {
      loadErr.value = fails.length ? fails[0] : '主数据未返回';
    }
    loading.value = false;
  }
}
const worldGuard = createSeqGuard();
const printsGuard = createSeqGuard();
const authorGuard = createSeqGuard();
watch(() => store.worldModal, (v) => { if (v) load(); });

const infoFacts = computed(() => {
  const ww = world.value;
  if (!ww) return [];
  const platformStr = (Array.isArray(ww.platforms) ? ww.platforms.map(platformLabel).filter(Boolean) : []).join(', ');
  // 分组（2026-11-17）：15 个字段原本平铺，扫读时找不到「哪些是发布信息、哪些是热度数据」。
  // 按用户实际关心顺序重排：概览（是什么）→ 发布（什么时候上来的）→ 数据（多热）。
  const facts = [
    { g: '概览', k: '世界 ID', v: ww.worldId || '—' },
    { g: '概览', k: '公开状态', v: ww.releaseStatus || '—' },
    { g: '概览', k: '支持的平台', v: platformStr || '—' },
    { g: '概览', k: '版本', v: ww.version ? String(ww.version) : '—' },
    { g: '概览', k: '作者添加的标签', v: (Array.isArray(ww.tags) && ww.tags.length) ? ww.tags.join(', ') : '—' },
    { g: '发布', k: '创建时间', v: ww.createdAt ? dateTime(ww.createdAt) : '—' },
    { g: '发布', k: '进入实验室的日期', v: ww.labsPublicationDate ? date(ww.labsPublicationDate) : '—' },
    { g: '发布', k: '正式公开于', v: ww.publicationDate ? date(ww.publicationDate) : '—' },
    { g: '发布', k: '最后更新时间', v: ww.updatedAt ? dateTime(ww.updatedAt) : '—' },
    { g: '发布', k: '特色世界', v: ww.featured ? '是' : '—' },
    { g: '数据', k: '地图内总在线人数', v: ww.occupants != null ? String(ww.occupants) : '—' },
    { g: '数据', k: '收藏人数', v: ww.favorites ? ww.favorites.toLocaleString() : '—' },
    { g: '数据', k: '总游玩人次', v: ww.visits ? ww.visits.toLocaleString() : '—' },
    { g: '数据', k: '推荐人数', v: ww.recommendedCapacity ? `${ww.recommendedCapacity} (${ww.capacity || '?'})` : (ww.capacity ? `${ww.capacity} 人` : '—') },
    { g: '数据', k: '热度', v: ww.heat ? String(ww.heat) : '—' },
  ];
  return facts;
});

// 创建房间（create_instance：hidden/friends/group/public + region）
const INST_TYPES = [
  { v: 'hidden', l: '私密' },
  { v: 'friends', l: '仅好友' },
  { v: 'group', l: '群组' },
  { v: 'public', l: '公开' },
];
const instType = ref('hidden');
const instRegion = ref('jp');
const instCreating = ref(false);
const instResult = ref(null);
async function createInstance() {
  if (!world.value || !world.value.worldId || instCreating.value) return;
  instCreating.value = true;
  instResult.value = null;
  try {
    const r = await post('/api/dashboard/instance/create', { worldId: world.value.worldId, type: instType.value, region: instRegion.value });
    if (r && r.error) throw new Error(r.error);
    instResult.value = r;
    toast('房间已创建', 'success');
  } catch (e) {
    toast('创建失败：' + (e.message || e), 'error');
  } finally {
    instCreating.value = false;
  }
}

// 该世界在线的好友（房间 tab 底部）
const onlineHere = computed(() => {
  const wid = w.value.worldId;
  if (!wid) return [];
  return (store.friends || []).filter((f) => f.isOnline && f.worldId === wid);
});

// 实例列表（实时 world-instances 端点；后端已解析类型/房主/短ID）
const instances = computed(() => (liveInst.value ? (liveInst.value.instances || []) : []));
// 权限类型排序（用户定稿，从高到低）：公开 > 好友+(hidden) > 仅限好友(friends) > 邀请+(private+canRequestInvite) > 仅限邀请(private) > 群组房间
const TYPE_ORDER = { public: 0, 'friends+': 1, hidden: 1, friends: 2, 'invite+': 3, private: 4, group: 5, local: 6 };
const GROUP_ORDER = { public: 0, plus: 1, members: 2 };
const sortedInstances = computed(() =>
  [...instances.value].sort((a, b) => {
    const ta = TYPE_ORDER[a.type] ?? 9;
    const tb = TYPE_ORDER[b.type] ?? 9;
    if (ta !== tb) return ta - tb;
    if (a.type === 'group' && b.type === 'group') {
      const ga = GROUP_ORDER[a.groupAccessType] ?? 9;
      const gb = GROUP_ORDER[b.groupAccessType] ?? 9;
      return ga - gb;
    }
    return 0;
  })
);
const pubOcc = computed(() => (liveInst.value ? liveInst.value.publicOccupants : (w.value.publicOccupants || 0)));
const privOcc = computed(() => (liveInst.value ? liveInst.value.privateOccupants : (w.value.privateOccupants || 0)));
function instOwnerName(inst) {
  if (!inst.owner) return '';
  if (inst.owner.name) return inst.owner.name;
  return inst.owner.kind === 'group' ? '群组' : String(inst.owner.id).slice(0, 8) + '…';
}
// 实例权限类型标签（VRChat：公开/好友+/仅限好友/邀请+/仅限邀请/群组房间；群组内再分公开/+/成员）
function instTypeLabel(inst) {
  if (inst.type === 'group') {
    const m = { public: '群组公开', plus: '群组+', members: '群组成员' };
    return m[inst.groupAccessType] || '群组房间';
  }
  return instanceLabel(inst.type) || '房间';
}
function instIcon(inst) {
  const m = { group: 'pi-shield', public: 'pi-globe', friends: 'pi-users', 'friends+': 'pi-user-plus', private: 'pi-envelope', hidden: 'pi-lock' };
  return m[inst.type] || 'pi-map-marker';
}
function instOwnerClick(inst) {
  if (!inst.owner || !inst.owner.id) return;
  if (inst.owner.kind === 'group') openGroup(inst.owner.id);
  else openUser({ userId: inst.owner.id, displayName: inst.owner.name || '' });
}

const fmtMinutes = (m) => {
  if (!m || m <= 0) return '—';
  if (m < 60) return `${m} 分钟`;
  return `${Math.floor(m / 60)} 小时 ${m % 60} 分钟`;
};

async function saveNote() {
  if (!world.value) return;
  noteSaving.value = true;
  try {
    const nr = await post('/api/dashboard/world-note', { worldId: world.value.worldId, note: noteText.value });
    if (nr && nr.ok === false) throw new Error(nr.error || '服务端未确认');
    if (world.value) world.value.note = noteText.value;
    toast('备注已保存', 'success');
  } catch (e) {
    toast('保存备注失败：' + (e.message || e), 'error');
  } finally { noteSaving.value = false; }
}

async function toggleFav() {
  if (!world.value || favBusy.value) return;
  favBusy.value = true;
  try {
    if (faved.value) {
      // #162: 取消收藏=云端不可逆, UI 二次确认
      if (!await confirm({ message: '确认取消收藏该世界？不可恢复。', header: '取消收藏', acceptLabel: '取消收藏' })) { favBusy.value = false; return; }
      const rr = await post('/api/dashboard/favorite-remove', { type: 'world', id: world.value.worldId });
      if (rr && rr.ok === false) throw new Error(rr.error || '服务端未确认');
      faved.value = false;
      toast('已取消收藏', 'success');
    } else {
      const d = await post('/api/dashboard/favorite-add', { type: 'world', id: world.value.worldId });
      if (d.ok) { faved.value = true; toast('已收藏', 'success'); }
      else toast(d.error || '收藏失败', 'error');
    }
  } catch (e) {
    toast((faved.value ? '取消收藏失败：' : '收藏失败：') + (e.message || e), 'error');
  } finally { favBusy.value = false; }
}

// 推荐反馈：评分/已逛（与推荐页同源路由）
const rateBusy = ref(0);
async function rateWorld(rating) {
  if (!world.value || rateBusy.value) return;
  rateBusy.value = rating;
  try {
    const r = await post('/api/dashboard/world/rate', { worldId: world.value.worldId, rating });
    if (r && r.error) throw new Error(r.error);
    toast(rating === 1 ? '已标记喜欢' : rating === -1 ? '已标记不喜欢' : '已清除评分', 'success');
  } catch (e) {
    toast('评分失败：' + (e.message || e), 'error');
  } finally { rateBusy.value = 0; }
}
async function markVisited() {
  if (!world.value || rateBusy.value) return;
  rateBusy.value = -2;
  try {
    const r = await post('/api/dashboard/world/visited', { worldId: world.value.worldId });
    if (r && r.error) throw new Error(r.error);
    toast('已标记为逛过', 'success');
  } catch (e) {
    toast('标记失败：' + (e.message || e), 'error');
  } finally { rateBusy.value = 0; }
}

// 此世界相册照片（get_prints 数据按 worldId 过滤，懒加载一次）
const worldPrints = ref([]);
const photosLoading = ref(false);
let printsLoaded = false;
const wpPreview = ref(null);
const wpPreviewOpen = ref(false);
function previewPrint(p) { wpPreview.value = p; wpPreviewOpen.value = true; }
async function loadWorldPrints() {
  if (printsLoaded || photosLoading.value || !world.value || !world.value.worldId) return;
  // 竞态守卫（2026-11-17 竞态审计）：原实现在 await 之后才读 world.value.worldId，”
  // 若加载期间切到别的世界，会把**新世界**的相册当成已加载（printsLoaded=true），
  // 而过滤用的又是新 id ⇒ 世界 B 的相册永远不再请求。改为先锁住发起时的 worldId。”
  const wid = world.value.worldId;
  const rec = printsGuard.begin(wid);
  photosLoading.value = true;
  try {
    const r = await get('/api/dashboard/prints?limit=100');
    if (!printsGuard.isCurrent(rec)) return;   // 已切世界 ⇒ 丢弃，且不标 loaded
    const all = (r && r.prints) || [];
    worldPrints.value = all.filter((p) => p.worldId === wid);
    printsLoaded = true;
  } catch {
    /* 相册加载失败静默 */
  } finally {
    if (printsGuard.isCurrent(rec)) photosLoading.value = false;
  }
}
watch(() => [activeTab.value, world.value && world.value.worldId], ([t]) => {
  if (t === 'photos') loadWorldPrints();
});

// 该作者的其他世界（懒加载）
const authorWorlds = ref([]);
const authorLoading = ref(false);
let authorLoaded = false;
async function loadAuthorWorlds() {
  const aid = world.value && world.value.authorId;
  if (!aid || authorLoading.value) return;
  if (authorLoaded) return;
  // 竞态守卫（同上）：aid 在 await 前捕获了，但响应回来不校验 —— 切到别的世界后
  // 会把原作者的其它世界填进新世界的「作者世界」tab，并置 authorLoaded=true。
  const rec = authorGuard.begin(aid);
  authorLoading.value = true;
  try {
    const r = await get('/api/dashboard/worlds-by-author?authorId=' + encodeURIComponent(aid) + '&limit=10');
    if (!authorGuard.isCurrent(rec)) return;
    authorWorlds.value = cleanList((r && r.worlds) || []);
    authorLoaded = true;
  } catch (e) {
    if (!authorGuard.isCurrent(rec)) return;
    toast('加载作者世界失败：' + (e.message || e), 'error');
  } finally {
    if (authorGuard.isCurrent(rec)) authorLoading.value = false;
  }
}

const worldJson = computed(() => (world.value ? JSON.stringify(world.value, null, 2) : ''));
</script>

<template>
  <Dialog v-model:visible="visible" :style="{ width: 'min(680px, 92vw)' }" :dismissable-mask="true" :modal="true" :maximizable="!store.isMobile" :closeOnEscape="true" aria-labelledby="wd-title-text">
    <template #header>
      <div class="wd-head">
        <button v-if="w.imageUrl" type="button" class="wd-cover wd-cover-btn" title="查看大图" @click="openPreview(w.imageUrl)">
          <img :src="w.imageUrl" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
        </button>
        <div v-else class="wd-cover wd-cover-empty"><i class="pi pi-globe"></i></div>
        <div class="wd-title">
          <div class="wd-name-row">
            <b id="wd-title-text">{{ w.name || w.worldId }}</b>
            <Button icon="pi pi-copy" text size="small" rounded :aria-label="'复制世界名'" title="复制世界名" @click="copyText(w.name || w.worldId)" />
          </div>
          <div class="wd-sub">
            <span v-if="w.authorName" class="link" v-clickable="() => openUser({ userId: w.authorId || '', displayName: w.authorName })">{{ w.authorName }}</span>
            <Button v-if="w.authorId" size="small" text icon="pi pi-globe" label="其他世界" @click.stop="loadAuthorWorlds()" :loading="authorLoading" />
            <span v-if="w.releaseStatus" class="wd-badge" :class="w.releaseStatus === 'public' ? 'pub' : 'priv'">{{ w.releaseStatus === 'public' ? '公开' : w.releaseStatus }}</span>
            <span v-if="w.heat" class="wd-heat" :title="'热度 ' + w.heat"><i class="pi pi-bolt" aria-hidden="true"></i>{{ w.heat }}</span>
            <span v-if="w.version" class="wd-ver">v{{ w.version }}</span>
          </div>
          <div v-if="authorWorlds.length" class="aw-list">
            <button v-for="aw in authorWorlds.slice(0, 8)" :key="aw.worldId" class="aw-item" @click="openWorld(aw.worldId)">
              <img v-if="aw.imageUrl" :src="imgUrl(aw.imageUrl)" class="aw-thumb" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
              <span class="aw-name" :title="aw.name">{{ aw.name }}</span>
              <span v-if="aw.favorites" class="aw-fav"><i class="pi pi-heart"></i>{{ aw.favorites }}</span>
            </button>
          </div>
        </div>
        <div class="wd-actions">
          <Button :icon="faved ? 'pi pi-star-fill' : 'pi pi-star'" :severity="faved ? 'warn' : 'secondary'" size="small" text rounded :loading="favBusy" :title="faved ? '取消收藏' : '收藏'" :aria-label="faved ? '取消收藏' : '收藏'"
            @click="toggleFav" />
          <Button icon="pi pi-thumbs-up" size="small" text rounded :loading="rateBusy === 1" :title="'喜欢（影响推荐）'" :aria-label="'喜欢'"
            @click="rateWorld(1)" />
          <Button icon="pi pi-thumbs-down" size="small" text rounded :loading="rateBusy === -1" :title="'不喜欢'" :aria-label="'不喜欢'"
            @click="rateWorld(-1)" />
          <Button icon="pi pi-check" size="small" text rounded :loading="rateBusy === -2" :title="'标记已逛（减少推荐）'" :aria-label="'标记已逛'"
            @click="markVisited()" />
        </div>
      </div>
    </template>

    <div v-if="loading" class="loading-mini"><ProgressSpinner style="width:32px;height:32px" strokeWidth="4" /></div>
    <!-- 2026-11-17 第 174 轮：错误态排在「不可用」空态之前。
         此前三路失败只显示「可能已下架」—— 把网络失败说成「世界没了」。 -->
    <div v-else-if="loadErr" role="status" class="empty" style="padding:20px">
      <i class="pi pi-exclamation-triangle"></i>
      世界信息加载失败：{{ loadErr }}
      <div style="margin-top:6px;font-size:12px;opacity:0.8">这不代表世界已下架 —— 是请求失败了。可关闭后重开重试。</div>
    </div>
    <div v-else-if="!w.worldId" class="empty" style="padding:20px">世界信息不可用——VRChat 接口未返回该世界（可能已下架）</div>
    <div v-else>
      <div v-if="w.description" class="wd-desc">{{ w.description }}</div>

      <Tabs v-model:value="activeTab" :scrollable="true">
        <TabList>
          <Tab value="info">信息</Tab>
          <Tab value="photos">照片<span v-if="worldPrints.length"> ({{ worldPrints.length }})</span></Tab>
          <Tab value="rooms">房间<span v-if="onlineHere.length"> ({{ onlineHere.length }})</span></Tab>
          <Tab value="json">原始 JSON</Tab>
          <Tab value="note">备注</Tab>
        </TabList>
        <TabPanels>
          <!-- 信息 -->
          <TabPanel value="photos">
            <div v-if="photosLoading" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
            <div v-else-if="!worldPrints.length" class="empty" style="padding:16px">此世界暂无相册照片（VRChat Plus 照片带世界记录）</div>
            <div v-else class="wp-grid">
              <button v-for="p in worldPrints" :key="p.printId" type="button" class="wp-card" @click="previewPrint(p)">
                <img v-if="p.downloadUrl" :src="imgUrl(p.downloadUrl)" class="wp-img" alt="照片" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
                <small class="wp-date mono">{{ date(p.createdAt) }} {{ time(p.createdAt) }}</small>
              </button>
            </div>
            <Dialog v-model:visible="wpPreviewOpen" :header="'照片 · ' + (wpPreview ? date(wpPreview.createdAt) + ' ' + time(wpPreview.createdAt) : '')" :modal="true" :style="{ width: 'min(640px, 92vw)' }" dismissable-mask @hide="wpPreview = null">
              <img v-if="wpPreview && wpPreview.downloadUrl" :src="imgUrl(wpPreview.downloadUrl)" style="width:100%;border-radius:8px" alt="照片" @error="(e) => { e.target.style.display = 'none'; }" />
            </Dialog>
          </TabPanel>
          <TabPanel value="info">
            <div class="facts">
              <!-- 组标题只在分组切换时出现（v-for 里用 index 判断前一项的 g） -->
              <template v-for="(s, si) in infoFacts" :key="s.k">
                <div v-if="si === 0 || infoFacts[si - 1].g !== s.g" class="facts-group">{{ s.g }}</div>
                <div class="fact">
                <span>{{ s.k }}</span>
                <span v-if="s.k === '世界 ID'"><span class="mono">{{ s.v }}</span>
                  <a class="wd-web" :href="'https://vrchat.com/home/world/' + s.v" target="_blank" rel="noopener" :title="'在 VRChat 网页版查看该世界'"><i class="pi pi-external-link"></i></a>
                  <Button icon="pi pi-link" text size="small" rounded :aria-label="'复制世界网页链接'" title="复制世界网页链接" @click="copyText('https://vrchat.com/home/world/' + s.v)" />
                  <Button icon="pi pi-copy" text size="small" rounded :aria-label="'复制世界 ID'" @click="copyText(s.v)" /></span>
                  <span v-else>{{ s.v }}</span>
                </div>
              </template>
            </div>
            <div class="wd-local" v-if="history">
              <div class="facts-group">本地游玩记录</div>
              <div class="facts">
                <div class="fact"><span>最后游玩时间</span><span>{{ history.last ? dateTime(history.last) : '—' }}</span></div>
                <div class="fact"><span>游玩次数</span><span>{{ history.visits || 0 }}</span></div>
                <div class="fact"><span>总停留时长</span><span>{{ fmtMinutes(history.minutes) }}</span></div>
              </div>
            </div>
          </TabPanel>

          <!-- 房间：该世界实例列表（公开/群组/私密）+ 在线好友 -->
          <TabPanel value="rooms">
            <div class="inst-create">
              <h3 class="ic-title"><i class="pi pi-plus-circle"></i> 创建房间</h3>
              <div class="ic-row">
                <span class="ic-label">类型</span>
                <button v-for="t in INST_TYPES" :key="t.v" class="chip" :class="{ active: instType === t.v }" :aria-pressed="(instType === t.v).toString()" @click="instType = t.v">{{ t.l }}</button>
              </div>
              <div class="ic-row">
                <span class="ic-label">区域</span>
                <button v-for="r in ['jp', 'us', 'eu']" :key="r" class="chip" :class="{ active: instRegion === r }" :aria-pressed="(instRegion === r).toString()" @click="instRegion = r">{{ r.toUpperCase() }}</button>
                <Button size="small" icon="pi pi-plus" :loading="instCreating" label="创建" class="ic-go" @click="createInstance()" />
              </div>
              <div v-if="instResult" class="ic-result">
                <span class="ic-loc mono">{{ instResult.location || instResult.shortName }}</span>
                <Button size="small" text icon="pi pi-copy" :aria-label="'复制房间位置'" @click="copyText(instResult.location || instResult.shortName)" />
                <small class="ic-note">在 VRChat 中打开该世界 → 加入此房间</small>
              </div>
            </div>
            <div class="inst-head">
              <span><i class="pi pi-globe"></i> 公开 {{ pubOcc }} 人</span>
              <span><i class="pi pi-lock"></i> 私密 {{ privOcc }} 人</span>
            </div>
            <div v-if="sortedInstances.length" class="inst-list">
              <div v-for="inst in sortedInstances" :key="inst.location" class="inst-row" :title="'打开房间详情：' + inst.location" v-clickable="(e) => (openInstance(inst.location))" >
                <div class="inst-line1">
                  <i :class="['pi', instIcon(inst)]" class="inst-icon" :style="{ color: inst.type === 'group' ? 'var(--accent-2)' : 'var(--text-dim)' }"></i>
                  <span class="inst-type">{{ instTypeLabel(inst) }}</span>
                  <span v-if="inst.owner && inst.owner.instanceName" class="inst-title" :title="'实例标题：' + inst.owner.instanceName">{{ inst.owner.instanceName }}</span>
                  <span class="inst-cnt">{{ inst.count }} 人</span>
                </div>
                <div class="inst-line2">
                  <span v-if="inst.owner && inst.owner.id" class="inst-owner" :title="inst.owner.kind === 'group' ? '打开群组' : '打开用户'" v-clickable.stop="() => instOwnerClick(inst)">
                    <img v-if="inst.owner.avatar" :src="inst.owner.avatar" class="inst-owner-av" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
                    <i v-else :class="inst.owner.kind === 'group' ? 'pi pi-shield' : 'pi pi-user'" class="inst-owner-ic"></i>
                    <span class="inst-owner-name">{{ instOwnerName(inst) }}</span>
                  </span>
                  <span v-else class="inst-owner-no">—</span>
                  <span class="inst-loc mono">{{ inst.shortName }}</span>
                </div>
              </div>
            </div>
            <div v-else class="empty" style="padding:12px">当前无在线实例</div>
            <div v-if="onlineHere.length" class="wd-online-here">
              <div class="facts-group">该世界的好友</div>
              <div class="mini-list">
                <div v-for="f in onlineHere" :key="f.userId" class="mini-row" v-clickable="(e) => (openUser({ userId: f.userId, displayName: f.displayName, avatarUrl: f.avatarUrl || '' }))" >
                  <img v-if="f.avatarUrl" :src="f.avatarUrl" class="mini-thumb" alt="" loading="lazy" @error="(e) => { e.target.style.display = 'none'; }" />
                  <span class="mini-name">{{ f.displayName }}</span>
                  <span class="mini-loc text-dim">{{ f.instanceName || '' }}</span>
                </div>
              </div>
            </div>
          </TabPanel>

          <!-- 原始 JSON -->
          <TabPanel value="json">
            <div class="json-box">
              <Button icon="pi pi-copy" text size="small" rounded :aria-label="'复制 JSON'" title="复制 JSON" @click="copyText(worldJson)" style="position:absolute;top:6px;right:6px" />
              <pre>{{ worldJson }}</pre>
            </div>
          </TabPanel>

          <!-- 备注 -->
          <TabPanel value="note">
            <div class="wd-note">
              <Textarea v-model="noteText" rows="4" placeholder="点击此处添加备注（本地保存，API 刷新不会覆盖）" style="width:100%" />
              <div class="wd-note-actions">
                <Button icon="pi pi-check" label="保存备注" size="small" :loading="noteSaving" @click="saveNote" />
                <Button icon="pi pi-times" label="清空" size="small" text severity="danger" @click="noteText = ''" />
              </div>
            </div>
          </TabPanel>
        </TabPanels>
      </Tabs>
    </div>
  </Dialog>
</template>

<style scoped>
.wd-head { display: flex; align-items: flex-start; gap: 12px; width: 100%; min-width: 0; }
.wd-cover { width: 56px; height: 56px; border-radius: 10px; overflow: hidden; flex: none; background: var(--surface-3); border: 1px solid var(--border); padding: 0; }
.wd-cover-btn { cursor: pointer; display: block; transition: border-color 0.12s; }
.wd-cover-btn:hover { border-color: var(--accent); }
.wd-cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
.wd-cover-empty { display: flex; align-items: center; justify-content: center; color: var(--text-dim); }
.wd-title { flex: 1; min-width: 0; }
.wd-name-row { display: flex; align-items: center; gap: 4px; min-width: 0; }
.wd-name-row b { font-size: 15px; line-height: 1.3; overflow-wrap: anywhere; }
.wd-sub { display: flex; align-items: center; gap: 6px; margin-top: 4px; font-size: 12px; color: var(--text-dim); flex-wrap: wrap; }
.wd-actions { display: flex; align-items: center; gap: 2px; flex: none; }
.link { color: var(--accent-2); cursor: pointer; }
.link:hover { text-decoration: underline; }
.wd-badge { padding: 1px 8px; border-radius: 999px; font-size: 11px; line-height: 16px; font-weight: 600; }
.wd-badge.pub { background: color-mix(in srgb, var(--ok) 18%, transparent); color: var(--ok); }
.wd-badge.priv { background: color-mix(in srgb, var(--warn) 18%, transparent); color: var(--warn); }
.wd-heat { display: inline-flex; align-items: center; gap: 3px; font-size: 11px; background: var(--surface-3); border: 1px solid var(--border-soft); border-radius: 999px; padding: 1px 7px; line-height: 16px; }
.wd-ver { font-size: 11px; background: var(--surface-3); border: 1px solid var(--border-soft); border-radius: 999px; padding: 1px 7px; line-height: 16px; }
.wd-desc { font-size: 12px; color: var(--text-dim); background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 8px; padding: 10px 12px; margin-bottom: 10px; line-height: 1.6; white-space: pre-wrap; max-height: 120px; overflow-y: auto; }
.aw-item { background: var(--surface-2); border: 1px solid var(--border-soft); color: var(--text); cursor: pointer; text-align: left; transition: border-color 0.12s, background 0.12s; }
.aw-item:hover { border-color: var(--accent); background: var(--surface-3); }
/* .facts 已提到 style.css（同上） */
/* .fact 已提到 style.css（同上） */
.mono { font-family: ui-monospace, monospace; font-size: 11px; }
.wd-local { margin-top: 12px; }
.mini-list { display: flex; flex-direction: column; gap: 4px; }
.mini-row { display: flex; align-items: center; gap: 8px; padding: 5px 8px; border-radius: 6px; cursor: pointer; font-size: 12px; }
.mini-row:hover { background: var(--surface-2); }
.mini-thumb { width: 26px; height: 26px; object-fit: cover; border-radius: 50%; flex: none; }
.mini-name { font-weight: 600; }
.mini-loc { font-size: 11px; margin-left: auto; }
.inst-head { display: flex; gap: 14px; font-size: 12px; color: var(--text-dim); margin-bottom: 8px; }
.inst-head span { display: inline-flex; align-items: center; gap: 4px; }
.inst-list { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
.inst-row { display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; border-radius: 8px; background: var(--surface-2); border: 1px solid var(--border-soft); cursor: pointer; font-size: 12px; transition: border-color 0.12s, background 0.12s; }
.inst-row:hover { border-color: var(--accent); background: var(--surface-3); }
.inst-line1 { display: flex; align-items: center; gap: 7px; min-width: 0; }
.inst-line2 { display: flex; align-items: center; gap: 7px; padding-left: 20px; min-width: 0; }
.inst-icon { flex: none; font-size: 12px; }
.inst-type { font-weight: 600; flex: none; }
.inst-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; color: var(--accent-2); }
.inst-owner { display: inline-flex; align-items: center; gap: 5px; flex: 1; min-width: 0; cursor: pointer; }
.inst-owner:hover .inst-owner-name { color: var(--accent-2); }
.inst-owner-av { width: 20px; height: 20px; border-radius: 50%; object-fit: cover; flex: none; }
.inst-owner-ic { font-size: 11px; color: var(--text-dim); flex: none; }
.inst-owner-name { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; transition: color 0.12s; }
.inst-owner-no { font-size: 11px; color: var(--text-dim); }
.inst-cnt { flex: none; font-size: 11px; color: var(--text); background: var(--surface-3); border-radius: 7px; padding: 1px 7px; line-height: 16px; }
.inst-loc { flex: none; font-size: 11px; color: var(--text-dim); }
.wd-online-here { margin-top: 10px; }
.json-box { position: relative; }
.json-box pre { background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 8px; padding: 12px; font-size: 11px; max-height: 420px; overflow: auto; white-space: pre-wrap; word-break: break-all; }
.wd-note-actions { display: flex; gap: 6px; margin-top: 8px; justify-content: flex-end; }


/* 创建房间区（2026-11-17 补）：这一块此前**完全没有样式** ——
   .inst-create / .ic-title / .ic-row / .ic-label / .ic-go / .ic-result / .ic-loc / .ic-note
   在模板里用了但 CSS 里从未定义（实测计算样式全是默认值：padding 0、font-size 13、无边框）。
   表现为「创建房间」四个字和下面的 chip 挤在一起，看不出是一个独立功能区。 */
.inst-create {
  border: 1px solid var(--border-soft);
  border-radius: 10px;
  padding: 12px 14px;
  margin-bottom: 14px;
  background: var(--surface-2);
}
.ic-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  margin: 0 0 10px;
}
.ic-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-bottom: 8px; }
.ic-row:last-child { margin-bottom: 0; }
.ic-label { font-size: 12px; color: var(--text-dim); min-width: 28px; }
.ic-go { margin-left: auto; }
.ic-result {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px dashed var(--border-soft);
}
.ic-loc { font-size: 12px; word-break: break-all; }
.ic-note { font-size: 11px; color: var(--text-dim); width: 100%; }
@media (max-width: 899px) {
  .inst-create { padding: 12px; }
  .ic-go { margin-left: 0; }
}
</style>