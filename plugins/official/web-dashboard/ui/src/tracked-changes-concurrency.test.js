// @vitest-environment node
// 追踪变化历史：并发展开不得互相阻塞，失败不得写空（2026-11-24）
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const vue = readFileSync(path.join(SRC, 'views', 'TrackedView.vue'), 'utf8');

describe('追踪变化加载', () => {
  it('在飞状态按 userId 记录，不再全局互斥', () => {
    expect(vue, 'still global mutex').not.toContain('if (loadingChanges.value) return;');
    expect(vue, 'no inflight set').toMatch(/inflight\.value\.has\(userId\)/);
  });
  it('catch 不得把失败写成空数组', () => {
    const i = vue.indexOf('async function loadChanges');
    const seg = vue.slice(i, i + 900);
    expect(seg, 'catch still writes empty').not.toMatch(/\[userId\]: \[\]/);
  });
  it('reverse: readable', () => {
    expect(vue.length).toBeGreaterThan(3000);
    expect(vue).toContain('async function loadChanges');
  });
});
