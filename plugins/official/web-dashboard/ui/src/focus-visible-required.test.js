// @vitest-environment node
//
// focus-visible-required.test.js —— 自定义输入/按钮类必须有 :focus-visible（2026-11-17 第 176 轮）
//
// 真实缺陷（实测复现）：
//
//   RightBar 的「自定义状态描述」输入框（.mp-input）只有：
//     .mp-input:focus { border-color: var(--accent); }
//   没有 outline、没有 box-shadow ⇒ 键盘 Tab 到它时只有边框变色（深色模式下几乎看不出）。
//
//   全站 95 个可聚焦元素逐个 focus 检查：
//     修复前 1 个无焦点样式（就是它）
//     修复后 0 个
//
// 判据：
//   1. 所有 :focus 规则涉及的自定义类，都要有对应的 :focus-visible（带 outline 或 box-shadow）
//   2. 反向断言：全站至少存在 N 条 :focus-visible（防全部被删）

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (n.endsWith('.vue') || n.endsWith('.css')) out.push(p);
  }
  return out;
}

describe('焦点可见性', () => {
  it('每个 :focus 规则的自定义类都要有 :focus-visible', () => {
    const missing = [];
    let totalFocus = 0;
    for (const p of walk(SRC)) {
      if (p.endsWith('.test.js')) continue;
      const s = readFileSync(p, 'utf8');
      // 找形如 `.cls:focus {` 且不是 :focus-visible 的规则
      for (const m of s.matchAll(/^\s*\.([\w-]+):focus(?!-visible)\s*\{/gm)) {
        totalFocus += 1;
        const cls = m[1];
        // 同一文件里必须有该类的 :focus-visible
        // 2026-11-17 第 242 轮：原判据 `new RegExp('\\.' + cls + ':focus-visible')` 是**子串匹配**，
        // `.lv-q:focus-visible` 也能匹配 `.lv-q:focus-visibleX` ⇒ 把伪类改成不存在的名字仍通过（变异实测）。
        // 加尾部边界：后面不能再跟字母/横线（允许空白、逗号、花括号、冒号）。
        if (!new RegExp('\\.' + cls + ':focus-visible(?![\\w-])').test(s)) {
          const line = s.slice(0, m.index).split('\n').length;
          missing.push(path.relative(SRC, p) + ':' + line + '  .' + cls);
        }
      }
    }
    // 判别力下限：实测全站有若干自定义 :focus 规则
    expect(totalFocus, '扫到的 :focus 规则异常偏少 ⇒ 判据失效').toBeGreaterThanOrEqual(3);
    expect(missing, '这些类只有 :focus 没有 :focus-visible（键盘用户看不到焦点）: ' + missing.join(' / ')).toEqual([]);
  });

  it('反向断言：全站至少 20 条 :focus-visible（防被批量删除）', () => {
    let n = 0;
    for (const p of walk(SRC)) {
      if (p.endsWith('.test.js')) continue;
      const s = readFileSync(p, 'utf8');
      n += (s.match(/:focus-visible/g) || []).length;
    }
    expect(n, '全站 :focus-visible 规则异常偏少（实测 52+）').toBeGreaterThanOrEqual(20);
  });
});