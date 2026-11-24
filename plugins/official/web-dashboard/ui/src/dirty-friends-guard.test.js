// @vitest-environment node
// 脏数据不得打崩整页（2026-11-24）
//
// 实测：bootstrap 返回 friends:[null, 1, "a"] 时，视图读 f.isOnline 抛
// Cannot read properties of null，整页被错误边界顶掉。入口处过滤比逐视图防御可靠。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const store = readFileSync(path.join(SRC, 'store.js'), 'utf8');

describe('好友数组的入口过滤', () => {
  it('赋值前必须过滤掉非对象元素', () => {
    expect(store, '缺 rawFriends 中间变量').toContain('const rawFriends');
    expect(store, '缺对象过滤').toMatch(/filter\(\(x\) => x && typeof x === .object. && !Array\.isArray\(x\)\)/);
  });

  it('过滤后的结果必须写回 store.friends', () => {
    expect(store).toMatch(/store\.friends = Array\.isArray\(rawFriends\)/);
  });

  it('反向断言：store.js 被读到且仍有好友赋值', () => {
    expect(store.length, 'store.js 内容异常短').toBeGreaterThan(5000);
    expect(store).toContain('store.friends =');
  });
});
