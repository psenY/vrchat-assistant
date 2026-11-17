// @vitest-environment happy-dom
/**
 * no-emoji-in-ui.test.js —— 界面不得出现 emoji（2026-11-17 第 87 轮，第 121 轮扩充判据）
 *
 * 用户原话（记在 USER.md）：「不喜欢 emoji，界面与日志都要简洁正式」。
 *
 * 第 87 轮实测：源码里 61 处 emoji 全部在代码注释里（审查标记），不渲染；
 * 模板里只有 1 处（WorldDialog 热度用 🔥），已换成 PrimeIcons 的 pi-bolt。
 *
 * 第 121 轮发现判据盲区：原护栏**只扫 `<template>`**，但 `toast('已标记喜欢 👍')`
 * 写在 `<script>` 里 —— toast 文案同样会弹给用户看。实测漏掉 2 处：
 *   WorldDialog.vue:221   toast(rating === 1 ? '已标记喜欢 👍' : ...)
 *   RecommendView.vue:62  toast(rating === 1 ? '已标记为喜欢 👍（影响后续推荐）' : ...)
 * 已删掉，并补上第二条判据扫 toast / confirm 的内容。
 *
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
    expect(bad, '这些界面上会出现 emoji（用户明确不要）: ' + bad.join(' / ')).toEqual([]);
  });

  // 2026-11-17 第 121 轮：补上第 87 轮的判据盲区。
  it('script 里用户可见的文案不得有 emoji（toast / confirm）', () => {
    const bad = [];
    let scanned = 0;
    for (const p of walk(SRC)) {
      const src = readFileSync(p, 'utf8');
      const sm = src.match(/<script[^>]*>([\s\S]*)<\/script>/);
      if (!sm) continue;
      scanned++;
      const code = sm[1];
      const re = /(toast\(|confirm\(\{)/g;
      let mm;
      while ((mm = re.exec(code))) {
        // 从调用起点取 400 字符（覆盖多行三元表达式）
        const seg = code.slice(mm.index, mm.index + 400);
        const line = code.slice(0, mm.index).split('\n').length;
        const hits = [...seg].filter((c) => EMOJI.test(c) && !ALLOW.has(c));
        if (hits.length) bad.push(path.relative(SRC, p) + ':' + line + ' ' + hits.join(''));
      }
    }
    expect(scanned, '扫到的 script 异常偏少 ⇒ 判据失效').toBeGreaterThanOrEqual(20);
    expect(bad, '这些 toast/confirm 文案里有 emoji（会弹给用户看）: ' + bad.join(' / ')).toEqual([]);
  });
});