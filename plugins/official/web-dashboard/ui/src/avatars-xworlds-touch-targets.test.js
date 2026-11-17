// @vitest-environment node
//
// avatars-xworlds-touch-targets.test.js —— 模型卡与 X 博主的触控目标（2026-11-17 第 255 轮）
//
// 真实缺陷（扫全部 23 视图时发现）：
//
//   1. AvatarsView：<button class="av-card"> 内部又套了 v-clickable 的 <b class="ac-name">
//      ⇒ 原生 button 内嵌 role=button（HTML 规范禁止），且动作与外层完全相同（多余）；
//      实测 17px 高（WCAG 2.2 AA 2.5.8 要求 24×24）
//   2. AvatarsView：.av-author（可点的作者名）只有 15px 高
//   3. XWorldsView：.xc-remove（移除博主按钮）22×28 —— 宽度不足 24
//
// 修法：
//   .ac-name 去掉 v-clickable（外层已 openAvatar）
//   .av-author 加 min-height: 24px
//   .xc-remove 加 min-width: 24px

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const av = readFileSync(path.join(SRC, 'views/AvatarsView.vue'), 'utf8');
const xw = readFileSync(path.join(SRC, 'views/XWorldsView.vue'), 'utf8');

describe('模型卡与 X 博主触控目标', () => {
  it('.ac-name 不得有 v-clickable（外层 av-card 已可点）', () => {
    const m = av.match(/<b[^>]*class="ac-name"[^>]*>/);
    expect(m, '找不到 .ac-name').toBeTruthy();
    expect(m[0], '.ac-name 又加了 v-clickable ⇒ 与 av-card 形成嵌套 role=button').not.toMatch(/v-clickable/);
  });

  it('.av-author 必须有 min-height: 24px', () => {
    const m = av.match(/\.av-author\s*\{([^}]*)\}/);
    expect(m, '找不到 .av-author').toBeTruthy();
    expect(m[1], '.av-author 缺 min-height（实测 15px）').toMatch(/min-height:\s*2[4-9]px/);
  });

  it('.xc-remove 必须有 min-width: 24px 与 min-height', () => {
    const m = xw.match(/\.xc-remove\s*\{([^}]*)\}/);
    expect(m, '找不到 .xc-remove').toBeTruthy();
    expect(m[1], '.xc-remove 缺 min-width（实测 22px）').toMatch(/min-width:\s*2[4-9]px/);
    expect(m[1], '.xc-remove 缺 min-height').toMatch(/min-height:\s*2[4-9]px/);
  });

  it('反向断言：两个视图本体正常（防文件被清空）', () => {
    expect(av.length, 'AvatarsView.vue 异常短').toBeGreaterThan(8000);
    expect(xw.length, 'XWorldsView.vue 异常短').toBeGreaterThan(3000);
    expect(av, '缺 openAvatar 调用').toContain('openAvatar');
    expect(xw, '缺 removeCreator').toContain('removeCreator');
  });
});