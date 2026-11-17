// @vitest-environment node
//
// invite-notifications-actionable.test.js —— 邀请通知必须可接受/拒绝（2026-11-17 第 157 轮）
//
// 真实缺陷：
//
//   模板只对 friendRequest 显示接受/拒绝：
//     <template v-if="kindOf(x) === 'friendRequest'"> 接受/拒绝 </template>
//     <template v-else> 标为已读/隐藏 </template>
//
//   而 kindOf 能识别 invite / requestInvite / group 等类型 ⇒ 这些通知**只能标已读或隐藏**。
//
//   用户收到「邀请」通知，看到的是：可以已读、可以隐藏，但**不能接受**。
//
//   后端早就有 /api/dashboard/notifications/invite-response
//   （PUT /invite/{id}/response，responseSlot 0=接受 1=拒绝），前端从未调用。
//
// 修法：
//   1. 模板：friendRequest / invite / requestInvite 都显示接受/拒绝（按钮文案按类型区分）
//   2. act()：邀请类走 invite-response，其余走 notification-action
//
// 判据：
//   1. 模板的接受/拒绝分支必须覆盖 invite
//   2. act() 必须按类型分流到两个端点
//   3. 反向断言：friendRequest 分支仍在（不能只顾邀请）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/NotificationsView.vue'), 'utf8');

describe('邀请通知可操作', () => {
  it('模板的接受/拒绝分支必须覆盖 invite', () => {
    expect(src.length, 'NotificationsView.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(4000);
    // 找到含 accept 按钮的 template v-if
    const idx = src.indexOf("act(x, 'accept')");
    expect(idx, '找不到接受按钮').toBeGreaterThan(-1);
    const block = src.slice(Math.max(0, idx - 700), idx);
    expect(block, '接受/拒绝按钮的分支条件没覆盖 invite').toMatch(/kindOf\(x\) === 'invite'/);
  });

  it('act() 必须按类型分流到 invite-response', () => {
    // ⚠️ 不能只查字符串存在：把 url 写死成 notification-action 后，
    // paylo 里的 isInvite 还在 ⇒ 「存在性」判据仍会通过（变异实测抓到这个盲点）。
    // 必须断言「url 由 isInvite 三元决定」这个结构。
    expect(src, '缺 invite-response 端点').toMatch(/notifications\/invite-response/);
    expect(src, 'URL 必须由 isInvite 三元决定（不能写死）').toMatch(/const url = isInvite \? *'\/api\/dashboard\/notifications\/invite-response' : /);
    expect(src, 'payload 必须按 isInvite 分流').toMatch(/const payload = isInvite/);
  });

  it('反向断言：friendRequest 分支仍在', () => {
    expect(src, 'friendRequest 分支被删了 ⇒ 好友请求无法接受').toMatch(/kindOf\(x\) === 'friendRequest'/);
  });
});