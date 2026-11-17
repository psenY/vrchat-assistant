// @vitest-environment node
//
// semantic-color-matrix-aa.test.js —— 语义色 × 表面 的对比度全矩阵（2026-11-17 第 218 轮）
//
// 为什么需要矩阵而不是单点：
//   第 217 轮学到「对比度不是一个颜色的属性，而是『这个颜色 × 它实际所在的背景』的属性」。
//   `--info` 对着 body（#070708）测是 5.47 达标，但用在 Tag 上时底色是 surface-3（#1a1a1d）⇒ 4.27。
//
//   所以必须把每个语义色 × 每一档表面都算一遍。
//
// 门槛按用途区分（WCAG 2.2）：
//   文字 4.5:1；图标/边框等非文本 3:1。
//
// 第 218 轮实测发现并修复 14 组（深色 2 + 浅色 12），修复后 96 组全绿：
//   深色 accent 4.26 / trust-basic 4.27
//   浅色 ok 4.21 / warn 3.56-2.91 / danger 4.17 / star 2.81
//   浅色 trust-visitor 4.15 / known 3.91 / trusted 4.41

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

function relLum(hex) {
  const h = hex.replace('#', '');
  const rgb = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  const f = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}
function contrast(a, b) {
  const l1 = relLum(a);
  const l2 = relLum(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/** 按块边界取变量（固定窗口会跨块，第 217 轮踩过） */
function varsIn(blockStart, blockEnd) {
  const i = css.indexOf(blockStart);
  expect(i, '找不到 ' + blockStart).toBeGreaterThan(-1);
  const j = blockEnd ? css.indexOf(blockEnd, i + 1) : -1;
  const seg = j > i ? css.slice(i, j) : css.slice(i);
  const out = {};
  for (const m of seg.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2];
  return out;
}

const TEXT_COLORS = [
  'text', 'text-dim', 'accent', 'accent-2', 'ok', 'warn', 'info', 'danger',
  'trust-visitor', 'trust-basic', 'trust-known', 'trust-trusted', 'trust-veteran', 'trust-vip', 'trust-troll',
];
const ICON_COLORS = ['star'];   // 只作星标图标（非文本，3:1）
const SURFACES = ['surface', 'surface-2', 'surface-3'];

describe('语义色 × 表面 对比度矩阵', () => {
  for (const [theme, start, end] of [
    ['深色', ':root {', 'html:not(.app-dark) {'],
    ['浅色', 'html:not(.app-dark) {', null],
  ]) {
    it(theme + '：所有语义色在其可能出现的表面上达标', () => {
      const V = varsIn(start, end);
      const bad = [];
      let checked = 0;

      for (const sem of TEXT_COLORS) {
        if (!V[sem]) continue;
        for (const surf of SURFACES) {
          if (!V[surf]) continue;
          checked += 1;
          const c = contrast(V[sem], V[surf]);
          if (c < 4.5) bad.push(sem + ' on ' + surf + ' = ' + c.toFixed(2) + '（需 4.5）');
        }
      }
      for (const sem of ICON_COLORS) {
        if (!V[sem]) continue;
        for (const surf of SURFACES) {
          if (!V[surf]) continue;
          checked += 1;
          const c = contrast(V[sem], V[surf]);
          if (c < 3.0) bad.push(sem + ' on ' + surf + ' = ' + c.toFixed(2) + '（图标需 3.0）');
        }
      }

      // 判别力下限：实测每个主题约 45 组
      expect(checked, theme + ' 检查的组数异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(30);
      expect(bad, theme + ' 不达标: ' + bad.join(' | ')).toEqual([]);
    });
  }

  it('反向断言：style.css 本体正常（防文件被清空导致上面全绿）', () => {
    expect(css.length, 'style.css 异常偏短').toBeGreaterThan(20000);
    expect(css, '缺 :root').toMatch(/:root \{/);
    expect(css, '缺浅色块').toMatch(/html:not\(.app-dark\)/);
  });
});