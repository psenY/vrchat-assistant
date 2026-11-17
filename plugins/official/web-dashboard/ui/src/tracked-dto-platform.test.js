// @vitest-environment node
//
// tracked-dto-platform.test.js —— 追踪 DTO 必须带 platform（2026-11-17 第 150 轮）
//
// 真实缺陷（实测复现）：
//
//   TrackedView.vue:293 读 `x.platform` 渲染平台图标：
//     <i v-if="platformIcon(x.platform)" class="pi fc-plat" :class="platformIcon(x.platform)">
//
//   而 `dashboard.trackedNonFriends` 的 SELECT 是**显式清单**，没取 platform：
//     SELECT t.user_id, t.display_name, ... t.memo, t.trust_level   ← 无 platform
//
//   ⇒ tracked DTO 无此字段 ⇒ 追踪页的平台图标永远不显示。
//
//   讽刺的是那条 SQL 上方的注释就写着「SELECT 是显式清单 ⇒ 新列必须显式加」。
//
// 生产验证：
//
//   修复前  tracked DTO 11 个字段，无 platform
//   修复后  tracked DTO 12 个字段，有 platform（13/15 条有值：android / standalonewindows）
//
// 判据：
//   1. trackedNonFriends 的 SELECT 必须包含 t.platform
//   2. 反向断言：TrackedView 仍读 x.platform（不能靠删功能绕过）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const svc = readFileSync(path.join(REPO, 'core/dashboard-services.js'), 'utf8');
const view = readFileSync(path.join(SRC, 'views/TrackedView.vue'), 'utf8');

describe('追踪 DTO 的 platform 字段', () => {
  it('trackedNonFriends 的 SELECT 必须取 platform', () => {
    const i = svc.indexOf("'dashboard.trackedNonFriends'");
    expect(i, '找不到 trackedNonFriends 服务').toBeGreaterThan(-1);
    const body = svc.slice(i, i + 1200);
    expect(body, 'SELECT 没取 t.platform ⇒ 追踪页平台图标永不显示').toMatch(/t\.platform/);
  });

  it('反向断言：TrackedView 仍读 x.platform', () => {
    expect(view, 'TrackedView 不再读 x.platform ⇒ 这条护栏失去意义').toMatch(/x\.platform/);
  });
});