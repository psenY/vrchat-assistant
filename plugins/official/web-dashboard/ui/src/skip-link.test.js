// @vitest-environment happy-dom
/**
 * skip-link.test.js —— 键盘用户必须能跳过导航直达主内容（2026-11-17）
 *
 * 实测缺陷：桌面端按 13 次 Tab 才到主内容（4 个顶栏按钮 + 27 个导航项），
 * 键盘用户每次换页都要重新穿越整个导航。
 *
 * 判据：
 *   1. App.vue 必须有 href="#main-content" 的跳转链接
 *   2. main 必须有 id="main-content" 与 tabindex="-1"
 *   3. .skip-link 默认必须不可见（transform 移出视口），:focus-visible 时才出现
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const app = readFileSync(path.join(SRC, 'App.vue'), 'utf8');
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

describe('跳转链接', () => {
  it('App.vue 必须有跳到主内容的链接', () => {
    expect(app, '缺 href="#main-content"').toMatch(/href="#main-content"/);
    expect(app, '链接文案应为「跳到主内容」').toContain('跳到主内容');
  });

  it('main 必须有 id 与 tabindex="-1"（可编程聚焦但不在 Tab 顺序里）', () => {
    expect(app, 'main 缺 id="main-content"').toMatch(/id="main-content"/);
    expect(app, 'main 缺 tabindex="-1"').toMatch(/tabindex="-1"/);
  });

  it('.skip-link 默认隐藏，:focus-visible 时才出现', () => {
    const base = (css.match(/^\.skip-link \{([^}]*)\}/m) || [])[1] || '';
    expect(base, '找不到 .skip-link 基础规则').toBeTruthy();
    expect(base, '默认必须移出视口（否则占视觉空间）').toMatch(/translateY\(-?\d+%\)/);
    const focus = (css.match(/^\.skip-link:focus-visible \{([^}]*)\}/m) || [])[1] || '';
    expect(focus, '缺 :focus-visible 规则').toBeTruthy();
    expect(focus, ':focus-visible 时应回到原位').toMatch(/translateY\(0\)/);
  });

  it('反向断言：App.vue 与 style.css 都读到了内容（防路径失效静默通过）', () => {
    expect(app.length, 'App.vue 内容异常偏少').toBeGreaterThan(5000);
    expect(css.length, 'style.css 内容异常偏少').toBeGreaterThan(5000);
  });
});