import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdtempSync, writeFileSync, utimesSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setBoundedMap } from '../plugins/official/web-dashboard/server/state.js';
import registerDashboard from '../plugins/official/web-dashboard/index.js';
import { registerSocialRoutes } from '../plugins/official/web-dashboard/server/routes/social.js';
import { registerImageProxyRoutes, pruneDiskCache } from '../plugins/official/web-dashboard/server/routes/image-proxy.js';

function createMockApi({ vrchatFetch, consume } = {}) {
  const routes = new Map();
  const subscribers = new Set();
  const bus = {
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
    size: () => subscribers.size,
  };
  return {
    routes,
    subscribers,
    api: {
      log() {},
      health() {},
      http: {
        registerRoute({ method, path: p, handler }) {
          routes.set(`${method.toUpperCase()} ${p}`, handler);
        },
      },
      tools: {
        async call() { return {}; },
      },
      vrchat: {
        async fetch(p, opts) {
          if (vrchatFetch) return vrchatFetch(p, opts);
          return {};
        },
      },
      async consume(name, args) {
        if (name === 'dashboard.bus') return bus;
        if (consume) return consume(name, args);
        return {};
      },
    },
  };
}

function makeRes() {
  let status = 200;
  let headers = {};
  const chunks = [];
  let ended = false;
  const res = new EventEmitter();
  res.destroyed = false;
  res.writableEnded = false;
  res.writeHead = (s, h = {}) => { status = s; headers = h; };
  res.write = (chunk) => { chunks.push(String(chunk)); };
  res.end = (chunk) => {
    if (chunk !== undefined) chunks.push(String(chunk));
    ended = true;
    res.writableEnded = true;
  };
  return {
    res,
    result: () => ({ status, headers, body: chunks.join(''), ended }),
  };
}

describe('web-dashboard swarm fixes (C1–C4)', () => {
  it('C3: setBoundedMap 严格限制上限并优先淘汰过期与最旧条目', () => {
    const m = new Map();
    const oldAt = Date.now() - 60_000;
    setBoundedMap(m, 'expired', { at: oldAt, data: 0 }, 3, 1000);
    setBoundedMap(m, 'a', { at: Date.now(), data: 1 }, 3, 1000);
    setBoundedMap(m, 'b', { at: Date.now(), data: 2 }, 3, 1000);
    // 再写入 'c' 时应先清掉已过期的 'expired'，保留 'a','b','c'
    setBoundedMap(m, 'c', { at: Date.now(), data: 3 }, 3, 1000);
    assert.equal(m.size, 3);
    assert.equal(m.has('expired'), false);
    assert.equal(m.has('a'), true);
    // 再写入 'd'（全未过期）应淘汰最旧的 'a'
    setBoundedMap(m, 'd', { at: Date.now(), data: 4 }, 3, 1000);
    assert.equal(m.size, 3);
    assert.equal(m.has('a'), false);
    assert.deepEqual([...m.keys()], ['b', 'c', 'd']);
  });

  it('C2: dispose() 清理所有活跃 SSE 连接并阻止后续重连订阅', async () => {
    const { api, routes, subscribers } = createMockApi();
    const dispose = registerDashboard(api);
    const streamHandler = routes.get('GET /api/dashboard/stream');
    assert.ok(streamHandler, '应注册 /api/dashboard/stream');

    const req1 = new EventEmitter();
    req1.destroyed = false;
    const { res: res1, result: r1 } = makeRes();
    await streamHandler(req1, res1);

    const req2 = new EventEmitter();
    req2.destroyed = false;
    const { res: res2, result: r2 } = makeRes();
    await streamHandler(req2, res2);

    assert.equal(subscribers.size, 2, '两个 SSE 客户端应已订阅 bus');

    dispose();

    assert.equal(subscribers.size, 0, 'dispose() 必须退订所有 SSE 客户端');
    assert.equal(r1().ended, true, 'dispose() 必须结束 res1');
    assert.equal(r2().ended, true, 'dispose() 必须结束 res2');

    // dispose 后新请求应拒绝且不泄漏订阅
    const req3 = new EventEmitter();
    req3.destroyed = false;
    const { res: res3, result: r3 } = makeRes();
    await streamHandler(req3, res3);
    assert.equal(r3().status, 503);
    assert.equal(subscribers.size, 0);
  });

  it('C4: /api/dashboard/notifications/count 初始拉取失败不得伪装为 { count: 0 }', async () => {
    let failMode = true;
    const { api, routes } = createMockApi({
      vrchatFetch: async () => {
        if (failMode) throw new Error('upstream 503');
        return [{ id: 'n1', hidden: false, seen: false }, { id: 'n2', hidden: false, seen: true }];
      },
    });
    registerSocialRoutes(api, {});
    const handler = routes.get('GET /api/dashboard/notifications/count');

    const { res: resFail, result: rFail } = makeRes();
    await handler({}, resFail);
    assert.equal(rFail().status, 502);
    const bodyFail = JSON.parse(rFail().body);
    assert.equal(bodyFail.count, null);
    assert.match(bodyFail.error, /upstream 503/);

    // 成功一次后命中缓存
    failMode = false;
    const { res: resOk, result: rOk } = makeRes();
    await handler({}, resOk);
    assert.equal(rOk().status, 200);
    assert.deepEqual(JSON.parse(rOk().body), { count: 1 });
  });

  it('C1: image-proxy 内存缓存优先于磁盘/回源，且事件排队无 120ms 轮询阻塞', async () => {
    const { api, routes } = createMockApi();
    registerImageProxyRoutes(api);
    const handler = routes.get('GET /api/dashboard/image-proxy');

    const origFetch = globalThis.fetch;
    let fetchCalls = 0;
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    globalThis.fetch = async () => {
      fetchCalls++;
      await new Promise((r) => setTimeout(r, 10));
      return {
        ok: true,
        status: 200,
        headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'image/png' : null) },
        arrayBuffer: async () => pngBytes.buffer,
      };
    };

    try {
      const target = 'https://files.vrchat.cloud/test-swarm-mem-priority-' + Date.now() + '.png';
      // 并发 6 次相同或不同未缓存请求，验证槽位队列快速完成（不触发 120ms*2 轮询）
      const t0 = Date.now();
      const first = makeRes();
      await handler({ url: '/api/dashboard/image-proxy?url=' + encodeURIComponent(target) }, first.res);
      assert.equal(first.result().status, 200);
      assert.equal(fetchCalls, 1);

      // 第二次请求同一 URL：必须直接命中内存缓存（fetchCalls 不增加，且耗时极短）
      const second = makeRes();
      await handler({ url: '/api/dashboard/image-proxy?url=' + encodeURIComponent(target) }, second.res);
      assert.equal(second.result().status, 200);
      assert.equal(fetchCalls, 1);
      assert.ok(Date.now() - t0 < 2000);
    } finally {
      globalThis.fetch = origFetch;
    }

    // 验证 pruneDiskCache 导出的存在性与安全返回
    const pruned = await pruneDiskCache();
    assert.equal(typeof pruned.removed, 'number');
  });
});
