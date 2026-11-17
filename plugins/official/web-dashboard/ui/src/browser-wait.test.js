// @vitest-environment node
//
// browser-wait.test.js —— 轮询等待工具的行为约束（2026-11-17 第 183 轮）
//
// 为什么需要这个工具：第 182 轮我用固定 6000ms 等搜索结果，误判「搜索无结果」。
// 这是同类错误的第 9 次（88/104/111/115/118/134/149/150/182）。
//
// 固定 sleep 的根本问题：它只能覆盖「我知道要等多久」，
// 而网络请求 / Vue 更新 / 图片解码的耗时都是变化的。

import { describe, it, expect } from 'vitest';
// ui/src → ui → web-dashboard → official → plugins → repo 根 = 5 层
import { waitFor, waitForCount, waitForGone, waitForPresent } from '../../../../../scripts/browser-wait.mjs';

describe('waitFor', () => {
  it('条件很快成立时立即返回（不空等）', async () => {
    let ready = false;
    setTimeout(() => { ready = true; }, 120);
    const t0 = Date.now();
    const r = await waitFor(() => ready, 5000);
    const elapsed = Date.now() - t0;
    expect(r.ok, '条件成立了却报失败').toBe(true);
    // 关键：不应等到 timeout（5s），而应在条件成立后 ~120-300ms 内返回
    expect(elapsed, '条件已成立仍在空等（elapsed=' + elapsed + 'ms）').toBeLessThan(1000);
  });

  it('条件永不成立时在 timeout 后返回 ok:false', async () => {
    const t0 = Date.now();
    const r = await waitFor(() => false, 600);
    const elapsed = Date.now() - t0;
    expect(r.ok, '条件没成立却报成功').toBe(false);
    expect(elapsed, 'timeout 没生效（elapsed=' + elapsed + 'ms）').toBeGreaterThanOrEqual(600);
    expect(elapsed, '超时太久（elapsed=' + elapsed + 'ms）').toBeLessThan(2000);
  });

  it('predicate 抛错时不崩，继续轮询到超时', async () => {
    const r = await waitFor(() => { throw new Error('boom'); }, 400);
    expect(r.ok).toBe(false);
    expect(String(r.lastValue), '没把异常记进 lastValue').toContain('boom');
  });

  it('返回实际耗时（可用于诊断慢在哪）', async () => {
    let n = 0;
    const r = await waitFor(() => ++n >= 3, 5000);
    expect(r.ok).toBe(true);
    expect(typeof r.ms, 'ms 必须是数字').toBe('number');
    // 实测下界：predicate 每轮调一次、interval=200ms，`++n >= 3` 至少要轮询 3 次
    // ⇒ 至少经过 2 个间隔 ≈ 400ms。取保守 300ms（meta-guard 会拒绝对 0 的下界）。
    expect(r.ms, 'ms 明显偏小（没有真的轮询？ms=' + r.ms + '）').toBeGreaterThanOrEqual(300);
  });
});

describe('便捷包装', () => {
  it('waitForCount / waitForGone / waitForPresent 存在且是函数', () => {
    expect(typeof waitForCount).toBe('function');
    expect(typeof waitForGone).toBe('function');
    expect(typeof waitForPresent).toBe('function');
  });
});