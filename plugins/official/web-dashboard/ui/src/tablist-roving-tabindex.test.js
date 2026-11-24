// @vitest-environment node
// 页签一律用 PrimeVue Tabs（2026-11-24）
//
// 背景：本轮的键盘可达性扫描器把 button.p-tab[tabindex="-1"] 判成缺陷 ⇒ 误报。
// 那是 ARIA tabs 的标准 roving tabindex：整组只有一个 tabindex="0"，
// 组内用左右方向键移动（浏览器实测：按 → 后 tabindex 从 ["0","-1","-1"] 变为
// ["-1","0","-1"]，activeIndex 0 → 1）。
//
// 由此得出一条真判据：项目里所有页签都应由 PrimeVue Tabs 提供 ——
// 手写 role="tab" 的容器不会自带 roving tabindex 与方向键处理，
// 键盘用户会被困在第一个页签上。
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
    } else if (n.endsWith('.vue') || n.endsWith('.js')) {
      if (!n.includes('.test.')) out.push(p);
    }
  }
  return out;
}

describe('页签实现方式', () => {
  it('不得手写 role="tab"（应使用 PrimeVue Tabs）', () => {
    const bad = [];
    for (const p of walk(SRC)) {
      const s = readFileSync(p, 'utf8');
      if (/role="tab"/.test(s)) bad.push(path.relative(SRC, p));
    }
    expect(bad, '这些文件手写页签，缺 roving tabindex 与方向键:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('反向断言：确实用了 PrimeVue Tabs（防判据空转）', () => {
    const users = walk(SRC).filter((p) => /<Tabs\b/.test(readFileSync(p, 'utf8')));
    expect(users.length, '找不到任何 <Tabs> 用法 ⇒ 判据可能失效').toBeGreaterThanOrEqual(2);
  });
});
