/**
 * test/event-pipeline-user-payload.test.mjs —
 *   WS 事件 user 载荷的兜底与「缺失可见化」回归测试
 *
 * 背景：
 *   VRChat 2026.4.1 改过 WebSocket（官方原文 "Improved websocket connection
 *   stability"）。项目里 friend-update 的资料 diff 依赖 event.content.user；
 *   一旦 VRChat 把 user 载荷挪到别的位置，diff 整段跳过 ⇒
 *   「更换模型 / 改简介 / 改状态」整类事件**静默归零**
 *   （不报错、不写日志，只是永远不再产生这类事件——最坏的一种失效）。
 *
 * 本测试锁住：
 *   1. pickUserPayload 的三条候选路径都能命中
 *   2. 三条候选都不成立时返回 null（而不是把事件元数据当 user）
 *   3. content 自身作为候选时，必须有 id 才算数（防假变更）
 *   4. 非对象、缺 content 等畸形输入不抛异常
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickUserPayload } from '../core/event-pipeline.js';

test('候选 1：content.user（VRChat 现状）', () => {
  const ev = { type: 'friend-update', content: { user: { id: 'usr_a', displayName: 'A' } } };
  assert.deepEqual(pickUserPayload(ev), { id: 'usr_a', displayName: 'A' });
});

test('候选 2：content.profile（怀疑的新位置）', () => {
  const ev = { type: 'friend-update', content: { profile: { id: 'usr_b', displayName: 'B' } } };
  assert.deepEqual(pickUserPayload(ev), { id: 'usr_b', displayName: 'B' });
});

test('候选 3：content 自身带 id ⇒ 整个 content 就是 user 对象', () => {
  const ev = { type: 'friend-update', content: { id: 'usr_c', displayName: 'C', status: 'active' } };
  const got = pickUserPayload(ev);
  assert.equal(got.id, 'usr_c');
  assert.equal(got.displayName, 'C');
});

test('content 自身没有 id 时不得当作 user（防把事件元数据当资料）', () => {
  const ev = { type: 'friend-update', content: { type: 'avatar', currentAvatarImageUrl: 'x' } };
  assert.equal(pickUserPayload(ev), null, '没有 id 不能认作 user 对象');
});

test('优先级：content.user 优先于 content.profile', () => {
  const ev = {
    content: {
      user: { id: 'usr_primary', displayName: 'P' },
      profile: { id: 'usr_secondary', displayName: 'S' },
    },
  };
  assert.equal(pickUserPayload(ev).id, 'usr_primary');
});

test('priority：content.profile 优先于 content 自身', () => {
  const ev = {
    content: {
      id: 'usr_self',
      profile: { id: 'usr_prof', displayName: 'X' },
    },
  };
  assert.equal(pickUserPayload(ev).id, 'usr_prof', 'profile 比 content 自身更具体');
});

test('三条候选都不成立 ⇒ null', () => {
  const ev = { type: 'friend-online', content: { platform: 'web' } };
  assert.equal(pickUserPayload(ev), null);
});

test('畸形输入不抛异常', () => {
  assert.equal(pickUserPayload(null), null);
  assert.equal(pickUserPayload(undefined), null);
  assert.equal(pickUserPayload({}), null);
  assert.equal(pickUserPayload({ content: null }), null);
  assert.equal(pickUserPayload({ content: 'not-an-object' }), null);
  assert.equal(pickUserPayload({ content: { user: null } }), null);
  assert.equal(pickUserPayload({ content: { user: 'string-not-object' } }), null);
  assert.equal(pickUserPayload({ content: { profile: 123 } }), null);
  assert.equal(pickUserPayload({ content: { id: '' } }), null, '空串 id 不算');
  assert.equal(pickUserPayload({ content: { id: 123 } }), null, '数字 id 不算（应为字符串）');
});

test('user 是数组时不算对象', () => {
  assert.equal(pickUserPayload({ content: { user: [1, 2] } }), null);
});
