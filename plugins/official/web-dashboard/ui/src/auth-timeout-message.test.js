// @vitest-environment node
// 超时与服务未启动必须分开说（2026-11-24）
//
// 实测：页面能打开、只是鉴权接口挂住时，AbortSignal.timeout 抛 "signal timed out"，
// 原来落到兜底文案「无法连接服务（请确认服务已启动后再试）」—— 服务明明起着，
// 用户会去白折腾重启。现在单独识别超时并给对应说明。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const app = readFileSync(path.join(SRC, 'App.vue'), 'utf8');

describe('鉴权失败文案', () => {
  it('必须单独识别超时', () => {
    // 2026-11-24：只断言「isTimeout 存在」不够 —— 把它写成 const isTimeout = false
    // 仍会通过（变异实测 caught: False）。必须钉住它真的由错误文案推导。
    expect(app, '缺超时判定').toMatch(/const isTimeout = \/[^/]+\/i\.test\(msg\)/);
    expect(app, '缺超时文案').toContain('服务响应超时');
    // 超时分支必须排在「网络不可达」判断之前，否则 "signal timed out" 会被当成网络不可达。
    const idxTimeout = app.indexOf('const isTimeout');
    const idxFetch = app.indexOf('/Failed to fetch|NetworkError|Load failed/i');
    expect(idxTimeout, '找不到超时判定位置').toBeGreaterThan(-1);
    expect(idxFetch, '找不到网络不可达判定').toBeGreaterThan(-1);
    expect(idxTimeout, '超时判定必须排在网络判定之前').toBeLessThan(idxFetch);
  });

  it('网络不可达与 HTTP 错误文案仍保留', () => {
    expect(app).toContain('无法连接服务：网络不可达');
    expect(app).toContain('无法连接服务：服务返回了错误状态');
  });

  it('反向断言：App.vue 被读到且仍保留登录门', () => {
    expect(app.length, 'App.vue 内容异常短').toBeGreaterThan(10000);
    expect(app, '登录门不见了').toContain('loginView.value = true');
  });
});
