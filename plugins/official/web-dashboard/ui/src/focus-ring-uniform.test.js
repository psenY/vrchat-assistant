// @vitest-environment node
// 焦点环粗细必须全站统一（2026-11-24）
//
// 实测：导航 .nav-item 聚焦是 2px，而 PrimeVue .p-button 聚焦只有 1px —— 同一页面两种焦点粗细。
// 根因：Aura preset 里也有一个 .p-button:focus-visible，与本文件那条同特异性，
// 但 preset 注入在本文件之后 ⇒ 后者胜出（实测 outlineWidth 1px）。
// 修法：写 html:root .p-button:focus-visible 提高特异性直接给 outline；
// 不走 --p-button-focus-ring-* 令牌，因为那三个变量不是本仓库定义的，
// 登记进去会被 design-tokens 的未定义/死令牌检查判红。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

describe('焦点环统一', () => {
  it('按钮焦点环必须有高特异性规则覆盖 preset', () => {
    const m = css.match(/html:root \.p-button:focus-visible\s*\{([^}]*)\}/);
    expect(m, '缺 html:root .p-button:focus-visible ⇒ preset 的 1px 会赢').toBeTruthy();
    expect(m[1], '按钮焦点环宽度不是 2px').toMatch(/outline:\s*2px solid var\(--accent\)/);
  });

  it('原生按钮规则仍在（导航/工具栏靠它）', () => {
    expect(css, '缺 button:focus-visible 全站规则').toMatch(/button:focus-visible,\s*a\[href\]:focus-visible/);
  });

  it('反向断言：style.css 被读到且含输入框焦点环', () => {
    expect(css.length, 'style.css 内容异常短').toBeGreaterThan(20000);
    expect(css, '缺输入框焦点环令牌').toContain('--p-inputtext-focus-ring-width');
  });
});
