// @vitest-environment node
//
// favorite-friend-id-mapping.test.js —— 收藏好友的 userId 必须是用户 ID（2026-11-17 第 148 轮）
//
// 真实缺陷（实测复现）：
//
//   后端 `userId: f.friendId || f.id || ''`
//
//   VRChat `/favorites?type=friend` 的元素结构是 { id, favoriteId, type, tags, note }：
//     · id          = **收藏记录 ID**（fvrt_xxx，取消收藏时用）
//     · favoriteId  = **被收藏对象的 ID**（usr_xxx）
//
//   而 friendId 字段**不存在** ⇒ 取到 f.id = fvrt_xxx。
//
// 浏览器实测（修复前）：
//
//   favFriendIds  = ['fvrt_9cee1a79-...']
//   friends 的 id = 'usr_...'
//   交集 = 0   ⇒  右栏「星标好友」永远空、好友卡片星标永不显示
//
// 修复后实测：
//
//   favFriendIds  = ['usr_655a6e77-...']
//   交集 = 1，favFriends 渲染 1 个   ✓
//
// 判据：
//   1. 后端必须优先取 favoriteId（而不是 id）
//   2. 反向断言：avatar 分支也取 favoriteId（同一结构，不能一处对一处错）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const fav = readFileSync(path.join(REPO, 'plugins/official/web-dashboard/server/routes/favorites.js'), 'utf8');

describe('收藏好友的 ID 映射', () => {
  it('friends 分支必须优先取 favoriteId', () => {
    expect(fav.length, 'favorites.js 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(3000);
    expect(fav, 'friends 分支没取 favoriteId ⇒ 拿到的是 fvrt_ 收藏记录 ID').toMatch(/userId:\s*f\.favoriteId/);
    expect(fav, '不得再出现「friendId || id」的旧写法（friendId 字段不存在）').not.toMatch(/userId:\s*f\.friendId\s*\|\|\s*f\.id\s*\|\|/);
  });

  it('反向断言：avatar 分支也取 favoriteId（同一结构）', () => {
    expect(fav, 'avatar 分支应取 f.favoriteId 作为对象 ID').toMatch(/avatarId:\s*f\.favoriteId/);
  });
});