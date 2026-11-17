// @vitest-environment node
//
// trust-level-not-color-only.test.js —— 信任等级不能只靠颜色表达（2026-11-17 第 221 轮）
//
// WCAG 1.4.1「Use of Color」：不能只靠颜色传达信息。
//
// 真实缺陷：
//   好友卡片与右栏的名字用 `:style="{ color: trustColor(f.trustLevel) }"` 编码信任等级，
//   但**没有任何文字或形状冗余**。
//
//   约 8% 男性有色觉缺陷（红绿色盲最常见），
//   无法分辨 Known User（橙 #9a3f00）/ Trusted User（紫 #6d28d9）/ User（绿 #0f6b31）。
//   对他们的界面里，这三个等级看起来**完全一样**。
//
// 实测：7 个信任色的两两亮度对比度大多在 1.0-1.5（同亮度、不同色相）⇒
//   色盲用户无法靠亮度差补偿。
//
// 修法（最小侵入）：给 `<b>` 加 title + aria-label，提供文字冗余，不占视觉空间。
//
// 生产验证：13 张好友卡片全部有 aria-label（如「H1bow_UUIP（Trusted User）」）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const friends = readFileSync(path.join(SRC, 'views/FriendsView.vue'), 'utf8');
const rightbar = readFileSync(path.join(SRC, 'components/RightBar.vue'), 'utf8');

describe('信任等级的文字冗余', () => {
  for (const [name, src] of [['FriendsView', friends], ['RightBar', rightbar]]) {
    it(name + '：用 trustColor 的元素必须同时提供 title 或 aria-label', () => {
      expect(src.length, name + ' 内容异常偏少').toBeGreaterThan(2000);
      // ⚠️ 必须跨行匹配**完整的 <b ...> 标签**。
      // 第一版只看「该行或下一行」⇒ 下一行是 <small :title="备注">，自带 title ⇒ 永远通过（变异实测抓到）。
      const bad = [];
      let checked = 0;
      for (const m of src.matchAll(/<b\b[^>]*trustColor\([^>]*>/g)) {
        checked += 1;
        const tag = m[0];
        const line = src.slice(0, m.index).split('\n').length;
        // title / aria-label 必须在这个 <b> 标签**内部**
        if (!/\btitle=/.test(tag) && !/aria-label=/.test(tag)) bad.push(name + ':' + line);
      }
      expect(checked, name + ' 扫到的 trustColor 元素异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(1);
      expect(bad, name + ' 这些元素只用颜色表达信任等级: ' + bad.join(', ')).toEqual([]);
    });
  }

  it('反向断言：trustColor 仍在用（防为过检查把等级色删了）', () => {
    expect(friends, 'FriendsView 不再用 trustColor ⇒ 等级可视化消失').toContain('trustColor');
    expect(rightbar, 'RightBar 不再用 trustColor').toContain('trustColor');
  });
});