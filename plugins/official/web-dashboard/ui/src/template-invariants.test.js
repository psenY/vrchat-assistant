// @vitest-environment node
// 模板层两条硬不变量（2026-11-24）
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

const files = walk(SRC);

describe('模板硬不变量', () => {
  it('不得使用 v-html', () => {
    const bad = files.filter((p) => readFileSync(p, 'utf8').includes('v-html'));
    expect(files.length, 'scan too small').toBeGreaterThanOrEqual(20);
    expect(bad.map((p) => path.relative(SRC, p)), 'v-html used').toEqual([]);
  });

  it('v-for must have :key', () => {
    const bad = [];
    let loops = 0;
    for (const p of files) {
      const s = readFileSync(p, 'utf8');
      const i = s.indexOf('<template>');
      if (i < 0) continue;
      const tpl = s.slice(i);
      for (const m of tpl.matchAll(/v-for="([^"]+)"/g)) {
        loops += 1;
        const tail = tpl.slice(m.index + m[0].length, m.index + m[0].length + 260);
        if (!tail.includes(':key')) bad.push(path.relative(SRC, p) + ' :: ' + m[1].slice(0, 40));
      }
    }
    expect(loops, 'too few v-for').toBeGreaterThanOrEqual(30);
    expect(bad, bad.join(String.fromCharCode(10))).toEqual([]);
  });
});
