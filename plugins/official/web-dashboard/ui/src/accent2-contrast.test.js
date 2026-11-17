// @vitest-environment node
//
// accent2-contrast.test.js —— --accent-2 当文字色时必须过 AA（2026-11-17 第 212 轮）
//
// 真实缺陷（实测复现）：
//
//   `.world-link { color: var(--accent-2) }` —— 用 accent-2 当**文字色**。
//   浅色主题 --accent-2: #0891b2 ⇒ 白底 3.68:1、浅青底 3.07:1  ✗（需 4.5）
//   深色主题 --accent-2: #22d3ee ⇒ 深底 11.14:1 ✓
//
// 修法：浅色改 #0e7490（白底 5.36:1）。深色不变（#22d3ee 本来就好）。
//
// 判据：两套主题的 --accent-2 各自在自己底色上 >= 4.5:1。

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

function relLum([r, g, b]) {
  const f = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a, b) {
  const l1 = relLum(a);
  const l2 = relLum(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}
function hex2rgb(h) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}

function accent2In(blockStart) {
  const i = css.indexOf(blockStart);
  expect(i, '找不到 ' + blockStart).toBeGreaterThan(-1);
  const seg = css.slice(i, i + 2000);
  const m = seg.match(/--accent-2:\s*(#[0-9a-fA-F]{6})/);
  expect(m, blockStart + ' 里没有 --accent-2').toBeTruthy();
  return m[1];
}

describe('--accent-2 文字色对比度', () => {
  it('深色主题在深底上 >= 4.5:1', () => {
    const v = accent2In(':root {');
    const c = contrast(hex2rgb(v), [7, 7, 8]);
    expect(c, '深色 accent-2 ' + v + ' 只有 ' + c.toFixed(2) + ':1').toBeGreaterThanOrEqual(4.5);
  });

  it('浅色主题在白底上 >= 4.5:1', () => {
    const v = accent2In('html:not(.app-dark) {');
    const c = contrast(hex2rgb(v), [255, 255, 255]);
    expect(c, '浅色 accent-2 ' + v + ' 只有 ' + c.toFixed(2) + ':1（.world-link 用它当文字色）').toBeGreaterThanOrEqual(4.5);
  });

  it('反向断言：两套主题的 accent-2 必须不同', () => {
    const d = accent2In(':root {');
    const l = accent2In('html:not(.app-dark) {');
    expect(d.toLowerCase(), '两套主题用同一个 accent-2 ⇒ 必有一套不达标').not.toBe(l.toLowerCase());
  });
});