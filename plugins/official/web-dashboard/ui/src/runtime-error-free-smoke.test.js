// @vitest-environment node
//
// runtime-error-free-smoke.test.js —— 记录「运行时零错误」的验证方式（2026-11-17 第 271 轮）
//
// 背景：
//
//   第 270 轮的缺陷（WorldsView 缺 usePersistedRef import）**所有静态护栏都没抓到** ——
//   因为静态扫描只看文本，而错误只在运行时抛（"usePersistedRef is not defined"）。
//   它是靠「核验对比度时顺手看最差文本」才偶然发现的。
//
//   本轮做了一次系统性的运行时审计：
//     · 1280px 浅色 × 23 个视图 → 0 个 console.error / warn / 未捕获异常
//     · 360px 深色 × 8 个视图   → 0 个
//     · 收集方式：劫持 window.onerror / unhandledrejection / console.error / console.warn
//
//   静态护栏无法替代这个检查，但可以**钉住「曾经踩过的运行时错误形态」**。
//
// 本护栏锁住：本项目出现过的、静态扫不出来的运行时错误形态。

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
    } else if (n.endsWith('.vue')) {
      out.push(p);
    }
  }
  return out;
}

describe('运行时错误形态', () => {
  it('引用的 composable 必须 import（第 270 轮的 "X is not defined"）', () => {
    // 与 composable-imports-present 互补：这里只查**最容易漏的**——文件里
    // 「import 行之外的调用」必须配 import。已在别处细查，这里做交叉确认。
    const bad = [];
    for (const p of walk(SRC)) {
      const s = readFileSync(p, 'utf8');
      const rel = path.relative(SRC, p).split(path.sep).join('/');
      if (rel.startsWith('composables/')) continue;
      // 逐个已知 composable 检查
      for (const fn of ['usePersistedRef', 'useFriendGroups', 'useNotif']) {
        const calls = s.split(String.fromCharCode(10))
          .filter((l) => !l.trim().startsWith('import ') && !l.trim().startsWith('//'))
          .some((l) => new RegExp('\\b' + fn + '\\s*\\(').test(l));
        if (!calls) continue;
        const imported = new RegExp('import\\s*\\{[^}]*\\b' + fn + '\\b').test(s);
        if (!imported) bad.push(rel + ' → ' + fn);
      }
    }
    expect(bad, '这些文件会在运行时抛「X is not defined」:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('v-for 必须有 :key（缺 key 会让 Vue 复用错节点，运行时无报错但渲染错乱）', () => {
    const bad = [];
    let checked = 0;
    for (const p of walk(SRC)) {
      const s = readFileSync(p, 'utf8');
      const tm = s.match(/<template>([\s\S]*)<\/template>/);
      if (!tm) continue;
      for (const m of tm[1].matchAll(/<([\w-]+)\b([^>]*v-for[^>]*)>/g)) {
        checked += 1;
        // ⚠️ 不能用 \b:key\b —— \b 要求单词字符边界，而 ':' 不是单词字符 ⇒ 永不匹配。
        //    （本判据第一版就写成 \b:key\b，误报 110 处。同类坑见 known-dead-ends 第 4 节。）
        if (!/:key=/.test(m[2]) && !/v-bind:key=/.test(m[2])) {
          bad.push(path.relative(SRC, p) + '  <' + m[1] + ' v-for 无 :key>');
        }
      }
    }
    expect(checked, '扫到的 v-for 异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(20);
    expect(bad, '这些 v-for 缺 :key（Vue 会复用错节点）:' + String.fromCharCode(10) + bad.slice(0, 8).join(String.fromCharCode(10))).toEqual([]);
  });

  it('反向断言：视图文件数量正常（防 walk 失效）', () => {
    const vues = walk(SRC);
    expect(vues.length, '.vue 文件数异常少').toBeGreaterThanOrEqual(30);
  });
});
