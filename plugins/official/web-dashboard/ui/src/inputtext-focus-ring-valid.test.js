// @vitest-environment node
//
// inputtext-focus-ring-valid.test.js —— 输入框焦点环变量不得被 PrimeVue 关掉（2026-11-17 第 248 轮）
//
// 真实缺陷（键盘走查实测）：
//
//   PrimeVue 把 --p-inputtext-focus-ring-{width,style,color} 设为 0 / none / transparent，
//   而 `.p-inputtext:enabled:focus` 的特异性高于自定义的 `.p-inputtext:focus-visible`。
//   ⇒ 输入框聚焦时 outline 是 `0px none transparent`、borderColor 不变
//   ⇒ **键盘用户看不出输入框被聚焦**（三级 Tab 走查中发现的唯一一处）。
//
// 修复需要两步：
//   ① 覆盖那三个变量（且必须用 html:root —— 普通 :root 会被 Aura preset 后注入覆盖）
//   ② 自定义 :focus-visible 规则补全 outline 三要素（原规则只写 outline-color，无效）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

describe('输入框焦点环', () => {
  it('三个 ring 变量必须在 html:root 里被覆盖成有效值', () => {
    // 必须是 html:root（不是裸 :root）—— 否则被 Aura preset 覆盖
    const m = css.match(/html:root\s*\{([^}]*)\}/);
    expect(m, '找不到 html:root 覆盖块').toBeTruthy();
    const body = m[1];

    expect(body, '缺 ring-width 覆盖').toMatch(/--p-inputtext-focus-ring-width:\s*\d+px/);
    expect(body, '缺 ring-style 覆盖').toMatch(/--p-inputtext-focus-ring-style:\s*solid/);
    expect(body, '缺 ring-color 覆盖').toMatch(/--p-inputtext-focus-ring-color:\s*#[0-9a-fA-F]{6}/);

    // 不得是无效值
    expect(body, 'ring-width 不得为 0').not.toMatch(/--p-inputtext-focus-ring-width:\s*0\s*;/);
    expect(body, 'ring-style 不得为 none').not.toMatch(/--p-inputtext-focus-ring-style:\s*none/);
    expect(body, 'ring-color 不得为 transparent').not.toMatch(/--p-inputtext-focus-ring-color:\s*transparent/);
  });

  it('自定义 :focus-visible 规则必须补全 outline 三要素', () => {
    // 原规则只有 outline-color ⇒ 无效（outline-style 仍是 none）
    const rule = css.match(/\.p-inputtext:focus-visible[^{]*\{([^}]*)\}/);
    expect(rule, '缺 .p-inputtext:focus-visible 规则').toBeTruthy();
    const body = rule[1];
    expect(body, '缺 outline-width（只写 outline-color 不生效）').toMatch(/outline:\s*2px/);
    expect(body, '缺 outline-style').toMatch(/outline:\s*2px\s+solid/);
  });

  it('反向断言：style.css 本体正常（防文件被清空）', () => {
    expect(css.length, 'style.css 异常短').toBeGreaterThan(20000);
    expect(css, '缺 :root').toMatch(/:root \{/);
    expect(css, '缺 p-inputtext 基础规则').toContain('.p-inputtext');
  });
});