<script setup>
// 设置视图：外观主题与动态状态（按在线好友数量自动更新自定义状态）等运行期配置。
// 后端：GET/POST /api/dashboard/dynamic-status（保存默认立即同步一次，绕过冷却）。
import { ref, computed, onMounted, nextTick } from 'vue';
import { get, post } from '../api.js';
import { toast } from '../toast.js';
import { readPref, setPref } from '../theme.js';

const enabled = ref(false);
const template = ref('');
const mode = ref('fixed');
const separator = ref(' · ');
const onlineNow = ref(null);
const lastSent = ref('');
const loading = ref(true);
const saving = ref(false);
const tplInputRef = ref(null);

// 主题：浅色 / 深色 / 跟随系统（持久化到 localStorage，首帧由 index.html 内联脚本先行应用）
const THEME_OPTIONS = [
  { v: 'dark', icon: 'pi-moon', label: '深色', hint: '黑底浅字，夜间或低光环境更舒适' },
  { v: 'light', icon: 'pi-sun', label: '浅色', hint: '白底深字，白天室内阅读更清晰' },
  { v: 'system', icon: 'pi-desktop', label: '跟随系统', hint: '自动同步操作系统深浅色切换' },
];
const themePref = ref(readPref());
function pickTheme(v) {
  themePref.value = v;
  setPref(v);
}

const MODE_OPTIONS = [
  {
    v: 'fixed',
    icon: 'pi-file-edit',
    label: '整段覆盖',
    hint: '按模板文案完整替换 VRChat 自定义状态',
  },
  {
    v: 'suffix',
    icon: 'pi-plus-circle',
    label: '保留正文加后缀',
    hint: '保留你在 VRChat 里手写的正文，只在结尾自动追加或更新后缀',
  },
];

// 与 core/status-sync.js render() 完全对齐的 7 个受支持占位符（含中文别名）
const PLACEHOLDERS = [
  { key: '{total}', desc: '总在线' },
  { key: '{online}', desc: '总在线（同上）' },
  { key: '{webOnline}', desc: '网页/App' },
  { key: '{gameOnline}', desc: '游戏内' },
  { key: '{总在线}', desc: '中文别名' },
  { key: '{web在线}', desc: '中文别名' },
  { key: '{非web在线}', desc: '中文别名' },
];
const VALID_PLACEHOLDER_SET = new Set(PLACEHOLDERS.map((p) => p.key));

function insertPlaceholder(ph) {
  const cur = template.value || '';
  const el = tplInputRef.value;
  if (el && typeof el.selectionStart === 'number') {
    const start = el.selectionStart;
    const end = el.selectionEnd ?? start;
    const next = cur.slice(0, start) + ph + cur.slice(end);
    template.value = next.slice(0, 64);
    nextTick(() => {
      const pos = Math.min(start + ph.length, template.value.length);
      el.focus();
      el.setSelectionRange(pos, pos);
    });
    return;
  }
  const sep = cur && !cur.endsWith(' ') ? ' ' : '';
  template.value = (cur + sep + ph).slice(0, 64);
}

const unknownPlaceholders = computed(() => {
  const matches = (template.value || '').match(/\{[^}]+\}/g) || [];
  return [...new Set(matches.filter((m) => !VALID_PLACEHOLDER_SET.has(m)))];
});

const previewText = computed(() => {
  const total = onlineNow.value ?? 12;
  const web = 0;
  const game = total;
  let rendered = (template.value || '').trim() || '在线 {total} 人';
  for (const [k, v] of [
    ['{总在线}', total],
    ['{web在线}', web],
    ['{非web在线}', game],
    ['{online}', total],
    ['{total}', total],
    ['{webOnline}', web],
    ['{gameOnline}', game],
  ]) {
    rendered = rendered.replaceAll(k, String(v));
  }
  if (mode.value === 'suffix') {
    const sep = separator.value || ' · ';
    return '打机中' + sep + rendered;
  }
  return rendered;
});

async function load() {
  loading.value = true;
  try {
    const r = await get('/api/dashboard/dynamic-status');
    enabled.value = !!r.enabled;
    mode.value = r.mode === 'suffix' ? 'suffix' : 'fixed';
    template.value = r.template || '';
    separator.value = r.separator || ' · ';
    onlineNow.value = (r.onlineNow ?? null);
    lastSent.value = r.lastSent || '';
  } catch (e) {
    toast('加载失败：' + (e.message || e), 'error');
  } finally {
    loading.value = false;
  }
}

async function save() {
  if (saving.value) return;
  const tpl = template.value.trim();
  // 2026-11-17 第 119 轮：后端 setConfig 对空模板/空分隔符会静默兜底成默认值。
  // 提交前必须明确告知将被替换成什么。
  if (!tpl) {
    toast('模板为空，将使用默认模板「在线 {total} 人」（清空不代表关闭，要关请关掉上方开关）', 'warn');
  } else {
    const unknown = unknownPlaceholders.value;
    if (unknown.length) {
      toast('检测到未识别的占位符：' + unknown.join('、') + '，保存时将按原样输出', 'warn');
    } else {
      const hasPh = PLACEHOLDERS.some((p) => tpl.includes(p.key));
      if (!hasPh) {
        toast('模板建议包含占位符：{total} / {总在线} / {webOnline} / {gameOnline}（会替换为对应计数）', 'warn');
      }
    }
  }
  if (!separator.value) {
    toast('分隔符为空，将使用默认值「 · 」', 'warn');
  }
  saving.value = true;
  try {
    const r = await post('/api/dashboard/dynamic-status', { enabled: enabled.value, mode: mode.value, template: tpl, separator: separator.value });
    if (r && r.error) throw new Error(r.error);
    const sr = r.syncResult || {};
    if (sr.action === 'synced') {
      toast(`已保存并同步状态：${sr.statusDescription}`, 'success');
      lastSent.value = sr.statusDescription || lastSent.value;
    } else if (sr.reason === 'unchanged') {
      toast('已保存（状态文本无变化，未提交 API）', 'info');
    } else if (sr.reason === 'cooldown') {
      toast('已保存；刚提交过状态，稍后自动同步', 'info');
    } else {
      toast('已保存', 'success');
    }
  } catch (e) {
    toast('保存失败：' + (e.message || e), 'error');
  } finally {
    saving.value = false;
    await load();
  }
}

onMounted(load);
</script>

<template>
  <div class="set">
    <div class="set-head page-head">
      <h2><i class="pi pi-cog"></i> 设置</h2>
      <span class="set-head-sub">外观配色与动态状态配置</span>
    </div>

    <div class="settings-wrap">
      <section class="set-card" aria-labelledby="set-theme-title">
        <div class="set-card-head">
          <h3 id="set-theme-title" class="set-title"><i class="pi pi-palette"></i> 外观主题</h3>
          <span class="set-sub">选择界面配色；改动立即生效并记住，下次打开保持一致</span>
        </div>

        <div class="theme-grid" role="radiogroup" aria-label="外观主题">
          <label
            v-for="t in THEME_OPTIONS"
            :key="t.v"
            class="theme-card"
            :class="{ active: themePref === t.v }"
          >
            <input
              type="radio"
              name="vrc-theme-pref"
              class="sr-radio"
              :value="t.v"
              :checked="themePref === t.v"
              @change="pickTheme(t.v)"
            />
            <div class="theme-swatch" :class="'swatch-' + t.v" aria-hidden="true">
              <div class="swatch-bar">
                <span class="swatch-dot"></span>
                <span class="swatch-dot"></span>
              </div>
              <div class="swatch-body">
                <span class="swatch-nav"></span>
                <span class="swatch-main">
                  <span class="swatch-pill"></span>
                  <span class="swatch-line"></span>
                </span>
              </div>
            </div>
            <div class="theme-meta">
              <span class="theme-name">
                <i class="pi" :class="t.icon" aria-hidden="true"></i>
                {{ t.label }}
              </span>
              <span v-if="themePref === t.v" class="theme-check" aria-hidden="true">
                <i class="pi pi-check"></i>
              </span>
            </div>
            <small class="theme-hint">{{ t.hint }}</small>
          </label>
        </div>
      </section>

      <section class="set-card" aria-labelledby="set-status-title">
        <div class="set-card-head">
          <h3 id="set-status-title" class="set-title"><i class="pi pi-sync"></i> 动态状态</h3>
          <span class="set-sub">根据在线好友数量自动更新自己的自定义状态（statusDescription）</span>
        </div>

        <div v-if="loading" class="set-loading">加载中…</div>
        <template v-else>
          <label class="set-toggle-row">
            <input type="checkbox" v-model="enabled" class="sr-check" />
            <span class="set-switch" :class="{ on: enabled }" aria-hidden="true">
              <span class="set-switch-knob"></span>
            </span>
            <div class="set-toggle-copy">
              <span class="set-toggle-label">启用动态状态</span>
              <span class="set-toggle-hint">开启后好友上下线时自动更新；状态种类（在线/忙碌等）保持不变，只改自定义文本</span>
            </div>
          </label>

          <div class="set-row">
            <span class="set-label">写入模式</span>
            <div class="mode-grid" role="radiogroup" aria-label="动态状态写入模式">
              <label
                v-for="m in MODE_OPTIONS"
                :key="m.v"
                class="mode-card"
                :class="{ active: mode === m.v }"
              >
                <input
                  type="radio"
                  name="ds-mode"
                  class="sr-radio"
                  :value="m.v"
                  v-model="mode"
                />
                <div class="mode-top">
                  <span class="mode-name">
                    <i class="pi" :class="m.icon" aria-hidden="true"></i>
                    {{ m.label }}
                  </span>
                  <span v-if="mode === m.v" class="theme-check" aria-hidden="true">
                    <i class="pi pi-check"></i>
                  </span>
                </div>
                <small class="mode-hint">{{ m.hint }}</small>
              </label>
            </div>
          </div>

          <div class="set-row">
            <div class="set-label-bar">
              <label class="set-label" for="ds-template">{{ mode === 'suffix' ? '后缀文本模板' : '状态文本模板' }}</label>
              <span class="set-char-cnt mono">{{ (template || '').length }} / 64</span>
            </div>
            <input
              ref="tplInputRef"
              id="ds-template"
              v-model="template"
              class="set-field"
              maxlength="64"
              :placeholder="mode === 'suffix' ? '在线 {total} 人（会接在你正文后面）' : '在线 {total} 人'"
              aria-label="状态文本模板"
            />
            <div class="ph-bar" role="group" aria-label="插入可用占位符">
              <span class="ph-bar-lbl">快捷插入：</span>
              <button
                v-for="p in PLACEHOLDERS"
                :key="p.key"
                type="button"
                class="ph-chip"
                :title="'插入 ' + p.key + '（' + p.desc + '）'"
                @click="insertPlaceholder(p.key)"
              >
                <code>{{ p.key }}</code>
                <span class="ph-desc">{{ p.desc }}</span>
              </button>
            </div>
            <div v-if="unknownPlaceholders.length" class="set-warn" role="status">
              <i class="pi pi-exclamation-triangle" aria-hidden="true"></i>
              未识别占位符：{{ unknownPlaceholders.join('、') }}
            </div>
            <div class="set-preview">
              <span class="set-preview-lbl">效果预览</span>
              <span class="set-preview-pill">{{ previewText }}</span>
            </div>
            <small class="set-hint">最长 64 字符（「保留正文加后缀」模式下超长时先截正文、保住计数）。频繁变更受 VRChat 接口限频，引擎内置 65 秒冷却、文本无变化不提交。</small>
          </div>

          <div class="set-row" v-if="mode === 'suffix'">
            <label class="set-label" for="ds-sep">分隔符</label>
            <input id="ds-sep" v-model="separator" class="set-field set-field-short" maxlength="4" placeholder=" · " />
            <small class="set-hint">正文与后缀之间的连接符，默认「 · 」（两边各一个空格，最多 4 字符）。</small>
          </div>

          <div class="set-meta">
            <span class="ui-badge-cnt">当前在线好友：{{ onlineNow ?? '—' }}</span>
            <span v-if="lastSent" class="ui-badge-cnt">最近提交：{{ lastSent }}</span>
          </div>

          <div class="set-actions">
            <Button :loading="saving" label="保存并同步" icon="pi pi-check" size="small" @click="save" />
            <Button text label="刷新配置" icon="pi pi-refresh" size="small" :loading="loading" @click="load" />
          </div>
        </template>
      </section>
    </div>
  </div>
</template>

<style scoped>
.set { padding: 4px; }
.set-head { display: flex; align-items: center; justify-content: flex-start; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; }
.set-head-sub { font-size: 11px; color: var(--text-dim); }
.settings-wrap { display: flex; flex-direction: column; gap: 14px; max-width: 780px; }

.set-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 16px 18px;
}
.set-card-head { margin-bottom: 14px; }
.set-title {
  margin: 0 0 4px;
  font-size: 14px;
  font-weight: 700;
  display: flex;
  align-items: center;
  gap: 8px;
}
.set-title i { color: var(--accent); font-size: 14px; }
.set-sub { display: block; color: var(--text-dim); font-size: 12px; line-height: 1.5; }

.sr-radio,
.sr-check {
  position: absolute;
  opacity: 0;
  width: 0;
  height: 0;
  pointer-events: none;
}

.theme-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.theme-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s, transform 0.12s, box-shadow 0.15s;
}
.theme-card:hover {
  border-color: color-mix(in srgb, var(--accent) 50%, var(--border));
  transform: translateY(-1px);
  box-shadow: 0 4px 12px var(--shadow-soft);
}
.theme-card.active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface-2));
  box-shadow: 0 1px 4px var(--shadow-soft), inset 0 0 0 1px color-mix(in srgb, var(--accent) 30%, transparent);
}
.theme-card:has(.sr-radio:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.theme-swatch {
  height: 54px;
  border-radius: 7px;
  border: 1px solid var(--border);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.swatch-bar {
  height: 12px;
  padding: 0 6px;
  display: flex;
  align-items: center;
  gap: 4px;
  border-bottom: 1px solid var(--border-soft);
}
.swatch-dot { width: 4px; height: 4px; border-radius: 50%; background: var(--accent); }
.swatch-body { flex: 1; display: flex; gap: 5px; padding: 5px; }
.swatch-nav { width: 16px; border-radius: 3px; }
.swatch-main { flex: 1; display: flex; flex-direction: column; gap: 4px; }
.swatch-pill { height: 8px; width: 55%; border-radius: 3px; background: var(--accent-solid); }
.swatch-line { height: 6px; width: 85%; border-radius: 3px; }

.swatch-dark { background: var(--overlay); }
.swatch-dark .swatch-bar { background: color-mix(in srgb, var(--on-overlay) 6%, var(--overlay)); }
.swatch-dark .swatch-nav,
.swatch-dark .swatch-line { background: color-mix(in srgb, var(--on-overlay) 18%, transparent); }

.swatch-light { background: var(--on-overlay); }
.swatch-light .swatch-bar { background: color-mix(in srgb, var(--overlay) 6%, var(--on-overlay)); }
.swatch-light .swatch-nav,
.swatch-light .swatch-line { background: color-mix(in srgb, var(--overlay) 14%, transparent); }

.swatch-system { background: linear-gradient(135deg, var(--overlay) 50%, var(--on-overlay) 50%); }
.swatch-system .swatch-bar { background: color-mix(in srgb, var(--surface-3) 75%, transparent); }
.swatch-system .swatch-nav { background: color-mix(in srgb, var(--on-overlay) 22%, transparent); }
.swatch-system .swatch-line { background: color-mix(in srgb, var(--accent) 40%, transparent); }

.theme-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}
.theme-name {
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.theme-name .pi { font-size: 12px; color: var(--accent); }
.theme-check {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--accent-solid);
  color: var(--on-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10px;
  flex: none;
}
.theme-hint { color: var(--text-dim); font-size: 11px; line-height: 1.4; }

.set-toggle-row {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px;
  margin-bottom: 14px;
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
  border-radius: 10px;
  cursor: pointer;
}
.set-toggle-row:has(.sr-check:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.set-switch {
  width: 38px;
  height: 22px;
  border-radius: 999px;
  background: var(--surface-3);
  border: 1px solid var(--border);
  padding: 2px;
  display: inline-flex;
  align-items: center;
  flex: none;
  margin-top: 1px;
  transition: background 0.15s, border-color 0.15s;
}
.set-switch.on {
  background: var(--accent-solid);
  border-color: var(--accent-solid);
}
.set-switch-knob {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--on-accent);
  transition: transform 0.15s;
}
.set-switch.on .set-switch-knob { transform: translateX(16px); }
.set-toggle-copy { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.set-toggle-label { font-size: 13px; font-weight: 600; }
.set-toggle-hint { color: var(--text-dim); font-size: 12px; line-height: 1.45; }

.set-row { display: flex; flex-direction: column; gap: 7px; margin-bottom: 14px; }
.set-label-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.set-label { font-size: 12px; font-weight: 600; color: var(--text); }
.set-char-cnt { font-size: 11px; color: var(--text-dim); }

.mode-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.mode-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 10px 12px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s, transform 0.12s, box-shadow 0.15s;
}
.mode-card:hover {
  border-color: color-mix(in srgb, var(--accent) 50%, var(--border));
  transform: translateY(-1px);
  box-shadow: 0 4px 12px var(--shadow-soft);
}
.mode-card.active {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface-2));
  box-shadow: 0 1px 4px var(--shadow-soft), inset 0 0 0 1px color-mix(in srgb, var(--accent) 30%, transparent);
}
.mode-card:has(.sr-radio:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.mode-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.mode-name { font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; gap: 6px; }
.mode-name .pi { color: var(--accent); font-size: 12px; }
.mode-hint { color: var(--text-dim); font-size: 11px; line-height: 1.45; }

.set-field {
  width: 100%;
  height: 36px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--surface-2);
  color: var(--text);
  font-size: 13px;
  font-family: inherit;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.set-field::placeholder { color: var(--text-dim); opacity: 0.8; }
.set-field:focus { border-color: var(--accent); }
.set-field:focus-visible {
  outline: none;
  border-color: var(--accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 20%, transparent);
}
.set-field-short { max-width: 160px; }

.ph-bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.ph-bar-lbl { font-size: 11px; color: var(--text-dim); }
.ph-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font-size: 11px;
  font-family: inherit;
  cursor: pointer;
  transition: border-color 0.14s, background 0.14s, transform 0.12s, box-shadow 0.14s;
}
.ph-chip:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, var(--surface-2));
}
.ph-chip:active { transform: scale(0.97); }
.ph-chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.ph-chip code { font-family: var(--font-mono); color: var(--accent); font-size: 11px; }
.ph-desc { color: var(--text-dim); font-size: 10px; }

.set-warn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--warn);
}
.set-preview {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.set-preview-lbl { font-size: 11px; color: var(--text-dim); }
.set-preview-pill {
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--accent) 12%, var(--surface-2));
  border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--border));
  color: var(--text);
}

.set-hint { color: var(--text-dim); font-size: 11px; line-height: 1.5; }
.set-meta { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
.set-actions { display: flex; gap: 8px; flex-wrap: wrap; }

@media (max-width: 899px) {
  .ph-chip { height: 34px; padding: 0 11px; }
}

@media (max-width: 640px) {
  .set-card { padding: 14px; }
  .theme-grid { grid-template-columns: 1fr; }
  .mode-grid { grid-template-columns: 1fr; }
}
</style>
