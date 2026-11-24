/**
 * status-sync-template.test.mjs — 动态状态模板占位符（2026-09-22 用户要求拆分在线数）
 *
 * 覆盖：{online}（沿用 ONLINE_INCLUDE_WEB 口径）/ {total}|{总在线} / {webOnline}|{web在线} / {gameOnline}|{非web在线}
 * 与 64 码点截断（emoji 不被切半）。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DynamicStatusSync } from '../core/status-sync.js';

function makeSync() {
  const ctx = { storage: { getConfig: () => null, setConfig: () => {}, query: () => [] }, friendState: { getOnlineCount: () => 3 }, api: {} };
  return new DynamicStatusSync(ctx, () => {});
}

test('三计数占位符各自替换（只留英文，用户 2026-09-22 定）', () => {
  const s = makeSync();
  const counts = { total: 7, web: 2, game: 5 };
  assert.equal(s.render('总{online}人', 3, counts), '总7人', '{online} 现与 {total} 同义（总在线）');
  assert.equal(s.render('总{total}/Web{webOnline}/游戏{gameOnline}', 3, counts), '总7/Web2/游戏5');
});

test('中文别名 {总在线}/{web在线}/{非web在线} 同样替换', () => {
  // 2026-11-24：MCP 文档一直声称支持这三个中文别名，但 render 只替换英文名 ——
  // 用户按文档写「在线{总在线}人」，状态里会原样出现「{总在线}」。
  const s = makeSync();
  const counts = { total: 7, web: 2, game: 5 };
  assert.equal(s.render('在线{总在线}人', 3, counts), '在线7人');
  assert.equal(s.render('{web在线}/{非web在线}', 3, counts), '2/5');
});

test('没有 counts 时回退：total=online、web=0、game=total', () => {
  const s = makeSync();
  assert.equal(s.render('{total}/{webOnline}/{gameOnline}', 4), '4/0/4');
});

test('截断按码点（emoji 不切半）', () => {
  const s = makeSync();
  const out = s.render('🎉'.repeat(40), 1, { total: 1, web: 0, game: 1 });
  assert.ok(Array.from(out).length <= 64);
  assert.ok(!out.includes('\uFFFD'));
});
