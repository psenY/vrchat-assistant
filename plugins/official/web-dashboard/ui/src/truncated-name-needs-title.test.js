// @vitest-environment node
//
// truncated-name-needs-title.test.js —— 会被截断的名字必须能在 title 里看到全名（2026-11-17 第 265 轮）
//
// 真实缺陷（浏览器实测）：
//
//   把 .fc-text b 的 textContent 替换成 120 个 'A'：
//     · 布局正确（不溢出、ellipsis 生效）✓
//     · 但 title 是「信任等级：Trusted User」—— **不是全名** ✗
//
//   根因：第 221 轮为信任等级加 title 时，**覆盖**了原本该显示全名的 title。
//   ⇒ 超长名字被省略号截断后，用户既悬停不到全名、读屏也读不到（aria-label 里有名，
//     但鼠标用户看不到）。
//
// 判据：名字元素（带 ellipsis 的）的 title 必须同时含「名字」与（可选的）信任等级。

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const friends = readFileSync(path.join(SRC, 'views/FriendsView.vue'), 'utf8');
const rightbar = readFileSync(path.join(SRC, 'components/RightBar.vue'), 'utf8');

describe('截断名字的 title', () => {
  for (const [name, src] of [['FriendsView', friends], ['RightBar', rightbar]]) {
    it(name + '：名字元素的 title 必须含全名（不能只有信任等级）', () => {
      // 找出所有含 trustColor 的 <b> 标签块
      const tags = [...src.matchAll(/<b\b[^>]*trustColor\([^>]*>/g)].map((m) => m[0]);
      expect(tags.length, name + ' 里找不到 trustColor 的 <b>（判据失效）').toBeGreaterThanOrEqual(1);

      const bad = [];
      for (const t of tags) {
        // title 里必须出现 nameFor(...) 或 nameFor(store.me...)
        if (!/title="[^"]*nameFor\(/.test(t) && !/title="[^"]*store\.me\.\w+/.test(t)) {
          bad.push(t.replace(/\s+/g, ' ').slice(0, 80));
        }
      }
      expect(bad, name + ' 这些名字元素的 title 不含全名: ' + bad.join(' | ')).toEqual([]);
    });
  }

  it('TrackedView 与 RightBar 的「自己」也必须 title 含名', () => {
    const tracked = readFileSync(path.join(SRC, 'views/TrackedView.vue'), 'utf8');
    const tags2 = [...tracked.matchAll(/<b\b[^>]*trustColor\([^>]*>/g)].map((m) => m[0]);
    expect(tags2.length, 'TrackedView 里找不到 trustColor 的 <b>').toBeGreaterThanOrEqual(1);
    for (const t of tags2) {
      expect(t, 'TrackedView 的名字 title 不含全名').toMatch(/title="[^"]*(displayName|userId)/);
    }

    // RightBar 的「自己」那行（store.me）
    const meTag = rightbar.match(/<b\b[^>]*trustColor\(store\.me\.trustLevel\)[^>]*>/);
    expect(meTag, 'RightBar 里找不到自己的名字元素').toBeTruthy();
    expect(meTag[0], 'RightBar 自己的 title 不含全名').toMatch(/title="[^"]*(displayName|userId)/);
  });
  it('反向断言：两处都还有 aria-label（防为过检查只留 title）', () => {
    expect(friends, 'FriendsView 缺 aria-label').toMatch(/aria-label="nameFor\(f\)/);
    expect(rightbar, 'RightBar 缺 aria-label').toMatch(/aria-label="nameFor\(f\)/);
  });
});
