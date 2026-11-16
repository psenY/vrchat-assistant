// @vitest-environment happy-dom
/**
 * focus-visible-guard.test.js —— 键盘焦点可见性覆盖完整度（2026-11-17）
 *
 * 真实踩到的坑：全局焦点规则用的是 `[tabindex]:not([tabindex="-1"]):focus-visible`，
 * 只命中**带 tabindex 属性**的元素。而导航 .nav-item、底部 tabbar .mtab、工具栏按钮
 * 都是原生 `<button>`（没有 tabindex 属性）⇒ 走浏览器默认 outline。
 * 实测深色主题下默认 outline 是 `rgb(16,16,16)`，在 #0e0e10 背景上等于看不见。
 *
 * 判据：CSS 必须为原生 button / a[href] / [role=button] 显式提供 :focus-visible 样式，
 * 且前景色不能是「浏览器默认」（auto / 无 outline）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(vue|css)$/.test(name)) out.push(p);
  }
  return out;
}
const allCss = walk(SRC).map((f) => readFileSync(f, 'utf8')).join('\n');

describe('键盘焦点可见性', () => {
  it('全局样式必须覆盖原生 button / a / role=button 的 :focus-visible', () => {
    // 反向断言（2026-11-17）：若所有 CSS 文件都读不到，下面三项都会「缺失」并报红；
    // 但若读取路径错了拿到空字符串，`missing` 会是全部三项 → 也算红。真正的退化场景是
    // 读到的内容恰好含这三个正则、但整体是陈旧快照 —— 用长度下限兜住。
    expect(allCss.length, 'CSS 内容异常偏少 ⇒ 读取可能失效').toBeGreaterThan(1000);
    // 三种原生可聚焦元素都要有显式规则（[tabindex] 那条覆盖不到它们）
    const needs = [
      { name: 'button', re: /button[^{]*:focus-visible/ },
      { name: 'a[href]', re: /a\[href\][^{]*:focus-visible/ },
      { name: '[role="button"]', re: /\[role="button"\][^{]*:focus-visible/ },
    ];
    const missing = needs.filter((n) => !n.re.test(allCss)).map((n) => n.name);
    expect(missing, '这些原生可聚焦元素缺焦点样式，深色主题下焦点不可见').toEqual([]);
  });

  it('焦点样式必须给出可见 outline（不能是 none 或依赖浏览器默认）', () => {
    // 取那条原生 button 规则的内容
    const m = allCss.match(/button[^{]*:focus-visible\s*\{([^}]*)\}/);
    expect(m, '找不到原生 button 的 focus-visible 规则体').toBeTruthy();
    const body = m[1];
    expect(body, '必须有 outline 声明').toMatch(/outline\s*:/);
    expect(body, '不得把 outline 设为 none').not.toMatch(/outline\s*:\s*none/);
    expect(body, '不得依赖 auto（深色下几乎不可见）').not.toMatch(/outline\s*:\s*auto/);
    expect(body, '应使用主题令牌而非硬编码色').toMatch(/var\(--/);
  });
});
