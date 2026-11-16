// @vitest-environment happy-dom
/**
 * route-coverage.test.js —— 前端调用的每个 /api/dashboard/* 后端必须注册（2026-11-17）
 *
 * 第四处跨进程契约（前三处：profile 默认值、userProfile DTO、event 子类型）。
 *
 * 为什么需要：前端调一个不存在的端点，表现是**静默 404** —— fetch 不抛错、
 * `r.ok` 为 false 但很多调用点只看 `r.error`，于是界面停在空态，用户以为「没有数据」。
 *
 * 判据：
 *   1. 前端调用的每个 /api/dashboard/xxx，后端必须注册（index.js 内联 + server/routes/*.js）
 *   2. 反向断言：两端都必须扫到足够多的路由（防解析失败后静默通过）
 *
 * ⚠️ 第一版只扫了 index.js，报出 12 个「不存在」的端点 —— 全是假阳性，
 *    因为它们注册在 server/routes/*.js 里（模块化路由，26 个）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN = path.resolve(SRC, '../..');   // web-dashboard 根

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(vue|js)$/.test(name)) out.push(p);
  }
  return out;
}

/** 后端注册的全部路由（index.js 内联 + server/routes/*.js） */
function backendRoutes() {
  const routes = new Set();
  const add = (file) => {
    if (!existsSync(file)) return;
    const s = readFileSync(file, 'utf8');
    for (const m of s.matchAll(/path:\s*'([^']+)'/g)) routes.add(m[1]);
  };
  add(path.join(PLUGIN, 'index.js'));
  const rd = path.join(PLUGIN, 'server/routes');
  if (existsSync(rd)) {
    for (const f of readdirSync(rd)) if (f.endsWith('.js')) add(path.join(rd, f));
  }
  return routes;
}

/** 前端调用的端点（只取 /api/dashboard/ 前缀的字面量） */
function frontendCalls() {
  const calls = new Set();
  for (const f of walk(path.join(PLUGIN, 'ui/src'))) {
    if (f.endsWith('.test.js')) continue;
    const s = readFileSync(f, 'utf8');
    // 三种引号都要扫 —— 反引号是模板字符串，本仓大量用类似 URL 的拼接形式
    for (const m of s.matchAll(/['"`](\/api\/dashboard\/[a-zA-Z0-9-]+)/g)) calls.add(m[1]);
  }
  return calls;
}

describe('前后端路由契约', () => {
  it('两端都能扫到足够多的路由（防判据失效）', () => {
    expect(backendRoutes().size, '后端路由解析异常偏少').toBeGreaterThanOrEqual(70);
    expect(frontendCalls().size, '前端调用解析异常偏少').toBeGreaterThanOrEqual(50);
  });

  it('前端调用的每个端点后端都必须注册（否则静默 404）', () => {
    const be = backendRoutes();
    const missing = [...frontendCalls()].filter((u) => !be.has(u));
    expect(missing, '这些端点在界面上表现为「没有数据」，实际是 404: ' + missing.join(', ')).toEqual([]);
  });
});