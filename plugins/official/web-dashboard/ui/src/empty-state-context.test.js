// @vitest-environment happy-dom
/**
 * empty-state-context.test.js —— 空态文案必须与当前状态一致（2026-11-17）
 *
 * 真实缺陷（第 71 轮压力测试发现）：
 *   好友页切到「关注」tab（关注名单为空、搜索框也空）时，
 *   空态显示「无匹配好友——试试清空搜索或切换分组」。
 *
 * 问题：搜索框本来就是空的 —— 它让用户去清空一个已经空的输入框。
 *
 * 修法：按上下文分流。
 *   有搜索词  → 「无匹配好友——试试清空搜索或切换分组」
 *   关注 tab  → 「关注名单为空——在资料弹窗点「关注」加入」
 *   其他 tab  → 「当前分组没有好友——切换到「全部」查看」
 *
 * 判据：
 *   1. 空态必须按 store.friendsSearch 分流（不能只给一种文案）
 *   2. 必须有「关注 tab」专属文案
 *   3. 反向断言：三个分支文案都能在源码里找到
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/FriendsView.vue'), 'utf8');

describe('好友页空态上下文', () => {
  it('空态必须按搜索状态分流', () => {
    expect(src.length, 'FriendsView.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(5000);
    expect(src, '空态未按 friendsSearch 分流（搜索为空时仍让用户去清空）')
      .toMatch(/store\.friendsSearch \? '无匹配好友/);
  });

  it('三个分支文案都必须存在', () => {
    const branches = [
      '无匹配好友——试试清空搜索或切换分组',
      '关注名单为空——在资料弹窗点「关注」加入',
      '当前分组没有好友——切换到「全部」查看',
    ];
    const missing = branches.filter((b) => !src.includes(b));
    expect(missing, '缺少分支文案: ' + missing.join(' / ')).toEqual([]);
  });

  it('反向断言：空态元素本身仍存在（防整块被删）', () => {
    // 实测：好友页共 2 个空态块（L82「无好友数据」+ L182「分组为空」）。
    // 初版写 ≥3 是凭想象（2026-11-17 第 71 轮修正）—— 断言值必须来自实测，不能凭"应该有几个"。
    const n = [...src.matchAll(/class="empty"/g)].length;
    expect(n, '好友页空态块数量异常（应为 2），实际 ' + n).toBe(2);
  });
});