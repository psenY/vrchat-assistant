// @vitest-environment node
//
// info-visible-on-surface.test.js —— --info 在 surface-3 上必须可读（2026-11-17 第 217 轮）
//
// 真实缺陷（实测复现）：
//
//   `.p-tag.p-tag-info { color: var(--info) }` —— Tag 的文字用 --info。
//   深色 --info: #1778ff，在 Tag 的背景 surface-3 rgb(26,26,29) 上只有 **4.27:1**（差 0.23）。
//   logs 视图 11 个 info Tag 全部不达标。
//
// 修法：深色 --info 改 #3b82f6 ⇒ surface-3 上 4.72:1 ✓，深底 #070708 上 5.47 ✓
//
// 判据：两套主题的 --info 在**各自的 surface-3** 上都要 >= 4.5:1
//   （不只是 body 背景 —— Tag 用的是 surface-3，比 body 亮一档）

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

// ⚠️ 必须按**块边界**截取：:root 块只有 60 行，紧随其后就是 html:not(.app-dark)。
// 固定 2500 字符窗口会跨过两个块 ⇒ 深色块里读到浅色的 surface-3（本护栏第一版就这么错了）。
function varsIn(blockStart, blockEnd) {
  const i = css.indexOf(blockStart);
  expect(i, '找不到 ' + blockStart).toBeGreaterThan(-1);
  const j = blockEnd ? css.indexOf(blockEnd, i + 1) : -1;
  const seg = j > i ? css.slice(i, j) : css.slice(i);
  const out = {};
  for (const m of seg.matchAll(/--(info|surface-3):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2];
  return out;
}

describe('--info 在 surface-3 上可读', () => {
  it('深色主题', () => {
    const v = varsIn(':root {', 'html:not(.app-dark) {');
    expect(v.info, '缺 --info').toBeTruthy();
    expect(v['surface-3'], '缺 --surface-3').toBeTruthy();
    const c = contrast(hex2rgb(v.info), hex2rgb(v['surface-3']));
    expect(c, '深色 --info ' + v.info + ' 在 surface-3 ' + v['surface-3'] + ' 上只有 ' + c.toFixed(2) + ':1').toBeGreaterThanOrEqual(4.5);
  });

  it('浅色主题', () => {
    const v = varsIn('html:not(.app-dark) {');
    expect(v.info, '缺浅色 --info').toBeTruthy();
    expect(v['surface-3'], '缺浅色 --surface-3').toBeTruthy();
    const c = contrast(hex2rgb(v.info), hex2rgb(v['surface-3']));
    expect(c, '浅色 --info ' + v.info + ' 在 surface-3 ' + v['surface-3'] + ' 上只有 ' + c.toFixed(2) + ':1').toBeGreaterThanOrEqual(4.5);
  });

  it('反向断言：style.css 本体正常（防文件被清空导致上面两条空转）', () => {
    expect(css.length, 'style.css 异常偏短').toBeGreaterThan(20000);
    expect(css, '缺 :root').toMatch(/:root \{/);
  });
});