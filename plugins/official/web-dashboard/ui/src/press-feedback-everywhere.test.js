// @vitest-environment happy-dom
/**
 * press-feedback-everywhere.test.js —— 可点元素必须有按压反馈（2026-11-17）
 *
 * 真实缺陷（第 94 轮扫描）：
 *
 *   全仓 61 个可点类只有 `:hover` 反馈，没有 `:active`。
 *   只有 `.nav-item` 与 `.chip` 两处声明了 `:active`。
 *
 * 为什么这在移动端是缺陷：
 *   鼠标有 hover 可依赖 —— 移上去就变色，用户知道「这里有东西能点」。
 *   手指**没有 hover** —— 点下去如果毫无变化，用户会怀疑没点上，可能重复点击。
 *
 * 修法：全局属性选择器兜底
 *
 *   [role="button"]:active, button:not(:disabled):active, a[href]:active {
 *     transform: scale(0.985); opacity: 0.88;
 *   }
 *
 * 为什么用属性选择器而不是逐个业务类：v-clickable 指令会统一加 role=button + tabindex，
 * 一条规则覆盖全部；具体类的 :active 优先级更高，不受影响。
 *
 * 生产实测（CDP Input.dispatchMouseEvent 真实按下）：
 *   .friend-card 按下时 transform=matrix(0.985,...) opacity=0.88
 *
 * 判据：
 *   1. 必须有全局 :active 兜底规则（覆盖 role=button / button / a）
 *   2. 必须尊重 prefers-reduced-motion（关闭 transform）
 *   3. 反向断言：具体类的 :active 仍存在（.nav-item / .chip 不被兜底取代）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

describe('按压反馈', () => {
  it('必须有覆盖 role=button / button / a 的全局 :active', () => {
    expect(css.length, 'style.css 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(20000);
    // 2026-11-17 第 94 轮：必须锚定「媒体查询外的第一条」——
    // reduced-motion 块里也有 [role="button"]:active，只写裸正则会在主规则被删后仍绿。
    const idx = css.indexOf('[role="button"]:active');
    expect(idx, '缺 [role="button"]:active 兜底').toBeGreaterThan(-1);
    const before = css.slice(Math.max(0, idx - 400), idx);
    expect(before, '[role="button"]:active 只出现在媒体查询里（主规则丢了）').not.toMatch(/@media[^{]*\{[^{}]*$/);
    expect(css, '缺 button:active 兜底').toMatch(/button:not\(:disabled\):active/);
    expect(css, '缺 a[href]:active 兜底').toMatch(/a\[href\]:active/);
  });

  it('兜底必须尊重 prefers-reduced-motion（关闭 transform）', () => {
    const m = css.match(/@media \(prefers-reduced-motion: reduce\) \{\s*\[role="button"\]:active[\s\S]{0,300}?\}/);
    expect(m, '缺 reduced-motion 下的 :active 覆盖').toBeTruthy();
    expect(m[0], 'reduced-motion 下应关闭 transform').toMatch(/transform:\s*none/);
  });

  it('反向断言：具体类的 :active 仍存在（不被兜底取代）', () => {
    expect(css, '.nav-item:active 丢失').toMatch(/\.nav-item:active/);
    expect(css, '.chip:active 丢失').toMatch(/\.chip:active/);
  });
});