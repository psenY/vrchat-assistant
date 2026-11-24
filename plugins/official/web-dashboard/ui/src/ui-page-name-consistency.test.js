// @vitest-environment node
// 空态里提到的页面名必须与侧栏一致（2026-11-24）
//
// 实测：收藏页空态写「在 Worlds 页点 ☆ 收藏」、模型空态写「在 Avatars 页点 ☆ 收藏」，
// 但侧栏里这两页分别叫「足迹」和「模型」—— 用户按提示找不到对应页面。
// 另：图表页标题里的 Top / UTC 也换成中文说法（活跃好友排行 / 世界时 UTC）。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(path.join(SRC, 'views', f), 'utf8');

describe('界面页面名一致性', () => {
  it('收藏页空态用的是侧栏名「足迹」「模型」', () => {
    const s = read('FavoritesView.vue');
    expect(s, '空态仍写 Worlds 页').not.toContain('在 Worlds 页');
    expect(s, '空态仍写 Avatars 页').not.toContain('在 Avatars 页');
    expect(s).toContain('在「足迹」页');
    expect(s).toContain('在「模型」页');
    // 配套数量断言：两处空态都应有跳转按钮（模型空态本轮新增）。
    expect([...s.matchAll(/去「(足迹|模型)」页/g)].length, '跳转按钮数量不对').toBeGreaterThanOrEqual(2);
  });

  it('图表页标题不用 Top / 裸 UTC', () => {
    const s = read('ChartsView.vue');
    expect(s, '仍写 Top').not.toContain('活跃好友 Top');
    expect(s, '仍写裸 UTC 小时').not.toContain('（UTC 小时 ·');
    expect(s).toContain('活跃好友排行');
  });

  it('反向断言：两个文件都被读到（防路径写错导致空转）', () => {
    for (const f of ['FavoritesView.vue', 'ChartsView.vue']) {
      expect(read(f).length, f + ' 内容异常短').toBeGreaterThan(3000);
    }
  });
});
