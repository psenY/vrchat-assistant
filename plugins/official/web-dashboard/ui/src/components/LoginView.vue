<script setup>
import { ref, watch } from 'vue';
import { setToken, verifyToken } from '../api.js';

// 2026-10-16：接收父组件传来的探测失败原因（issue #213）—— 让登录页一进来就显示原因，而不是只写控制台
const props = defineProps({ initialError: { type: String, default: '' } });
const token = ref('');
const showPwd = ref(false);
const error = ref(props.initialError || '');
// 2026-10-16 审查 nixi-agent 💡1：不要依赖「登录表单一定在 catch 之后才挂载」这个跨文件前提（它没有任何保护）。
// 改成响应式跟进：父组件后续补充原因也能显示；已有错误（例如用户提交失败）不被覆盖 ✓
const loading = ref(false);

watch(() => props.initialError, (v) => {
  if (v && !error.value) error.value = v;   // 只在还没有错误时补入，避免盖掉用户操作后的提示
});

async function submit() {
  const t = token.value.trim();
  if (!t) { error.value = '请输入访问令牌'; return; }
  loading.value = true;
  error.value = '';
  try {
    // 用受保护的 dashboard 路由验证令牌（issue #213）：判定必须基于 HTTP 状态。
    // 此前用 /health 的 auth.authenticated —— 那是 VRChat 账号登录态，账号未登录 /
    // 处于 needsTotp 时即使令牌正确也会被误判为「令牌无效」。
    const ok = await verifyToken(t);
    if (ok) {
      setToken(t);
      location.reload();  // 重新走正常加载流程
      return;
    }
    error.value = '令牌无效，请检查后重试';
  } catch (e) {
    error.value = '无法连接服务，请确认服务已启动（' + (e.message || e) + '）';
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="login-wrap">
    <div class="login-card">
      <div class="login-logo"><i class="pi pi-shield" aria-hidden="true"></i></div>
      <div class="login-pill-wrap">
        <span class="login-pill"><i class="pi pi-lock" aria-hidden="true"></i> 访问鉴权</span>
      </div>
      <h1 class="login-title">VRChat Assistant</h1>
      <p class="login-sub">输入访问令牌以进入监控面板</p>
      <form @submit.prevent="submit">
        <div class="login-field">
          <label for="login-token">访问令牌</label>
          <div class="login-input-row">
            <i class="pi pi-key login-ico" aria-hidden="true"></i>
            <input
              id="login-token"
              v-model="token"
              :type="showPwd ? 'text' : 'password'"
              class="login-input"
              placeholder="粘贴 VRC_MONITOR_AUTH_TOKEN…"
              autocomplete="off"
              spellcheck="false"
            />
            <button type="button" class="login-eye" :title="showPwd ? '隐藏' : '显示'" :aria-label="showPwd ? '隐藏令牌' : '显示令牌'" @click="showPwd = !showPwd">
              <i :class="showPwd ? 'pi pi-eye-slash' : 'pi pi-eye'"></i>
            </button>
          </div>
        </div>
        <div v-if="error" class="login-error"><i class="pi pi-exclamation-circle"></i> {{ error }}</div>
        <button type="submit" class="login-btn" :disabled="loading || !token.trim()">
          <i v-if="loading" class="pi pi-spin pi-spinner"></i>
          <i v-else class="pi pi-sign-in"></i>
          {{ loading ? '验证中…' : '登录' }}
        </button>
      </form>
      <p class="login-hint"><i class="pi pi-info-circle"></i> 令牌仅保存在本机 sessionStorage，关闭页面自动清除；不会写入地址栏。</p>
    </div>
  </div>
</template>

<style scoped>
.login-wrap {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: radial-gradient(circle at 50% 22%, color-mix(in srgb, var(--accent) 12%, transparent), transparent 62%), var(--bg);
}
.login-card {
  width: min(380px, 92vw);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 34px 28px 28px;
  box-shadow: 0 16px 48px var(--shadow-soft);
}
.login-logo {
  width: 52px;
  height: 52px;
  margin: 0 auto 12px;
  border-radius: 14px;
  background: linear-gradient(135deg, color-mix(in srgb, var(--accent) 22%, transparent), color-mix(in srgb, var(--accent-solid) 12%, transparent));
  border: 1px solid color-mix(in srgb, var(--accent) 30%, transparent);
  box-shadow: 0 4px 16px color-mix(in srgb, var(--accent) 16%, transparent);
  color: var(--accent);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24px;
}
.login-pill-wrap { display: flex; justify-content: center; margin-bottom: 10px; }
.login-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent) 26%, transparent);
}
.login-pill .pi { font-size: 10px; }
.login-title { text-align: center; font-size: 18px; font-weight: 700; margin: 0 0 4px; color: var(--text); letter-spacing: 0.2px; }
.login-sub { text-align: center; font-size: 12px; color: var(--text-dim); margin: 0 0 22px; }
.login-field label { display: block; font-size: 12px; font-weight: 500; color: var(--text-dim); margin-bottom: 6px; }
.login-input-row { position: relative; display: flex; align-items: center; }
.login-ico { position: absolute; left: 12px; color: var(--text-dim); font-size: 14px; pointer-events: none; transition: color 0.15s; }
.login-input-row:focus-within .login-ico { color: var(--accent); }
.login-input {
  flex: 1;
  min-width: 0;
  height: 44px;
  padding: 0 44px 0 36px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 10px;
  color: var(--text);
  font-size: 14px;
  font-family: var(--font-mono, monospace);
  outline: none;
  transition: border-color 0.15s, box-shadow 0.15s;
}
/* 2026-11-17 第 176 轮：补 :focus-visible（原来只有边框变色，键盘用户看不出焦点）。 */
.login-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 18%, transparent);
}
.login-input:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.login-eye { position: absolute; right: 8px; width: 32px; height: 32px; background: none; border: none; color: var(--text-dim); cursor: pointer; border-radius: 6px; display: flex; align-items: center; justify-content: center; transition: color 0.12s, background 0.12s; }
.login-eye:hover { color: var(--text); background: var(--surface-3); }
.login-error { display: flex; align-items: center; gap: 6px; margin-top: 10px; padding: 8px 10px; background: color-mix(in srgb, var(--danger) 12%, transparent); border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent); border-radius: 8px; color: var(--danger); font-size: 12px; }
.login-btn {
  width: 100%;
  height: 44px;
  margin-top: 16px;
  background: var(--accent-solid);
  border: none;
  border-radius: 10px;
  color: var(--on-accent);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: filter 0.15s, transform 0.15s, box-shadow 0.15s, opacity 0.15s;
}
.login-btn:hover:not(:disabled) {
  filter: brightness(1.08);
  transform: translateY(-1px);
  box-shadow: 0 6px 18px color-mix(in srgb, var(--accent-solid) 32%, transparent);
}
.login-btn:active:not(:disabled) { transform: translateY(0); }
.login-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.login-hint { display: flex; align-items: flex-start; gap: 6px; margin-top: 18px; font-size: 11px; color: var(--text-dim); line-height: 1.5; }
.login-hint .pi { margin-top: 2px; flex: none; }
</style>
