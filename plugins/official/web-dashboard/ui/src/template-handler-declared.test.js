// @vitest-environment happy-dom
/**
 * template-handler-declared.test.js —— 模板里的事件处理函数必须在 script 里声明（2026-11-17）
 *
 * 判据来源：第 73 轮做交互断链巡查时写的扫描器。
 * 修正一次假阳性后（初版正则不认 `async function load()`，误报 24 处），实测 **0 处缺失**。
 *
 * 这类缺陷的形态：
 *   模板写了 `@click="doSomething"`，但 script 里既没有定义也没 import ⇒
 *   点了报 `doSomething is not a function`（或 Vue 警告后静默无反应）。
 *   用户视角就是「这个按钮点了没用」。
 *
 * 判据：
 *   1. `@事件="fn("` / `@事件="fn"` 里的 fn 必须在 script 中声明（function/const/let/var/import）
 *   2. 反向断言：必须真的扫到足够多的处理函数引用（防解析失败后静默通过）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.vue')) out.push(p);
  }
  return out;
}

describe('模板事件处理函数', () => {
  it('模板引用的处理函数都必须在 script 里声明', () => {
    const bad = [];
    let totalRefs = 0;
    for (const p of walk(SRC)) {
      const rel = path.relative(SRC, p);
      const src = readFileSync(p, 'utf8');
      const tpl = (src.match(/<template>([\s\S]*)<\/template>/) || [, ''])[1];
      const scr = (src.match(/<script setup>([\s\S]*?)<\/script>/) || [, ''])[1];
      if (!tpl || !scr) continue;
      const declared = new Set([
        ...[...scr.matchAll(/^\s*(?:async\s+)?function\s+(\w+)/gm)].map((m) => m[1]),
        ...[...scr.matchAll(/^\s*(?:const|let|var)\s+(\w+)/gm)].map((m) => m[1]),
      ]);
      for (const m of scr.matchAll(/import\s*\{([^}]+)\}/g)) {
        for (const name of m[1].split(',')) {
          const n = name.trim().split(' as ').pop().trim();
          if (n) declared.add(n);
        }
      }
      const refs = [...tpl.matchAll(/@[\w.]+\.?(?:stop|prevent|self|once)?="([a-zA-Z_]\w*)\s*[(\"]/g)].map((m) => m[1]);
      totalRefs += refs.length;
      const missing = [...new Set(refs)].filter((r) => !declared.has(r));
      if (missing.length) bad.push(rel + ': ' + missing.join(', '));
    }
    expect(totalRefs, '扫到的处理函数引用异常偏少 ⇒ 判据失效').toBeGreaterThanOrEqual(100);
    expect(bad, '模板引用了未声明的函数（点了会报错或无反应）:\n' + bad.join('\n')).toEqual([]);
  });
});