import { test } from 'node:test';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import { SocialAnalytics } from '../core/analytics/social.js';
import { ctx } from '../core/server-context.js';
import { handleGetWeeklyReport } from '../core/tools/events.js';

test('周报的 UTC 查询窗口截止于当前时刻', async (t) => {
  const end = '2026-11-21T17:30:00.000Z';
  const start = '2026-11-14T17:30:00.000Z';
  t.mock.method(Date, 'now', () => Date.parse(end));
  const storage = ctx.storage;
  const authUser = ctx.serverState.authUser;
  const windows = [];
  const capture = (from, to) => windows.push([from, to]);
  try {
    ctx.serverState.authUser = { id: 'test-user' };
    ctx.storage = {
      getOwnWorldSessions(from, to) { capture(from, to); return []; },
      getWeeklyCompanions(_userId, from, to) { capture(from, to); return new Map(); },
      getOnlinePattern: () => ({}),
      query(_sql, params) { capture(params.$s, params.$e); return []; },
      getFriendGroupStats(from, to) { capture(from, to); return new Map(); },
      getNicknames: () => [],
    };
    const report = await handleGetWeeklyReport({ days: 7 });
    assert.deepEqual(report.period, { start, end, days: 7, tz: 'UTC' });
    assert.deepEqual(windows, Array.from({ length: 4 }, () => [start, end]));
  } finally {
    ctx.storage = storage;
    ctx.serverState.authUser = authUser;
  }
});

test('周报同屏统计从查询起点开始，仍按北京时间分日', () => {
  const db = new Database(':memory:');
  try {
    db.exec('CREATE TABLE events (id INTEGER PRIMARY KEY, user_id TEXT, display_name TEXT, type TEXT, created_at TEXT, content_json TEXT)');
    const insert = db.prepare('INSERT INTO events (user_id, display_name, type, created_at, content_json) VALUES (?, ?, ?, ?, ?)');
    for (const time of ['2026-11-20T17:00:00.000Z', '2026-11-20T18:00:00.000Z', '2026-11-21T16:30:00.000Z']) {
      const content = JSON.stringify({ location: 'wrld_example:123' });
      insert.run('self', '自己', 'user-location', time, content);
      insert.run('peer', '伙伴', 'friend-location', time, content);
    }
    const analytics = new SocialAnalytics({
      query(sql, params) {
        const bindings = Object.fromEntries(Object.entries(params).map(([key, value]) => [key.slice(1), value]));
        return db.prepare(sql).all(bindings);
      },
    });
    const result = analytics.getWeeklyCompanions('self', '2026-11-20T18:00:00.000Z', '2026-11-21T16:30:00.000Z');
    assert.deepEqual(result.get('peer')?.dayCounts, { '11-21': 1, '11-22': 1 });
    assert.equal(result.get('peer')?.matchCount, 2);
  } finally {
    db.close();
  }
});

test('跨年窗口的每日足迹按真实日期排序', async (t) => {
  const end = '2027-01-02T04:00:00.000Z';
  t.mock.method(Date, 'now', () => Date.parse(end));
  const storage = ctx.storage;
  const authUser = ctx.serverState.authUser;
  const api = ctx.api;
  try {
    ctx.serverState.authUser = { id: 'test-user' };
    ctx.api = { _request: async () => ({ status: 404, data: null }) };
    ctx.storage = {
      getOwnWorldSessions: () => [
        { worldId: 'wrld_dec', start: '2026-12-30T12:00:00.000Z', end: '2026-12-30T13:00:00.000Z', minutes: 60 },
        { worldId: 'wrld_jan', start: '2027-01-01T12:00:00.000Z', end: '2027-01-01T13:00:00.000Z', minutes: 60 },
      ],
      getWeeklyCompanions: () => new Map(),
      getOnlinePattern: () => ({}),
      query: () => [],
      getFriendGroupStats: () => new Map(),
      getNicknames: () => [],
      getWorldName: () => null,
    };
    const report = await handleGetWeeklyReport({ days: 7 });
    const days = report.daily.map((d) => d.day);
    assert.deepEqual(days, ['12-30', '01-01']);
    assert.ok(days.indexOf('12-30') < days.indexOf('01-01'));
  } finally {
    ctx.storage = storage;
    ctx.serverState.authUser = authUser;
    ctx.api = api;
  }
});

test('只有一天活跃时，间隔应为未知而不是 0 天', async (t) => {
  const end = '2026-11-21T12:00:00.000Z';
  t.mock.method(Date, 'now', () => Date.parse(end));
  const storage = ctx.storage;
  const authUser = ctx.serverState.authUser;
  const api = ctx.api;
  try {
    ctx.serverState.authUser = { id: 'test-user' };
    ctx.api = { _request: async () => ({ status: 404, data: null }) };
    ctx.storage = {
      getOwnWorldSessions: () => [],
      getWeeklyCompanions: () => new Map(),
      // 只有一个活跃日 ⇒ 没有「两次活跃之间」的间隔可算
      getOnlinePattern: () => ({ activeDates: ['2026-11-21'], frequency: { avgGapDays: 0, longestGapDays: 0 }, peak: { activePeakHour: 10 } }),
      query: () => [],
      getFriendGroupStats: () => new Map(),
      getNicknames: () => [],
      getWorldName: () => null,
    };
    const report = await handleGetWeeklyReport({ days: 7 });
    assert.equal(report.ownPattern.avgGapDays, null, '单日活跃不应报成 0 天间隔');
    assert.equal(report.ownPattern.longestGapDays, null, '单日活跃不应报成 0 天间隔');
  } finally {
    ctx.storage = storage;
    ctx.serverState.authUser = authUser;
    ctx.api = api;
  }
});

test('间隔天数保留一位小数，不把浮点尾数直接透出', async (t) => {
  const end = '2026-11-21T12:00:00.000Z';
  t.mock.method(Date, 'now', () => Date.parse(end));
  const storage = ctx.storage;
  const authUser = ctx.serverState.authUser;
  const api = ctx.api;
  try {
    ctx.serverState.authUser = { id: 'test-user' };
    ctx.api = { _request: async () => ({ status: 404, data: null }) };
    ctx.storage = {
      getOwnWorldSessions: () => [],
      getWeeklyCompanions: () => new Map(),
      getOnlinePattern: () => ({ activeDates: ['2026-11-21', '2026-11-19', '2026-11-18'], frequency: { avgGapDays: 1.6666666666666667, longestGapDays: 2 }, peak: { activePeakHour: 10 } }),
      query: () => [],
      getFriendGroupStats: () => new Map(),
      getNicknames: () => [],
      getWorldName: () => null,
    };
    const report = await handleGetWeeklyReport({ days: 7 });
    assert.equal(report.ownPattern.avgGapDays, 1.7);
    assert.equal(report.ownPattern.longestGapDays, 2);
  } finally {
    ctx.storage = storage;
    ctx.serverState.authUser = authUser;
    ctx.api = api;
  }
});
