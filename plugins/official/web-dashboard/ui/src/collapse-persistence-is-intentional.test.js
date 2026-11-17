// @vitest-environment node
//
// collapse-persistence-is-intentional.test.js —— 折叠状态不持久化是设计（2026-11-17 第 257 轮）
//
// 核实结论：collapsed = ref(new Set(['offline'])) 是纯内存，刷新回到默认。
// 理由：离线组默认折叠的原因是「41 个好友占 3-4 屏」，
//       即「每次进页面都应从最有用的视图开始」。
//
// 这条护栏锁住两件事：
//   1. 报告里必须有这条「有意为之」的记录（防后人当成缺陷改掉）
//   2. 代码里 collapsed 的默认值必须仍含 offline（防有人顺手改了默认）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const DOC = path.join(REPO, 'docs/dashboard-audit-2026-11-17.md');
const COMP = readFileSync(path.join(SRC, 'composables/useFriendGroups.js'), 'utf8');

describe('折叠状态不持久化', () => {
  it('代码里默认必须折叠 offline（41 个好友占 3-4 屏）', () => {
    expect(COMP, 'collapsed 的默认值不再含 offline').toMatch(/collapsed\s*=\s*ref\(new Set\(\['offline'\]\)\)/);
  });

  it('不得引入 localStorage 持久化（那会让每次进来都是 3-4 屏）', () => {
    expect(COMP, 'collapsed 引入了持久化 —— 请先看报告七点四的决策记录').not.toMatch(/localStorage.*collapsed|collapsed.*localStorage/);
  });

  it('报告必须记录这是有意为之', () => {
    const doc = readFileSync(DOC, 'utf8');
    expect(doc, '报告缺「折叠状态不持久化」的记录').toContain('折叠状态不持久化');
    expect(doc, '记录里应说明这是设计不是缺陷').toMatch(/这是设计，不是缺陷/);
  });

  it('反向断言：报告与组件都在（防路径写错）', () => {
    const doc = readFileSync(DOC, 'utf8');
    expect(doc.length, '报告异常短').toBeGreaterThan(15000);
    expect(COMP, '组件里找不到 toggleGroup').toContain('toggleGroup');
  });
});