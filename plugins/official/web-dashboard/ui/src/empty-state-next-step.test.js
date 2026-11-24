// @vitest-environment node
// 空态必须给出下一步（2026-11-24）
//
// 实测：跨 20 个视图清点 .empty 块，24 处空态里没有任何按钮。最典型的三处：
//   收藏页「暂无收藏世界——在 Worlds 页点 ☆ 收藏」—— 提到了 Worlds 页却没有去那里的入口
//   世界页「暂无足迹——去逛逛，回来就有了」—— 没有任何可点项
//   追踪页「也可点「添加追踪」手动指定」—— 文案点了名，按钮却在页面别处
// 处置：三处各补一个直达按钮（去 Worlds 页 / 去动态页看看 / 添加追踪），
// 世界页在筛选无结果时改为「清除筛选」。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(path.join(SRC, 'views', f), 'utf8');

describe('空态的下一步', () => {
  it('收藏页的空态能直接去 Worlds 页', () => {
    const s = read('FavoritesView.vue');
    // 2026-11-24：侧栏里该页叫「足迹」，按钮文案随之改为「去「足迹」页」——
    // 原文写「Worlds 页」，用户按侧栏名字找不到这个页面。
    expect(s, '收藏空态缺跳转按钮').toMatch(/class="empty"[\s\S]{0,400}去「足迹」页/);
    expect(s, 'FavoritesView 未导入 setView').toMatch(/import \{[^}]*setView[^}]*\} from '\.\.\/store\.js'/);
  });

  it('世界页的无结果/无足迹都能一键脱困', () => {
    const s = read('WorldsView.vue');
    expect(s, '缺清除筛选按钮').toContain('清除筛选');
    expect(s, '缺去动态页按钮').toContain('去动态页看看');
    expect(s, 'WorldsView 未导入 setView').toMatch(/import \{[^}]*setView[^}]*\} from '\.\.\/store\.js'/);
  });

  it('追踪页空态能直接打开添加追踪', () => {
    const s = read('TrackedView.vue');
    // 2026-11-24：原先只找「添加追踪」四个字，而空态**文案本身就写着**「也可点「添加追踪」手动指定」
    // ⇒ 把按钮删掉也照样绿（变异实测 caught: False）。改为钉住按钮标记。
    expect(s, '追踪空态缺添加按钮').toMatch(/class="empty"[\s\S]{0,900}label="添加追踪"/);
  });

  it('反向断言：三个视图都被读到且空态块存在', () => {
    for (const f of ['FavoritesView.vue', 'WorldsView.vue', 'TrackedView.vue']) {
      const s = read(f);
      expect(s.length, f + ' 内容异常短').toBeGreaterThan(3000);
      expect(s, f + ' 找不到 .empty').toContain('class="empty"');
    }
  });
});
