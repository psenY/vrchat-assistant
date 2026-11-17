// @vitest-environment node
//
// notifications-touch-targets.test.js —— 通知行的可点文本必须 ≥24px（2026-11-17 第 254 轮）
//
// 真实缺陷（768px 实测）：
//
//   .nt-name（可点名字）19px 高、.nt-msg-clamp（可点消息正文）16px 高，
//   而 .nt-row 本身不可点 ⇒ 这两个是**唯一**的可点入口。
//   WCAG 2.2 AA 2.5.8 要求 24×24（都是 block 元素，不享受行内文本豁免）。
//
// 修法：min-height: 24px（+.nt-msg-clamp 加 padding 4px 0，保持 2 行截断）。

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const vue = readFileSync(path.join(SRC, 'views/NotificationsView.vue'), 'utf8');

describe('通知行触控目标', () => {
  it('.nt-name 必须有 min-height: 24px', () => {
    const m = vue.match(/\.nt-name\s*\{([^}]*)\}/);
    expect(m, '找不到 .nt-name').toBeTruthy();
    expect(m[1], '.nt-name 缺 min-height（实测 19px）').toMatch(/min-height:\s*2[4-9]px/);
  });

  it('.nt-msg-clamp 必须有 min-height: 24px', () => {
    const m = vue.match(/\.nt-msg-clamp\s*\{([^}]*)\}/);
    expect(m, '找不到 .nt-msg-clamp').toBeTruthy();
    expect(m[1], '.nt-msg-clamp 缺 min-height（实测 16px）').toMatch(/min-height:\s*2[4-9]px/);
  });

  it('通知图片必须有非空 alt（可访问名）', () => {
    // 原写法 alt="" ⇒ 读屏跳过，但有 v-clickable 就应有名字
    const imgs = [...vue.matchAll(/<img[^>]*class="nt-img"[^>]*>/g)].map((m) => m[0]);
    expect(imgs.length, '找不到 nt-img（判据失效）').toBeGreaterThanOrEqual(1);
    const bad = imgs.filter((t) => /\balt=""/.test(t));
    expect(bad.length, '通知图片 alt 为空 ⇒ 读屏用户不知这张图是什么').toBe(0);
  });

  it('反向断言：NotificationsView 本体正常（防文件被清空）', () => {
    expect(vue.length, 'NotificationsView.vue 异常短').toBeGreaterThan(8000);
    expect(vue, '缺 toggleMsg').toContain('toggleMsg');
  });
});