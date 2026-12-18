// @vitest-environment node
/**
 * notifications-count-cache.test.js —— 未读数端点必须有缓存（2026-11-17 第 107 轮）
 *
 * 真实问题：
 *
 *   `/api/dashboard/notifications/count` 每次都实时打 VRChat API
 *   （`/auth/user/notifications?n=50`），**没有任何缓存**。
 *
 *   实测三次连续请求：1.19s / 1.75s / 3.32s（递增，走 VRChat 限流队列）。
 *   而它被三处调用：
 *     · store.js 首屏
 *     · 导航徽标轮询
 *     · composables/useNotif.js
 *
 *   导航徽标不需要秒级准确 —— 30s 缓存完全够用。
 *
 * 修复后实测：首冷 4.22s，之后 2ms / 1.5ms / 1.2ms（命中缓存）。
 *
 * 判据：
 *   1. 该 route 必须有模块级缓存变量与 TTL 常量
 *   2. 命中缓存时必须直接返回，不打 VRChat API
 *   3. 失败时若有旧值必须返回旧值（避免徽标闪 0）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const social = readFileSync(path.join(REPO, 'plugins/official/web-dashboard/server/routes/social.js'), 'utf8');

describe('未读数缓存', () => {
  it('必须有 TTL 常量与缓存变量', () => {
    expect(social.length, 'social.js 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(5000);
    const m = social.match(/const NOTIF_COUNT_TTL\s*=\s*([\d_]+)/);
    expect(m, '缺 NOTIF_COUNT_TTL').toBeTruthy();
    // 必须 >= 5000ms：TTL=0 等于没缓存（变异实测这条会漏）
    expect(parseInt(m[1].replace(/_/g, ''), 10), 'TTL 过小，等于没缓存').toBeGreaterThanOrEqual(5000);
    expect(social, '缺 notifCountCache').toMatch(/let notifCountCache\s*=/);
  });

  it('命中缓存时必须直接返回（不打 VRChat API）', () => {
    const idx = social.indexOf("path: '/api/dashboard/notifications/count'");
    expect(idx, '找不到该 route').toBeGreaterThan(-1);
    const block = social.slice(idx, idx + 1400);
    // 缓存命中要在 fetch 之前
    // 2026-11-17 第 109 轮：改为 stale-while-revalidate 后，缓存判断变成两条：
    //   若 age < NOTIF_COUNT_TTL            → 直接回（新鲜）
    //   若 age < NOTIF_COUNT_HARD_TTL       → 立即回旧值 + 后台刷新
    const freshIdx = block.indexOf('age < NOTIF_COUNT_TTL');
    const staleIdx = block.indexOf('age < NOTIF_COUNT_HARD_TTL');
    expect(freshIdx, '缺新鲜缓存判断').toBeGreaterThan(-1);
    expect(staleIdx, '缺软过期（stale）判断').toBeGreaterThan(-1);
    // 两条判断都必须在 await refreshNotifCount 之前（否则等于没缓存）
    const awaitIdx = block.indexOf('await refreshNotifCount');
    expect(awaitIdx, '缺 await refreshNotifCount').toBeGreaterThan(-1);
    expect(freshIdx, '新鲜判断必须在 await 之后（等于没缓存）').toBeLessThan(awaitIdx);
    expect(staleIdx, '软过期判断必须在 await 之后（等于没缓存）').toBeLessThan(awaitIdx);
  });

  it('失败时若有旧值必须返回旧值；无旧值时不得静默返回 count:0', () => {
    const idx = social.indexOf("path: '/api/dashboard/notifications/count'");
    const block = social.slice(idx, idx + 1400);
    // 有未硬过期的旧值时返回 notifCountCache.data；无旧值/硬过期失败时返回 error 状态码而非静默 { count: 0 }
    expect(block, '有有效缓存时应返回 notifCountCache.data').toMatch(/return sendJson\(res,\s*notifCountCache\.data\)/);
    expect(block, '无旧值失败不得静默返回 { count: 0 }').not.toMatch(/\|\|\s*\{\s*count:\s*0\s*\}/);
    expect(block, '无旧值失败应返回错误状态与 error 字段').toMatch(/error:.*502/);
  });
});