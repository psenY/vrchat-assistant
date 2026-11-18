// @vitest-environment node
//
// filter-persistence-coverage.test.js —— 该持久化的筛选必须持久化（2026-11-17 第 259 轮）
//
// 判断标准（第 258 轮确立）：
//   偏好 → 持久化（长期设置，如「只看 error」「只看收藏」）
//   临时 → 不持久化（每次不同的查询，如关键词、按世界筛选照片）
//
// 本轮覆盖 3 个：
//   NotificationsView.kindSel  通知类型（偏好）
//   FavoritesView.folderSel    收藏夹选择（偏好，对象）
//   BoothView.favFilter        只看收藏（偏好，boolean）
//
// 明确**不持久化**的（本轮核实过）：
//   LogsView.nameSel / qSel    关键词（临时查询）
//   PrintsView.worldFilter     按世界筛选照片（每次不同）
//   TrackedView.changeFilter   变动类型（数据量小，默认全看更合适）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(path.join(SRC, 'views', f), 'utf8');

const PERSISTED = [
  ['NotificationsView.vue', 'kindSel', 'nt_kind', false],
  ['FavoritesView.vue', 'folderSel', 'fv_folder', true],
  ['BoothView.vue', 'favFilter', 'bh_onlyfav', true],
];

describe('筛选持久化覆盖', () => {
  for (const [file, name, key, isJson] of PERSISTED) {
    it(file + ' 的 ' + name + ' 必须持久化（key=' + key + '）', () => {
      const src = read(file);
      const re = new RegExp('const ' + name + ' = usePersistedRef\\(' + "'" + key + "'");
      expect(src, name + ' 未持久化').toMatch(re);
      if (isJson) {
        expect(src, name + ' 应使用 json 模式（对象/boolean）').toMatch(
          new RegExp('const ' + name + ' = usePersistedRef\\([^)]*\\{ json: true \\}'),
        );
      }
    });
  }

  it('临时查询类必须**不**持久化', () => {
    const logs = read('LogsView.vue');
    expect(logs, 'qSel 被持久化了 —— 关键词是临时查询').toMatch(/const qSel = ref\(/);
    expect(logs, 'nameSel 被持久化了').toMatch(/const nameSel = ref\(/);
    // 2026-11-17 第 260 轮：WorldsView 的排序也收口到工具（原为手写 localStorage）
    const worlds = read('WorldsView.vue');
    expect(worlds, 'ws_sort 未用 usePersistedRef').toMatch(/const sortBy = usePersistedRef\(\'ws_sort\'/);
    expect(worlds, 'setSort 里不应再有手写 setItem').not.toMatch(/setSort[^}]*localStorage\.setItem/);

    const prints = read('PrintsView.vue');
    expect(prints, 'worldFilter 被持久化了 —— 每次看不同世界').toMatch(/const worldFilter = ref\(/);
  });

  it('反向断言：三个视图本体正常（防文件被清空）', () => {
    for (const [file] of PERSISTED) {
      expect(read(file).length, file + ' 异常短').toBeGreaterThan(5000);
    }
  });
});
