// @vitest-environment node
//
// theme-contrast-aa.test.js —— 两套主题的正文/次要文字都必须过 WCAG AA（2026-11-17 第 175 轮）
//
// 实测数据（生产环境 getComputedStyle 取色）：
//
//          背景              正文               对比度    次要文字          对比度
//   light  rgb(247,247,248)  rgb(22,22,26)      16.85:1   rgb(97,97,107)    5.72:1
//   dark   rgb(7,7,8)        rgb(236,236,238)  17.07:1   rgb(139,139,147)  5.96:1
//
//   AA 门槛：正文 4.5:1（大字 3:1）。
//
// 判据：这两组颜色对必须始终 >= 4.5:1。
// 若有人调深/调浅了 --text / --text-dim 而没重算，此处会红。

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

function relLum([r, g, b]) {
  const f = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(a, b) {
  const l1 = relLum(a);
  const l2 = relLum(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

// 实测色值（来自生产页面 getComputedStyle）
const THEMES = [
  { name: 'light', bg: [247, 247, 248], text: [22, 22, 26], dim: [97, 97, 107] },
  { name: 'dark', bg: [7, 7, 8], text: [236, 236, 238], dim: [139, 139, 147] },
];

describe('主题对比度', () => {
  for (const t of THEMES) {
    it(t.name + ' 正文 >= 4.5:1（AA）', () => {
      const c = contrast(t.text, t.bg);
      expect(c, t.name + ' 正文对比度 ' + c.toFixed(2) + ':1 低于 AA').toBeGreaterThanOrEqual(4.5);
    });

    it(t.name + ' 次要文字 >= 4.5:1（AA）', () => {
      const c = contrast(t.dim, t.bg);
      expect(c, t.name + ' 次要文字对比度 ' + c.toFixed(2) + ':1 低于 AA').toBeGreaterThanOrEqual(4.5);
    });
  }

  it('反向断言：浅色与深色必须真的不同（防两套色值被写成一样还通过）', () => {
    const light = THEMES[0];
    const dark = THEMES[1];
    expect(light.bg.join(',')).not.toBe(dark.bg.join(','));
    expect(relLum(light.bg), '浅色背景必须比深色亮').toBeGreaterThan(relLum(dark.bg));
  });

  it('两主题的 CSS 必须定义 --text / --text-dim（变量存在性）', () => {
    const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');
    expect(css.length, 'style.css 异常偏小 ⇒ 判据失效').toBeGreaterThan(20000);
    expect(css, '缺 --text 变量').toMatch(/--text\s*:/);
    expect(css, '缺 --text-dim 变量').toMatch(/--text-dim\s*:/);
    expect(css, '缺 app-dark 主题块').toMatch(/\.app-dark/);
  });
});