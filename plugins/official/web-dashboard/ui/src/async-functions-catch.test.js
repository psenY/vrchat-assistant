// @vitest-environment node
// 含 await 的异步函数必须有 try/catch（2026-11-24）
//
// 扫描 views/components/composables/store 里的 async function 与 async 箭头函数：
// 只要体内有 await 却没有 try/catch，失败就会变成未处理的 promise 拒绝 ——
// 界面上什么都没发生，用户只会觉得「点了没用」。
//
// 排除两类：
//   1. api.js —— 网络层故意向上抛，由调用方决定怎么呈现；
//   2. 注释里的示例代码（seq-guard.js 的用法说明就写着 async function load）。
//
// 本轮扫出唯一一处真实死代码：RightBar.vue 的 setStatus（无人调用）。已删除。
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const SKIP = new Set(['api.js']);

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'node_modules') walk(p, out);
    } else if ((n.endsWith('.vue') || n.endsWith('.js')) && !n.includes('.test.')) {
      if (!SKIP.has(n)) out.push(p);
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

// 把注释抹成等长空白，保持索引不变（否则无法定位函数体）。
function stripComments(s) {
  return s
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
}

describe('异步函数的失败可见性', () => {
  it('含 await 的异步函数必须有 try/catch', () => {
    const bad = [];
    let scanned = 0;
    for (const p of walk(SRC)) {
      const s = stripComments(readFileSync(p, 'utf8'));
      const patterns = [/async function ([\w$]+)\s*\([^)]*\)\s*\{/g, /([\w$]+):\s*async\s*\([^)]*\)\s*=>\s*\{/g];
      for (const re of patterns) {
        for (const m of s.matchAll(re)) {
          scanned += 1;
          const b = body(s, m.index + m[0].length);
          if (!b.includes('await')) continue;
          if (b.includes('try') || b.includes('catch')) continue;
          bad.push(path.relative(SRC, p) + ' :: ' + m[1]);
        }
      }
    }
    expect(scanned, '扫到的异步函数异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(30);
    expect(bad, '这些异步函数失败会静默:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('反向断言：确实扫到了项目文件', () => {
    // 2026-11-24：下限从 50 降到 45 —— 删掉两个零引用的 composable 后实际 49 个。
    // 这个断言的目的是「walk() 没返回空」，不是「文件数不许变」；
    // 卡到刚好等于当前数量会让任何一次正常删除都变红，那是脆弱而不是严格。
    expect(walk(SRC).length, '文件数异常少（walk 失效？）').toBeGreaterThanOrEqual(45);
  });
});
