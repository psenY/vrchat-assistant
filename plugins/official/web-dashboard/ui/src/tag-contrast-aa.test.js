// @vitest-environment node
//
// tag-contrast-aa.test.js —— PrimeVue Tag 不得「同色系浅字 on 同色底」（2026-11-17 第 216 轮）
//
// 真实缺陷（实测复现，深色主题 events 视图）：
//
//   PrimeVue Tag 的 severity=warn 配色是「浅橙字 on 橙底」：
//     前景 rgb(253,186,116)  背景 rgb(249,115,22)  ⇒  1.66:1
//
//   **同色系**，肉眼几乎看不出文字。events 视图 29 个 Tag 全部如此。
//
// 修法：统一改为「中性底 + 语义色文字 + 语义色边框」：
//   .p-tag        background: var(--surface-3)  color: var(--text)
//   .p-tag-warn   color: var(--warn)  border-color: var(--warn)
//
// 实测修复后：rgb(255,123,66) on rgb(26,26,29) = 6.75:1 ✓
//
// 判据：
//   1. style.css 必须覆盖 .p-tag 的背景与文字色
//   2. 反向断言：severity 各自的边框色覆盖仍在（保留色相语义）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

describe('Tag 对比度', () => {
  it('反向断言：style.css 本体正常（防文件被清空导致上面两条空转）', () => {
    expect(css.length, 'style.css 异常偏短 ⇒ 判据失效').toBeGreaterThan(20000);
    expect(css, '缺 :root 定义 ⇒ 不是有效的样式表').toMatch(/:root \{/);
  });

  it('.p-tag 必须用中性底 + 主文字色（不得沿用 PrimeVue 的同色系配色）', () => {
    expect(css, '.p-tag 缺背景覆盖 ⇒ 沿用 1.66:1 的同色系配色').toMatch(/\.p-tag\s*\{[^}]*background:\s*var\(--surface-3\)/);
    expect(css, '.p-tag 缺文字色覆盖').toMatch(/\.p-tag\s*\{[^}]*color:\s*var\(--text\)/);
  });

  it('反向断言：severity 的语义色边框必须保留（色相语义不丢）', () => {
    // 用字符串包含而非正则 —— 双层转义容易出错（本护栏第一版就栽在这）
    for (const sev of ['warn', 'danger', 'success', 'info']) {
      const marker = '.p-tag.p-tag-' + sev;
      expect(css.includes(marker), '.p-tag-' + sev + ' 的语义色覆盖被删了').toBe(true);
      // 该行必须同时含 border-color
      const line = css.split('\n').find((l) => l.startsWith(marker)) || '';
      expect(line, '.p-tag-' + sev + ' 缺 border-color').toContain('border-color');
    }
  });
});