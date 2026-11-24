// @vitest-environment node
// 参数化加载不得用全局互斥（2026-11-24）
//
// 本轮实测过两处同类缺陷：LogsView 与 TrackedView.loadChanges。
// 共同形态 = 「URL 里带变量」+「if (loading.value) return」。
// 反过来，URL 固定（无参刷新）用全局互斥是正确的，防的是重复点刷新。
// 所以判据只抓参数化那类，不是无脑禁掉所有互斥。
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

function fnBody(src, name) {
  const m = new RegExp('async function ' + name + '\\s*\\([^)]*\\)\\s*\\{').exec(src);
  if (!m) return null;
  let i = m.index + m[0].length;
  let depth = 1;
  const start = i;
  while (i < src.length && depth > 0) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}') depth -= 1;
    i += 1;
  }
  return src.slice(start, i);
}

describe('parametric loaders', () => {
  it('no global mutex when URL has variables', () => {
    const bad = [];
    let checked = 0;
    for (const p of walk(SRC)) {
      const s = readFileSync(p, 'utf8');
      for (const m of s.matchAll(/async function (load\w*)\s*\(/g)) {
        const body = fnBody(s, m[1]);
        if (!body) continue;
        const parametric = /await (get|post)\(`[^`]*\$\{/.test(body) || body.includes('URLSearchParams');
        if (!parametric) continue;
        checked += 1;
        if (/if \(loading\.value\) return;/.test(body)) bad.push(path.relative(SRC, p) + ' :: ' + m[1]);
      }
    }
    expect(checked, 'too few parametric loaders').toBeGreaterThanOrEqual(2);
    expect(bad, bad.join(String.fromCharCode(10))).toEqual([]);
  });
  it('reverse: plain refreshers still use mutex', () => {
    let n = 0;
    for (const p of walk(SRC)) {
      if (readFileSync(p, 'utf8').includes('if (loading.value) return;')) n += 1;
    }
    expect(n, 'global mutex all removed?').toBeGreaterThanOrEqual(5);
  });
});
