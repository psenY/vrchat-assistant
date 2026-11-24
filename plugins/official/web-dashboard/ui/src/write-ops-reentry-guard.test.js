// @vitest-environment node
// 写操作必须能挡住连点（2026-11-24）
//
// 扫所有含 await post( 的异步函数：函数头 400 字符内必须有「if (xxx.value) return」形式的守卫。
// 没有守卫时连点会重复发同一条写请求 —— 加入请求、收藏/取消收藏、添加博主都属这一类。
//
// 本轮补了三处：UserDialog.openJoin、AvatarsView.toggleFav（同一模型飞行期间拒绝二次点击）、
// XWorldsView.addCreator。其余 23 处写操作原本就有守卫。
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
    } else if (n.endsWith('.vue') && !n.includes('.test.')) {
      out.push(p);
    }
  }
  return out;
}

function body(s, start) {
  let depth = 1;
  let i = start;
  while (i < s.length && depth > 0) {
    if (s[i] === '{') depth += 1;
    else if (s[i] === '}') depth -= 1;
    i += 1;
  }
  return s.slice(start, i);
}

describe('写操作的连点保护', () => {
  it('含 await post( 的函数必须有 .value 守卫', () => {
    const bad = [];
    let checked = 0;
    for (const p of walk(SRC)) {
      const s = readFileSync(p, 'utf8');
      for (const m of s.matchAll(/async function ([\w$]+)\s*\([^)]*\)\s*\{/g)) {
        const b = body(s, m.index + m[0].length);
        if (!b.includes('await post(')) continue;
        checked += 1;
        // 守卫条件里可能含嵌套括号（如 if (removing.value.has(key)) return;），
        // 所以不能用 [^)]* —— 那会漏掉 Set/Map 形式的守卫。改用「不含分号与花括号」的窗口。
        // 守卫可能排在 confirm 之后（ModerationView 实测在第 8 行，超出 400 字符窗口），
        // 也可能含嵌套括号（removing.value.has(key)）。窗口放到函数体前 800 字符、
        // 用「不含分号/花括号」的条件窗口同时覆盖两种写法。
        if (/if \([^;{}]*\.value[^;{}]*\)\s*(?:\{[^}]*)?return/.test(b.slice(0, 800))) continue;
        bad.push(path.relative(SRC, p) + ' :: ' + m[1]);
      }
    }
    expect(checked, '扫到的写操作异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(20);
    expect(bad, '这些写操作没有连点保护:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('反向断言：三处新守卫都在（防被回退）', () => {
    const u = readFileSync(path.join(SRC, 'components', 'UserDialog.vue'), 'utf8');
    expect(u, 'UserDialog 缺 joining 守卫').toContain('if (joining.value) return;');
    const a = readFileSync(path.join(SRC, 'views', 'AvatarsView.vue'), 'utf8');
    expect(a, 'AvatarsView 缺 favBusy 守卫').toContain('if (favBusy.value === id) return;');
    const x = readFileSync(path.join(SRC, 'views', 'XWorldsView.vue'), 'utf8');
    expect(x, 'XWorldsView 缺 addingCreator 守卫').toContain('if (addingCreator.value) return;');
  });
});
