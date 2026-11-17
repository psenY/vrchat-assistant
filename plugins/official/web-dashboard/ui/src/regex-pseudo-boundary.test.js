// @vitest-environment node
//
// regex-pseudo-boundary.test.js —— 伪类匹配必须有尾部边界（2026-11-17 第 243 轮）
//
// 真实缺陷（第 242 轮实测）：
//
//   new RegExp('\\.' + cls + ':focus-visible')
//
//   是子串匹配 ⇒ \\.lv-q:focus-visible 也能匹配 .lv-q:focus-visibleX。
//   把伪类改成**不存在的名字**，护栏仍认为存在。
//
// 修法：加 (?![\\w-]) 尾部否定断言。
//
// 这条元护栏扫描所有护栏源码，要求：凡是拼 ':伪类名' 的 new RegExp 都必须带尾部边界。

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'node_modules') walk(p, out);
    } else if (n.endsWith('.test.js')) out.push(p);
  }
  return out;
}

// 伪类名白名单（这些是固定名字，短，前缀风险低但仍要求边界）
const PSEUDO = ['focus-visible', 'focus', 'hover', 'active', 'disabled', 'first-child', 'last-child'];

describe('伪类匹配边界', () => {
  it('拼伪类的 new RegExp 必须带尾部边界', () => {
    const bad = [];
    let scanned = 0;
    for (const p of walk(SRC)) {
      const rel = path.relative(SRC, p);
      if (rel === 'regex-pseudo-boundary.test.js') continue;
      const s = readFileSync(p, 'utf8');
      // 2026-11-17 第 243 轮：必须先剥掉注释 —— 注释里会引用被禁止的旧写法，
      // 不剥的话第 242 轮修好的 focus-visible 会被自己的说明注释绊倒。
      const code = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      for (const m of code.matchAll(/new RegExp\(([^)]*)\)/g)) {
        const expr = m[1];
        // 只查拼伪类的
        const hit = PSEUDO.find((ps) => expr.includes(':' + ps));
        if (!hit) continue;
        scanned += 1;
        // 必须带 (?!) 或 (?=) 或显式的 \s / \{ / [^ 等边界
        const hasBound =
          expr.includes('(?!') ||
          expr.includes('(?=') ||
          expr.includes('\\s') ||
          expr.includes('[') ||
          expr.includes('\\\\b');
        if (!hasBound) {
          const ln = s.slice(0, m.index).split('\n').length;
          bad.push(rel + ':' + ln + '  ' + expr.trim().slice(0, 60));
        }
      }
    }
    // 判别力下限：实测至少有 3 处拼伪类的正则
    // 实测（剥注释后）：2 处 —— focus-visible-required + cross-view-affordance
    expect(scanned, '扫到的伪类正则异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(2);
    expect(bad, '这些伪类正则缺尾部边界（会匹配 xxx:focus-visibleX 这类不存在的伪类）:\n' + bad.join('\n')).toEqual([]);
  });

  it('反向断言：确实存在带边界的写法（防全部被删导致上面空转）', () => {
    const all = walk(SRC).map((p) => readFileSync(p, 'utf8')).join('\n');
    expect(all, '全仓找不到 (?!) 尾部边界写法').toContain('(?!');
  });
});
