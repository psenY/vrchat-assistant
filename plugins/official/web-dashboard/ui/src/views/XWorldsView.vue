<script setup>
import { ref, onMounted, computed, onUnmounted } from 'vue';
import { get, post } from '../api.js';
import { date, reltime } from '../utils.js';
import { openWorld } from '../store.js';
import { toast } from '../toast.js';
import { confirm } from '../confirm.js';

// X 博主世界推荐：本地 x_world_recommendations 表（x_scan_creators 抓取落库）+ 博主清单
const data = ref(null);
// 2026-11-17 第 101 轮：加载失败不再写成空数组（会把「失败」显示成「暂无」）
const loadErr = ref('');
const loading = ref(false);
const q = ref('');

async function load() {
  if (loading.value) return;
  loading.value = true;
  try {
    loadErr.value = '';
    const r = await get('/api/dashboard/x-worlds?limit=200');
    data.value = r;
  } catch (e) {
    loadErr.value = String((e && e.message) || e);
    toast('加载 X 推荐失败：' + (e.message || e), 'error');
  } finally {
    loading.value = false;
  }
}

const worlds = computed(() => {
  const list = (data.value && data.value.worlds) || [];
  const query = q.value.trim().toLowerCase();
  if (!query) return list;
  return list.filter((w) =>
    (w.worldName || '').toLowerCase().includes(query) ||
    (w.authorName || '').toLowerCase().includes(query) ||
    (w.worldId || '').includes(query));
});

const fmtNum = (n) => (n == null ? '—' : Number(n).toLocaleString());

function openXSearch(w) {
  const term = w.worldName ? `${w.worldName} vrchat` : (w.worldId || '');
  if (!term) return;
  window.open(`https://x.com/search?q=${encodeURIComponent(term)}&f=live`, '_blank', 'noopener');
}

// 博主管理：添加/扫描/移除（走 MCP 工具，安全模式下 remove 被拦截）
const manageOpen = ref(false);
const newCreator = ref('');
const scanning = ref(false);
let scanTimer = null;   // 扫描触发的延迟刷新句柄：卸载必须清，否则切页后仍 setState
const removing = ref('');

const addingCreator = ref(false);
async function addCreator() {
  const screen = newCreator.value.trim().replace(/^@/, '');
  if (!screen) { toast('请输入博主 X 用户名', 'warn'); return; }
  // 2026-11-24：连点会重复提交同一博主（后端每次都记一条）。
  if (addingCreator.value) return;
  addingCreator.value = true;
  try {
    const r = await post('/api/dashboard/x-creators', { screen_name: screen });
    if (r && r.error) throw new Error(r.error);
    toast('已添加 @' + screen + '，点「扫描」抓取其推荐世界', 'success');
    newCreator.value = '';
    await load();
  } catch (e) {
    toast('添加失败：' + (e.message || e), 'error');
  } finally {
    addingCreator.value = false;
  }
}

async function scanCreators() {
  if (scanning.value) return;
  scanning.value = true;
  try {
    const r = await post('/api/dashboard/x-creators/scan');
    if (r && r.error) throw new Error(r.error);
    toast('已触发扫描（后台执行，可能需要几分钟，稍后刷新列表）', 'info');
    scanTimer = setTimeout(async () => { await load(); scanning.value = false; }, 8000);
  } catch (e) {
    toast('扫描触发失败：' + (e.message || e), 'error');
    scanning.value = false;
  }
}

onUnmounted(() => clearTimeout(scanTimer));

async function removeCreator(c) {
  const screen = c.screen_name || '';
  if (!screen) return;
  if (!await confirm({ message: '确认移除博主 @' + screen + '？其推荐记录将不再展示', header: '移除博主', acceptLabel: '移除' })) return;
  if (removing.value) return;
  removing.value = screen;
  try {
    const r = await post('/api/dashboard/x-creators/remove', { screen_name: screen });
    if (r && r.error) throw new Error(r.error);
    toast('已移除 @' + screen, 'success');
    await load();
  } catch (e) {
    toast('移除失败：' + (e.message || e), 'error');
  } finally {
    removing.value = '';
  }
}

onMounted(load);
</script>

<template>
  <div class="xw">
    <div class="xw-head">
      <h2><i class="pi pi-twitter"></i> X 博主推荐</h2>
      <!-- 2026-11-24：后端未返回 total 时，原先直接拼出「共 undefined 个」 -->
      <span v-if="data && Number.isFinite(Number(data.total))" class="ui-badge-cnt">{{ data.total }} 个</span>
      <span class="xw-count ui-page-sub">X（Twitter）博主推荐的世界 · 本地知识库</span>
      <div class="ui-search xw-search">
        <i class="pi pi-search ui-search-ico" aria-hidden="true"></i>
        <input v-model="q" placeholder="搜索世界 / 作者…" class="xw-input" aria-label="搜索推荐世界" />
        <button v-if="q" type="button" class="ui-search-clear" title="清空" aria-label="清空搜索" @click="q = ''"><i class="pi pi-times"></i></button>
      </div>
      <Button size="small" text icon="pi pi-refresh" :loading="loading" title="刷新" @click="load" aria-label="刷新" />
    </div>

    <!-- 博主清单 -->
    <div class="xw-manage">
      <button type="button" class="xm-head" :style="{ cursor: worlds.length ? 'pointer' : 'default' }" :aria-expanded="(manageOpen || !worlds.length).toString()" @click="worlds.length && (manageOpen = !manageOpen)">
        <span class="xm-title"><i class="pi pi-users" aria-hidden="true"></i> 博主管理</span>
        <span class="xm-right">
          <span v-if="data && data.creators" class="ui-badge-cnt">{{ data.creators.length }} 位</span>
          <i v-if="worlds.length" class="pi xm-chevron" :class="manageOpen ? 'pi-chevron-up' : 'pi-chevron-down'" aria-hidden="true"></i>
        </span>
      </button>
      <div v-if="manageOpen || !worlds.length" class="xm-body">
        <div class="xm-add">
          <div class="ui-search xm-box">
            <i class="pi pi-at ui-search-ico" aria-hidden="true"></i>
            <input v-model="newCreator" placeholder="X 用户名（不带 @）…" class="xm-input" aria-label="X 博主用户名" @keydown.enter="addCreator" />
            <button v-if="newCreator" type="button" class="ui-search-clear" title="清空" aria-label="清空用户名" @click="newCreator = ''"><i class="pi pi-times"></i></button>
          </div>
          <Button label="添加博主" icon="pi pi-plus" size="small" :loading="addingCreator" @click="addCreator" />
          <Button label="扫描推荐" icon="pi pi-sync" size="small" severity="secondary" :loading="scanning" title="抓取所有博主的推荐世界（后台执行）" @click="scanCreators" />
        </div>
        <div v-if="data && data.creators && data.creators.length" class="xw-creators">
          <span class="xc-label">已追踪</span>
          <span v-for="c in data.creators" :key="c.screen_name || c.userId" class="xc-chip" :title="c.name || ''">
            <i class="pi pi-twitter"></i> @{{ c.screen_name }}
            <button class="xc-remove" :disabled="removing === (c.screen_name || '')" :title="'移除博主'" :aria-label="'移除 ' + c.screen_name" @click.stop="removeCreator(c)"><i class="pi pi-times"></i></button>
          </span>
        </div>
      </div>
    </div>

    <div v-if="loading && !data" class="loading-mini"><ProgressSpinner style="width:28px;height:28px" strokeWidth="4" /></div>
    <div v-else-if="loadErr && !worlds.length" role="status" class="empty" style="padding:24px">
      <i class="pi pi-exclamation-triangle empty-icon" aria-hidden="true"></i>
      X 推荐加载失败：{{ loadErr }}
      <div style="margin-top:12px"><Button size="small" icon="pi pi-refresh" label="重试" :loading="loading" @click="load" /></div>
    </div>
    <div v-else-if="!worlds.length" class="empty" style="padding:24px">
      <template v-if="q">无匹配的推荐世界</template>
      <template v-else-if="data && data.creators && data.creators.length">
        已添加博主但扫描暂无结果——2026 年 X 匿名抓取通道受限（Nitter/API/浏览器均不可用），数据抓取受环境限制；
        可先点「扫描推荐」重试，或用「推荐」页的官方推荐
      </template>
      <template v-else>暂无 X 推荐数据——先「添加博主」（如 fox_yata9），再点「扫描推荐」抓取其推荐世界</template>
    </div>
    <div v-else class="xw-grid">
      <div v-for="w in worlds" :key="w.worldId" class="xw-card" v-clickable="() => openWorld(w.worldId)">
        <div class="xw-body">
          <div class="xw-top">
            <b class="xw-name" :title="w.worldName || w.worldId">{{ w.worldName || w.worldId }}</b>
            <span v-if="w.lastRecommendedAt" class="xw-time" :title="date(w.lastRecommendedAt)">{{ reltime(w.lastRecommendedAt) || date(w.lastRecommendedAt) }}</span>
          </div>
          <div class="xw-pills">
            <span class="xw-handle" :title="w.authorName || '作者未知'">
              <i class="pi pi-at" aria-hidden="true"></i>{{ w.authorName || '未知作者' }}
            </span>
            <span v-if="w.tweetCount" class="xw-tweets">{{ w.tweetCount }} 推</span>
          </div>
          <small class="xw-meta">
            收藏 {{ fmtNum(w.favorites) }} · 访问 {{ fmtNum(w.visits) }}
            <template v-if="w.popularity != null"> · 热度 {{ fmtNum(w.popularity) }}</template>
          </small>
          <div class="xw-actions" @click.stop>
            <button type="button" class="xw-jump" @click="openWorld(w.worldId)">
              <i class="pi pi-globe" aria-hidden="true"></i> 查看世界
            </button>
            <Button size="small" text icon="pi pi-external-link" label="X 搜推文" title="在 X 搜索相关推文" :aria-label="'在 X 搜索 ' + (w.worldName || w.worldId)" @click="openXSearch(w)" />
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.xw { padding: 4px; }
.xw-head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.xw-count { flex: 1; min-width: 120px; }
.xw-search { width: 200px; }
.xw-input, .xm-input { flex: 1; min-width: 0; }
.xw-manage { margin-bottom: 12px; display: flex; flex-direction: column; gap: 10px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; }
.xm-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; background: none; border: none; padding: 0; color: inherit; font-family: inherit; cursor: pointer; text-align: left; }
.xm-head:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 6px; }
.xm-right { display: inline-flex; align-items: center; gap: 8px; }
.xm-chevron { font-size: 11px; color: var(--text-dim); }
.xm-body { display: flex; flex-direction: column; gap: 10px; }
.xm-title { font-size: 12px; font-weight: 600; color: var(--text); display: inline-flex; align-items: center; gap: 6px; }
.xm-title i { color: var(--accent); font-size: 12px; }
.xm-add { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.xm-box { flex: 0 1 280px; min-width: 180px; height: 34px; background: var(--surface); }
.xm-box .ui-search-ico { font-size: 11px; }
/* 2026-11-17 第 255 轮：实测 22x28 —— 宽度不足 24（WCAG 2.2 AA 2.5.8）。加 min-width。 */
.xc-remove { background: none; border: none; color: var(--text-dim); cursor: pointer; padding: 4px 6px; font-size: 12px; display: inline-flex; align-items: center; justify-content: center; min-height: 28px; min-width: 24px; }
.xc-remove:hover { color: var(--danger); }
.xc-remove:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; border-radius: 3px; }
.xw-creators { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.xc-label { font-size: 11px; color: var(--text-dim); }
.xc-chip { border: 1px solid var(--border); background: var(--surface); color: var(--text); border-radius: 999px; height: 28px; padding: 0 4px 0 10px; font-size: 11px; display: inline-flex; align-items: center; gap: 4px; }
.xc-chip i { font-size: 10px; color: var(--accent); }
.xw-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
.xw-card { min-width: 0; border: 1px solid var(--border); border-radius: 10px; background: var(--surface); padding: 12px 14px; cursor: pointer; text-align: left; color: inherit; font-family: inherit; transition: border-color 0.12s, transform 0.12s, box-shadow 0.12s; }
.xw-card:hover { border-color: var(--accent); transform: translateY(-1px); box-shadow: 0 4px 14px var(--shadow-soft); }
.xw-card:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.xw-body { display: flex; flex-direction: column; gap: 6px; min-width: 0; height: 100%; }
.xw-top { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; min-width: 0; }
.xw-name { font-size: 13px; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.xw-time { font-size: 10px; color: var(--text-dim); flex: none; font-family: var(--font-mono, monospace); }
.xw-pills { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; min-width: 0; }
.xw-handle { display: inline-flex; align-items: center; gap: 3px; font-size: 11px; color: var(--text); background: var(--surface-2); border: 1px solid var(--border-soft); border-radius: 999px; padding: 2px 8px; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.xw-handle i { font-size: 10px; color: var(--accent); flex: none; }
.xw-tweets { font-size: 10px; color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent); border-radius: 999px; padding: 2px 7px; font-family: var(--font-mono, monospace); }
.xw-meta { font-size: 11px; color: var(--text-dim); font-family: var(--font-mono, monospace); }
.xw-actions { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; margin-top: auto; padding-top: 6px; border-top: 1px solid var(--border-soft); }
.xw-jump { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; color: var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent); border: 1px solid color-mix(in srgb, var(--accent) 28%, transparent); border-radius: 999px; padding: 3px 10px; cursor: pointer; font-family: inherit; transition: border-color 0.12s, background 0.12s; }
.xw-jump:hover { background: color-mix(in srgb, var(--accent) 20%, transparent); border-color: var(--accent); }
.xw-actions .p-button { padding: 2px 8px; font-size: 11px; }

@media (max-width: 899px) {
  .xw-search { width: 100%; order: 3; }
  .xm-box { flex: 1 1 100%; }
  .xw-grid { grid-template-columns: 1fr; }
}
</style>
