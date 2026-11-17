// @vitest-environment node
//
// chart-values-reachable-on-mobile.test.js —— 图表数值不能只在 title 里（2026-11-17 第 191 轮）
//
// 真实缺陷（实测复现，360px）：
//
//   <div class="bar-fill" :title="h.label + ' · ' + h.value + ' 次'"></div>
//   <div class="day-col" :title="d.day + ' · ' + d.count + ' 条'">
//
//   bar-fill 的 textContent 为空；day-col 的可见文字只有日期。
//   ⇒ **数值只在 title 属性里，移动端无 hover 完全看不到。**
//
//   实测：
//     bar  title="00:00 · 10 次"  textContent=""        ← 数值 10 不可见
//     day  title="2026-11-10 · 180 条"  visibleText="11/10"  ← 数值 180 不可见
//
// 修法：加 .bar-val / .day-val 可见标签，桌面用 @media 隐藏（保留 title hover）。
//
// 实测（修复后）：
//   360px：bar-val 显示（10 / 9 / 12 / 17），day-val 显示（172 / 1246 / 919），无横向溢出
//   1280px：display: none（桌面靠 title）
//
// 判据：
//   1. 模板里必须有 .bar-val / .day-val
//   2. 必须有 @media 控制在窄屏显示
//   3. 反向断言：title 仍在（桌面 hover 仍需）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/ChartsView.vue'), 'utf8');

describe('图表数值移动端可达', () => {
  it('必须有可见数值标签', () => {
    expect(src.length, 'ChartsView 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(4000);
    expect(src, '缺 .bar-val（小时柱数值不可见）').toMatch(/class="bar-val"/);
    expect(src, '缺 .day-val（日柱数值不可见）').toMatch(/class="day-val"/);
  });

  it('必须用 @media 控制在窄屏显示', () => {
    expect(src, '@media max-width 控制缺失（桌面也会显示，视觉拥挤）').toMatch(/@media \(max-width: 900px\)[^{]*\{[^}]*\.bar-val/);
  });

  it('反向断言：title 仍在（桌面 hover 仍需）', () => {
    expect(src, 'title 被删了 ⇒ 桌面失去 hover 提示').toMatch(/:title="h\.label \+ ' · ' \+ h\.value/);
    expect(src, 'title 被删了（day）').toMatch(/:title="d\.day \+ ' · ' \+ d\.count/);
  });
});