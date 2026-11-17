// @vitest-environment happy-dom
/**
 * mobile-target-grows.test.js —— 移动端触控目标只能变大不能变小（2026-11-17）
 *
 * 真实缺陷（第 93 轮实测）：
 *
 *   `.to-top`（回到顶部按钮）桌面 38×38，
 *   而 `@media (max-width: 899px)` 里把它**缩小到 34×34**。
 *
 * 方向反了：移动端手指更粗，目标应该更大。
 * Apple HIG 建议 44×44，WCAG 2.2 AA 底线 24×24 —— 34 虽然过底线，但比桌面还小是明显错误。
 *
 * 实测 360px 下它是页面里**最小的可点元素**（其余均 ≥36）。
 *
 * 判据：
 *   1. `.to-top` 的小屏尺寸必须 ≥ 桌面尺寸（不得反向缩小）
 *   2. 且必须 ≥ 44px（Apple HIG）
 *   3. 反向断言：`prefers-reduced-motion` 下过渡必须被关闭（避免动画干扰）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const app = readFileSync(path.join(SRC, 'App.vue'), 'utf8');

function sizeOf(text, selRe) {
  const m = text.match(selRe);
  if (!m) return null;
  const w = m[1].match(/width:\s*(\d+)px/);
  const h = m[1].match(/height:\s*(\d+)px/);
  return w && h ? { w: +w[1], h: +h[1] } : null;
}

describe('移动端触控目标只增不减', () => {
  it('.to-top 小屏尺寸不得小于桌面尺寸', () => {
    const desktop = sizeOf(app, /\.to-top\s*\{([^}]*)\}/);
    expect(desktop, '.to-top 桌面尺寸解析失败 ⇒ 判据失效').toBeTruthy();
    // 小屏规则在 const mobile 上
    const mMobile = app.match(/@media \(max-width: 899px\)\s*\{\s*\.to-top\s*\{([^}]*)\}/);
    expect(mMobile, '.to-top 小屏规则解析失败').toBeTruthy();
    const mw = mMobile[1].match(/width:\s*(\d+)px/);
    const mh = mMobile[1].match(/height:\s*(\d+)px/);
    expect(mw && mh, '.to-top 小屏缺 width/height').toBeTruthy();
    expect(+mw[1], '小屏宽 ' + mw[1] + 'px < 桌面 ' + desktop.w + 'px（方向反了）').toBeGreaterThanOrEqual(desktop.w);
    expect(+mh[1], '小屏高 ' + mh[1] + 'px < 桌面 ' + desktop.h + 'px（方向反了）').toBeGreaterThanOrEqual(desktop.h);
  });

  it('.to-top 小屏必须 ≥44px（Apple HIG）', () => {
    const m = app.match(/@media \(max-width: 899px\)\s*\{\s*\.to-top\s*\{([^}]*)\}/);
    const w = m[1].match(/width:\s*(\d+)px/);
    expect(+w[1], '小屏触控目标 ' + w[1] + 'px < 44px').toBeGreaterThanOrEqual(44);
  });

  it('反向断言：全局 reduced-motion 必须关闭过渡', () => {
    const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');
    expect(css, '缺 prefers-reduced-motion 处理').toMatch(/prefers-reduced-motion[\s\S]{0,200}transition-duration:\s*0\.01ms/);
  });
});