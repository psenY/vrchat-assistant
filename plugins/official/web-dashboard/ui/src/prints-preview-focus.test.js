// @vitest-environment node
// 相册预览弹窗关闭后必须把焦点还给打开它的缩略图（2026-11-24）
//
// 与 BOOTH 详情同一类缺陷：BoothView 修完后逐一检查其余 <Dialog>，
// PrintsView 的预览弹窗也完全没接焦点栈。修法相同：
// 打开前 rememberFocusForModal()，@after-hide 的下一帧调 restoreFocusAfterModal()
// （PrimeVue 在 after-hide 之后还会把焦点摆回弹窗的 Close 按钮）。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const vue = readFileSync(path.join(SRC, 'views', 'PrintsView.vue'), 'utf8');

describe('相册预览的焦点归还', () => {
  it('打开预览前必须记住来源焦点', () => {
    expect(vue, 'openPreview 未调用 rememberFocusForModal').toMatch(/function openPreview[\s\S]{0,120}?rememberFocusForModal\(\)/);
  });

  it('关闭后必须归还焦点（after-hide 下一帧）', () => {
    expect(vue, '预览 Dialog 缺 after-hide 归还').toMatch(/@after-hide="returnFocus"/);
    expect(vue, 'returnFocus 未调用 restoreFocusAfterModal').toMatch(/function returnFocus[\s\S]{0,120}?restoreFocusAfterModal\(\)/);
  });

  it('反向断言：源码长度合理（防解析失败后静默通过）', () => {
    expect(vue.length, 'PrintsView.vue 内容异常短').toBeGreaterThan(3000);
    const store = readFileSync(path.join(SRC, 'store.js'), 'utf8');
    expect(store, 'store.js 未导出焦点助手').toMatch(/export function (rememberFocusForModal|restoreFocusAfterModal)/);
  });
});
