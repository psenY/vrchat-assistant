// @vitest-environment node
//
// logs-filter-persisted.test.js —— 日志页三个筛选必须持久化（2026-11-17 第 258 轮）
//
// 背景：LogsView 的 src / kindSel / lvlSel 原为纯 ref，切走再回来被重置。
// 排障时常驻某个组合（如只看 error 级别的文件日志），重置很打断。
//
// nameSel / qSel **不持久化**是刻意的：关键词是临时查询，记住反而干扰。

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const vue = readFileSync(path.join(SRC, 'views/LogsView.vue'), 'utf8');

describe('日志页筛选持久化', () => {
  it('src / kindSel / lvlSel 必须用 usePersistedRef', () => {
    for (const [name, key] of [['src', 'lv_src'], ['kindSel', 'lv_kind'], ['lvlSel', 'lv_lvl']]) {
      expect(vue, name + ' 未持久化').toMatch(new RegExp('const ' + name + ' = usePersistedRef\\(\'' + key + '\''));
    }
  });

  it('nameSel / qSel 必须仍是普通 ref（临时查询不该被记住）', () => {
    expect(vue, 'nameSel 被持久化了 —— 关键词类应保持临时').toMatch(/const nameSel = ref\(/);
    expect(vue, 'qSel 被持久化了').toMatch(/const qSel = ref\(/);
  });

  it('反向断言：LogsView 本体正常（防文件被清空）', () => {
    expect(vue.length, 'LogsView.vue 异常短').toBeGreaterThan(8000);
    expect(vue, '缺 usePersistedRef import').toContain("from '../composables/usePersistedRef.js'");
    expect(vue, '缺 reload').toContain('reload');
  });
});
