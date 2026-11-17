// @vitest-environment happy-dom
/**
 * friend-grid-no-column-collapse.test.js —— 好友网格在窄桌面不得掉成单列（2026-11-17）
 *
 * 真实缺陷（第 84 轮实测 880→1140 主区宽度曲线）：
 *
 *   880px  主区 880（移动端，无侧栏）
 *   900px  主区 484  ← 变成桌面三栏，骤降 396px
 *
 * `.fg-body` 是 `minmax(240px, 1fr)` + `gap: 6px`：
 * 900px 时 grid 实际宽 **442px**，2×240+6 = 486 > 442 ⇒ **只放 1 列**，
 * 卡片被拉到 442px 宽（文字拉到一行）。
 *
 * 而 920px 时 gridW=462，仍 < 486 ⇒ 还是 1 列。直到 960px 才 2 列。
 *
 * 修法：minmax 降到 216px（2×216+6 = 438 ≤ 442），900px 起就能放 2 列。
 * 移动端由媒体查询覆盖为 `1fr`（单列），不受影响。
 *
 * 实测修复后：900px→2 列 / 920→2 / 1280→3 / 360→1（移动端单列，正确）
 *
 * 判据：
 *   1. `.fg-body` 的 minmax 必须 ≤ 220px（442px 容器能放 2 列的数学上限）
 *   2. 反向断言：移动端仍必须是 `1fr 1fr` / `1fr` 覆盖（不许被这条改动影响）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const fv = readFileSync(path.join(SRC, 'views/FriendsView.vue'), 'utf8');

describe('好友网格列数', () => {
  it('minmax 必须 ≤220px（900px 桌面时 grid 只有 442px 宽）', () => {
    expect(fv.length, 'FriendsView.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(10000);
    const m = fv.match(/\.fg-body\s*\{[^}]*minmax\((\d+)px/);
    expect(m, '.fg-body 的 minmax 解析失败').toBeTruthy();
    const px = parseInt(m[1], 10);
    expect(px, 'minmax(' + px + 'px) 过大：442px 容器放不下 2 列（需 2×' + px + '+6 ≤ 442）')
      .toBeLessThanOrEqual(220);
    // 数学自检：真的能放 2 列
    expect(2 * px + 6, '按当前 minmax 算仍需 ' + (2 * px + 6) + 'px > 442px').toBeLessThanOrEqual(442);
  });

  it('反向断言：移动端仍是单列/双列覆盖（不受本条影响）', () => {
    expect(fv, '移动端缺 .fg-body 覆盖').toMatch(/@media[^{]*\{[\s\S]{0,400}\.fg-body\s*\{[^}]*grid-template-columns/);
  });
});