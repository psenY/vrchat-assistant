// @vitest-environment node
//
// trust-colors-aa.test.js —— 信任等级色必须两套主题都过 AA（2026-11-17 第 211 轮）
//
// 真实缺陷（实测复现）：
//
//   原 TRUST_COLORS 硬编码 hex，在白底上：
//     visitor #CCCCCC  1.61:1  ✗
//     basic   #1778FF  4.06:1  △
//     known   #2BCF5C  2.06:1  ✗
//     trusted #FF7B42  2.57:1  ✗
//     veteran #B18FFF  2.55:1  ✗
//     vip     #FF2626  3.78:1  △
//     troll   #782F2F  9.35:1  ✓
//   ⇒ 5/7 远低于 AA 4.5:1（浅色主题下信任等级名字几乎看不清）
//
//   深底上只有 troll 不行（2.15:1）。
//
//   同一组色值无法同时满足两套主题：
//     浅底需 L <= 0.1833（白底 4.5:1）
//     深底需 L >= 0.185（#070708 上 4.5:1）
//     两个区间几乎不重叠。
//
// 修法：改为 CSS 变量，两套主题各一组。

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');
const utils = readFileSync(path.join(SRC, 'utils.js'), 'utf8');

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

/** 从 style.css 里取某个主题块中的 --trust-xxx 值 */
function trustVars(blockStart) {
  const i = css.indexOf(blockStart);
  expect(i, '找不到主题块 ' + blockStart).toBeGreaterThan(-1);
  const seg = css.slice(i, i + 2000);
  const out = {};
  for (const m of seg.matchAll(/--trust-(\w+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2];
  return out;
}

describe('信任等级色对比度', () => {
  it('utils.js 必须返回 CSS 变量而非硬编码', () => {
    expect(utils, 'TRUST_COLORS 仍是硬编码 hex').toMatch(/visitor:\s*'var\(--trust-visitor\)'/);
    expect(utils, '缺 troll 变量').toMatch(/troll:\s*'var\(--trust-troll\)'/);
  });

  it('深色主题（:root）7 个颜色全部 >= 4.5:1', () => {
    const vars = trustVars(':root {');
    expect(Object.keys(vars).length, '深色块缺少 trust 变量').toBe(7);
    const bad = [];
    for (const [k, v] of Object.entries(vars)) {
      const c = contrast(hex2rgb(v), [7, 7, 8]);
      if (c < 4.5) bad.push(k + ' ' + v + ' ' + c.toFixed(2) + ':1');
    }
    expect(bad, '深色下不达标: ' + bad.join(', ')).toEqual([]);
  });

  it('浅色主题（html:not(.app-dark)）7 个颜色全部 >= 4.5:1', () => {
    const vars = trustVars('html:not(.app-dark) {');
    expect(Object.keys(vars).length, '浅色块缺少 trust 变量').toBe(7);
    const bad = [];
    for (const [k, v] of Object.entries(vars)) {
      const c = contrast(hex2rgb(v), [255, 255, 255]);
      if (c < 4.5) bad.push(k + ' ' + v + ' ' + c.toFixed(2) + ':1');
    }
    expect(bad, '浅色下不达标: ' + bad.join(', ')).toEqual([]);
  });

  it('反向断言：两套主题的值必须不同（否则等于没做主题适配）', () => {
    const dark = trustVars(':root {');
    const light = trustVars('html:not(.app-dark) {');
    const same = Object.keys(dark).filter((k) => dark[k].toLowerCase() === (light[k] || '').toLowerCase());
    expect(same, '这些颜色两套主题相同（浅色下很可能不达标）: ' + same.join(', ')).toEqual([]);
  });
});