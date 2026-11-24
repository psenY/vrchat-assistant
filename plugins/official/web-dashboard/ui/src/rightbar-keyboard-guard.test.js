// @vitest-environment node
// 可点元素必须键盘可达（2026-11-24）
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const rb = readFileSync(path.join(SRC, 'components', 'RightBar.vue'), 'utf8');

describe('右栏好友行的键盘可达性', () => {
  it('不得再有 div class rb-friend 配裸 @click', () => {
    const bad = rb.match(/class="rb-friend" @click/g) || [];
    expect(bad.length, 'still bare click').toBe(0);
  });

  it('每一处 rb-friend 都必须走 v-clickable', () => {
    const rows = rb.match(/class="rb-friend"[^>]*/g) || [];
    expect(rows.length, 'too few rows').toBeGreaterThanOrEqual(5);
    const missing = rows.filter((r) => !r.includes('v-clickable'));
    expect(missing.length, 'some rows lack v-clickable').toBe(0);
  });

  it('反向断言：指令本身会补 role 与 tabindex', () => {
    const dir = readFileSync(path.join(SRC, 'directives', 'clickable.js'), 'utf8');
    expect(dir.length).toBeGreaterThan(1000);
    expect(dir).toMatch(/hasAttribute\('role'\)\) el\.setAttribute\('role', 'button'\)/);
    expect(dir).toMatch(/hasAttribute\('tabindex'\)\) el\.setAttribute\('tabindex', '0'\)/);
  });
});
