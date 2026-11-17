// @vitest-environment happy-dom
/**
 * friend-groups-logic.test.js —— 分组逻辑直接调代码（2026-11-17 第 118 轮）
 *
 * `composables/useFriendGroups.js` 是好友页与右栏共用的分组逻辑，
 * 承载了两处用户可见的定案：
 *
 *   1. `instanceKeyOf`：`traveling:wrld_abc:1` 的房间键必须是 `1` 而不是 `wrld_abc:1`
 *   2. `locFrom`：组头 chip 显示的位置串必须同源（第 68 轮修）
 *
 * 之前没有任何测试直接调它。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { store } from './store.js';
import { useFriendGroups } from './composables/useFriendGroups.js';

const W = 'wrld_9b03ec17-39db-46c5-a466-974cd97725e6';
// ⚠️ platform 必须给 'standalonewindows'：
// 否则 location='offline' + 空 platform ⇒ isWebOnline() 返回 true ⇒ 该人被分到「网页端在线」组，
// 世界组里只剩「带实例串」的那一个人 ⇒ l[0] === locSource ⇒ 变异测试恒真（第 118 轮踩到）。
const F = (id, loc, extra = {}) => ({ userId: id, displayName: id, location: loc, worldId: W,
  isOnline: true, platform: 'standalonewindows', ...extra });

describe('instanceKeyOf', () => {
  beforeEach(() => { store.me = null; store.nicknameMap = {}; });

  it('普通实例：键 = instanceId（不含 worldId）', () => {
    const g = useFriendGroups();
    expect(g.instanceKeyOf(F('usr_a', W + ':80732'))).toBe('80732');
  });

  it('traveling 前缀不得污染房间键（第 68 轮修）', () => {
    const g = useFriendGroups();
    expect(g.instanceKeyOf(F('usr_a', 'traveling:' + W + ':1'))).toBe('1');
  });

  it('修饰段必须保留（同号不同 region 是不同实例）', () => {
    const g = useFriendGroups();
    const a = g.instanceKeyOf(F('usr_a', W + ':83961~region(jp)'));
    const b = g.instanceKeyOf(F('usr_b', W + ':83961~region(us)'));
    expect(a).toContain('~region(jp)');
    expect(b).toContain('~region(us)');
    expect(a, '不同 region 不得合并成同一间房').not.toBe(b);
  });

  it('离线 / 空 → 空键', () => {
    const g = useFriendGroups();
    expect(g.instanceKeyOf(F('usr_a', 'offline'))).toBe('');
    expect(g.instanceKeyOf(F('usr_a', ''))).toBe('');
    expect(g.instanceKeyOf(null)).toBe('');
  });
});

describe('groupByWorld 的 locFrom 同源', () => {
  beforeEach(() => { store.me = null; store.nicknameMap = {}; });

  it('loc 与 locFrom 必须来自同一人（不是 list[0]）', () => {
    const g = useFriendGroups();
    const list = [
      F('usr_a', 'offline'),
      F('usr_b', 'offline'),
      F('usr_c', W + ':83961~region(jp)'),
    ];
    const groups = g.groupByWorld(list);
    const grp = groups.find((x) => x.worldId === W);
    expect(grp, '应有一个世界分组').toBeTruthy();
    // 判别力下限：组内必须 >= 2 人，否则 l[0] 与 locSource 必然是同一人，断言无意义
    expect(grp.list.length, '组内应 >= 2 人（否则这条断言没有判别力）').toBeGreaterThanOrEqual(2);
    expect(grp.loc).toContain('83961');
    expect(grp.locFrom).toBe(W + ':83961~region(jp)');
  });

  it('traveling 形态也能被选为 locSource', () => {
    const g = useFriendGroups();
    const list = [
      F('usr_a', 'offline'),
      F('usr_b', 'traveling:' + W + ':45176~hidden(usr_x)'),
    ];
    const groups = g.groupByWorld(list);
    const grp = groups.find((x) => x.worldId === W);
    expect(grp, '应有一个世界分组').toBeTruthy();
    expect(grp.list.length, '组内应 >= 2 人').toBeGreaterThanOrEqual(2);
    expect(grp.locFrom).toBe('traveling:' + W + ':45176~hidden(usr_x)');
  });
});