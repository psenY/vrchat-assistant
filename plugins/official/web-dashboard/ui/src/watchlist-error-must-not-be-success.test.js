// @vitest-environment happy-dom
//
// watchlist-error-must-not-be-success.test.js —— 有 error 的响应不得判为成功（2026-11-17 第 143 轮）
//
// 真实缺陷：
//
//   toggleWatch 的原判据是 `r.success !== false`。
//   而安全模式拦截时后端返回：
//     HTTP 200 + { error: '🔒 安全模式已启用：remove_from_watchlist …已被禁用' }
//     ← **没有 success 字段**
//   ⇒ `undefined !== false` = true ⇒ 判为成功 ⇒ 本地移除 + 弹「已取消关注」
//   ⇒ **界面说成功了，服务端根本没删**。刷新后又回来了。
//
// 判据：
//   1. 响应含 error ⇒ 必须返回失败文案（不得清本地状态）
//   2. 响应无 success 字段 ⇒ 不得判为成功
//   3. 响应 success === true ⇒ 正常成功（防修过头）

import { describe, it, expect, beforeEach, vi } from 'vitest';

let removeResp = {};
let addResp = {};
vi.mock('/workspace/vrchat-assistant/plugins/official/web-dashboard/ui/src/api.js', () => ({
  get: () => Promise.resolve({}),
  post: (p) => {
    if (p.includes('watchlist/remove')) return Promise.resolve(removeResp);
    if (p.includes('/watchlist')) return Promise.resolve(addResp);
    return Promise.resolve({});
  },
  openSse: () => {},
  getToken: () => 'tok',
}));

let mod = null;
async function fresh() {
  if (!mod) mod = await import('./store.js');
  return mod;
}

const UID = 'usr_test_watch';

describe('关注操作的成败判据', () => {
  beforeEach(() => { removeResp = {}; addResp = {}; });

  it('后端返回 error ⇒ 不得判为成功、不得清本地状态', async () => {
    const m = await fresh();
    m.store.watchlistIds = new Set([UID]);
    removeResp = { error: '🔒 安全模式已启用：remove_from_watchlist 已被禁用' };
    const msg = await m.toggleWatch(UID, 'T');
    expect(m.store.watchlistIds.has(UID), '服务端没删，本地却清掉了 ⇒ 刷新后又回来').toBe(true);
    expect(msg, '必须返回失败文案').toMatch(/安全模式|失败/);
    expect(msg, '绝不能返回「已取消关注」').not.toBe('已取消关注');
  });

  it('响应无 success 字段 ⇒ 不得判为成功', async () => {
    const m = await fresh();
    m.store.watchlistIds = new Set([UID]);
    removeResp = {};
    const msg = await m.toggleWatch(UID, 'T');
    expect(m.store.watchlistIds.has(UID), '无 success 确认却清了本地状态').toBe(true);
    expect(msg).toMatch(/未确认|失败/);
  });

  it('success === true ⇒ 正常成功（防修过头）', async () => {
    const m = await fresh();
    m.store.watchlistIds = new Set([UID]);
    removeResp = { success: true };
    const msg = await m.toggleWatch(UID, 'T');
    expect(msg).toBe('已取消关注');
    expect(m.store.watchlistIds.has(UID), '成功时应清掉本地状态').toBe(false);
  });
});