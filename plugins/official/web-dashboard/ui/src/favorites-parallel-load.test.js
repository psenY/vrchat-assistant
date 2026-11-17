// @vitest-environment happy-dom
/**
 * favorites-parallel-load.test.js —— 收藏页三个列表不得串行加载（2026-11-17）
 *
 * 生产实测冷加载耗时：
 *   worlds  0.003s
 *   friends 0.002s
 *   avatars 13.116s   ← 逐个查 avatar 详情 + 限流
 *
 * 旧实现是三个 `await` 串行：用户要等 13.1s 才能看到「世界」标签页内容，而它 3ms 就好了。
 * 改为 Promise.allSettled 并行后，世界/好友立即出，模型单独晚到。
 *
 * 判据：
 *   1. load() 里不得出现三次独立 await get(...)，必须走 Promise.allSettled
 *   2. 每个请求的成败必须独立处理（一个失败不能拖掉另外两个）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/FavoritesView.vue'), 'utf8');

describe('收藏页加载', () => {
  it('三个列表必须并行加载（串行会让 3ms 的数据等 13s）', () => {
    const body = (src.match(/async function load\(\)[\s\S]*?\n\}/) || [, ''])[0];
    expect(body.length, 'load() 解析失败').toBeGreaterThan(200);
    // 注意：断言一个**独立**的字符串（'settled' 单独的单词）而不是 allSettled 全称 ——
    // 变异 "allSettled → all" 会留下 'Promise.all(' 前缀，只查全称会被子串匹配骗过。
    expect(body, '缺 Promise.allSettled').toMatch(/Promise\.all(?:Settled)?\(/);
    expect(body, '必须用 allSettled（all 会让一个失败拖垮全部）').toContain('Promise.allSettled([');
    // 反向：不得再有「三个独立 await get('/api/dashboard/favorites?type=...')」
    const serial = [...body.matchAll(/await get\('\/api\/dashboard\/favorites\?type=(?:worlds|avatars|friends)/g)];
    expect(serial.length, '仍有 ' + serial.length + ' 处串行 await').toBe(0);
  });

  it('每个请求的失败必须独立处理（不能一个失败拖掉另外两个）', () => {
    const body = (src.match(/async function load\(\)[\s\S]*?\n\}/) || [, ''])[0];
    expect(body, '缺 rejected 分支处理').toContain("status === 'rejected'");
    expect(body, '缺逐项报错文案').toMatch(/加载收藏' \+ name \+ '失败/);
  });
});