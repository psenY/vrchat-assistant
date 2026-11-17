// @vitest-environment node
//
// badge-contrast-aa.test.js —— 「最近」角标必须过 AA（2026-11-17 第 210 轮）
//
// 真实缺陷（实测复现）：
//
//   .ws-latest 用 color-mix(in srgb, var(--accent) 85%, transparent) 做背景
//   ⇒ 半透明紫底叠在浅背景上，白字实际对比度 **4.44:1**。
//
//   AA 门槛 4.5:1。10px 小字不属于「大字」（WCAG 大字 = 18pt/24px 或 14pt/19px 粗体）
//   ⇒ **差 0.06 不达标**。
//
// 修法：改用不透明的 var(--accent) ⇒ 白字 on accent = 5.70:1 ✓
//
// 判据：
//   1. .ws-latest 的背景不得含 transparent 或 color-mix 半透明
//   2. 反向断言：.ws-latest 规则仍在

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/WorldsView.vue'), 'utf8');

describe('最近角标对比度', () => {
  it('背景不得半透明（会与浅背景混合，降低对比度）', () => {
    const m = src.match(/\.ws-latest \{[^}]*\}/);
    expect(m, '找不到 .ws-latest 规则').toBeTruthy();
    expect(m[0], '.ws-latest 用半透明背景 ⇒ 白字对比度 4.44:1 < AA 4.5').not.toMatch(/transparent|color-mix/);
  });

  it('反向断言：规则与白字仍在（防整段被删导致判据空转）', () => {
    const m = src.match(/\.ws-latest \{[^}]*\}/);
    expect(m, '.ws-latest 规则被删了').toBeTruthy();
    expect(m[0].length, '.ws-latest 规则异常短').toBeGreaterThan(80);
    expect(m[0], '文字色不是 on-accent ⇒ 深色主题下可能反转').toMatch(/var\(--on-accent\)/);
  });
});