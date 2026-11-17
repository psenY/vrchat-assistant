// @vitest-environment node
//
// prints-endpoint-cached.test.js —— prints 接口必须有缓存（2026-11-17 第 199 轮）
//
// 真实缺陷（实测复现）：
//
//   `/api/dashboard/prints` 此前**完全没有缓存**，每次 `api.tools.call('get_prints')`
//   ⇒ 每次都走 VRChat API，直接测三次：3.089s / 5.152s / 5.306s。
//
//   前端 prints 视图因此是 23 个视图里最慢的：
//     实测 3155ms，其中**6418ms 里的 98%** 全花在这个接口（图片请求 0 个，还没开始）。
//
// 修法：加 stale-while-revalidate 缓存（TTL 30 分钟），与 favorites 同款。
//
// 生产验证：
//   冷启动     9.207s（VRChat API 波动）
//   命中缓存   0.002s        ← 快 4000 倍
//   前端视图   3155ms → 289ms  ← 快 10.9 倍
//
// 判据：
//   1. state.js 必须有 prints 的 TTL 与初始槽位
//   2. index.js 的 prints 路由必须用 getCached + setCached
//   3. 反向断言：缓存必须在返回前检查（不能先调 API 再查缓存）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
// ui/src → ui → web-dashboard（2 层上溯）
const PLUG = path.resolve(SRC, '../..');
const state = readFileSync(path.join(PLUG, 'server/state.js'), 'utf8');
const idx = readFileSync(path.join(PLUG, 'index.js'), 'utf8');

describe('prints / gallery 接口缓存', () => {
  // 第 200 轮扩展：gallery 与 prints 完全同型（同样无缓存，实测 8.1s / 10.4s）
  for (const key of ['prints', 'gallery', 'notifications', 'playerList']) {
    it('state.js 必须有 ' + key + ' 的 TTL 与初始槽位', () => {
      // TTL 形式可能是 N * 60_000 或 N_000（秒级）
      expect(state, '缺 ' + key + ' 的 TTL').toMatch(new RegExp(key + ':\\s*\\d+[\\d_]*'));
      expect(state, '缺 ' + key + ' 的初始槽位').toMatch(new RegExp(key + ':\\s*\\{\\s*at:\\s*0,\\s*data:\\s*null\\s*\\}'));
    });
  }

  for (const [route, toolName] of [['prints', 'get_prints'], ['gallery', 'get_gallery_images']]) {
    it('index.js 的 ' + route + ' 路由必须命中缓存并回写', () => {
      const i = idx.indexOf("path: '/api/dashboard/" + route + "'");
      expect(i, '找不到 ' + route + ' 路由').toBeGreaterThan(-1);
      const seg = idx.slice(i, i + 1600);
      expect(seg, '没查缓存 ⇒ 每次都走 VRChat API').toMatch(new RegExp('getCached\\(dashboardState,\\s*\'' + route + '\'\\)'));
      expect(seg, '没回写缓存 ⇒ 永不命中').toMatch(new RegExp('setCached\\(dashboardState,\\s*\'' + route + '\''));
      expect(seg, '工具名不对').toContain(toolName);
    });
  }

  it('反向断言：缓存检查必须在调用 API 之前', () => {
    const i = idx.indexOf("path: '/api/dashboard/prints'");
    const seg = idx.slice(i, i + 1600);
    const cacheIdx = seg.indexOf("'prints')");
    const callIdx = seg.indexOf("api.tools.call('get_prints'");
    expect(cacheIdx, '找不到缓存检查').toBeGreaterThan(-1);
    expect(callIdx, '找不到 API 调用').toBeGreaterThan(-1);
    expect(cacheIdx, '缓存检查在 API 调用之后（永远晚一步）').toBeLessThan(callIdx);
  });
});