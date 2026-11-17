// @vitest-environment node
//
// heatmap-emptiness-uses-active-hours.test.js —— 热图空态判据必须看「活跃小时」而非「行数」（2026-11-17 第 154 轮）
//
// 真实缺陷：
//
//   <div v-if="heatRows.length" class="heatmap">      ← 恒真
//
//   heatRows 来自 `heatmap.days`，后端**总会返回近 N 天的 N 个对象**
//   （hours 全 0 也是有效数据）⇒ `heatRows.length` 永远是 N ⇒ 永远走 v-if 分支。
//
//   后果：7 天没活动时，用户看到一片**全空的热图网格**，
//   而 v-else 的「暂无在线时段数据（需要几天的上下线记录）」永远不出现。
//
//   实测数据：user-location 事件最后一次是 2026-11-09（8 天前），
//   而 heatmap 仍返回 7 个 day 对象（hours 全 0）⇒ 空网格。
//
// 修法：改用 `heatTotal`（已算出的活跃小时数，0 表示真没数据）。
//
// 判据：
//   1. v-if 必须用 heatTotal，不得用 heatRows.length
//   2. 反向断言：heatTotal 的计算必须存在（不能删掉它绕过）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/ChartsView.vue'), 'utf8');

describe('热图空态判据', () => {
  it('v-if 必须用 heatTotal（活跃小时数），不得用 heatRows.length', () => {
    expect(src.length, 'ChartsView.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(2000);
    expect(src, '热图仍用 heatRows.length 判断 ⇒ 全 0 时显示空网格而非提示').not.toMatch(/v-if="heatRows\.length"/);
    expect(src, '缺少基于活跃小时数的判据').toMatch(/v-if="heatTotal"/);
  });

  it('反向断言：heatTotal 的计算仍在（不能删掉它绕过）', () => {
    expect(src, 'heatTotal 定义被删了 ⇒ 这条护栏失去意义').toMatch(/const heatTotal\s*=\s*computed/);
  });
});