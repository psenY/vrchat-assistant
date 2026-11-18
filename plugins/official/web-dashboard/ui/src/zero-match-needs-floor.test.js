// @vitest-environment node
//
// zero-match-needs-floor.test.js —— 「不在集合内就报错」必须配判别力下限（2026-11-17 第 268 轮）
//
// 真实缺陷（本轮实测）：
//
//   loading-consistency.test.js 的尺寸收敛断言：
//     const extra = [...sizes].filter((x) => !allowed.includes(x));
//     （断言：filter 后的差集 toEqual([])）
//
//   若正则零匹配（源码改写 / 元素被删 / 正则被属性值里的箭头函数截断）：
//     sizes 为空 ⇒ extra 为空 ⇒ **断言通过**（假绿）
//
//   实测证据：全仓 30 处 ProgressSpinner 全部移除后，该断言仍然绿；
//   修复前只有「描边宽度」那条（差集等于 [4] 的强断言）能咬住。
//
// 判据范围：**同一 describe 块内**必须有 toBeGreaterThan / toBeGreaterThanOrEqual。
//   取 describe 级而非 it 级，是因为项目里已有「同一 describe 的上一块做解析下限」的写法
//   （如 dto-frontend-contract：上一块断言字段数 ≥8，下一块才用 Set 做差集）。
//   按 it 级会误报这种合法写法。
//
// ⚠️ 变异纪律：验证这类下限时必须**全仓**移除目标元素。
//   本轮我先只改了 3 个文件就得出「没咬住」的错误结论，
//   实际全仓有 24 个文件 30 处（见 docs/known-dead-ends.md 第 4 节「错误的变异目标」）。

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
    } else if (n.endsWith('.test.js')) {
      out.push(p);
    }
  }
  return out;
}

/** 提取 it(...) 块：[起始位置, 标题, 块文本] */
function itBlocks(s) {
  const out = [];
  for (const m of s.matchAll(/\n\s*(?:it|test)\(\s*['"`]/g)) {
    const i = m.index;
    const parenIdx = i + m[0].indexOf('(');
    let depth = 0;
    let k = parenIdx;
    while (k < s.length) {
      if (s[k] === '(') depth += 1;
      else if (s[k] === ')') {
        depth -= 1;
        if (depth === 0) break;
      }
      k += 1;
    }
    const body = s.slice(parenIdx, k + 1);
    const tm = body.match(/^\(\s*['"`]([^'"`]{0,80})/);
    out.push([i, tm ? tm[1] : '?', body]);
  }
  return out;
}

describe('零匹配假绿', () => {
  it('Set 差集断言所在的 describe 块必须有下限', () => {
    const bad = [];
    let checked = 0;
    for (const p of walk(SRC)) {
      if (path.basename(p) === 'zero-match-needs-floor.test.js') continue;
      const s = readFileSync(p, 'utf8');
      const dstart = [...s.matchAll(/\ndescribe\(/g)].map((m) => m.index);
      for (const [pos, title, body] of itBlocks(s)) {
        // 目标形态：new Set(...) + filter + toEqual([])
        if (!body.includes('new Set(')) continue;
        if (!/\.filter\([\s\S]{0,300}?\)[\s\S]{0,150}?toEqual\(\[\]\)/.test(body)) continue;
        checked += 1;
        // 所属 describe 区间
        const before = dstart.filter((x) => x < pos);
        const start = before.length ? before[before.length - 1] : 0;
        const after = dstart.filter((x) => x > pos);
        const end = after.length ? after[0] : s.length;
        if (!/toBeGreaterThan(OrEqual)?\(/.test(s.slice(start, end))) {
          bad.push(path.basename(p) + '  ' + title.slice(0, 50));
        }
      }
    }
    expect(checked, '扫到的 Set 差集断言异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(8);
    expect(bad, '这些断言所在的 describe 块缺下限（零匹配时会假绿）:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('本轮修的两处下限必须在位', () => {
    const lc = readFileSync(path.join(SRC, 'loading-consistency.test.js'), 'utf8');
    expect(lc, 'loading-consistency 的 sizes.size 下限被回退').toMatch(/sizes\.size[\s\S]{0,80}?toBeGreaterThan\(0\)/);
    const sa = readFileSync(path.join(SRC, 'scroll-affordance.test.js'), 'utf8');
    expect(sa, 'scroll-affordance 的 inCss.size 下限被回退').toMatch(/inCss\.size[\s\S]{0,80}?toBeGreaterThan\(0\)/);
  });
});
