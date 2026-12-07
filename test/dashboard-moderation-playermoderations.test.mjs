/**
 * dashboard-moderation-playermoderations.test.mjs —— 屏蔽/静音列表端点与解除方法回归（2026-12-07）
 *
 * 修掉的两个真实缺陷：
 *  ① `plugins/official/web-dashboard/server/routes/avatars.js` 的 `GET /api/dashboard/moderation`
 *     请求 `/auth/user/blocked` 与 `/auth/user/muted`（社区 VRChat API 规范 v1.23.0 的 245 条 path
 *     里不存在，实测稳定 404）⇒ 屏蔽页永远显示「暂无屏蔽记录」（把 404 说成「你没屏蔽人」）。
 *     正确端点：`GET /auth/user/playermoderations?type=block|mute`。
 *  ② `POST /api/dashboard/moderation/delete` 调 `api.vrchat.unplayerModerate(...)`，而
 *     `core/plugin-api.js` 的 `buildVrchatApi()` 从未提供该方法 ⇒ 点「解除屏蔽」必然
 *     `TypeError: api.vrchat.unplayerModerate is not a function`。
 *     现已在 buildVrchatApi 新增：PUT /auth/user/unplayermoderate，body `{moderated, type}`。
 *
 * 自包含：本地 node:http stub（127.0.0.1 随机端口）+ `VRC_MONITOR_API_BASE` 指向它
 * （该覆盖只接受 https 或回环 http，见 AGENTS.md），不依赖真实 VRChat 账号/凭据/网络。
 *
 * 覆盖：
 *  - 新方法发 PUT /auth/user/unplayermoderate，body `{moderated, type}`（路径与参数）
 *  - 限流只包一层（复用 api.vrchat.fetch ⇒ 每次调用 rateLimiter totalCalls 恰 +1，不嵌套）
 *  - GET 路由映射 playermoderations 记录 → 前端期望的 {userId, displayName, status, trustLevel, avatarImageUrl}
 *  - 上游 404 ⇒ payload 对应字段为 null（不是抛错，也不是被渲染成 []=「确实没有」）
 *  - DELETE 路由：成功 ok:true；上游 404 ⇒ 返回 {error}（不是 TypeError / 进程异常）
 *  - 参数守门：非 usr_ 前缀 / 非法 type 直接拒绝，不打到上游
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { Readable } from 'node:stream';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(__dirname, '..');

// 日志隔离：惰性初始化会把日志写进仓库 logs/（api-observability 测试同约定）
const { initLogger, setLevel } = await import(pathToFileURL(path.join(REPO, 'core', 'logger.js')).href);
const tmpLogDir = mkdtempSync(path.join(os.tmpdir(), 'vrc-moderation-'));
initLogger({ dir: tmpLogDir, level: 'error' });
setLevel('error');

const { buildPluginApi } = await import(pathToFileURL(path.join(REPO, 'core', 'plugin-api.js')).href);
const { VrchatApiClient } = await import(pathToFileURL(path.join(REPO, 'vrchat-api.js')).href);
const { RateLimiter } = await import(pathToFileURL(path.join(REPO, 'core', 'rate-limiter.js')).href);
const { registerAvatarRoutes } = await import(
  pathToFileURL(path.join(REPO, 'plugins/official/web-dashboard/server/routes/avatars.js')).href
);
const { createDashboardState } = await import(
  pathToFileURL(path.join(REPO, 'plugins/official/web-dashboard/server/state.js')).href
);
const { createServer } = await import(pathToFileURL(path.join(REPO, 'core', 'http-server.js')).href);
const { ctx: coreCtx } = await import(pathToFileURL(path.join(REPO, 'core', 'server-context.js')).href);

// 去标识化判据（issue #308）：usr_ 只允许统一占位模板（scripts/check-deident.mjs）
const USR = 'usr_01234567-0123-4123-8123-0123456789ab';
// 第二个用户 id：刻意**不是** v4 形态，避免撞 ID 轨
const USR_B = 'usr_test-target-block-only';

// ── 本地 stub：记录收到的每一次请求，按开关返回不同形状 ──
const seen = [];
let mode = 'ok';           // 'ok' | '404' | 'mixed'（mixed = 服务端忽略 ?type= 过滤，全量返回）
let lastMethod = '';
let lastPath = '';
let lastBody = null;

const stub = http.createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    lastMethod = req.method;
    lastPath = req.url;
    lastBody = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null;
    seen.push({ method: req.method, url: req.url, body: lastBody });

    const json = (status, payload) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
    };

    if (mode === '404') {
      // 旧端点 + 任何未识别路径统一 404：模拟 VRChat 对不存在 path 的真实响应
      return json(404, { error: { message: 'Not Found' } });
    }

    const url = req.url.split('?')[0];
    if (req.method === 'PUT' && url === '/auth/user/unplayermoderate') {
      // VRChat 实际返回被删除的 playerModeration 记录
      return json(200, { id: 'pmod_00000000-0000-4000-8000-000000000000', type: lastBody?.type });
    }
    if (req.method === 'GET' && url === '/auth/user/playermoderations') {
      const q = new URL(req.url, 'http://127.0.0.1');
      const type = q.searchParams.get('type');
      if (mode === 'mixed') {
        // 模拟「服务端静默忽略 ?type=」：无论要哪种，都回全量混合记录
        return json(200, [
          { id: 'pmod_a', type: 'block', targetUserId: USR, targetDisplayName: '被屏蔽的人' },
          { id: 'pmod_b', type: 'mute', targetUserId: USR_B, targetDisplayName: '被静音的人' },
        ]);
      }
      if (type === 'block') {
        // 典型记录形状：playerModeration（不是完整 User）⇒ 只有 targetUserId / targetDisplayName
        return json(200, [
          { created: '2026-11-01T00:00:00Z', id: 'pmod_a', type: 'block', targetUserId: USR, targetDisplayName: '被屏蔽的人' },
          // 脏条目：没有目标用户 ⇒ 应被过滤（否则前端渲染出无法解除的空行）
          { created: '2026-11-01T00:00:00Z', id: 'pmod_dirty', type: 'block' },
        ]);
      }
      if (type === 'mute') {
        return json(200, [
          { created: '2026-11-02T00:00:00Z', id: 'pmod_b', type: 'mute', targetUserId: USR_B, targetDisplayName: '被静音的人' },
        ]);
      }
      // type 缺失 ⇒ 全量返回（模拟服务端忽略过滤参数，路由应做客户端兜底过滤）
      return json(200, [
        { id: 'pmod_a', type: 'block', targetUserId: USR, targetDisplayName: '被屏蔽的人' },
        { id: 'pmod_b', type: 'mute', targetUserId: USR_B, targetDisplayName: '被静音的人' },
      ]);
    }
    return json(404, { error: { message: 'Not Found' } });
  });
});

let ctx;
let pluginApi;
let routes;
let dashboardState;

before(async () => {
  await new Promise((r) => stub.listen(0, '127.0.0.1', r));
  process.env.VRC_MONITOR_API_BASE = `http://127.0.0.1:${stub.address().port}`;
  delete process.env.VRC_MONITOR_API_TIMEOUT_MS;

  const client = new VrchatApiClient(null, null);
  // minInterval: 1 ⇒ 不真的等默认 2.6s（注意 RateLimiter 用 `options.minInterval || 2600`，
  // 传 0 会被当成 falsy 回落默认值，故只能传正数）；totalCalls 仍逐次自增，可用于断言「只包一层」。
  const rateLimiter = new RateLimiter({ minInterval: 1, maxQueueSize: 50 });

  ctx = { httpRoutes: new Map(), api: client, rateLimiter };
  pluginApi = buildPluginApi('web-dashboard', {
    registry: { hasTool: () => false, registerPluginTool: () => {}, removePluginTools: () => {} },
    ctx,
    services: new Map(),
    serviceOwners: new Map(),
    log: () => {},
  });

  // 只取路由注册能力：真实 api.vrchat + 可断言的路由表
  routes = new Map();
  const routeApi = {
    vrchat: pluginApi.vrchat,
    consume: async () => ({ safeMode: false }),
    http: { registerRoute: (r) => routes.set(`${r.method} ${r.path}`, r.handler) },
    log: () => {},
  };
  dashboardState = createDashboardState();
  registerAvatarRoutes(routeApi, dashboardState);
});

after(async () => {
  if (stub) { stub.closeAllConnections?.(); await new Promise((r) => stub.close(r)); }
  delete process.env.VRC_MONITOR_API_BASE;
  delete process.env.VRC_MONITOR_API_TIMEOUT_MS;
  rmSync(tmpLogDir, { recursive: true, force: true });
});

/** 极简 res 替身：sendJson 只用到 writeHead / end（不带 accept-encoding ⇒ 不走 gzip） */
function makeRes() {
  const out = { status: 200, headers: null, body: null };
  return {
    out,
    get req() { return { headers: {} }; },
    writeHead(status, headers) { out.status = status; out.headers = headers; },
    end(buf) { out.body = buf ? JSON.parse(buf.toString('utf8')) : null; },
  };
}

/** 极简 req 替身：readJsonBody 走 data/end/error */
const makeReq = (body) => Readable.from([Buffer.from(JSON.stringify(body))]);

const call = async (key, req, res) => {
  const handler = routes.get(key);
  assert.ok(handler, `缺少路由 ${key}`);
  await handler(req, res);
  return res.out.body;
};

const resetCache = () => { dashboardState.moderation = { at: 0, data: null }; };

// ── 缺陷 2：新方法本身 ──

test('unplayerModerate：PUT /auth/user/unplayermoderate，body { moderated, type }', async () => {
  mode = 'ok';
  seen.length = 0;
  const before = ctx.rateLimiter.getStats().totalCalls;

  const r = await pluginApi.vrchat.unplayerModerate(USR, 'block');

  assert.equal(lastMethod, 'PUT');
  assert.equal(lastPath, '/auth/user/unplayermoderate');
  assert.deepEqual(lastBody, { moderated: USR, type: 'block' }, 'body 字段名必须是 moderated/type（不是 userId/moderationId）');
  assert.ok(r && typeof r === 'object', '成功响应应原样返回解析后的 JSON');
  assert.equal(ctx.rateLimiter.getStats().totalCalls - before, 1, '限流只包一层（复用 fetch，不嵌套 execute）');
  assert.equal(seen.length, 1, '一次调用只打上游一次');
});

test('unplayerModerate：mute 走同一端点，type 原样透传', async () => {
  mode = 'ok';
  seen.length = 0;
  await pluginApi.vrchat.unplayerModerate(USR_B, 'mute');
  assert.equal(lastPath, '/auth/user/unplayermoderate');
  assert.deepEqual(lastBody, { moderated: USR_B, type: 'mute' });
});

test('unplayerModerate：参数守门——非 usr_ 前缀 / 非法 type 在本地拒绝，不打上游', async () => {
  mode = 'ok';
  seen.length = 0;
  await assert.rejects(() => pluginApi.vrchat.unplayerModerate('', 'block'), /usr_/);
  await assert.rejects(() => pluginApi.vrchat.unplayerModerate('not-a-user', 'block'), /usr_/);
  await assert.rejects(() => pluginApi.vrchat.unplayerModerate(USR, 'ban'), /block.*mute|mute.*block/);
  assert.equal(seen.length, 0, '守门失败不应产生任何上游请求');
});

// ── 缺陷 1：列表端点 + 映射 ──

test('GET /api/dashboard/moderation：打 playermoderations，不再打 blocked/muted', async () => {
  mode = 'ok';
  seen.length = 0;
  resetCache();

  const body = await call('GET /api/dashboard/moderation', {}, makeRes());

  const urls = seen.map((s) => s.url);
  assert.deepEqual(
    urls.slice().sort(),
    ['/auth/user/playermoderations?type=block', '/auth/user/playermoderations?type=mute'],
    '数据源必须是 playermoderations（旧端点已 404）',
  );
  assert.ok(!urls.some((u) => u.includes('/auth/user/blocked')), '不应再请求 /auth/user/blocked');
  assert.ok(!urls.some((u) => u.includes('/auth/user/muted')), '不应再请求 /auth/user/muted');
  assert.equal(body.blocked.length, 1, '脏条目（无 targetUserId）应被过滤');
  assert.equal(body.muted.length, 1);
});

test('GET：playerModeration 记录被映射到前端字段（userId/displayName/status/trustLevel/avatarImageUrl）', async () => {
  mode = 'ok';
  resetCache();
  const body = await call('GET /api/dashboard/moderation', {}, makeRes());

  const b = body.blocked[0];
  assert.deepEqual(Object.keys(b).sort(), ['avatarImageUrl', 'displayName', 'status', 'trustLevel', 'userId']);
  assert.equal(b.userId, USR, 'targetUserId → userId（前端按 userId 解除）');
  assert.equal(b.displayName, '被屏蔽的人', 'targetDisplayName → displayName');
  // playerModeration 记录不含这些字段 ⇒ 空串（不是 undefined，前端已有空值兜底）
  assert.equal(b.status, '');
  assert.equal(b.trustLevel, '');
  assert.equal(b.avatarImageUrl, '');
});

test('GET：服务端忽略 ?type= 回全量时，按 type 客户端兜底分组，绝不把静音的人算进黑名单', async () => {
  mode = 'mixed';
  resetCache();
  const body = await call('GET /api/dashboard/moderation', {}, makeRes());
  // mixed 模式下两个请求拿到的是同一份混合数组 ⇒ 这条断言只能靠路由侧过滤成立
  const blockedIds = body.blocked.map((x) => x.userId);
  const mutedIds = body.muted.map((x) => x.userId);
  assert.deepEqual(blockedIds, [USR], '黑名单只能含 type=block 的记录');
  assert.deepEqual(mutedIds, [USR_B], '静音列表只能含 type=mute 的记录');
  mode = 'ok';
});

test('GET：上游 404 ⇒ blocked/muted 为 null（不抛错，也不伪装成「确实没有」）', async () => {
  mode = '404';
  resetCache();
  const body = await call('GET /api/dashboard/moderation', {}, makeRes());
  assert.equal(body.blocked, null, '404 必须表达为 null（前端据此走错误态）');
  assert.equal(body.muted, null);
  mode = 'ok';
});

// ── 解除路由（缺陷 2 的调用方） ──

test('POST /api/dashboard/moderation/delete：成功返回 ok:true 并调对方法', async () => {
  mode = 'ok';
  seen.length = 0;
  resetCache();
  const body = await call('POST /api/dashboard/moderation/delete', makeReq({ userId: USR, type: 'block' }), makeRes());
  assert.deepEqual(body, { ok: true });
  assert.equal(lastMethod, 'PUT');
  assert.equal(lastPath, '/auth/user/unplayermoderate');
  assert.deepEqual(lastBody, { moderated: USR, type: 'block' });
});

test('POST delete：上游 404 ⇒ 返回 { error }（不是 TypeError，也不是静默成功）', async () => {
  mode = '404';
  seen.length = 0;
  const body = await call('POST /api/dashboard/moderation/delete', makeReq({ userId: USR, type: 'mute' }), makeRes());
  assert.ok(body && typeof body.error === 'string', '应把上游失败转成 error 字段');
  assert.match(body.error, /404/, '错误文案应带状态码，便于分诊');
  assert.equal(body.ok, undefined, '失败不得返回 ok:true');
  mode = 'ok';
});

test('POST delete：参数非法时不打上游', async () => {
  mode = 'ok';
  seen.length = 0;
  const body = await call('POST /api/dashboard/moderation/delete', makeReq({ userId: '', type: 'block' }), makeRes());
  assert.match(body.error, /bad-params/);
  assert.equal(seen.length, 0);
});

test('POST delete：安全模式下拦截（破坏性操作）', async () => {
  mode = 'ok';
  seen.length = 0;
  routes.delete('POST /api/dashboard/moderation/delete');
  const routeApi = {
    vrchat: pluginApi.vrchat,
    consume: async () => ({ safeMode: true }),
    http: { registerRoute: (r) => routes.set(`${r.method} ${r.path}`, r.handler) },
    log: () => {},
  };
  registerAvatarRoutes(routeApi, createDashboardState());
  const body = await call('POST /api/dashboard/moderation/delete', makeReq({ userId: USR, type: 'block' }), makeRes());
  assert.match(body.error, /安全模式/);
  assert.equal(seen.length, 0, '安全模式下不得发出上游请求');
});


// ── 端到端：走真实核心 HTTP 分发（证明路由真的被 /api/... 命中，而不只是 handler 可调用） ──

test('E2E：HTTP 分发下 GET /api/dashboard/moderation 返回映射后的 JSON', async () => {
  mode = 'ok';
  // 开发态（未配置 token）：清掉 .env 可能带来的 token，避免 fail-closed 401 干扰
  delete process.env.VRC_MONITOR_AUTH_TOKEN;
  delete process.env.VRC_MONITOR_API_KEY;

  coreCtx.httpRoutes = new Map();
  coreCtx.storage = { getStats: () => ({ events: 0, friends: 0, world_cache: 0 }) };
  coreCtx.pluginLoader = { getStatus: () => [], hasService: () => false, consume: () => ({ token: null }) };
  coreCtx.serverState = { started: Date.now(), authUser: null, needsOtp: false, needsTotp: false };
  const e2eState = createDashboardState();
  const e2eApi = {
    vrchat: pluginApi.vrchat,
    consume: async () => ({ safeMode: false }),
    http: { registerRoute: (r) => coreCtx.httpRoutes.set(`${r.method} ${r.path}`, { ...r, pluginName: 'web-dashboard' }) },
    log: () => {},
  };
  registerAvatarRoutes(e2eApi, e2eState);

  const server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const getJson = (pathname) => new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${port}${pathname}`, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(data) }));
    }).on('error', reject);
  });

  try {
    const r = await getJson('/api/dashboard/moderation');
    assert.equal(r.status, 200);
    assert.equal(r.body.blocked.length, 1);
    assert.equal(r.body.blocked[0].userId, USR);
    assert.equal(r.body.muted[0].userId, USR_B);
  } finally {
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
  }
});
