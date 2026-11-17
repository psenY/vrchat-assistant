// @vitest-environment happy-dom
/**
 * no-emoji-in-ui.test.js —— 界面不得出现 emoji（2026-11-17）
 *
 * 用户原话（记在 USER.md）：「不喜欢 emoji，界面与日志都要简洁正式」。
 *
 * 第 87 轮实测：
 *   源码里 61 处 emoji 全部在**代码注释**里（审查标记 ⚠️/💡/🔴/🔒），不渲染，无需处理。
 *   模板（会渲染给用户看）里只有 **1 处**：WorldDialog 的热度用 🔥。
 *   已换成 PrimeIcons 的 `pi-bolt`（矢量图标，与其他图标一致）。
 *
 * 判据只扫 `<template>` 部分（注释里的是给人读的审查标记，不是界面元素）。
 * 白名单是界面明确需要的排版符号（星标/箭头/破折号等），不是 emoji。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

// emoji 区段（不含排版符号）
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
// 界面需要的排版符号（星标、箭头、破折号、引号、数学符）
const ALLOW = new Set([...'★☆⭐✓✗→←↑↓·—–…「」『』【】×÷±≤≥≠∞']);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.vue') && !name.endsWith('.test.js')) out.push(p);
  }
  return out;
}

describe('界面无 emoji', () => {
  it('template 里不得有 emoji（注释里的审查标记不算）', () => {
    const bad = [];
    let scanned = 0;
    for (const p of walk(SRC)) {
      const src = readFileSync(p, 'utf8');
      const m = src.match(/<template>([\s\S]*)<\/template>/);
      if (!m) continue;
      // 去掉 HTML 注释（那里面的 emoji 不渲染）
      const tpl = m[1].replace(/<!--[\s\S]*?-->/g, '');
      scanned++;
      for (const line of tpl.split('\n')) {
        const hits = [...line].filter((c) => EMOJI.test(c) && !ALLOW.has(c));
        if (hits.length) bad.push(path.relative(SRC, p) + ': ' + hits.join('') + ' | ' + line.trim().slice(0, 50));
      }
    }
    expect(scanned, '扫到的模板文件异常偏少 ⇒ 判据失效').toBeGreaterThanOrEqual(20);
    expect(bad, '这些界面上会出现 emoji（用户明确不要）:\n' + bad.join('\n')).toEqual([]);
  });
});