/**
 * test/core-swarm-fixes.test.mjs — Core A1-A9 修复项回归测试
 *
 * 覆盖：
 *   - A1 (vrchat-api.js): saveCookieToFile 建父目录 + 无不带 mode 的 writeFileSync 回退 + logger 告警
 *   - A2 (core/http-server.js): DELETE /mcp 清会话、会话上限/TTL 过期淘汰、POST /mcp 413 请求体限制
 *   - A3 (core/status-sync.js): 中文别名 {总在线}/{web在线}/{非web在线} 在 suffix 模式幂等剥离不无限累加
 *   - A4 (core/plugin-loader.js & start-monitor.js): PluginLoader.unloadAll() 卸载清理 + start-monitor 互斥锁/淘汰/关停钩子
 *   - A5 (core/otp-fetcher.js): execFileSync 参数数组传参（含 shell 元字符不注入）+ 成功留痕
 *   - A6 (core/dashboard-services.js): setBoundedMap / addBoundedSet 有界淘汰与过期清理
 *   - A7 (core/notify-channels.js): webhook 通道 logExtSuccess/logExtFailure 留痕 + desktop 异步非阻塞
 *   - A8 (core/fetch-x-worlds.js): resolveTcoLink 成功/失败 extLog 留痕 + scanCreatorWorlds 真实耗时 + stateFile 权限收紧
 *   - A9 (core/safe-mode.js): 4 个群组破坏性工具纳入 DESTRUCTIVE_TOOLS 拦截
 *
 * 自包含：仅使用临时目录与本地回环测试服务器，不接触生产数据与真实凭据。
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.join(__dirname, '..');

const tmpRoots = [];
function makeTmpDir(prefix) {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  tmpRoots.push(dir);
  return dir;
}

after(() => {
  for (const dir of tmpRoots) {
    try { rmSync(dir, { recursive: true, force: true }); } catch {}
  }
});

// ── A1: vrchat-api.js cookie 权限与父目录创建 ──
test('A1: saveCookieToFile 自动创建嵌套父目录且代码不含无 mode 降级写', async () => {
  const { VrchatApiClient } = await import(pathToFileURL(path.join(REPO, 'vrchat-api.js')).href);
  const root = makeTmpDir('vrc-a1-');
  const nestedCookie = path.join(root, 'nested', 'data', 'auth_cookie.txt');

  const api = new VrchatApiClient('user@example.com', 'pass');
  api.authCookie = 'auth=test_cookie_value';
  api.saveCookieToFile(nestedCookie);

  assert.equal(existsSync(nestedCookie), true, '应自动创建父目录并写入 cookie 文件');
  assert.equal(readFileSync(nestedCookie, 'utf-8'), 'auth=test_cookie_value');

  if (process.platform !== 'win32') {
    const dirMode = statSync(path.dirname(nestedCookie)).mode & 0o777;
    const fileMode = statSync(nestedCookie).mode & 0o777;
    assert.equal(dirMode, 0o700, 'POSIX 父目录应为 0700');
    assert.equal(fileMode, 0o600, 'POSIX cookie 文件应为 0600');
  }

  // 验证源码已移除不带 mode 的 writeFileSync(this._cookiePath, ...) 兜底和裸 console.warn
  const src = readFileSync(path.join(REPO, 'vrchat-api.js'), 'utf-8');
  assert.ok(!/writeFileSync\(this\._cookiePath,\s*this\.authCookie\)/.test(src), '不得保留不带 mode 的 writeFileSync 回退');
  assert.ok(!/console\.warn\('\[auth\]/.test(src), 'auth 权限告警应走 getLogger("api") 而非 console.warn');
});

// ── A2: core/http-server.js 会话生命周期与请求体上限 ──
test('A2: DELETE /mcp 删除会话、会话上限/TTL 淘汰、POST /mcp 超限返回 413', async () => {
  const { createServer } = await import(pathToFileURL(path.join(REPO, 'core', 'http-server.js')).href);
  const { ctx } = await import(pathToFileURL(path.join(REPO, 'core', 'server-context.js')).href);
  const { RateLimiter } = await import(pathToFileURL(path.join(REPO, 'core', 'rate-limiter.js')).href);

  const savedEnv = {
    AUTH_TOKEN: process.env.VRC_MONITOR_AUTH_TOKEN,
    API_KEY: process.env.VRC_MONITOR_API_KEY,
    MAX_SESSIONS: process.env.VRC_MONITOR_MCP_MAX_SESSIONS,
    SESSION_TTL: process.env.VRC_MONITOR_MCP_SESSION_TTL_MS,
    MAX_BODY: process.env.VRC_MONITOR_MCP_MAX_BODY_BYTES,
  };

  delete process.env.VRC_MONITOR_AUTH_TOKEN;
  delete process.env.VRC_MONITOR_API_KEY;
  process.env.VRC_MONITOR_MCP_MAX_SESSIONS = '2';
  process.env.VRC_MONITOR_MCP_SESSION_TTL_MS = '60000';
  process.env.VRC_MONITOR_MCP_MAX_BODY_BYTES = '256';

  ctx.storage = { getStats: () => ({ events: 0, friends: 0, world_cache: 0 }) };
  ctx.rateLimiter = new RateLimiter({ minInterval: 1 });
  ctx.serverState = { started: Date.now(), authUser: null, needsOtp: false, needsTotp: false };
  ctx.paths = { PORT: 0, HOST: '127.0.0.1' };
  ctx.httpRoutes = new Map();
  ctx.pluginLoader = { getStatus: () => [], hasService: () => false, consume: () => ({ token: null }) };

  const server = createServer();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  const postMcp = (bodyStr, sid = null) => fetch(`http://127.0.0.1:${port}/mcp`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(sid ? { 'Mcp-Session-Id': sid } : {}),
    },
    body: bodyStr,
  });

  try {
    // 1) DELETE /mcp 删除指定会话
    const r1 = await postMcp(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} }));
    assert.equal(r1.status, 200);
    const sid1 = r1.headers.get('mcp-session-id');
    assert.ok(sid1);

    const r1Reuse = await postMcp(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }), sid1);
    assert.equal(r1Reuse.headers.get('mcp-session-id'), sid1, '未删除前应复用原会话 ID');

    const delRes = await fetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'DELETE',
      headers: { 'Mcp-Session-Id': sid1 },
    });
    assert.equal(delRes.status, 204);

    const r1AfterDel = await postMcp(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'ping' }), sid1);
    const sidAfterDel = r1AfterDel.headers.get('mcp-session-id');
    assert.notEqual(sidAfterDel, sid1, 'DELETE /mcp 后原会话应被移除并分配新会话 ID');

    // 2) 会话上限 MAX_SESSIONS=2 淘汰最旧会话
    const rA = await postMcp(JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'ping' }));
    const sidA = rA.headers.get('mcp-session-id');
    const rB = await postMcp(JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'ping' }));
    const sidB = rB.headers.get('mcp-session-id');
    assert.notEqual(sidA, sidB);
    // 此时缓存中为 [sidA, sidB]（sidAfterDel 已被挤出，再验证 sidA 被 sidC 挤出）
    const rC = await postMcp(JSON.stringify({ jsonrpc: '2.0', id: 6, method: 'ping' }));
    const sidC = rC.headers.get('mcp-session-id');
    assert.notEqual(sidC, sidA);

    const rACheck = await postMcp(JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'ping' }), sidA);
    assert.notEqual(rACheck.headers.get('mcp-session-id'), sidA, '超过 MAX_SESSIONS=2 后最旧会话 sidA 应被淘汰');

    // 3) 会话 TTL 过期淘汰
    process.env.VRC_MONITOR_MCP_SESSION_TTL_MS = '30';
    const rTtl = await postMcp(JSON.stringify({ jsonrpc: '2.0', id: 8, method: 'ping' }));
    const sidTtl = rTtl.headers.get('mcp-session-id');
    await new Promise((r) => setTimeout(r, 60));
    const rTtlAfter = await postMcp(JSON.stringify({ jsonrpc: '2.0', id: 9, method: 'ping' }), sidTtl);
    assert.notEqual(rTtlAfter.headers.get('mcp-session-id'), sidTtl, '超过 TTL 的会话应过期淘汰');

    // 4) POST /mcp 请求体超限返回 413（含无 Content-Length 的流式分块请求）
    const oversized = JSON.stringify({ jsonrpc: '2.0', id: 10, method: 'ping', pad: 'x'.repeat(400) });
    const res413 = await postMcp(oversized);
    assert.equal(res413.status, 413, '带 Content-Length 超限请求应返回 413');
    const json413 = await res413.json();
    assert.match(json413.error.message, /bytes limit/i);

    // 无 Content-Length 分块流式超限请求
    const chunked413 = await new Promise((resolve, reject) => {
      const req = http.request(`http://127.0.0.1:${port}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Transfer-Encoding': 'chunked' },
      }, (res) => {
        let data = '';
        res.on('data', (c) => { data += c; });
        res.on('end', () => resolve({ status: res.statusCode, data }));
      });
      req.on('error', () => {});
      req.write('{"jsonrpc":"2.0","id":11,"pad":"');
      req.write('y'.repeat(300));
      req.end('"}');
    });
    assert.equal(chunked413.status, 413, '分块流式超限请求也应返回 413');
  } finally {
    await new Promise((r) => server.close(r));
    if (savedEnv.AUTH_TOKEN !== undefined) process.env.VRC_MONITOR_AUTH_TOKEN = savedEnv.AUTH_TOKEN;
    if (savedEnv.API_KEY !== undefined) process.env.VRC_MONITOR_API_KEY = savedEnv.API_KEY;
    if (savedEnv.MAX_SESSIONS === undefined) delete process.env.VRC_MONITOR_MCP_MAX_SESSIONS;
    else process.env.VRC_MONITOR_MCP_MAX_SESSIONS = savedEnv.MAX_SESSIONS;
    if (savedEnv.SESSION_TTL === undefined) delete process.env.VRC_MONITOR_MCP_SESSION_TTL_MS;
    else process.env.VRC_MONITOR_MCP_SESSION_TTL_MS = savedEnv.SESSION_TTL;
    if (savedEnv.MAX_BODY === undefined) delete process.env.VRC_MONITOR_MCP_MAX_BODY_BYTES;
    else process.env.VRC_MONITOR_MCP_MAX_BODY_BYTES = savedEnv.MAX_BODY;
  }
});

// ── A3: core/status-sync.js 中文占位符后缀剥离 ──
test('A3: suffixPattern 支持中文别名 {总在线}/{web在线}/{非web在线} 且 suffix 模式不无限累加', async () => {
  const { DynamicStatusSync, suffixPattern, stripSuffix } = await import(pathToFileURL(path.join(REPO, 'core', 'status-sync.js')).href);

  const pat1 = suffixPattern('在线 {总在线} 人');
  assert.ok(pat1 && pat1.test('打机中 · 在线 5 人'));
  assert.equal(stripSuffix('打机中 · 在线 5 人', '在线 {总在线} 人'), '打机中');
  assert.equal(stripSuffix('打机中 · 在线 5 人 · 在线 9 人', '在线 {总在线} 人'), '打机中');

  const tpl2 = '游戏{非web在线}/网页{web在线}/总{总在线}';
  assert.equal(stripSuffix('挂机 · 游戏3/网页2/总5', tpl2), '挂机');

  let now = 1_000_000;
  const state = {
    desc: '写代码中',
    cfg: JSON.stringify({ enabled: true, mode: 'suffix', template: '在线 {总在线} 人', separator: ' · ' }),
    puts: [],
  };
  const ctx = {
    storage: {
      getConfig: () => state.cfg,
      setConfig: (_k, v) => { state.cfg = v; },
      query: () => [{ total: 6, web: 1, game: 5 }],
    },
    friendState: { getOnlineCount: () => 6 },
    api: {
      _request: async (m, _p, body) => {
        if (m === 'GET') return { status: 200, data: { id: 'usr_01234567-0123-4123-8123-0123456789ab', status: 'active', statusDescription: state.desc } };
        if (m === 'PUT') { state.puts.push(body.statusDescription); state.desc = body.statusDescription; return { status: 200, data: {} }; }
        return { status: 404, data: {} };
      },
    },
  };
  const sync = new DynamicStatusSync(ctx, { now: () => now });
  const r1 = await sync.sync();
  assert.equal(r1.action, 'synced');
  assert.equal(state.desc, '写代码中 · 在线 6 人');
  for (let i = 0; i < 4; i++) {
    now += 70_000;
    const rN = await sync.sync();
    assert.equal(rN.action, 'skipped');
    assert.equal(rN.reason, 'unchanged');
  }
  assert.equal(state.puts.length, 1, '后续同步不应重复 PUT 或无限累加后缀');
});

// ── A4: PluginLoader.unloadAll() 与 start-monitor.js 互斥/清理守卫 ──
test('A4: PluginLoader.unloadAll() 调用 dispose、关闭 watcher 并清理工具与服务', async () => {
  const { PluginLoader } = await import(pathToFileURL(path.join(REPO, 'core', 'plugin-loader.js')).href);
  let disposed = 0;
  let watcherClosed = 0;
  const removedTools = [];
  const loader = new PluginLoader({
    registry: { removePluginTools: (n) => removedTools.push(n) },
    ctx: {
      httpRoutes: new Map([['GET /p', { pluginName: 'demo' }]]),
      healthExtras: { demo: { ok: true } },
    },
    log: () => {},
    notifier: null,
  });
  loader.plugins.set('demo', {
    name: 'demo',
    status: 'loaded',
    dispose: () => { disposed += 1; },
  });
  loader.services.set('demo.svc', () => 1);
  loader.serviceOwners.set('demo.svc', 'demo');
  loader.watchers.push({ close: () => { watcherClosed += 1; } });
  loader._reloadTimers.set('demo', setTimeout(() => {}, 60_000));

  loader.unloadAll();

  assert.equal(disposed, 1, 'unloadAll 应调用已加载插件的 dispose');
  assert.equal(watcherClosed, 1, 'unloadAll 应关闭所有 fs watcher');
  assert.equal(loader._reloadTimers.size, 0, 'unloadAll 应清空热重载定时器');
  assert.equal(loader.services.has('demo.svc'), false, 'unloadAll 应注销插件服务');
  assert.equal(loader.ctx.httpRoutes.size, 0, 'unloadAll 应清理插件路由');
  assert.equal(loader.ctx.healthExtras.demo, undefined, 'unloadAll 应清理 healthExtras');
  assert.deepEqual(removedTools, ['demo']);
  assert.equal(loader.plugins.get('demo').status, 'disabled');

  const monitorSrc = readFileSync(path.join(REPO, 'start-monitor.js'), 'utf-8');
  for (const sym of ['_onlineRefreshRunning', '_avatarSyncRunning', '_trackedRefreshRunning', '_backupRunning', 'unloadAll', 'lastOnlineAt.delete']) {
    assert.ok(monitorSrc.includes(sym), `start-monitor.js 应包含 ${sym}`);
  }
});

// ── A5: core/otp-fetcher.js 使用 execFileSync 且免受 shell 元字符注入 ──
test('A5: fetchOtpFromEmail 使用 execFileSync 安全传参（含 shell 元字符）并记录 extLog', async () => {
  const { ctx } = await import(pathToFileURL(path.join(REPO, 'core', 'server-context.js')).href);
  const ext = await import(pathToFileURL(path.join(REPO, 'core', 'ext-log.js')).href);
  const { fetchOtpFromEmail } = await import(pathToFileURL(path.join(REPO, 'core', 'otp-fetcher.js')).href);

  const workDir = makeTmpDir('vrc-a5-');
  mkdirSync(path.join(workDir, 'scripts'), { recursive: true });
  const secret = 'auth&code|$(evil)"\'`123';
  // 用 node 执行脚本桩验证 argv 原样透传、不经 shell 解析
  writeFileSync(
    path.join(workDir, 'scripts', 'fetch-otp.py'),
    [
      'const [, , email, code, host] = process.argv;',
      `if (email !== 'test@example.com' || code !== ${JSON.stringify(secret)} || host !== 'imap.example.com') {`,
      '  process.exit(3);',
      '}',
      "console.log('482910');",
    ].join('\n'),
    'utf-8'
  );
  const credFile = path.join(workDir, 'credentials.json');
  writeFileSync(credFile, JSON.stringify({
    email: 'test@example.com',
    imap_auth_code: secret,
    imap_host: 'imap.example.com',
  }), 'utf-8');

  const savedPaths = ctx.paths;
  const savedPython = process.env.VRC_MONITOR_PYTHON;
  ctx.paths = { __dirname: workDir, CRED_FILE: credFile };
  process.env.VRC_MONITOR_PYTHON = process.execPath;
  ext.resetExtStats();

  try {
    const otp = await fetchOtpFromEmail();
    assert.equal(otp, '482910');
    assert.equal(ext.getExtStats().failures, 0);
  } finally {
    ctx.paths = savedPaths;
    if (savedPython === undefined) delete process.env.VRC_MONITOR_PYTHON;
    else process.env.VRC_MONITOR_PYTHON = savedPython;
  }

  const src = readFileSync(path.join(REPO, 'core', 'otp-fetcher.js'), 'utf-8');
  assert.ok(src.includes('execFileSync'), 'otp-fetcher.js 应使用 execFileSync');
  assert.ok(!/\bexecSync\b/.test(src), 'otp-fetcher.js 不得使用 execSync');
});

// ── A6: core/dashboard-services.js 有界缓存与过期清理 ──
test('A6: setBoundedMap 与 addBoundedSet 限制容量并优先清理过期条目', async () => {
  const { setBoundedMap, addBoundedSet } = await import(pathToFileURL(path.join(REPO, 'core', 'dashboard-services.js')).href);

  const m = new Map();
  const now = Date.now();
  setBoundedMap(m, 'expired1', { until: now - 1000 }, 2, (v, t) => v.until <= t);
  setBoundedMap(m, 'fresh1', { until: now + 60_000 }, 2, (v, t) => v.until <= t);
  // 达到上限 2 后再写入，应先清掉 expired1 而保留 fresh1
  setBoundedMap(m, 'fresh2', { until: now + 60_000 }, 2, (v, t) => v.until <= t);
  assert.equal(m.has('expired1'), false, '过期条目应优先被清理');
  assert.equal(m.has('fresh1'), true, '未过期条目应保留');
  assert.equal(m.has('fresh2'), true);

  // 全部未过期时按 LRU 淘汰最旧项（先刷新 fresh1）
  setBoundedMap(m, 'fresh1', { until: now + 60_000 }, 2, (v, t) => v.until <= t);
  setBoundedMap(m, 'fresh3', { until: now + 60_000 }, 2, (v, t) => v.until <= t);
  assert.equal(m.size, 2);
  assert.equal(m.has('fresh2'), false, 'LRU 最旧未刷新条目 fresh2 应被淘汰');
  assert.equal(m.has('fresh1'), true);
  assert.equal(m.has('fresh3'), true);

  const s = new Set();
  addBoundedSet(s, 'a', 2);
  addBoundedSet(s, 'b', 2);
  addBoundedSet(s, 'a', 2); // 刷新 a 到队尾
  addBoundedSet(s, 'c', 2); // 应淘汰 b
  assert.deepEqual([...s], ['a', 'c']);
});

// ── A7: core/notify-channels.js webhook extLog 与 desktop 异步非阻塞 ──
test('A7: makeWebhookChannel 记录成功/失败 extLog；desktop 通道为异步函数且无单引号拼接', async () => {
  const { buildChannels } = await import(pathToFileURL(path.join(REPO, 'core', 'notify-channels.js')).href);
  const ext = await import(pathToFileURL(path.join(REPO, 'core', 'ext-log.js')).href);

  let mode = 200;
  let received = null;
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      received = JSON.parse(body);
      res.writeHead(mode, { 'Content-Type': 'application/json' });
      res.end('{}');
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/hook`;

  try {
    ext.resetExtStats();
    const [desktopCh, webhookCh] = buildChannels({ channels: ['desktop', 'webhook'], webhook_url: url });
    assert.equal(desktopCh.constructor.name, 'AsyncFunction', 'desktop 通道应为异步实现');

    await webhookCh('recovered', 'ok');
    assert.equal(received.event, 'recovered');
    assert.equal(ext.getExtStats().failures, 0);

    mode = 502;
    await assert.rejects(() => webhookCh('otpFailed', 'fail'), /webhook HTTP 502/);
    assert.equal(ext.getExtStats().failures, 1);
    assert.equal(ext.getExtStats().lastFailure.service, 'Webhook');
  } finally {
    await new Promise((r) => server.close(r));
  }

  const src = readFileSync(path.join(REPO, 'core', 'notify-channels.js'), 'utf-8');
  assert.ok(!/\bexecFileSync\b/.test(src), 'notify-channels.js 不得使用阻塞 execFileSync');
  assert.ok(src.includes('-EncodedCommand'), 'Windows toast 应使用 -EncodedCommand + env 传参');
});

// ── A8: core/fetch-x-worlds.js extLog 与 stateFile 权限 ──
test('A8: resolveTcoLink 记录 extLog；fetch-x-worlds.js 各通道与 stateFile 权限收紧齐全', async () => {
  const { resolveTcoLink } = await import(pathToFileURL(path.join(REPO, 'core', 'fetch-x-worlds.js')).href);
  const ext = await import(pathToFileURL(path.join(REPO, 'core', 'ext-log.js')).href);

  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<meta http-equiv="refresh" content="0;URL=https://vrchat.com/home/world/wrld_01234567-0123-4123-8123-0123456789ab">');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;

  try {
    ext.resetExtStats();
    const resolved = await resolveTcoLink(`http://127.0.0.1:${port}/tco`);
    assert.equal(resolved, 'https://vrchat.com/home/world/wrld_01234567-0123-4123-8123-0123456789ab');
    assert.equal(ext.getExtStats().failures, 0);

    await new Promise((r) => server.close(r));
    const failed = await resolveTcoLink(`http://127.0.0.1:${port}/tco`, { timeoutMs: 500 });
    assert.equal(failed, null);
    assert.equal(ext.getExtStats().failures, 1, 'resolveTcoLink 失败应记录 ext failure');
  } finally {
    try { await new Promise((r) => server.close(r)); } catch {}
  }

  const src = readFileSync(path.join(REPO, 'core', 'fetch-x-worlds.js'), 'utf-8');
  assert.ok(!/durationMs:\s*0\b/.test(src), 'scanCreatorWorlds 不得硬编码 durationMs: 0');
  assert.ok(src.includes('chmodSync(stateFile, 0o600)'), 'storageState 保存后应强制 chmodSync(0o600)');
  for (const label of ['Nitter RSS 抓取', 'SearchTimeline 抓取', '浏览器抓取', 't.co 短链解包']) {
    assert.ok(src.includes(label), `fetch-x-worlds.js 应包含 ${label} 的 logExtSuccess 留痕`);
  }
});

// ── A9: core/safe-mode.js 纳入 4 个群组破坏性工具 ──
test('A9: DESTRUCTIVE_TOOLS 包含 4 个群组破坏性工具并在安全模式下拦截', async () => {
  const { DESTRUCTIVE_TOOLS, filterTools, assertToolAllowed } = await import(pathToFileURL(path.join(REPO, 'core', 'safe-mode.js')).href);
  const saved = process.env.VRC_MONITOR_SAFE_MODE;
  process.env.VRC_MONITOR_SAFE_MODE = 'true';

  const groupTools = [
    'set_group_announcement',
    'delete_group_announcement',
    'update_group_post',
    'delete_group_post',
  ];
  try {
    for (const name of groupTools) {
      assert.ok(DESTRUCTIVE_TOOLS.includes(name), `DESTRUCTIVE_TOOLS 应包含 ${name}`);
      const filtered = filterTools([{ name }, { name: 'get_group_posts' }]);
      assert.deepEqual(filtered.map((t) => t.name), ['get_group_posts'], `${name} 应被 filterTools 过滤`);
      assert.throws(() => assertToolAllowed(name), (e) => e.safeModeBlocked === true, `${name} 应被 assertToolAllowed 拦截`);
    }
  } finally {
    if (saved === undefined) delete process.env.VRC_MONITOR_SAFE_MODE;
    else process.env.VRC_MONITOR_SAFE_MODE = saved;
  }
});
