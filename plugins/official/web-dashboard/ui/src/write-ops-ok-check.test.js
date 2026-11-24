// @vitest-environment node
// 写操作必须显式判 ok（2026-11-24）
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

describe('不可逆写操作的成败判定', () => {
  it('FavoritesView 的 favorite-remove 必须判 ok', () => {
    const s = readFileSync(path.join(SRC, 'views', 'FavoritesView.vue'), 'utf8');
    const i = s.indexOf('/api/dashboard/favorite-remove');
    expect(i).toBeGreaterThan(-1);
    expect(s.slice(Math.max(0, i - 120), i + 400)).toMatch(/ok === false/);
  });

  it('WorldDialog 的 favorite-remove 与 world-note 都必须判 ok', () => {
    const s = readFileSync(path.join(SRC, 'components', 'WorldDialog.vue'), 'utf8');
    for (const ep of ['/api/dashboard/favorite-remove', '/api/dashboard/world-note']) {
      const i = s.indexOf(ep);
      expect(i, ep + ' 找不到').toBeGreaterThan(-1);
      expect(s.slice(Math.max(0, i - 120), i + 320), ep + ' 未判 ok').toMatch(/ok === false/);
    }
  });

  it('reverse: files readable', () => {
    expect(readFileSync(path.join(SRC, 'views', 'FavoritesView.vue'), 'utf8').length).toBeGreaterThan(3000);
    expect(readFileSync(path.join(SRC, 'components', 'WorldDialog.vue'), 'utf8').length).toBeGreaterThan(3000);
  });
});
