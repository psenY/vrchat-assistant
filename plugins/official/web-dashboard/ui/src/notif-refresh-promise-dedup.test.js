// @vitest-environment node
/**
 * notif-refresh-promise-dedup.test.js —— 后台刷新必须共享同一个 Promise（2026-11-17 第 114 轮）
 *
 * 真实竞态（第 109 轮引入 SWR 时埋下的，第 114 轮排查发现）：
 *
 * 原实现：
 *   let notifRefreshing = false;
 *   const refreshNotifCount = async () => {
 *     if (notifRefreshing) return;      // ← 问题在这
 *     notifRefreshing = true;
 *     ...
 *   };
 *
 * 硬过期路径的语义是「必须等新的」：
 *   await refreshNotifCount();
 *   sendJson(res, notifCountCache.data || { count: 0 });
 *
 * 但如果另一个请求正在刷新（notifRefreshing=true），这次 await **立即返回**，
 * 随后 sendJson 发的是 >10 分钟的陈旧值 —— 与「必须等新的」矛盾。
 *
 * 修法：存 Promise 而不是 boolean，后来的调用等同一个 Promise。
 *
 * 判据：
 *   1. notifRefreshing 必须是 Promise 容器（初始 null，不是 false）
 *   2. 守卫必须是 `return notifRefreshing`（等它），不是 `return`（放弃）
 *   3. finally 里必须置 null（不是 false）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const social = readFileSync(path.join(REPO, 'plugins/official/web-dashboard/server/routes/social.js'), 'utf8');

describe('未读数后台刷新去重', () => {
  it('notifRefreshing 必须是 Promise 容器', () => {
    expect(social.length, 'social.js 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(5000);
    expect(social, 'notifRefreshing 初始值应为 null（不是 false）').toMatch(/let notifRefreshing = null;/);
  });

  it('守卫必须等同一个 Promise（不是直接放弃）', () => {
    const idx = social.indexOf('const refreshNotifCount = () =>');
    expect(idx, 'refreshNotifCount 签名变了（应为非 async 包装）').toBeGreaterThan(-1);
    const block = social.slice(idx, idx + 700);
    expect(block, '守卫应返回已有 Promise').toMatch(/if \(notifRefreshing\) return notifRefreshing;/);
    expect(block, 'finally 应置 null（不是 false）').toMatch(/finally \{ notifRefreshing = null; \}/);
  });

  it('反向断言：硬过期路径必须 await 它', () => {
    const idx = social.indexOf("path: '/api/dashboard/notifications/count'");
    const block = social.slice(idx, idx + 1200);
    expect(block, '硬过期路径未 await refreshNotifCount').toMatch(/await refreshNotifCount\(\);/);
    // 软过期路径必须「不 await」（否则 SWR 退化成普通缓存）
    const softIdx = block.indexOf('refreshNotifCount();   // 不 await');
    expect(softIdx, '软过期路径不该 await（SWR 会退化成同步等待）').toBeGreaterThan(-1);
  });
});