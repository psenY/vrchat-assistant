// @vitest-environment node
// 快速搜索弹窗的焦点往返必须由代码保证，不能依赖库的偶然行为（2026-11-24）
//
// 排查发现：Ctrl+K 打开时只是翻转 store.quickSearchOpen，关闭时也只是置 false，
// 全程没有压栈/归还。浏览器实测能归还，靠的是 PrimeVue 自身的焦点管理，
// 与其余弹窗（open*/close* 成对、显式归还）不一致 —— 一旦库行为变化就会退化。
//
// 修法：store 提供 openQuickSearch / closeQuickSearch，打开时 rememberFocusForModal，
// 组件在 @after-hide 的下一帧调 restoreFocusAfterModal。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const store = readFileSync(path.join(SRC, 'store.js'), 'utf8');
const qs = readFileSync(path.join(SRC, 'components', 'QuickSearch.vue'), 'utf8');
const app = readFileSync(path.join(SRC, 'App.vue'), 'utf8');

describe('快速搜索的焦点处理', () => {
  it('store 必须提供成对的 open/close，并在 open 时压栈', () => {
    expect(store, '缺 openQuickSearch').toMatch(/export function openQuickSearch\(\) \{\s*rememberFocusForModal\(\)/);
    expect(store, '缺 closeQuickSearch').toMatch(/export function closeQuickSearch\(\)/);
  });

  it('键盘与按钮都必须走 open/close', () => {
    expect(store, 'Ctrl+K 仍直接翻转布尔值').toMatch(/closeQuickSearch\(\); else openQuickSearch\(\)/);
    // 只约束入口处的直接翻转；store 内部的赋值与组件 v-model setter 属实现细节。
    const escBlock = store.slice(store.indexOf("if (e.key === 'Escape')"));
    expect(escBlock.slice(0, 400), 'Esc 仍直接置 false').not.toMatch(/\{ store\.quickSearchOpen = false; return; \}/);
    expect(app, '头部按钮仍直接置 true').not.toMatch(/store\.quickSearchOpen = true/);
  });

  it('组件必须在 after-hide 的下一帧归还焦点', () => {
    expect(qs, 'Dialog 缺 after-hide 归还').toMatch(/@after-hide="returnFocus"/);
    expect(qs, 'returnFocus 未调用 restoreFocusAfterModal').toMatch(/function returnFocus[\s\S]{0,120}?restoreFocusAfterModal\(\)/);
  });

  it('反向断言：三个文件都被读到（防路径写错导致空转）', () => {
    for (const [name, s] of [['store.js', store], ['QuickSearch.vue', qs], ['App.vue', app]]) {
      expect(s.length, name + ' 内容异常短').toBeGreaterThan(2000);
    }
  });
});
