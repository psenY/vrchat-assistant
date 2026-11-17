// @vitest-environment node
//
// safe-mode-badge-explainable.test.js —— 安全模式徽标必须可解释（2026-11-17 第 190 轮）
//
// 背景：安全模式下所有破坏性操作被拦截。页脚有「安全模式」徽标告知用户，
// 但说明只放在 `title` 属性里 —— **移动端没有 hover，看不到**。
//
// 实测（修复前，360px）：
//   徽标存在且可见（63×16px），但是 SPAN + cursor:auto + 无 onclick
//   ⇒ 触摸用户只看到「安全模式」四个字，不知道它拦了什么
//
// 修法：加 role=button + tabindex=0 + aria-label + v-clickable 弹 toast 说明。
// 桌面保留 title（hover 更快）。
//
// 实测（修复后，360px）：
//   点徽标 => toast「安全模式：删除 / 移除 / 退出等破坏性操作已被拦截。
//              要执行请先关闭 VRC_MONITOR_SAFE_MODE 并重启服务。」  ✓
//
// 判据：
//   1. 徽标必须有 role=button（让屏幕阅读器知道可操作）
//   2. 必须有 tabindex=0（键盘可达）
//   3. 必须有 aria-label（可读名）
//   4. 反向断言：v-if="store.safeMode" 仍在（不能靠删徽标绕过）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'App.vue'), 'utf8');

describe('安全模式徽标可解释', () => {
  it('徽标必须有 role/tabindex/aria-label 且可点击展开说明', () => {
    expect(src.length, 'App.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(5000);

    const idx = src.indexOf('safe-badge');
    expect(idx, '找不到 safe-badge').toBeGreaterThan(-1);
    const seg = src.slice(idx, idx + 500);

    expect(seg, '缺 role=button（屏幕阅读器不知道可操作）').toMatch(/role="button"/);
    expect(seg, '缺 tabindex=0（键盘不可达）').toMatch(/tabindex="0"/);
    expect(seg, '缺 aria-label（无可读名）').toMatch(/aria-label=/);
    expect(seg, '缺 v-clickable（点了没反应）').toMatch(/v-clickable/);
  });

  it('反向断言：徽标仍在 store.safeMode 条件下显示', () => {
    expect(src, '安全模式徽标被删了 ⇒ 用户完全不知情').toMatch(/v-if="store\.safeMode"/);
  });
});