// @vitest-environment node
// BOOTH 详情弹窗关闭后必须把焦点还给打开它的元素（2026-11-24）
//
// 浏览器实测：键盘用户点开详情 → Esc 关闭后焦点落在 body，
// 再想打开下一个素材得从头 Tab。修法：打开前 rememberFocusForModal()，
// 关闭后（after-hide 的下一帧）restoreFocusAfterModal()——
// 延一帧是因为 PrimeVue 在 after-hide 之后还会把焦点摆回弹窗的 Close 按钮。
//
// 实测结果（本地构建，真实 Esc 按键）：dialogVisible=false、
// activeElement 的 aria-label 为「详情」且位于主区内。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const vue = readFileSync(path.join(SRC, 'views', 'BoothView.vue'), 'utf8');

describe('BOOTH 弹窗焦点归还', () => {
  it('打开详情前必须记住来源焦点', () => {
    expect(vue, 'openDetail 前未调用 rememberFocusForModal').toMatch(/async function openDetail[\s\S]{0,300}?rememberFocusForModal\(\)/);
  });

  it('关闭后必须归还焦点（经 returnFocus 延一帧）', () => {
    expect(vue, 'Dialog 缺 after-hide 归还').toMatch(/@after-hide="returnFocus\(\)"/);
    expect(vue, 'returnFocus 未调用 restoreFocusAfterModal').toMatch(/function returnFocus[\s\S]{0,200}?restoreFocusAfterModal\(\)/);
  });

  it('反向断言：读到的源码长度合理（防解析失败后静默通过）', () => {
    expect(vue.length, 'BoothView.vue 内容异常短 ⇒ 判据可能失效').toBeGreaterThan(3000);
    const store = readFileSync(path.join(SRC, 'store.js'), 'utf8');
    expect(store.length, 'store.js 内容异常短').toBeGreaterThan(3000);
  });

  it('反向断言：两个导出确实存在（防导入不存在的名字）', () => {
    const store = readFileSync(path.join(SRC, 'store.js'), 'utf8');
    expect(store, 'store.js 未导出 rememberFocusForModal').toMatch(/export function rememberFocusForModal/);
    expect(store, 'store.js 未导出 restoreFocusAfterModal').toMatch(/export function restoreFocusAfterModal/);
    expect(vue, 'BoothView 未导入这两个函数').toMatch(/import \{[^}]*rememberFocusForModal[^}]*\} from '\.\.\/store\.js'/);
  });
});
