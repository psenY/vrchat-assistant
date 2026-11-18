// @vitest-environment node
//
// localstorage-json-parse-guarded.test.js —— localStorage 的 JSON.parse 必须有容错（2026-11-17 第 261 轮）
//
// 真实缺陷（生产实测）：
//
//   SearchView.vue:17
//     const recent = ref(JSON.parse(localStorage.getItem('sv_recent') || '[]'));
//
//   无 try/catch ⇒ localStorage 里是损坏的 JSON 时（用户手动改过 / 上次写入被截断），
//   整个视图模块加载失败。实测注入 '{broken json' 后：
//     · search 视图只显示「这个页面渲染出错了 / 重试 / 刷新页面」
//     · 而重试和刷新都不会好 —— 损坏值还在 localStorage
//     ⇒ **用户无法自行恢复**
//
// 修法：try/catch + 类型守卫 + 主动清除损坏值。
//
// 对照：BoothView 的 bh_favs 读取早就有 try/catch，是本条护栏的反例样本。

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

describe('localStorage JSON 解析容错', () => {
  it('每个 JSON.parse(localStorage...) 都必须在 try 块内', () => {
    const bad = [];
    let scanned = 0;
    for (const p of walk(SRC)) {
      const s = readFileSync(p, 'utf8');
      const lines = s.split(String.fromCharCode(10));
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        // 匹配两种形态：JSON.parse(localStorage... 与 JSON.parse(raw/s/str...（局部变量）
        if (!/JSON\.parse\(/.test(l)) continue;
        // 只关心来源是 localStorage 的：该行或往上 3 行内有 localStorage.getItem
        const up3 = lines.slice(Math.max(0, i - 3), i + 1).join(String.fromCharCode(10));
        if (!/localStorage\.getItem|JSON\.parse\(\s*localStorage/.test(up3) && !/JSON\.parse\(\s*localStorage/.test(l)) continue;
        scanned += 1;
        // 该行往上 8 行内必须有 try {
        const ctx = lines.slice(Math.max(0, i - 8), i + 1).join(String.fromCharCode(10));
        if (!/try\s*\{/.test(ctx)) {
          bad.push(path.relative(SRC, p) + ':' + (i + 1) + '  ' + l.trim().slice(0, 60));
        }
      }
    }
    // 判别力：实测有 2 处 JSON.parse(localStorage...)
    expect(scanned, '扫到的 localStorage JSON.parse 异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(1);
    expect(bad, '这些 JSON.parse 没有 try/catch（损坏值会让视图崩溃且无法恢复）:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('SearchView 的 recent 读取必须有 fallback 与主动清除', () => {
    const s = readFileSync(path.join(SRC, 'views/SearchView.vue'), 'utf8');
    expect(s, '缺 readRecent 函数').toContain('function readRecent()');
    expect(s, '缺类型守卫（Array.isArray）').toMatch(/Array\.isArray\(parsed\)/);
    expect(s, '缺主动清除损坏值').toMatch(/removeItem\('sv_recent'\)/);
  });

  it('反向断言：SearchView 本体正常（防文件被清空）', () => {
    const s = readFileSync(path.join(SRC, 'views/SearchView.vue'), 'utf8');
    expect(s.length, 'SearchView.vue 异常短').toBeGreaterThan(3000);
    expect(s, '缺 rememberRecent').toContain('rememberRecent');
  });
});
