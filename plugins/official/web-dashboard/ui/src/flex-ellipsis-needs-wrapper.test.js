// @vitest-environment happy-dom
/**
 * flex-ellipsis-needs-wrapper.test.js —— flex 容器里的裸文本无法截断（2026-11-17）
 *
 * 真实缺陷（第 81 轮 1280px 实测）：
 *
 *   `.rf-text small` 是 `display: flex` + `overflow: hidden` + `text-overflow: ellipsis`，
 *   内部结构是 `[圆点] 裸文本 [平台图标]`。
 *
 *   裸文本会成为**匿名 flex item** —— 而 `text-overflow: ellipsis` 对 flex item 无效。
 *   于是长状态（如「在哪？在做什么？身边都有谁？报备！」）不截断，
 *   而是把后面的平台图标挤出容器，被 `overflow: hidden` 裁掉 ⇒ **图标消失**。
 *
 *   实测：`.rf-plat` 的 right=1288，父 `small` 的 right=1251 ⇒ 溢出 37px 后被裁。
 *
 * 修法：文本包进 `<span class="rf-st">`（`min-width:0` + ellipsis），图标保持 `flex: none`。
 * 修复后实测：51 个 `.rf-plat` 全部 `right <= 父 right`。
 *
 * 判据：
 *   1. `.rf-text small` 内的文本必须包在带 ellipsis 的 span 里（不能是裸文本）
 *   2. 该 span 必须有 `min-width: 0`（否则 flex 最小尺寸仍是内容宽）
 *   3. 反向断言：模板里该模式出现次数 ≥5（防漏改某一处）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const rb = readFileSync(path.join(SRC, 'components/RightBar.vue'), 'utf8');

describe('flex 容器内的文本截断', () => {
  it('状态文本必须包在 .rf-st 里（裸文本是匿名 flex item，无法截断）', () => {
    expect(rb.length, 'RightBar.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(10000);
    // 裸文本形态（缺陷形态）：圆点后直接是 {{ statusText(f) }}
    const bare = [...rb.matchAll(/rf-dot[^>]*><\/span>\{\{ statusText\(f\) \}\}/g)].length;
    expect(bare, '仍有 ' + bare + ' 处状态文本是裸文本（会把平台图标挤出容器）').toBe(0);
    const wrapped = [...rb.matchAll(/rf-dot[^>]*><\/span><span class="rf-st">\{\{ statusText\(f\) \}\}<\/span>/g)].length;
    expect(wrapped, '包起来的只有 ' + wrapped + ' 处，应为 5 处').toBe(5);
  });

  it('.rf-st 必须有 min-width:0 + ellipsis', () => {
    const m = rb.match(/\.rf-st\s*\{([^}]*)\}/);
    expect(m, '缺 .rf-st 规则').toBeTruthy();
    expect(m[1], '.rf-st 缺 min-width:0（flex 最小尺寸仍是内容宽）').toMatch(/min-width:\s*0/);
    expect(m[1], '.rf-st 缺 text-overflow').toMatch(/text-overflow:\s*ellipsis/);
  });

  it('反向断言：.rf-plat 仍是 flex:none（图标不该被压缩）', () => {
    const m = rb.match(/\.rf-plat\s*\{([^}]*)\}/);
    expect(m, '缺 .rf-plat 规则').toBeTruthy();
    expect(m[1], '.rf-plat 应保持 flex:none').toMatch(/flex:\s*none/);
  });

  // 2026-11-17 第 82 轮：同一形态在另外三处也存在（.fc-st / .me-st），
  // 受控复现：120px 容器 + 长文本 ⇒ flex:none 的图标溢出 146px 后被裁。
  it('同类形态（.fc-st / .me-st）也必须有 min-width:0 + ellipsis', () => {
    const files = {
      'views/FriendsView.vue': '.fc-st',
      'views/TrackedView.vue': '.fc-st',
      'components/RightBar.vue': '.me-st',
    };
    const bad = [];
    for (const [rel, cls] of Object.entries(files)) {
      const src = readFileSync(path.join(SRC, rel), 'utf8');
      const m = src.match(new RegExp('\\' + cls + '\\s*\\{([^}]*)\\}'));
      if (!m) { bad.push(rel + ' 缺 ' + cls); continue; }
      if (!/min-width:\s*0/.test(m[1])) bad.push(rel + ' 的 ' + cls + ' 缺 min-width:0');
      if (!/text-overflow:\s*ellipsis/.test(m[1])) bad.push(rel + ' 的 ' + cls + ' 缺 ellipsis');
    }
    expect(bad, '这些容器里的文本仍无法截断:\n' + bad.join('\n')).toEqual([]);
  });
});