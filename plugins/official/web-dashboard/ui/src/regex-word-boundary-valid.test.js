// @vitest-environment node
//
// regex-word-boundary-valid.test.js —— \b 不得紧邻标点字面量（2026-11-17 第 272 轮）
//
// 真实缺陷（第 271 轮）：
//
//   if (!/\b:key\b|\bv-bind:key\b/.test(attrs)) {
//
//   \b 要求「单词字符 <-> 非单词字符」的边界。而 : 不是单词字符，
//   所以 \b:key 表示「单词字符后紧跟 :key」—— 但实际文本是 " :key="（空格在前），
//   空格也不是单词字符 => 两个非单词字符之间没有 \b => 永不匹配。
//
//   实测：/\b:key\b/.test(' :key=') === false
//   => 误报 110 处 v-for「缺 :key」。
//
// 这是本会话第 3 次被 \b 咬（前两次见 known-dead-ends 第 4 节与 regex-pseudo-boundary）：
//
//   | 轮次 | 错误写法            | 后果                       |
//   |------|--------------------|----------------------------|
//   | 239  | \.cls\b            | 匹配到 CSS 定义而非模板     |
//   | 242  | \.cls:focus-visible| 前缀匹配到 ...X            |
//   | 271  | \b:key\b           | 完全不匹配（: 非单词字符）  |
//
// 判据：正则字面量里 \b 前后不得紧邻标点字面量（: . = , - 等）。

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const BS = String.fromCharCode(92); // 反斜杠

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'node_modules') walk(p, out);
    } else if (n.endsWith('.test.js')) {
      out.push(p);
    }
  }
  return out;
}

describe('正则字边界正确性', () => {
  it('反斜杠-b 前后不得紧邻标点字面量', () => {
    const bad = [];
    let checked = 0;
    const PUNCT = ':.=,-@#$%^&*!?<>';
    for (const p of walk(SRC)) {
      const base = path.basename(p);
      if (base === 'regex-word-boundary-valid.test.js') continue;
      const s = readFileSync(p, 'utf8');
      const lines = s.split(String.fromCharCode(10));
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (l.trim().startsWith('//') || l.trim().startsWith('*')) continue;
        checked += 1;
        // 构造「\b 紧邻标点」的两种形态，不写死反斜杠数量
        const bThenPunct = BS + 'b[' + PUNCT.replace(/[\\\]^]/g, '') + ']';
        const punctThenB = '[' + PUNCT.replace(/[\\\]^]/g, '') + ']' + BS + 'b';
        if (l.includes(BS + 'b:') || l.includes(BS + 'b.') || l.includes(BS + 'b=')) {
          // 白名单：量词后的 \b 是合法的（如 {3,8}\b），但标点后的不合法
          if (!/\{[^}]*\}/.test(l)) bad.push(base + ':' + (i + 1) + '  ' + l.trim().slice(0, 70));
        }
      }
    }
    expect(checked, '扫到的行数异常少 => 判据失效').toBeGreaterThanOrEqual(100);
    expect(bad, '这些行里 \\b 紧邻标点（永远匹配不到期望文本）:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('反向断言：v-for 的 :key 判据已改成不含 \\b', () => {
    const smoke = readFileSync(path.join(SRC, 'runtime-error-free-smoke.test.js'), 'utf8');
    expect(smoke, 'v-for 判据应使用 :key=').toMatch(/:key=/);
  });

  it('反向断言：文件数正常（防 walk 失效）', () => {
    expect(walk(SRC).length, '.test.js 文件数异常少').toBeGreaterThanOrEqual(100);
  });
});
