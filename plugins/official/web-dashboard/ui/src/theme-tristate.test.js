// @vitest-environment happy-dom
/**
 * theme-tristate.test.js —— 主题三态（light / dark / system）(2026-11-17)
 *
 * 用户要求「深浅色 + 跟随系统」，这是三态而不是二态。
 * `theme.js` 此前**没有任何测试** —— 三个状态、持久化回落、系统切换响应全靠肉眼。
 *
 * 实测（生产浏览器，第 83 轮）：
 *   点「深色」    → html.className=app-dark, body bg=rgb(7,7,8),    stored=dark
 *   点「浅色」    → html.className='',       body bg=rgb(247,247,248), stored=light
 *   点「跟随系统」→ 当前系统浅色 ⇒ 同上,      stored=system
 *
 * 浏览器里无法可靠模拟 `prefers-color-scheme`（实测 setEmulatedMedia 后
 * `matchMedia('(prefers-color-scheme: dark)').matches` 仍是 false），
 * 所以三态的**判定逻辑**用纯函数在模块层验证。
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

/** happy-dom 环境里给 matchMedia 装上可切换的桩，再动态 import 模块 */
async function loadTheme(dark) {
  vi.resetModules();
  globalThis.window = globalThis.window || {};
  const listeners = [];
  window.matchMedia = (q) => ({
    matches: q.includes('dark') ? dark : false,
    media: q,
    addEventListener: (_t, fn) => listeners.push(fn),
    removeEventListener: () => {},
  });
  const mod = await import('./theme.js');
  return { mod, listeners };
}

describe('主题三态', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
  });

  it('readPref 对非法值回落 system', async () => {
    const { mod } = await loadTheme(false);
    localStorage.setItem('vrc.theme', 'purple');
    expect(mod.readPref(), '非法值应回落 system').toBe('system');
    localStorage.setItem('vrc.theme', 'dark');
    expect(mod.readPref()).toBe('dark');
  });

  it('resolve：显式值优先，system 读 matchMedia', async () => {
    const light = await loadTheme(false);
    expect(light.mod.resolve('light')).toBe('light');
    expect(light.mod.resolve('dark'), '显式 dark 不应被系统覆盖').toBe('dark');
    expect(light.mod.resolve('system'), '系统浅色 ⇒ light').toBe('light');

    const dark = await loadTheme(true);
    expect(dark.mod.resolve('system'), '系统深色 ⇒ dark').toBe('dark');
    expect(dark.mod.resolve('light'), '显式 light 不应被系统覆盖').toBe('light');
  });

  it('apply 只切 .app-dark 并写 dataset', async () => {
    const { mod } = await loadTheme(true);
    mod.apply('system');
    const el = document.documentElement;
    expect(el.classList.contains('app-dark'), '系统深色时应加 app-dark').toBe(true);
    expect(el.dataset.theme, 'dataset.theme 应是生效值').toBe('dark');
    expect(el.dataset.themePref, 'dataset.themePref 应是偏好值').toBe('system');
  });

  it('bindSystemWatcher：只在 pref=system 时响应系统切换', async () => {
    const { mod, listeners } = await loadTheme(false);
    const onChange = vi.fn();
    mod.bindSystemWatcher(onChange);
    expect(listeners.length, '未注册 change 监听').toBe(1);

    // pref=dark 时系统变化不应改主题
    mod.setPref('dark');
    listeners[0]();
    expect(onChange, 'pref=dark 时不该响应系统切换').not.toHaveBeenCalled();

    // pref=system 时应响应
    mod.setPref('system');
    listeners[0]();
    expect(onChange, 'pref=system 时应响应').toHaveBeenCalledTimes(1);
  });


  it('apply 同步 meta[name=theme-color]（移动端地址栏配色）', async () => {
    // apply() 里有 3 行专门处理 meta theme-color，此前 0 条测试覆盖。
    // 若这段被删，移动端地址栏会一直是默认色，桌面端完全看不出来。
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }

    const dark = await loadTheme(true);
    dark.mod.apply('dark');
    expect(meta.getAttribute('content'), '深色时 meta 应为深底').toBe('#070708');

    const light = await loadTheme(false);
    light.mod.apply('light');
    expect(meta.getAttribute('content'), '浅色时 meta 应为浅底').toBe('#f7f7f8');

    // 反向：跟随系统且系统是深色 ⇒ 用深色值（而不是固定浅色）
    const sysDark = await loadTheme(true);
    sysDark.mod.apply('system');
    expect(meta.getAttribute('content'), 'system+系统深色时 meta 应跟随').toBe('#070708');
  });
  it('setPref 持久化并返回生效值', async () => {
    const { mod } = await loadTheme(false);
    expect(mod.setPref('dark')).toBe('dark');
    expect(localStorage.getItem('vrc.theme')).toBe('dark');
    expect(mod.setPref('乱七八糟'), '非法值应存成 system').toBe('light');
    expect(localStorage.getItem('vrc.theme')).toBe('system');
  });
});