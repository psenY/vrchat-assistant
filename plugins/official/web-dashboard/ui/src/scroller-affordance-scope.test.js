// @vitest-environment happy-dom
/**
 * scroller-affordance-scope.test.js —— 可滚提示的作用域必须匹配「真的会溢出」（2026-11-17）
 *
 * 实测数据（第 92 轮）：
 *
 *   chips 容器（.ft-chips 等 10 个）：1280px 全部 **不溢出** ⇒ 媒体查询内（≤899px）才有 mask 是**对的**。
 *   弹窗 tab 条（.p-tablist-content）：1280px **仍溢出**（scrollWidth 845 / clientWidth 668）
 *     ⇒ mask 必须写在全尺寸，写进媒体查询会漏掉桌面端。
 *
 * 所以判据不能是「所有可滚容器都要有渐隐」，而是：
 *   **真的会溢出的容器必须有**。而「会不会溢出」取决于数据，不能静态判定。
 *
 * 静态可断言的部分：
 *   1. 媒体查询内的那组 chips 确实声明了 mask（小屏真的会溢出）
 *   2. `.p-tablist-content` 的 mask 必须在媒体查询**外**（桌面也溢出）
 *   3. 反向断言：媒体查询内那组必须包含全部 10 个 chips 类（防漏登记）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

// 第 92 轮实测会溢出（小屏）的 chips 全集
const CHIPS = ['ft-chips', 'nt-chips', 'lv-chips', 'fv-chips', 'lv-filebar', 'sv-types', 'av-chips', 'ch-chips', 'ev-chips', 'md-chips'];

describe('可滚提示作用域', () => {
  it('小屏媒体查询里必须包含全部 chips 类的渐隐', () => {
    // 按「从 @media 开始到它匹配的 } 结束」取整块（选择器列表本身就有 600+ 字符，
    // 固定窗口 1200 会截断 —— 第 92 轮实测过这个错）。
    // 文件里有多处 @media (max-width: 899px)，必须遍历全部、找出含 mask 的那个
    // （第 92 轮：只取第一处会拿到「触屏目标加大」那块，找不到 mask）。
    const blocks = [];
    const re = /@media \(max-width: 899px\)/g;
    let mm;
    while ((mm = re.exec(css))) {
      let depth = 0, i = css.indexOf('{', mm.index);
      const bodyStart = i;
      while (i < css.length) {
        if (css[i] === '{') depth++;
        else if (css[i] === '}') { depth--; if (depth === 0) break; }
        i++;
      }
      blocks.push(css.slice(bodyStart, i + 1));
    }
    expect(blocks.length, '找不到 ≤899px 媒体查询').toBeGreaterThanOrEqual(1);
    const block = blocks.find((b) => /mask-image/.test(b));
    expect(block, '所有 ≤899px 媒体查询里都没有 mask-image').toBeTruthy();
    const missing = CHIPS.filter((c) => !block.includes('.' + c));
    expect(missing, '这些 chips 在媒体查询里漏登记（小屏可滚但无提示）: ' + missing.join(', ')).toEqual([]);
  });

  it('.p-tablist-content 的 mask 必须在媒体查询外（桌面端也溢出）', () => {
    // 实测 1280px：scrollWidth 845 / clientWidth 668 ⇒ 桌面端仍溢出
    const idx = css.indexOf('.p-tablist-content {');
    expect(idx, '缺 .p-tablist-content 规则').toBeGreaterThan(-1);
    // 往前找最近的 @media：若在最近 200 字符内有 @media 说明它在媒体查询内
    const before = css.slice(Math.max(0, idx - 200), idx);
    expect(before, '.p-tablist-content 落在了媒体查询里（桌面端漏提示）').not.toMatch(/@media[^{]*\{[^{}]*$/);
    const rule = css.slice(idx, css.indexOf('}', idx));
    // 2026-11-17 第 92 轮：必须分别断言「标准属性」与「-webkit- 前缀」。
    // 只写 /mask-image/ 时，`-webkit-mask-image` 也能满足它 ⇒ 删掉标准属性时变异不红。
    expect(rule, '.p-tablist-content 缺标准 mask-image').toMatch(/^\s*mask-image:/m);
    expect(rule, '.p-tablist-content 缺 -webkit-mask-image').toMatch(/-webkit-mask-image:/);
  });

  it('反向断言：chips 的 mask 不得写在全尺寸（会白白遮住右边缘）', () => {
    // 1280px 实测 chips 不溢出 ⇒ 全尺寸加 mask 会让右边缘无谓变淡
    const globalPart = css.split('@media')[0];
    expect(globalPart, 'chips 的 mask 出现在了媒体查询外（桌面端不溢出，白遮）').not.toMatch(/\.ft-chips[\s\S]{0,40}mask-image/);
  });
});