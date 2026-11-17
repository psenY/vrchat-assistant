// @vitest-environment node
//
// allsettled-all-failed-reported.test.js —— allSettled 全失败必须提示（2026-11-17 第 125 轮）
//
// 真实缺陷（ChartsView）：
//
//   const settled = await Promise.allSettled([get('/stats'), get('/game-sessions'), get('/activity-heatmap')]);
//   if (settled[0].status === 'fulfilled') stats.value = settled[0].value || {};
//   } catch { /* 单接口失败保留旧值 */ }
//
// `Promise.allSettled` 永不 reject ⇒ 那个 catch 永远不执行。
// 三个接口全部失败时：loading 正常关闭、保留旧值/空图表、界面毫无提示
// ⇒ 看起来像「加载成功了但没数据」。
//
// 与第 101 轮修的是同一类问题（加载失败显示成「暂无」），只是形态不同：
// 那里是 catch 把失败写成空数组，这里是 allSettled 把失败吞成 status:'rejected'。
//
// 修法：显式统计 fulfilled 数量，0 个时报 error（带原始原因），部分失败报 warn。
//
// 判据：
//   1. 必须有 okCount === 0 的判断 + error toast
//   2. error toast 必须拼上原始原因（元护栏 error-message-consistency 要求）
//   3. 部分失败必须有 warn

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/ChartsView.vue'), 'utf8');

describe('allSettled 全失败必须报告', () => {
  it('必须统计 fulfilled 数量', () => {
    expect(src.length, 'ChartsView.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(2000);
    expect(src, '缺 okCount 统计').toMatch(/const okCount = settled\.filter/);
  });

  it('全失败必须 error toast 且带原始原因', () => {
    const idx = src.indexOf('okCount === 0');
    expect(idx, '缺 okCount === 0 判断').toBeGreaterThan(-1);
    const block = src.slice(idx, idx + 500);
    expect(block, '全失败必须 toast error').toMatch(/toast\([^)]*'error'\)/);
    expect(block, 'error toast 必须拼上原始错误原因').toMatch(/\+\s*why/);
  });

  it('部分失败必须有 warn', () => {
    expect(src, '部分失败缺 warn 提示').toMatch(/okCount < settled\.length[\s\S]{0,300}?'warn'/);
  });
});