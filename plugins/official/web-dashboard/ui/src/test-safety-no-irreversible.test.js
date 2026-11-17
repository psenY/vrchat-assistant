// @vitest-environment node
//
// test-safety-no-irreversible.test.js —— 测试不得调用不可逆的云端路由（2026-11-17 第 139 轮）
//
// 起因：第 138 轮我为触发一条 toast，把设置页的动态状态模板清空后保存，
// 测完才想起来要恢复（虽然恢复了，但这是运气）。
//
// 不可逆路由（详见 docs/test-safety-inventory.md）：
//   favorite-remove / gallery/remove / prints/remove / moderation/delete
//   notifications/see* / notifications/respond / invite-request
//
// 这条护栏查两件事：
//   ① 测试文件（.test.js）里不得出现对这些路由的真实 HTTP 调用
//   ② 白名单：允许在**字符串比较 / mock 定义**里出现（那是合理的）

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

const IRREVERSIBLE = [
  '/api/dashboard/favorite-remove',
  '/api/dashboard/gallery/remove',
  '/api/dashboard/prints/remove',
  '/api/dashboard/moderation/delete',
  '/api/dashboard/notifications/see',
  '/api/dashboard/notifications/see-all',
  '/api/dashboard/notifications/respond',
  '/api/dashboard/notifications/invite-response',
  '/api/dashboard/invite-request',
];

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (n.endsWith('.test.js')) out.push(p);
  }
  return out;
}

describe('测试不得碰不可逆路由', () => {
  it('测试文件里不得对这些路由发起真实请求', () => {
    const bad = [];
    let scanned = 0;
    for (const p of walk(SRC)) {
      if (p.endsWith('test-safety-no-irreversible.test.js')) continue;
      scanned += 1;
      const src = readFileSync(p, 'utf8');
      for (const route of IRREVERSIBLE) {
        // 形如 post('/api/...') 或 fetch('/api/...') 的真实调用才算
        const re = new RegExp('(?:post|fetch|get)\\(\\s*[\'\`"]' + route.replace(/\//g, '\\/') + '[\'\`"]');
        if (re.test(src)) bad.push(path.basename(p) + ' → ' + route);
      }
    }
    expect(scanned, '扫到的测试文件异常偏少 ⇒ 判据失效').toBeGreaterThanOrEqual(80);
    expect(bad, '这些测试会调用不可逆路由（详见 docs/test-safety-inventory.md）: ' + bad.join(' / ')).toEqual([]);
  });
});