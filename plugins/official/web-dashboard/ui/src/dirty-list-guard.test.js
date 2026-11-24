// @vitest-environment node
// 脏列表不得打崩整页（2026-11-24）
//
// 实测：events:[null] / worlds:[null] / tracked:[null] / notifications:[null] /
// daily:[null] / prints:[null] / stats:[null] 都会让对应视图抛
// Cannot read properties of null，整页被错误边界顶掉。
// 统一由 utils/listShapes.js 的 cleanList 收敛成「对象数组」。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

describe('脏列表的入口清洗', () => {
  it('cleanList 本身必须过滤非对象元素并保留 null 语义区分', () => {
    const s = readFileSync(path.join(SRC, 'utils', 'listShapes.js'), 'utf8');
    expect(s, '缺 cleanList').toMatch(/export function cleanList/);
    expect(s, '缺 null 感知版本').toMatch(/export function cleanListOrNull/);
    expect(s, '未过滤非对象').toMatch(/filter\(\(x\) => x && typeof x === .object./);
  });

  it('六个视图与 store 都必须走 cleanList', () => {
    const targets = [
      ['store.js', "cleanList(list)"],
      ['views/WorldsView.vue', 'cleanList((r && r.worlds)'],
      ['views/WorldsView.vue', 'cleanList((r && r.stats)'],
      ['views/TrackedView.vue', 'cleanList((r && r.tracked)'],
      ['views/NotificationsView.vue', 'cleanList((r && r.notifications)'],
      ['views/PrintsView.vue', 'cleanList((r && r.prints)'],
      ['views/WeeklyReportView.vue', 'daily: cleanList(r.daily)'],
    ];
    for (const [f, needle] of targets) {
      const s = readFileSync(path.join(SRC, ...f.split('/')), 'utf8');
      expect(s, f + ' 未使用 cleanList: ' + needle).toContain(needle);
    }
  });

  it('反向断言：读到的源码长度合理（防解析失败后静默通过）', () => {
    const s = readFileSync(path.join(SRC, 'utils', 'listShapes.js'), 'utf8');
    expect(s.length, 'listShapes.js 内容异常短').toBeGreaterThan(300);
    expect(readFileSync(path.join(SRC, 'store.js'), 'utf8').length).toBeGreaterThan(5000);
  });

  it('反向断言：每个用到 cleanList 的文件都必须先导入它', () => {
    const files = [
      'store.js', 'views/WorldsView.vue', 'views/TrackedView.vue',
      'views/NotificationsView.vue', 'views/PrintsView.vue', 'views/WeeklyReportView.vue',
    ];
    for (const f of files) {
      const s = readFileSync(path.join(SRC, ...f.split('/')), 'utf8');
      if (!s.includes('cleanList(')) continue;
      expect(s, f + ' 用了 cleanList 但没导入（会抛 ReferenceError 被 catch 吞掉）')
        .toMatch(/import \{[^}]*cleanList[^}]*\} from '[^']*listShapes\.js'/);
    }
  });
});
