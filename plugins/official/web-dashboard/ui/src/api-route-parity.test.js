// @vitest-environment node
// 前端调的每个接口后端都得有（2026-11-24）
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = path.resolve(SRC, '..', '..');

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'node_modules') walk(p, out);
    } else {
      out.push(p);
    }
  }
  return out;
}

const all = walk(PLUGIN);
const serverFiles = all.filter((p) => p.endsWith('.js') && !p.includes('/ui/') && !p.includes('/client/'));
const routes = new Set();
for (const p of serverFiles) {
  const s = readFileSync(p, 'utf8');
  for (const m of s.matchAll(/path:\s*'([^']+)'/g)) routes.add(m[1]);
}

const uiFiles = all.filter((p) => (p.endsWith('.js') || p.endsWith('.vue')) && p.indexOf(SRC) === 0 && !p.includes('.test.'));
const calls = new Set();
for (const p of uiFiles) {
  const s = readFileSync(p, 'utf8');
  for (const m of s.matchAll(/(?:get|post)\(['"`](\/api\/dashboard\/[a-z0-9\-]+)/g)) calls.add(m[1]);
}

describe('前后端接口对账', () => {
  it('前端调用的每个接口都必须有对应服务端路由', () => {
    expect(routes.size, 'too few routes').toBeGreaterThanOrEqual(60);
    expect(calls.size, 'too few calls').toBeGreaterThanOrEqual(40);
    const missing = [...calls].filter((c) => !routes.has(c)).sort();
    expect(missing, missing.join(String.fromCharCode(10))).toEqual([]);
  });
});
