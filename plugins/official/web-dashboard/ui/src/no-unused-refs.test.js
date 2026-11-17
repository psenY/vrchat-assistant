// @vitest-environment node
//
// no-unused-refs.test.js —— 组件里不得有声明后从未引用的 ref（2026-11-17 第 160 轮）
//
// 起因：`NotificationsView.vue` 有 `const tab = ref('current')` —— 死变量。
// 注释写着「current | history」，但全文件从未引用；
// 通知页现在是「当前 + 历史」两段同时渲染，不需要 tab 切换。
// 留着会让人以为存在切换功能（而点了没反应）。
//
// 判据：
//   1. 每个 `const X = ref(...)` 的 X 在文件里至少出现 2 次（声明 + 使用）
//   2. 判别力下限：扫到的 ref 总数必须 >= 40（实测远超）

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if ((n.endsWith('.vue') || n.endsWith('.js')) && !n.endsWith('.test.js')) out.push(p);
  }
  return out;
}

describe('无死 ref', () => {
  it('每个 ref 声明都必须被使用', () => {
    const bad = [];
    let total = 0;
    for (const p of walk(SRC)) {
      const s = readFileSync(p, 'utf8');
      for (const m of s.matchAll(/const (\w+) = ref\(/g)) {
        total += 1;
        const name = m[1];
        // 去掉声明那一处，看还有没有引用
        const rest = s.slice(0, m.index) + s.slice(m.index + m[0].length);
        if (!new RegExp('\\b' + name + '\\b').test(rest)) {
          const line = s.slice(0, m.index).split('\n').length;
          bad.push(path.relative(SRC, p) + ':' + line + '  ' + name);
        }
      }
    }
    // 判别力下限：实测远超 40 个 ref
    expect(total, '扫到的 ref 异常偏少 ⇒ 判据失效').toBeGreaterThanOrEqual(40);
    expect(bad, '这些 ref 声明后从未使用（死变量）: ' + bad.join(' / ')).toEqual([]);
  });
});