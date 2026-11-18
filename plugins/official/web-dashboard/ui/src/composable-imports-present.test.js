// @vitest-environment node
//
// composable-imports-present.test.js —— 用了 composable 就必须 import（2026-11-17 第 270 轮）
//
// 真实缺陷（浏览器实测发现）：
//
//   WorldsView.vue 用了 usePersistedRef(...) 但**没有 import** ⇒
//   运行时抛 "usePersistedRef is not defined"，而这句话**直接显示在界面上**
//   （被 App.vue 的 onErrorCaptured 兜住后，错误信息渲染成一行 <small>）。
//
//   浏览器实测：worlds / favorites / feed / friends 四个视图的最差对比度文本
//   都是 "usePersistedRef is not defined" —— 正是这行错误信息。
//
// 根因：第 260 轮我用脚本加 import，判据是「文件里没有 usePersistedRef 字样」，
//   但那时我已把该行改成了 usePersistedRef(...) ⇒ 判据为假 ⇒ 跳过加 import。
//   **护栏只看文本、不跑运行时**，所以没抓到。
//
// 判据：任何 .vue/.js 里调用了项目 composable 的函数，必须从对应文件 import。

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
    } else if ((n.endsWith('.vue') || n.endsWith('.js')) && !n.includes('.test.')) {
      out.push(p);
    }
  }
  return out;
}

// 项目 composable：函数名 → 定义所在文件（相对 SRC）
const COMPOSABLES = {
  usePersistedRef: 'composables/usePersistedRef.js',
  useFriendGroups: 'composables/useFriendGroups.js',
  useNotif: 'composables/useNotif.js',
};

describe('composable import 完整性', () => {
  it('调用 composable 必须 import（否则运行时 "X is not defined"）', () => {
    const bad = [];
    let checked = 0;
    for (const p of walk(SRC)) {
      const base = path.basename(p);
      if (base === 'composable-imports-present.test.js') continue;
      const s = readFileSync(p, 'utf8');
      // 跳过 composable 自身的定义文件
      const rel = path.relative(SRC, p).split(path.sep).join('/');
      for (const [fn, file] of Object.entries(COMPOSABLES)) {
        if (rel === file) continue;
        // 是否调用了（排除 import 行本身与注释）
        const code = s.split(String.fromCharCode(10))
          .filter((l) => !l.trim().startsWith('//') && !l.trim().startsWith('*') && !l.trim().startsWith('import '))
          .join(String.fromCharCode(10));
        if (!new RegExp('\\b' + fn + '\\s*\\(').test(code)) continue;
        checked += 1;
        // 必须有从对应文件 import 该名字
        const importRe = new RegExp('import\\s*\\{[^}]*\\b' + fn + '\\b[^}]*\\}\\s*from\\s*[\'\"][^\'\"]*' + file.split('/').pop().replace('.', '\\.'));
        if (!importRe.test(s)) {
          bad.push(rel + '  调用 ' + fn + ' 但缺 import');
        }
      }
    }
    expect(checked, '扫到的 composable 调用异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(5);
    expect(bad, '这些文件调用了 composable 却没有 import（运行时会显示 "X is not defined"）:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('反向断言：WorldsView 确实 import 了 usePersistedRef（本轮修复不回退）', () => {
    const s = readFileSync(path.join(SRC, 'views/WorldsView.vue'), 'utf8');
    expect(s, 'WorldsView 又丢了 usePersistedRef 的 import').toMatch(/import \{[^}]*usePersistedRef[^}]*\} from '.*usePersistedRef\.js'/);
  });
});
