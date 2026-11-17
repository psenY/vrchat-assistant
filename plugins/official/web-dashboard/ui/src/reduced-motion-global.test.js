// @vitest-environment node
//
// reduced-motion-global.test.js —— 全局 reduced-motion 不得缺失（2026-11-17 第 177 轮）
//
// 背景：`prefers-reduced-motion` 是前庭功能障碍用户的必需可访问性支持。
// 本项目靠 **style.css 里一条全局规则**统一覆盖：
//
//   @media (prefers-reduced-motion: reduce) {
//     *, ::before, ::after {
//       animation-duration: 0.01ms !important;
//       animation-iteration-count: 1 !important;
//       transition-duration: 0.01ms !important;
//       scroll-behavior: auto !important;
//     }
//   }
//
// 浏览器实测：页面加载后 document.styleSheets 里有 3 个 reduced-motion 块，
// 其中 1 个就是这条 `*` 全局规则（hasGlobalStar: true）。
//
// ⚠️ 扫描器的假阳性（记录）：
//   「逐文件查 prefers-reduced-motion」会报 SearchView / WeeklyReportView / RightBar
//   「有动画但无 reduced-motion」——**全是假阳性**，因为全局 `*` 规则已覆盖它们。
//   逐文件判据不识别全局覆盖，这类检查必须查全局而非逐文件。
//
// 判据：
//   1. style.css 必须有 reduced-motion 媒体查询
//   2. 该查询必须含 `*` 通配选择器（全局覆盖，而不是逐个类）
//   3. 必须同时处理 animation-duration 与 transition-duration
//   4. 必须带 !important（否则会被组件的 scoped 样式覆盖）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

describe('全局 reduced-motion', () => {
  it('必须存在 reduced-motion 媒体查询，且用 * 全局覆盖', () => {
    expect(css.length, 'style.css 异常偏小 ⇒ 判据失效').toBeGreaterThan(20000);

    // ⚠️ style.css 里有**多个** reduced-motion 块（第一个是 [role="button"]:active 的 transform:none），
    // 必须定位到含 * 的那一个 —— 只取 indexOf 的第一个会误判（本护栏第一版就这么失败了）。
    expect(css, 'style.css 里没有 prefers-reduced-motion').toMatch(/prefers-reduced-motion/);
    const all = [...css.matchAll(/@media\s*\(prefers-reduced-motion[^)]*\)\s*\{([\s\S]{0,400}?)\n\}/g)];
    expect(all.length, 'reduced-motion 媒体查询异常少').toBeGreaterThanOrEqual(1);
    const glob = all.find((m) => /\*\s*,/.test(m[1]));
    expect(glob, 'reduced-motion 块必须有一个用 * 通配（逐类列举会漏）').toBeTruthy();
  });

  it('必须同时处理 animation-duration 与 transition-duration 且带 !important', () => {
    const all = [...css.matchAll(/@media\s*\(prefers-reduced-motion[^)]*\)\s*\{([\s\S]{0,400}?)\n\}/g)];
    const glob = all.find((m) => /\*\s*,/.test(m[1]));
    expect(glob, '找不到全局 * reduced-motion 块').toBeTruthy();
    const block = glob[1];
    expect(block, '缺 animation-duration').toMatch(/animation-duration\s*:/);
    expect(block, '缺 transition-duration').toMatch(/transition-duration\s*:/);
    expect(block, '必须带 !important（否则被 scoped 样式覆盖）').toMatch(/animation-duration\s*:[^;]*!important/);
  });

  it('反向断言：动画仍存在（防为过检查把动画删光）', () => {
    // 实测：style.css 里 @keyframes 只有 1 个（view-in），组件内的动画走 scoped style。
    // 所以下界只能取 1；若这个也归零，说明为过检查把动画删光了。
    const n = (css.match(/@keyframes/g) || []).length;
    expect(n, 'style.css 里 @keyframes 为 0（动画被删光了？）').toBeGreaterThanOrEqual(1);
  });
});