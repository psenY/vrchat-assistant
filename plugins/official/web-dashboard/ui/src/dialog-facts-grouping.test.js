// @vitest-environment happy-dom
/**
 * dialog-facts-grouping.test.js —— 事实行分组必须真的分组（2026-11-17）
 *
 * 真实问题：UserDialog 的 18 行事实行原本**平铺在一个网格里**，没有分组标题。
 * 用户扫读时分不清「哪些是游玩统计、哪些是账号资料、哪些是在线状态」——
 * 一排 12.5px 的「标签 — 值」重复 18 次，等于一堵数据墙。
 *
 * 视觉评审反馈过一轮：初版组标题 10.5px + opacity 0.8 + --text-dim，
 * 与行标签（12.5px --text-dim）几乎同色同重 ⇒ 看不出是标题。
 *
 * 判据：
 *   1. .facts-group 必须在 style.css 全局定义（不允许某弹窗私写）
 *   2. 组标题必须跨满两列（grid-column: 1 / -1），否则会挤在半列里
 *   3. 组标题颜色必须区别于行标签色（不能都用 --text-dim）
 *   4. UserDialog 至少要有 3 个分组（少于 3 等于没分）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');
const userDialog = readFileSync(path.join(SRC, 'components/UserDialog.vue'), 'utf8');

function block(re) {
  const m = css.match(re);
  return m ? m[1] : '';
}

describe('弹窗事实行分组', () => {
  it('.facts-group 在 style.css 定义且跨满两列', () => {
    // 反向断言（2026-11-17）：若 .facts-group 被改名，下面找不到定义会红；
    // 但若 UserDialog 里的分组标题全被删，后两条也会「看起来通过」——先证明标题存在。
    const titleCount = (userDialog.match(/class="facts-group"/g) || []).length;
    expect(titleCount, '一个分组标题都没有 ⇒ 判据失效').toBeGreaterThanOrEqual(2);   // 实测 4
    const b = block(/^\.facts-group\s*\{([^}]*)\}/m);
    expect(b, '找不到 .facts-group 定义').toBeTruthy();
    expect(b, '必须跨满两列，否则挤在半列里').toMatch(/grid-column:\s*1\s*\/\s*-1/);
  });

  it('组标题颜色必须区别于行标签色（不能都用 --text-dim）', () => {
    const group = block(/^\.facts-group\s*\{([^}]*)\}/m);
    const label = block(/^\.fact > span:first-child\s*\{([^}]*)\}/m);
    const groupColor = (group.match(/color:\s*([^;]+);/) || [])[1];
    const labelColor = (label.match(/color:\s*([^;]+);/) || [])[1];
    expect(groupColor, '组标题缺 color').toBeTruthy();
    expect(labelColor, '行标签缺 color').toBeTruthy();
    expect(groupColor.trim(), '组标题与行标签同色 ⇒ 看不出层级').not.toBe(labelColor.trim());
  });

  it('UserDialog 必须有这 4 个语义分组（删任何一个都要红）', () => {
    // 初版写的是 `>= 3`，变异测试证明它太弱：删掉 1 组后仍有 3 组、测试依然绿。
    // 改为钉住具体语义组名 —— 数据行该按什么维度分组是设计决定，不该靠数量兜底。
    const titles = [...userDialog.matchAll(/class="facts-group"[^>]*>([^<]*)</g)].map((m) => m[1].trim());
    expect(titles, '分组标题与设计不符').toEqual(['资料', '游玩统计', '账号', '在线状态']);
  });

  it('组标题文本必须非空（防止只留空 div）', () => {
    const titles = [...userDialog.matchAll(/class="facts-group"[^>]*>([^<]*)</g)].map((m) => m[1].trim());
    const empty = titles.filter((t) => !t);
    expect(empty, '有空的分组标题').toEqual([]);
  });
});
