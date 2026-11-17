// @vitest-environment node
//
// inputtext-border-matches-token.test.js —— 输入框边框必须用项目令牌（2026-11-17 第 249 轮）
//
// 真实缺陷（浏览器实测）：
//
//   PrimeVue 的 `--p-inputtext-border-color: #cbd5e1`（冷灰蓝，Tailwind slate-300）
//   而项目令牌 `--border: #dcdce1`（中性灰）。
//   ⇒ 输入框边框是全站唯一带蓝调的边框，与「黑白分明、无蓝调」的设计声明矛盾。
//
// 实测 computed border-color = rgb(203,213,225) ≠ rgb(220,220,225)。
//
// 修法：在 html:root 里覆盖成项目令牌值（浅色 #dcdce1 / 深色 #202024）。

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

describe('输入框边框令牌化', () => {
  it('必须在 html:root 里覆盖 --p-inputtext-border-color', () => {
    const m = css.match(/html:root\s*\{([^}]*)\}/);
    expect(m, '找不到 html:root 覆盖块').toBeTruthy();
    const blocks = [...css.matchAll(/html:root\s*\{([^}]*)\}/g)].map((x) => x[1]).join(' ');
    expect(blocks, '缺 --p-inputtext-border-color 覆盖').toMatch(/--p-inputtext-border-color:\s*#[0-9a-fA-F]{6}/);
  });

  it('覆盖值必须等于项目的 --border（浅色）', () => {
    // ⚠️ 项目有两套 --border：:root（深色）#202024、html:not(.app-dark)（浅色）#dcdce1。
    //    第一版只取 :root（深色）去比浅色覆盖值 ⇒ 误报。必须分别取。
    const lightM = css.match(/html:not\(\.app-dark\)\s*\{([\s\S]*?)\n\}/);
    expect(lightM, '找不到浅色主题块').toBeTruthy();
    const borderM = lightM[1].match(/--border:\s*(#[0-9a-fA-F]{6})/);
    expect(borderM, '浅色块里找不到 --border').toBeTruthy();
    const token = borderM[1].toLowerCase();

    // 取 html:root 里的覆盖值（可能有多块，取第一个含该变量的）
    const overrides = [...css.matchAll(/html:root\s*\{([^}]*)\}/g)]
      .map((x) => x[1])
      .map((b) => b.match(/--p-inputtext-border-color:\s*(#[0-9a-fA-F]{6})/))
      .filter(Boolean)
      .map((x) => x[1].toLowerCase());

    expect(overrides.length, '没有 --p-inputtext-border-color 的 html:root 覆盖').toBeGreaterThanOrEqual(1);
    expect(overrides[0], '浅色覆盖值 ' + overrides[0] + ' 应等于 --border ' + token).toBe(token);
  });

  it('反向断言：style.css 本体正常（防文件被清空）', () => {
    expect(css.length, 'style.css 异常短').toBeGreaterThan(20000);
    expect(css, '缺 --border 令牌').toContain('--border:');
  });
});