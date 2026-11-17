// @vitest-environment happy-dom
//
// allsettled-status-checked.test.js —— allSettled 结果必须判 status（2026-11-17 第 126 轮）
//
// 真实缺陷（store.js 的 favorite/nickname 并行加载）：
//
//   Promise.allSettled([get('/favorites?type=friends'), get('/nicknames-all')]).then(([fv, nk]) => {
//     store.favFriendIds = new Set(((fv && fv.value && fv.value.favorites) || []).map(...));
//     store.nicknameMap = {};
//     for (const n of ((nk && nk.value && nk.value.nicknames) || [])) { ... }
//   });
//
// `allSettled` 的 rejected 项**没有 value 字段**（只有 reason）⇒ `fv.value` 是 undefined
// ⇒ `(undefined && ...) || []` = [] ⇒ **favFriendIds 被清空** ⇒ 右栏星标全消失。
// 同理 nicknameMap 被清空 ⇒ 昵称回退成原名。只有下次刷新才恢复。
//
// 修法：显式判 `status === 'fulfilled'` 再写入。
//
// 判据（直接调 store 代码，用 mock 的 api 制造 rejected）：
//   1. favorites 请求 rejected ⇒ favFriendIds 不被清空
//   2. nicknames 请求 rejected ⇒ nicknameMap 不被清空
//   3. 两者 fulfilled ⇒ 正常写入（防「修过头」变成永不更新）

import { describe, it, expect, vi, beforeEach } from 'vitest';

// 可切换的 mock 响应
let favMode = 'ok';
let nickMode = 'ok';
const okFav = { favorites: [{ userId: 'usr_a' }, { userId: 'usr_b' }] };
const okNick = { nicknames: [{ userId: 'usr_a', nickname: '小A' }] };

vi.mock('/workspace/vrchat-assistant/plugins/official/web-dashboard/ui/src/api.js', () => ({
  get: (path) => {
    if (path.includes('favorites?type=friends')) {
      return favMode === 'ok' ? Promise.resolve(okFav) : Promise.reject(new Error('fav failed'));
    }
    if (path.includes('nicknames-all')) {
      return nickMode === 'ok' ? Promise.resolve(okNick) : Promise.reject(new Error('nick failed'));
    }
    return Promise.resolve({});
  },
  post: () => Promise.resolve({}),
  openSse: () => {},
  getToken: () => 'tok',
}));

let mod = null;
async function fresh() {
  if (!mod) mod = await import('./store.js');
  return mod;
}

describe('allSettled 结果必须判 status', () => {
  beforeEach(() => { favMode = 'ok'; nickMode = 'ok'; });

  it('favorites rejected ⇒ favFriendIds 不得被清空', async () => {
    const m = await fresh();
    // 先灌入正常数据
    m.store.favFriendIds = new Set(['usr_keep']);
    m.store.nicknameMap = { usr_keep: 'K' };
    favMode = 'fail';
    await m.load();
    await new Promise((r) => setTimeout(r, 50));
    expect(m.store.favFriendIds.has('usr_keep'), 'favorites 失败时把收藏清空了 ⇒ 右栏星标消失').toBe(true);
  });

  it('nicknames rejected ⇒ nicknameMap 不得被清空', async () => {
    const m = await fresh();
    m.store.favFriendIds = new Set(['usr_keep']);
    m.store.nicknameMap = { usr_keep: 'K' };
    nickMode = 'fail';
    await m.load();
    await new Promise((r) => setTimeout(r, 50));
    expect(m.store.nicknameMap.usr_keep, 'nicknames 失败时把昵称清空了 ⇒ 显示回退原名').toBe('K');
  });

  it('两者 fulfilled ⇒ 必须正常写入（防修过头）', async () => {
    const m = await fresh();
    m.store.favFriendIds = new Set();
    m.store.nicknameMap = {};
    favMode = 'ok'; nickMode = 'ok';
    await m.load();
    await new Promise((r) => setTimeout(r, 80));
    expect(m.store.favFriendIds.size, '成功时必须写入（否则修成了永不更新）').toBe(2);
    expect(m.store.nicknameMap.usr_a, '成功时必须写入昵称').toBe('小A');
  });
});