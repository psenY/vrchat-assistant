// @vitest-environment node
//
// no-dead-vrc-status.test.js —— vrcStatus 死字段已清理（2026-11-17 第 158 轮）
//
// 背景：`store.vrcStatus` 曾是死字段：
//   · overview 从不返回 vrcStatus / status
//     （实测 keys = auth / ws / friendState / db / plugins / safeMode / uptime）
//   · 因此两处赋值永不生效，值永远是初始的 null
//   · 新 UI 模板从未显示它（旧版 client/js/app.js 曾显示 `VRC {{store.vrcStatus||'—'}}`）
//   · /api/dashboard/vrc-status 端点在本环境实测 fetch failed（status.vrchat.com 不可达）
//
// 第 158 轮删掉了字段声明与两处赋值。
//
// 判据：
//   1. store.js 不得再有 `vrcStatus:` 字段声明
//   2. store.js 不得再有对它的赋值
//   3. 反向断言：/vrc-status 端点仍在（可能其他网络环境可用，删了会破坏外部调用方）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const store = readFileSync(path.join(SRC, 'store.js'), 'utf8');

describe('vrcStatus 死字段', () => {
  it('store.js 不得再声明 vrcStatus 字段', () => {
    expect(store.length, 'store.js 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(10000);
    expect(store, 'vrcStatus 字段声明又回来了（overview 不提供该字段）').not.toMatch(/^\s*vrcStatus:\s*null/m);
  });

  it('store.js 不得再对 vrcStatus 赋值', () => {
    expect(store, 'vrcStatus 赋值又回来了（永不会生效）').not.toMatch(/store\.vrcStatus\s*=/);
  });

  it('反向断言：/vrc-status 端点仍在（外部调用方可能依赖）', () => {
    const idx = readFileSync(path.join(REPO, 'plugins/official/web-dashboard/index.js'), 'utf8');
    expect(idx, 'vrc-status 端点被删了 ⇒ 外部调用方会 404').toMatch(/\/api\/dashboard\/vrc-status/);
  });
});