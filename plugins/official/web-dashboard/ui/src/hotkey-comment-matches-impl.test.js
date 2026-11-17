// @vitest-environment node
//
// hotkey-comment-matches-impl.test.js —— 快捷键注释不得夸大实现（2026-11-17 第 188 轮）
//
// 真实缺陷（注释与实现不符）：
//
//   // Alt/Ctrl + 数字 切换视图（输入框中不响应）
//   if (e.altKey && /^[1-9]$/.test(e.key) && !isTyping(e.target)) {
//
//   注释说 Alt/Ctrl 都行，实现只判 e.altKey。
//
// 实测确认（浏览器）：
//   Alt+2   → #view=friends    ✓ 切换
//   Ctrl+5  → 不切换            ✓（浏览器会拿去切标签页，本来也不该抢）
//
// => Ctrl+数字不生效是**正确行为**，错的是注释。
//
// 判据：
//   1. 注释里写「Alt/Ctrl」时，同一段代码必须同时判 altKey 与 ctrlKey/metaKey
//   2. 反向断言：快捷键处理器仍在（不能靠删功能绕过）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'store.js'), 'utf8');

describe('快捷键注释与实现一致', () => {
  it('注释写 Alt/Ctrl 时实现必须两个都判', () => {
    expect(src.length, 'store.js 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(10000);

    // 找所有含「Alt/Ctrl」的注释行
    const lines = src.split('\n');
    const bad = [];
    for (let i = 0; i < lines.length; i++) {
      if (!/Alt\/Ctrl/.test(lines[i])) continue;
      // 看下面 5 行内的代码是否同时判 ctrl/meta
      const near = lines.slice(i + 1, i + 6).join('\n');
      if (!/(ctrlKey|metaKey)/.test(near)) {
        bad.push('store.js:' + (i + 1) + '  注释写 Alt/Ctrl 但实现没判 ctrl/meta');
      }
    }
    expect(bad, bad.join(' / ')).toEqual([]);
  });

  it('反向断言：快捷键处理器仍在（不能靠删功能绕过）', () => {
    expect(src, 'Alt+数字 的实现被删了').toMatch(/e\.altKey\s*&&\s*\/\^\[1-9\]\$\//);
    expect(src, 'Ctrl+K 的实现被删了').toMatch(/ctrlKey.*metaKey.*'k'/s);
  });
});