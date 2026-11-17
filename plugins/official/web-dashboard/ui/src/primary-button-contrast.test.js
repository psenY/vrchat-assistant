// @vitest-environment node
//
// primary-button-contrast.test.js —— PrimeVue primary 按钮白字必须过 AA（2026-11-17 第 214 轮）
//
// 真实缺陷（实测复现）：
//
//   PrimeVue preset 的 primary.500 = #8b5cf6 ⇒ 按钮背景 rgb(139,92,246)。
//   白字 on 该背景 = **4.23:1**（差 AA 0.27）。
//     「添加追踪」「立即刷新」等所有 primary 按钮都受影响。
//
// 修法：primary.500 改为 #7c3aed ⇒ 白字 5.70:1 ✓
//   （与项目浅色 --accent 同值，令牌统一）
//
// 判据：
//   1. primary.500 与白字的对比度 >= 4.5:1
//   2. 反向断言：preset 仍存在（防整段被删导致判据空转）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const main = readFileSync(path.join(SRC, 'main.js'), 'utf8');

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

describe('primary 按钮对比度', () => {
  it('primary.500 与白字必须 >= 4.5:1', () => {
    const m = main.match(/500:\s*'(#[0-9a-fA-F]{6})'/);
    expect(m, '找不到 primary.500 定义').toBeTruthy();
    const c = contrast([255, 255, 255], hex2rgb(m[1]));
    expect(c, 'primary.500 ' + m[1] + ' 白字只有 ' + c.toFixed(2) + ':1（差 AA）').toBeGreaterThanOrEqual(4.5);
  });

  it('反向断言：整个 primary 色阶仍在（防整段被删）', () => {
    const n = (main.match(/\d{2,3}:\s*'#[0-9a-fA-F]{6}'/g) || []).length;
    expect(n, 'preset 色阶定义异常少').toBeGreaterThanOrEqual(8);
  });
});