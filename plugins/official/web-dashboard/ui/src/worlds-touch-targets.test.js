// @vitest-environment node
//
// worlds-touch-targets.test.js —— 世界视图的可点元素不得嵌套、不得小于 24px（2026-11-17 第 253 轮）
//
// 真实缺陷（768px 实测）：
//
//   1. .fws-name 是 <b role=button>，只有 687×19 —— display:block 不享受
//      WCAG 2.2 AA 的「行内文本链接」豁免（2.5.8 要求 24×24）
//   2. .ws-name 同样 339×19，**且在 .ws-card（已有 v-clickable）内部**
//      ⇒ 嵌套两层 role=button，点击语义重复
//
// 修法：
//   .fws-name 加 min-height: 24px + flex 居中
//   .ws-name 去掉 v-clickable（整卡已是可点目标）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const vue = readFileSync(path.join(SRC, 'views/WorldsView.vue'), 'utf8');

describe('世界视图可点元素', () => {
  it('.fws-name 必须有 min-height: 24px（可点区域达标）', () => {
    const m = vue.match(/\.fws-name\s*\{([^}]*)\}/);
    expect(m, '找不到 .fws-name 规则').toBeTruthy();
    expect(m[1], '.fws-name 缺 min-height（实测只有 19px 高）').toMatch(/min-height:\s*2[4-9]px/);
  });

  it('.ws-name 不得有自己的 v-clickable（外层 .ws-card 已可点）', () => {
    const m = vue.match(/<b[^>]*class="ws-name"[^>]*>/);
    expect(m, '找不到 .ws-name 元素').toBeTruthy();
    expect(m[0], '.ws-name 又加了 v-clickable ⇒ 与 .ws-card 形成嵌套 role=button').not.toMatch(/v-clickable/);
  });

  it('外层 .ws-card 必须仍可点（防为过检查把两处都删了）', () => {
    const m = vue.match(/<div[^>]*class="ws-card"[^>]*>/);
    expect(m, '找不到 .ws-card').toBeTruthy();
    expect(m[0], '.ws-card 不可点 ⇒ 世界卡片无法打开').toMatch(/v-clickable|@click/);
  });

  it('反向断言：WorldsView 本体正常（防文件被清空）', () => {
    expect(vue.length, 'WorldsView.vue 异常短').toBeGreaterThan(8000);
    expect(vue, '缺 openWorld 调用').toContain('openWorld');
  });
});