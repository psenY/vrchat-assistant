// @vitest-environment happy-dom
/**
 * dialog-tablist-scrollable.test.js —— 弹窗 tab 条必须可滚且有提示（2026-11-17）
 *
 * 真实缺陷（第 91 轮，360px 实测）：
 *
 *   UserDialog 有 **9 个 tab**，容器只有 279px（scrollWidth 845）⇒ 只显示 3 个：
 *
 *     信息 / 共同好友 / 共同群组        ← 可见
 *     群组(7) / 创建的世界 / 收藏的世界 / 创建的模型 / 活动记录 / 原始 JSON   ← 看不见
 *
 *   而当时的样式是 `overflowX: auto` + `maskImage: none` + `touchAction: auto`：
 *     · 无渐隐提示 ⇒ 用户不知道右边还有 6 个 tab
 *     · pan-x 缺失 ⇒ 斜着划会带动整页纵向滚动（第 22 轮 chips 的同一个问题）
 *
 * 修复后实测（生产）：touchAction=pan-x / scrollSnap=x / maskImage=linear-gradient / paddingRight=16px
 *
 * 判据：
 *   1. `.p-tablist-content` 必须有 touch-action: pan-x（移动端手势不冲突）
 *   2. 必须有 mask-image 渐隐（可滚提示）
 *   3. 必须有 scroll-snap（滑动后能精确停在某个 tab）
 *   4. 反向断言：`.p-tablist-content` 只能定义一次（重复会覆盖前面的声明）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

describe('弹窗 tab 条可滚提示', () => {
  it('.p-tablist-content 必须有 pan-x + 渐隐 + 滚动吸附', () => {
    expect(css.length, 'style.css 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(20000);
    const m = css.match(/\.p-tablist-content\s*\{([^}]*)\}/);
    expect(m, '缺 .p-tablist-content 规则').toBeTruthy();
    expect(m[1], '缺 touch-action: pan-x（斜划会带动整页滚动）').toMatch(/touch-action:\s*pan-x/);
    expect(m[1], '缺 mask-image 渐隐（用户不知道右边还有内容）').toMatch(/mask-image:\s*linear-gradient/);
    expect(m[1], '缺 scroll-snap-type').toMatch(/scroll-snap-type:\s*x/);
  });

  it('反向断言：该选择器只能定义一次（重复会覆盖前一条）', () => {
    const n = [...css.matchAll(/^\.p-tablist-content\s*\{/gm)].length;
    expect(n, '.p-tablist-content 定义了 ' + n + ' 次（后写的会静默覆盖前一条）').toBe(1);
  });
});