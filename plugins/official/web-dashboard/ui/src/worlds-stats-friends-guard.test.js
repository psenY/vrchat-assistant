// @vitest-environment node
// 好友世界统计缺少 friends 键时不得崩（2026-11-24）
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const vue = readFileSync(path.join(SRC, 'views', 'WorldsView.vue'), 'utf8');

describe('好友世界统计的容错', () => {
  it('s.friends 的访问必须带空数组兜底', () => {
    const bare = vue.match(/s\.friends\.length|s\.friends\.join/g) || [];
    expect(bare.length, 'still bare').toBe(0);
    const guarded = vue.match(/\(s\.friends \|\| \[\]\)/g) || [];
    expect(guarded.length, 'no fallback').toBeGreaterThanOrEqual(3);
  });
  it('reverse: template still renders', () => {
    expect(vue.length).toBeGreaterThan(3000);
    expect(vue).toMatch(/位好友去过/);
  });
});
