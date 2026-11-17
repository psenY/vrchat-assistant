// @vitest-environment happy-dom
/**
 * favorites-parallel-load.test.js —— 收藏页三个列表必须**各自独立落位**（2026-11-17）
 *
 * 生产实测冷加载耗时：
 *   worlds  0.003s
 *   friends 0.002s
 *   avatars 13.116s   ← 逐个查 avatar 详情 + 限流
 *
 * 两次尝试的过程记录：
 *   v1 三个 await 串行          → 世界标签要等 13.1s
 *   v2 Promise.allSettled       → **仍然等 11.2s**（allSettled 要全部 settle 才返回，
 *                                 等于把并行发起又变回等最慢的那个）
 *   v3 每个请求自己 then 落位   → 谁先回来谁先渲染 ✓
 *
 * 判据：
 *   1. 不得用 Promise.all / allSettled 包住这三个请求（两者都要等最慢的）
 *   2. 每个请求必须独立 try/catch 落位（一个失败不能拖掉另外两个）
 *   3. 必须有 pending 计数驱动「加载中」文案（否则会一直显示加载中）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/FavoritesView.vue'), 'utf8');

function loadBody() {
  return (src.match(/async function load\(\)[\s\S]*?\n\}/) || [, ''])[0];
}

describe('收藏页加载', () => {
  it('不得用 all/allSettled 包住三个请求（两者都要等最慢的那个）', () => {
    const body = loadBody();
    expect(body.length, 'load() 解析失败').toBeGreaterThan(200);
    // 注意：并发发起本身也用 Promise.all(tasks.map(...))，所以不能笼统禁掉 Promise.all。
    // 要禁的是「把三个 API 请求直接塞进 all/allSettled」——那才会等最慢的。
    expect(body, '把三个请求塞进 allSettled（等于串行等最慢）').not.toMatch(/allSettled\(\[/);
    expect(body, '把三个请求塞进 all（一个失败全挂）').not.toMatch(/Promise\.all\(\[\s*\n?\s*(?:worlds|get\(|\w+ ?\?)/);
    // 必须真的并发发起：请求各自包在 async 回调里，由 tasks 数组驱动
    expect(body, '缺 tasks 数组').toMatch(/const tasks = \[/);
    expect(body, '缺并发发起结构').toMatch(/await Promise\.all\(tasks\.map\(async/);
  });

  it('每个请求必须独立落位与独立报错', () => {
    const body = loadBody();
    expect(body, '缺逐项 try/catch').toMatch(/try \{\s*const v = await get\(url\);/);
    expect(body, '缺逐项报错文案').toMatch(/toast\('加载收藏' \+ name \+ '失败/);
  });

  it('「加载中」必须由 pending 计数驱动（否则并行后永远显示加载中）', () => {
    expect(src, '缺 pending 计数').toContain('const pending = ref(0)');
    expect(src, '缺 pending 递减').toMatch(/pending\.value = Math\.max\(0, pending\.value - 1\)/);
    // 2026-11-17：文案判据放宽到「loading 或 pending 任一为真」——
    // pending 只在 groups 请求之后才赋值，那之前必须由 loading 兜住，
    // 否则顶部会显示「0 项」，让人以为一个收藏都没有。
    expect(src, '文案未同时考虑 loading 与 pending').toMatch(/\(loading \|\| pending > 0\)/);
  });

  it('后端 message 里的失败必须当失败（HTTP 200 也可能是失败）', () => {
    // 生产实测：/api/dashboard/favorites?type=worlds 在限流超时时返回
    //   { count: 0, worlds: [], message: '拉取收藏失败: Rate limiter 任务超时 (45000ms)' }
    // 旧代码照样 assign([]) ⇒ 界面显示「暂无收藏世界」，
    // 把「加载失败」说成「你确实没有收藏」。
    const body = (src.match(/async function load\(\)[\s\S]*?\n\}/) || [, ''])[0];
    expect(body, '缺 message 失败判定').toMatch(/v\.message[^\n]*失败/);
    expect(body, 'message 失败时未抛错（会 assign 空数组）').toMatch(/throw new Error\(String\(v\.message\)\)/);
  });

  it('groups 请求不得在三个列表之前的 await 里（它是最慢的那个）', () => {
    // 生产实测（2026-11-17 第 51 轮）：groups 单独 20.2s、并发时 26.1s，
    // 而 worlds / friends 只要 5ms。groups 作为前置 await 会让三个「已并行」的请求
    // 一个都没发起 —— 实测 worlds 与 friends 同时落在 23.6s（正是 groups 回来的时刻）。
    const body = loadBody();
    // 反向：不得出现独立的前置 groups await
    expect(body, 'groups 仍是前置 await（会挡住三个列表）').not.toMatch(/^\s*const g = await get\('\/api\/dashboard\/favorites\?type=groups/m);
    // 正向：groups 必须在 tasks 里
    expect(body, 'groups 未并入并发 tasks').toMatch(/\['分组', '\/api\/dashboard\/favorites\?type=groups'/);
  });
});