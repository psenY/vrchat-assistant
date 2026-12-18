<script setup>
import { ref, computed } from 'vue';
import { openUser, openWorld, openAvatar, openGroup, openInstance, copyText } from '../store.js';
import { toast } from '../toast.js';

// 直达打开：粘贴 VRChat ID、房间实例串或网页链接 → 解析类型并打开对应详情弹窗
const targetId = ref('');
const idErr = ref('');

function resolveTarget(raw) {
  const t = String(raw || '').trim();
  if (!t) return { kind: 'empty', label: '待识别', id: '' };

  // 1. URL 参数型实例链接：vrchat.com/home/launch?worldId=wrld_xxx&instanceId=12345...
  const launchWorld = t.match(/[?&]worldId=(wrld_[a-f0-9-]+)/i);
  const launchInst = t.match(/[?&]instanceId=([^&#\s]+)/i);
  if (launchWorld && launchInst) {
    const loc = `${launchWorld[1]}:${decodeURIComponent(launchInst[1])}`;
    return { kind: 'instance', label: '房间实例', id: loc };
  }

  // 2. 完整实例串：wrld_xxx:12345~hidden(usr_xxx)~region(jp)
  const instMatch = t.match(/wrld_[a-f0-9-]+:[^\s&#]+/i);
  if (instMatch) {
    return { kind: 'instance', label: '房间实例', id: instMatch[0] };
  }

  // 3. 标准实体 ID（裸 ID 或 vrchat.com/home/... 链接内嵌）
  const idMatch = t.match(/(usr|wrld|avtr|grp)_[a-f0-9-]+/i);
  if (idMatch) {
    const id = idMatch[0];
    if (id.startsWith('usr_')) return { kind: 'user', label: '用户', id };
    if (id.startsWith('wrld_')) return { kind: 'world', label: '世界', id };
    if (id.startsWith('avtr_')) return { kind: 'avatar', label: '模型', id };
    if (id.startsWith('grp_')) return { kind: 'group', label: '群组', id };
  }

  // 4. 网页链接（未包含已知实体 ID）
  if (/^https?:\/\//i.test(t)) {
    return { kind: 'url', label: '网页链接', id: t };
  }

  return { kind: 'unknown', label: '待识别', id: '' };
}

const detected = computed(() => resolveTarget(targetId.value));

const EXAMPLES = [
  {
    kind: 'user',
    icon: 'pi-user',
    title: '用户资料',
    prefix: 'usr_...',
    desc: '打开用户详情、备注与同屏记录',
    sample: 'usr_01234567-0123-4123-8123-0123456789ab',
  },
  {
    kind: 'world',
    icon: 'pi-globe',
    title: '世界详情',
    prefix: 'wrld_...',
    desc: '查看世界封面、人数、备注与收藏',
    sample: 'wrld_4432ea9b-729c-46e3-8eaf-846aa0a37fdd',
  },
  {
    kind: 'instance',
    icon: 'pi-map-marker',
    title: '房间实例',
    prefix: 'wrld_...:12345~...',
    desc: '解析实例权限、区服与同房好友',
    sample: 'wrld_4432ea9b-729c-46e3-8eaf-846aa0a37fdd:12345~region(jp)',
  },
  {
    kind: 'avatar',
    icon: 'pi-box',
    title: '模型与群组',
    prefix: 'avtr_... / grp_...',
    desc: '支持模型与群组 ID 或官方主页链接',
    sample: 'https://vrchat.com/home/world/wrld_4432ea9b-729c-46e3-8eaf-846aa0a37fdd',
  },
];

function fillExample(sample) {
  targetId.value = sample;
  idErr.value = '';
}

function clearInput() {
  targetId.value = '';
  idErr.value = '';
}

function copyResolvedId() {
  if (!detected.value.id) return;
  copyText(detected.value.id, '已复制 ' + detected.value.label + ' ID');
}

function open() {
  idErr.value = '';
  const t = targetId.value.trim();
  if (!t) {
    idErr.value = '请输入 VRChat ID、房间实例串或网页链接';
    return;
  }
  const res = resolveTarget(t);
  if (res.kind === 'instance') {
    openInstance(res.id);
  } else if (res.kind === 'user') {
    openUser(res.id);
  } else if (res.kind === 'world') {
    openWorld(res.id);
  } else if (res.kind === 'avatar') {
    openAvatar(res.id);
  } else if (res.kind === 'group') {
    openGroup(res.id);
  } else {
    idErr.value = '未能识别有效的 VRChat ID（应以 usr_ / wrld_ / avtr_ / grp_ 开头）';
    toast('未能识别有效的 VRChat ID', 'warn');
    return;
  }
  targetId.value = '';
}
</script>

<template>
  <div class="op">
    <div class="op-head">
      <h2><i class="pi pi-external-link"></i> 直达打开</h2>
      <span class="op-count">VRChat ID · 房间实例 · 网页链接解析工作台</span>
    </div>

    <div class="op-card">
      <div class="op-box" :class="{ 'op-box-err': !!idErr }">
        <i class="pi pi-link op-ico" aria-hidden="true"></i>
        <input
          v-model="targetId"
          type="text"
          placeholder="粘贴 usr_ / wrld_ / avtr_ / grp_ ID、实例串或 vrchat.com 链接…"
          class="op-input"
          aria-label="VRChat ID 或链接"
          :aria-invalid="idErr ? 'true' : undefined"
          :aria-describedby="idErr ? 'open-id-err' : undefined"
          @input="idErr = ''"
          @keydown.enter="open"
        />
        <button
          v-if="targetId"
          type="button"
          class="ui-search-clear"
          aria-label="清空输入"
          title="清空"
          @click="clearInput"
        >
          <i class="pi pi-times"></i>
        </button>
        <span class="op-kind" :class="'kind-' + detected.kind">{{ detected.label }}</span>
      </div>

      <p v-if="idErr" id="open-id-err" class="op-err" role="alert">
        <i class="pi pi-exclamation-triangle" aria-hidden="true"></i> {{ idErr }}
      </p>

      <div class="op-actions">
        <Button label="立即打开" icon="pi pi-arrow-right" size="small" @click="open" />
        <Button
          label="复制 ID"
          icon="pi pi-copy"
          severity="secondary"
          outlined
          size="small"
          :disabled="!detected.id || detected.kind === 'url'"
          @click="copyResolvedId"
        />
        <span v-if="detected.id" class="op-parsed mono" :title="detected.id">{{ detected.id }}</span>
      </div>

      <p class="op-note">
        <i class="pi pi-info-circle" aria-hidden="true"></i>
        支持直接粘贴完整网页链接、房间实例位置串或纯实体 ID，识别后按回车即可打开对应资料弹窗。
      </p>
    </div>

    <div class="op-examples">
      <div v-for="ex in EXAMPLES" :key="ex.title" class="op-ex-card">
        <div class="op-ex-top">
          <span class="op-ex-title">
            <i class="pi" :class="ex.icon" aria-hidden="true"></i>
            {{ ex.title }}
          </span>
          <code class="op-ex-prefix">{{ ex.prefix }}</code>
        </div>
        <p class="op-ex-desc">{{ ex.desc }}</p>
        <div class="op-ex-foot">
          <button type="button" class="op-ex-chip" @click="fillExample(ex.sample)">
            <i class="pi pi-arrow-up-left" aria-hidden="true"></i>
            填入示例
          </button>
          <button type="button" class="op-ex-chip" @click="copyText(ex.sample, '已复制示例')">
            <i class="pi pi-copy" aria-hidden="true"></i>
            复制格式
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.op { padding: 4px; max-width: 780px; }
.op-head { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; flex-wrap: wrap; }
.op-count { font-size: 11px; color: var(--text-dim); flex: 1; }

.op-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 16px 18px;
  margin-bottom: 14px;
}

.op-box {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 12px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  transition: border-color 0.15s, box-shadow 0.15s;
}
.op-box:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 18%, transparent);
}
.op-box.op-box-err { border-color: var(--danger); }
.op-box.op-box-err:focus-within {
  border-color: var(--danger);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--danger) 18%, transparent);
}
.op-ico { font-size: 13px; color: var(--accent); flex: none; }
.op-input { flex: 1; min-width: 0; height: 100%; padding: 0; }

.op-kind {
  font-size: 11px;
  font-weight: 600;
  padding: 2px 9px;
  border-radius: 999px;
  flex: none;
  background: var(--surface-3);
  color: var(--text-dim);
  border: 1px solid var(--border-soft);
}
.op-kind.kind-user,
.op-kind.kind-world,
.op-kind.kind-avatar,
.op-kind.kind-group {
  color: var(--accent);
  border-color: color-mix(in srgb, var(--accent) 35%, var(--border));
  background: color-mix(in srgb, var(--accent) 12%, var(--surface-2));
}
.op-kind.kind-instance {
  color: var(--ok);
  border-color: color-mix(in srgb, var(--ok) 35%, var(--border));
  background: color-mix(in srgb, var(--ok) 12%, var(--surface-2));
}
.op-kind.kind-url {
  color: var(--info);
  border-color: color-mix(in srgb, var(--info) 35%, var(--border));
}

.op-err {
  font-size: 12px;
  color: var(--danger);
  margin: 10px 0 0;
  display: flex;
  align-items: center;
  gap: 6px;
}

.op-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  flex-wrap: wrap;
}
.op-parsed {
  font-size: 11px;
  color: var(--text-dim);
  background: var(--surface-2);
  border: 1px solid var(--border-soft);
  border-radius: 6px;
  padding: 4px 8px;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.op-note {
  font-size: 12px;
  color: var(--text-dim);
  margin: 12px 0 0;
  line-height: 1.55;
  display: flex;
  align-items: flex-start;
  gap: 6px;
}
.op-note .pi { margin-top: 2px; flex: none; }

.op-examples {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.op-ex-card {
  background: var(--surface);
  border: 1px solid var(--border-soft);
  border-radius: 10px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: border-color 0.14s, transform 0.12s, box-shadow 0.14s;
}
.op-ex-card:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
  transform: translateY(-1px);
  box-shadow: 0 4px 14px var(--shadow-soft);
}
.op-ex-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.op-ex-title {
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.op-ex-title .pi { color: var(--accent); font-size: 12px; }
.op-ex-prefix {
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--text-dim);
  background: var(--surface-2);
  padding: 2px 6px;
  border-radius: 4px;
}
.op-ex-desc { font-size: 12px; color: var(--text-dim); margin: 0; line-height: 1.45; }
.op-ex-foot { display: flex; gap: 6px; margin-top: 2px; }
.op-ex-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--surface-2);
  color: var(--text);
  font-size: 11px;
  cursor: pointer;
  transition: border-color 0.14s, background 0.14s, transform 0.12s;
}
.op-ex-chip:hover {
  border-color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, var(--surface-2));
}
.op-ex-chip:active { transform: scale(0.97); }
.op-ex-chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }

@media (max-width: 640px) {
  .op-examples { grid-template-columns: 1fr; }
}
</style>
