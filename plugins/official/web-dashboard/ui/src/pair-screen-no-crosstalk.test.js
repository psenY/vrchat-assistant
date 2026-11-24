// @vitest-environment node
// 同屏统计不得串号（2026-11-24）
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const vue = readFileSync(path.join(SRC, 'components', 'UserDialog.vue'), 'utf8');

describe('同屏统计的串号防护', () => {
  it('切换用户时必须清空 pair 并作废在飞请求', () => {
    const idx = vue.indexOf('watch(() => store.userModal');
    expect(idx).toBeGreaterThan(-1);
    const seg = vue.slice(idx, idx + 400);
    expect(seg, 'no pair reset').toContain('pair.value = null');
    expect(seg, 'no seq bump').toContain('pairSeq += 1');
  });
  it('loadPair must take seq and compare', () => {
    expect(vue).toMatch(/let pairSeq = 0/);
    expect(vue).toMatch(/if \(mySeq !== pairSeq\) return;/);
  });
  it('reverse: readable', () => {
    expect(vue.length).toBeGreaterThan(10000);
    expect(vue).toContain('async function loadPair()');
  });
});
