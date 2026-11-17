// @vitest-environment happy-dom
/**
 * offline-group-default-collapsed.test.js —— 离线组默认折叠（2026-11-17）
 *
 * 第 98 轮实测：离线好友 41 人，展开时占 3-4 屏（scrollHeight 4098），
 * 每次刷新都要手动折一次才能看到在线的人。

 * 判断：折叠状态本身**不做持久化**（那是临时浏览状态，不是配置 ——
 * 对比 vrc.theme 这种确实是配置的才存 localStorage），
 * 但把「离线默认收起」做成初始值更聪明：既省掉每次刷新的重复操作，
 * 也不会让用户找不到离线的人（分组头仍显示人数，一点就开）。
 *
 * 实测修复后：卡片 52 → 17，scrollHeight 4098 → 1076。
 *
 * 判据：
 *   1. `collapsed` 初始值必须包含 'offline'
 *   2. 反向断言：不得把折叠状态写进 localStorage（折叠不是配置）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const comp = readFileSync(path.join(SRC, 'composables/useFriendGroups.js'), 'utf8');

describe('离线组默认折叠', () => {
  it('collapsed 初始值必须包含 offline', () => {
    expect(comp.length, 'useFriendGroups.js 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(3000);
    expect(comp, '离线组不是默认折叠（41 人占 3-4 屏）').toMatch(/const collapsed = ref\(new Set\(\['offline'\]\)\)/);
  });

  it('反向断言：折叠状态不得持久化到 localStorage（折叠不是配置）', () => {
    expect(comp, '折叠状态被写进 localStorage 了（它是临时浏览状态，不是配置）').not.toMatch(/localStorage\.setItem\([^)]*collapsed/);
  });
});