// @vitest-environment node
//
// cache-definitions-consistent.test.js —— 缓存 TTL / 槽位 / 使用必须三方一致（2026-11-17 第 203 轮）
//
// 背景：`CACHE_TTLS` 定义 TTL、`createDashboardState` 定义槽位、路由里用 getCached/setCached。
// 三者任一缺失都会静默失效：
//
//   · 有 TTL 无槽位  → setCached 抛「未知 Dashboard 缓存」（运行时才炸）
//   · 有槽位无 TTL   → getCached 永远返回 null（缓存永不命中，静默）
//   · 有定义无使用   → 死代码，占内存且误导后人
//
// 第 203 轮实测（10 个 key）：三方全对应，无遗漏。

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const PLUG = path.resolve(SRC, '../..');
const state = readFileSync(path.join(PLUG, 'server/state.js'), 'utf8');

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'node_modules' && n !== 'ui') walk(p, out);
    } else if (n.endsWith('.js') && !n.includes('.test.')) out.push(p);
  }
  return out;
}

const allSrc = walk(PLUG).map((p) => readFileSync(p, 'utf8')).join('\n');

describe('缓存定义一致性', () => {
  it('TTL 与槽位必须一一对应', () => {
    const ttls = [...state.matchAll(/^  (\w+):\s*[\d_]+/gm)].map((m) => m[1]);
    const slots = [...state.matchAll(/^    (\w+):\s*\{\s*at:/gm)].map((m) => m[1]);

    expect(ttls.length, '扫到的 TTL 异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(6);
    expect(ttls.sort(), 'TTL 与槽位不一致').toEqual(slots.sort());
  });

  it('每个缓存 key 都必须真的被使用', () => {
    const ttls = [...state.matchAll(/^  (\w+):\s*[\d_]+/gm)].map((m) => m[1]);
    const unused = ttls.filter((k) =>
      !allSrc.includes("getCached(dashboardState, '" + k + "'") &&
      !allSrc.includes("setCached(dashboardState, '" + k + "'"),
    );
    expect(unused, '这些缓存 key 定义了但从未使用: ' + unused.join(', ')).toEqual([]);
  });

  it('反向断言：必须有实际用上缓存的接口（防全部被删）', () => {
    const n = (allSrc.match(/getCached\(dashboardState/g) || []).length;
    expect(n, '全仓 getCached 调用异常少').toBeGreaterThanOrEqual(6);
  });
});