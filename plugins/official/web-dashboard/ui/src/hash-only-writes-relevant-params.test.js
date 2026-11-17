// @vitest-environment happy-dom
//
// hash-only-writes-relevant-params.test.js —— URL 里不写与当前视图无关的参数（2026-11-17 第 134 轮）
//
// 真实缺陷（实测复现）：
//
//   setView('worlds') 后 URL 变成
//     #view=worlds&filter=location%2Conline&fav=1
//
//   而 filter / fav 只对「动态」视图有效 ⇒ 这个 URL 是误导性的：
//   分享给别人，对方打开会看到一个「带着筛选的 worlds 页面」（筛选无效但看起来像生效）。
//
// 修法：只在 view === 'feed' 时写 filter / fav。
//
// ⚠️ 注意：store.feedFilter 本身仍是全局的（用户从 worlds 回 feed 要保留上次筛选，
//       这是期望行为），只是不把无关参数塞进非 feed 视图的 URL。
//
// 判据（直接调 setView 看 hash）：
//   1. setView('feed') + 有筛选 ⇒ hash 含 filter
//   2. setView('worlds') + 有筛选 ⇒ hash **不含** filter
//   3. setView('feed') 回来 ⇒ 筛选仍在（没有被清掉）

import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('/workspace/vrchat-assistant/plugins/official/web-dashboard/ui/src/api.js', () => ({
  get: () => Promise.resolve({}),
  post: () => Promise.resolve({}),
  openSse: () => {},
  getToken: () => 'tok',
}));

let mod = null;
async function fresh() {
  if (!mod) mod = await import('./store.js');
  return mod;
}

describe('URL 参数只写与当前视图相关的', () => {
  beforeEach(() => { history.replaceState(null, '', '/dashboard'); });

  it('feed 视图下筛选写进 hash', async () => {
    const m = await fresh();
    m.store.feedFilter = ['location', 'online'];
    m.store.feedOnlyFav = true;
    // 绕过 120ms 节流
    await new Promise((r) => setTimeout(r, 150));
    m.setView('feed');
    expect(location.hash, 'feed 视图应带 filter 与 fav').toContain('filter=');
    expect(location.hash).toContain('fav=1');
  });

  it('非 feed 视图下不带 filter / fav', async () => {
    const m = await fresh();
    m.store.feedFilter = ['location', 'online'];
    m.store.feedOnlyFav = true;
    await new Promise((r) => setTimeout(r, 150));
    m.setView('worlds');
    expect(location.hash, 'worlds 视图不该带 filter（对它无效）').not.toContain('filter=');
    expect(location.hash, 'worlds 视图不该带 fav').not.toContain('fav=1');
    expect(location.hash, 'worlds 视图本身要写对').toContain('view=worlds');
  });

  it('反向断言：回 feed 时筛选仍在（不能被清掉）', async () => {
    const m = await fresh();
    m.store.feedFilter = ['location', 'online'];
    await new Promise((r) => setTimeout(r, 150));
    m.setView('worlds');
    await new Promise((r) => setTimeout(r, 200));
    m.setView('feed');
    expect(m.store.feedFilter, '筛选状态被清掉了 ⇒ 修过头').toEqual(['location', 'online']);
    expect(location.hash, '回 feed 时筛选要重新写进 URL').toContain('filter=');
  });
});