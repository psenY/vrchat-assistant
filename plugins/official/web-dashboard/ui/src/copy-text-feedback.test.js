// @vitest-environment happy-dom
/**
 * copy-text-feedback.test.js —— 复制必须有用户反馈（2026-11-17 第 116 轮）
 *
 * 真实缺陷：
 *   `copyText` 原有三处失败全部静默（空值 / clipboard 拒绝 / execCommand 失败），
 *   而全仓 22 处调用没有一处 toast ⇒ 复制失败时用户以为成功了。
 *
 * 修法：把反馈放进 copyText 内部，22 处调用点自动获得提示。
 *
 * 本测试**直接调用被测代码**（不是解析源码）—— 84 个测试文件里只有 6 个这么做。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

// vi.mock 会被提升到所有 import 之前，确保 store.js 拿到的是桩
const toastCalls = [];
// ⚠️ 必须用**绝对路径**：相对路径 './toast.js' 在 vi.mock 的提升时机下解析基准不同，
// 实测不生效（store.js 里拿到的是真 toast，而真 toast 的 instance 为 null ⇒ 静默丢弃）。
vi.mock('/workspace/vrchat-assistant/plugins/official/web-dashboard/ui/src/toast.js', () => ({
  toast: (msg, sev) => { toastCalls.push({ msg, sev }); },
  bindToast: () => {},
}));

// ⚠️ 不能用 vi.resetModules()：它会重新解析模块图，导致 vi.mock 的桩失效
// （第 1 条测试能过是因为它是第一个；后 3 条在 reset 之后就拿到真 toast 了）。
// 改为模块级缓存 + 每次清空 toastCalls。
let cached = null;
async function loadStore() {
  toastCalls.length = 0;
  if (!cached) cached = await import('./store.js');
  return { mod: cached, toasts: toastCalls };
}

describe('复制反馈', () => {
  // ⚠️ happy-dom 的 navigator.clipboard 是 **getter-only**，
  // `navigator.clipboard = {...}` 会抛 `Cannot set property clipboard`。
  // 必须用 Object.defineProperty（第 116 轮实测）。
  const setClipboard = (val) => {
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      value: val, configurable: true, writable: true,
    });
  };
  beforeEach(() => {
    document.body.innerHTML = '';
    setClipboard(undefined);
  });

  it('空值必须报错（不能静默返回）', async () => {
    const { mod, toasts } = await loadStore();
    const r = mod.copyText('');
    expect(r, '空值应返回 false').toBe(false);
    expect(toasts.length, '空值必须给一条提示').toBe(1);
    expect(toasts[0].sev).toBe('error');
    expect(toasts[0].msg).toMatch(/复制失败/);
  });

  it('clipboard 成功 → 返回 true 且提示已复制', async () => {
    setClipboard({ writeText: () => Promise.resolve() });
    const { mod, toasts } = await loadStore();
    const r = mod.copyText('hello');
    expect(r, '成功应返回 true').toBe(true);
    await new Promise((res) => setTimeout(res, 20));
    expect(toasts.length, '成功也要有提示').toBe(1);
    expect(toasts[0].sev).toBe('success');
    expect(toasts[0].msg).toMatch(/已复制/);
  });

  it('clipboard 拒绝 → 必须报错', async () => {
    setClipboard({ writeText: () => Promise.reject(new Error('denied')) });
    const { mod, toasts } = await loadStore();
    mod.copyText('hello');
    await new Promise((res) => setTimeout(res, 30));
    const err = toasts.filter((t) => t.sev === 'error');
    expect(err.length, '权限被拒必须提示').toBe(1);
    expect(err[0].msg).toMatch(/denied|复制失败/);
  });

  it('无 clipboard API 的降级路径不得静默', async () => {
    const { mod, toasts } = await loadStore();
    mod.copyText('hello');
    expect(toasts.length, '降级路径失败也必须有提示').toBeGreaterThanOrEqual(1);
  });
});