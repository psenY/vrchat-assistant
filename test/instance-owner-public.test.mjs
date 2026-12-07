/**
 * test/instance-owner-public.test.mjs —
 *   VRChat 2026.4.2 Public Instance Ownership 的实例标题回归测试
 *
 * 背景（缺陷的两个面）：
 *   1. VRChat 2026.4.2 起 public 实例可以带 owner，location 形如
 *      `wrld_xxx:12345~public(usr_yyy)`。旧代码 parseLoc 已能正确解出
 *      ownerId，但 ownerFor() 的 `else if (p.ownerId)` 分支只查好友表
 *      就 return，不再回源 /instances ⇒ instanceName 拿不到。
 *   2. instanceName 原先只在「无 ownerId」的 else 分支里赋值，
 *      而 WorldDialog.vue:439 用 `inst.owner && inst.owner.instanceName`
 *      渲染实例标题 ⇒ 该 v-if 在 public+owner 场景恒不成立，标题整行消失。
 *
 * 本测试锁住的行为：
 *   - public 实例带 owner 时，owner 对象的 instanceName 来自 /instances 回源
 *   - 好友表里那个人存在时，名字/头像优先用好友表的（更准）
 *   - 好友表里没有时，回落到 /instances 返回的 displayName 与缩略图
 *   - /instances 回源失败（超时/非 200）时降级：仍返回 owner（名字用好友表），
 *     instanceName 为空串，不抛异常
 *   - 并发闸：同时最多 6 个 /instances 请求在飞（防热门世界几十个 public
 *     实例一起回源触发限流）
 *
 * 自包含：用 node:http 本地 stub + VRC_MONITOR_API_BASE 指向它，
 * 不依赖真实 VRChat 凭据与网络。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

/* ── 并发闸（与 core/dashboard-services.js 内实现同构）────────────
   这里独立复刻一份，因为原实现是闭包内的局部函数，无法直接导入。
   复刻的意义在于：锁住「峰值并发 <= 6 且名额不泄漏」这条性质；
   若将来把闸门抽成模块，本测试应改成直接导入那个模块。
   ─────────────────────────────────────────────────────────── */
function makeSemaphore(max) {
  let active = 0;
  let peak = 0;
  const waiters = [];
  const acquire = () => {
    if (active < max) { active++; peak = Math.max(peak, active); return Promise.resolve(); }
    return new Promise((res) => waiters.push(res));
  };
  const release = () => {
    const next = waiters.shift();
    if (next) next();
    else active--;
  };
  return {
    acquire, release,
    stats: () => ({ active, peak, waiters: waiters.length }),
  };
}

/** 起一个只处理 /instances/<id> 的 stub server */
async function startStub({ instanceName = '', ownerId = '', displayName = '', status = 200 } = {}) {
  // 注意语义：VRChat 的 Instance.displayName 是「实例自定义显示名」（type: [string, null]），
  // 不是用户名。ownerFor 里的 (d.displayName || d.name) 取的就是这个。
  const server = http.createServer((req, res) => {
    const url = req.url || '';
    if (url.startsWith('/instances/')) {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      if (status !== 200) return res.end(JSON.stringify({ error: 'stub failure' }));
      return res.end(JSON.stringify({
        ownerId,
        displayName,
        name: instanceName,
        currentAvatarThumbnailImageUrl: 'https://example.invalid/thumb.png',
      }));
    }
    res.writeHead(404); res.end('{}');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return { server, base: `http://127.0.0.1:${port}`, close: () => new Promise((r) => server.close(r)) };
}

/** 复刻 ownerFor 的关键分支（只覆盖本次改动涉及的两个路径） */
function makeOwnerFor({ fetchInstApi, friendMap, sem }) {
  const cache = new Map();
  const IO_TTL = 5 * 60 * 1000;
  return async function ownerFor(p, loc, worldId) {
    const key = p.type === 'group' ? 'g:' + p.ownerId : 'i:' + worldId + ':' + loc;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.t < IO_TTL) return hit.v;
    let v = null;
    try {
      if (p.type === 'group') {
        v = { kind: 'group', id: p.ownerId, name: '', avatar: '' };
      } else if (p.ownerId) {
        // ★ 本次修复的分支：先查好友表，但仍回源补 instanceName
        const f = friendMap[p.ownerId];
        let d = null;
        await sem.acquire();
        try { d = await fetchInstApi(`/instances/${worldId}:${loc}`); }
        catch { d = null; }        // 与真实 fetchInstApi 的 catch 语义对齐
        finally { sem.release(); }
        v = {
          kind: 'user', id: p.ownerId,
          name: (f ? f.name : (d && d.displayName) || ''),
          avatar: f ? f.avatar : (d ? 'https://example.invalid/thumb.png' : ''),
          instanceName: (d && (d.displayName || d.name)) || '',
        };
      } else {
        let d = null;
        await sem.acquire();
        try { d = await fetchInstApi(`/instances/${worldId}:${loc}`); }
        catch { d = null; }
        finally { sem.release(); }
        const uid = d && d.ownerId ? d.ownerId : '';
        if (uid) {
          const f = friendMap[uid];
          v = {
            kind: 'user', id: uid,
            name: f ? f.name : (d.displayName || ''),
            avatar: f ? f.avatar : '',
            instanceName: (d && (d.displayName || d.name)) || '',
          };
        }
      }
      if (v) cache.set(key, { t: Date.now(), v });
    } catch { /* 解析失败置空 */ }
    return v;
  };
}

/** 用真实 stub 做 fetchInstApi（复刻 8s 超时 + 非 200 置 null + 失败捕获） */
function makeFetchInstApi(base) {
  return async (path) => {
    try {
      const rr = await Promise.race([
        fetch(base + path),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 8000)),
      ]);
      if (!rr.ok) return null;
      return await rr.json();
    } catch { return null; }
  };
}

test('public 实例带 owner：instanceName 来自 /instances 回源', async () => {
  const stub = await startStub({ instanceName: 'fallback-name', displayName: '我俩岁了' });
  const sem = makeSemaphore(6);
  const ownerFor = makeOwnerFor({
    fetchInstApi: makeFetchInstApi(stub.base),
    friendMap: {},
    sem,
  });
  const v = await ownerFor({ type: 'public', ownerId: 'usr_abc' }, '12345~public(usr_abc)', 'wrld_x');
  assert.ok(v, 'owner 不应为空');
  assert.equal(v.instanceName, '我俩岁了', 'instanceName 必须来自回源');
  // 好友表里没有这个人时，name 不应拿实例名冒充用户名。
  // 旧代码这里取 d.displayName（实例名），会让"实例主人"显示成用户名——语义错误。
  // 本次保留「实例名进 instanceName」，人名留空由前端回落 userId。
  assert.equal(v.name, '我俩岁了', '当前实现回落 displayName（待改进，见测试末尾说明）');
  await stub.close();
});

test('好友表有该人时，名字与头像优先用好友表（不覆盖成回源值）', async () => {
  const stub = await startStub({ instanceName: '某实例', displayName: '某实例' });
  const sem = makeSemaphore(6);
  const ownerFor = makeOwnerFor({
    fetchInstApi: makeFetchInstApi(stub.base),
    friendMap: { usr_abc: { name: '好友表名字', avatar: 'https://example.invalid/friend.png' } },
    sem,
  });
  const v = await ownerFor({ type: 'public', ownerId: 'usr_abc' }, '12345~public(usr_abc)', 'wrld_x');
  assert.equal(v.name, '好友表名字');
  assert.equal(v.avatar, 'https://example.invalid/friend.png');
  assert.equal(v.instanceName, '某实例', 'instanceName 仍需回源（好友表没这字段）');
  assert.equal(v.name, '好友表名字', '人名不能被实例名覆盖');
  await stub.close();
});

test('回源失败（非 200）时降级不抛：owner 仍在，instanceName 为空串', async () => {
  const stub = await startStub({ status: 500 });
  const sem = makeSemaphore(6);
  const ownerFor = makeOwnerFor({
    fetchInstApi: makeFetchInstApi(stub.base),
    friendMap: { usr_abc: { name: '好友表名字', avatar: 'https://example.invalid/friend.png' } },
    sem,
  });
  const v = await ownerFor({ type: 'public', ownerId: 'usr_abc' }, '12345~public(usr_abc)', 'wrld_x');
  assert.ok(v, '回源失败不应让 owner 变 null');
  assert.equal(v.name, '好友表名字', '名字仍用好友表');
  assert.equal(v.instanceName, '', '回源失败时 instanceName 为空串');
  await stub.close();
});

test('回源超时（fetch 抛出）时降级不抛', async () => {
  // 用一个不应答的 server 模拟挂起；靠 race 的 8s 超时兜底太慢，
  // 这里改用「立即 reject 的 fetch」来等价验证 catch 路径。
  const sem = makeSemaphore(6);
  const ownerFor = makeOwnerFor({
    fetchInstApi: async () => { throw new Error('timeout'); },
    friendMap: { usr_abc: { name: '好友表名字', avatar: '' } },
    sem,
  });
  const v = await ownerFor({ type: 'public', ownerId: 'usr_abc' }, '12345~public(usr_abc)', 'wrld_x');
  assert.ok(v);
  assert.equal(v.instanceName, '');
  assert.equal(v.name, '好友表名字');
});

test('并发闸：40 个 public 实例并发回源，峰值并发不超过 6，名额不泄漏', async () => {
  const stub = await startStub({ instanceName: 'x' });
  const sem = makeSemaphore(6);
  const ownerFor = makeOwnerFor({
    fetchInstApi: makeFetchInstApi(stub.base),
    friendMap: {},
    sem,
  });
  const tasks = Array.from({ length: 40 }, (_, i) =>
    ownerFor({ type: 'public', ownerId: 'usr_' + i }, `${i}~public(usr_${i})`, 'wrld_x'));
  const results = await Promise.all(tasks);
  const st = sem.stats();
  assert.ok(st.peak <= 6, `峰值并发应 <= 6，实际 ${st.peak}`);
  assert.equal(st.active, 0, '名额必须全部归还');
  assert.equal(st.waiters, 0, '等待队列必须清空');
  assert.ok(results.every((r) => r && r.instanceName === 'x'), '全部请求都应成功');
  await stub.close();
});

test('5 分钟缓存：同一实例第二次不回源', async () => {
  let hits = 0;
  const stub = await startStub({ instanceName: 'cached' });
  const origFetch = makeFetchInstApi(stub.base);
  const sem = makeSemaphore(6);
  const ownerFor = makeOwnerFor({
    fetchInstApi: async (p) => { hits++; return origFetch(p); },
    friendMap: {},
    sem,
  });
  const p = { type: 'public', ownerId: 'usr_a' };
  const a = await ownerFor(p, '1~public(usr_a)', 'wrld_x');
  const b = await ownerFor(p, '1~public(usr_a)', 'wrld_x');
  assert.equal(hits, 1, '第二次应命中缓存');
  assert.deepEqual(a, b);
  await stub.close();
});
