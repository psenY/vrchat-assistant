// @vitest-environment node
// 后端已有的能力不得在界面上缺位（2026-11-24）
//
// 交叉核对前后端路由时发现 /api/dashboard/pair-screen 后端早已实现
// （→ api.tools.call('get_friend_pair_screen')），但新版前端从未调用 ——
// 用户打开某人详情、进「活动记录」，看不到「最近 30 天和你同屏多少次」。
// 已接回：活动页并行拉取同屏统计，有数据时在列表上方显示一行摘要。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const ud = readFileSync(path.join(SRC, 'components', 'UserDialog.vue'), 'utf8');

describe('用户详情的同屏统计', () => {
  it('活动页必须拉取 pair-screen', () => {
    expect(ud, '缺 pair-screen 调用').toContain('/api/dashboard/pair-screen');
    expect(ud, '活动页未触发 loadPair').toMatch(/if \(t === 'activity'\) \{ loadEvents\(\); loadPair\(\); \}/);
  });

  it('有数据时显示摘要，无数据时不占位', () => {
    expect(ud, '摘要缺 matchCount 守卫').toMatch(/v-if="pair && pair\.matchCount"/);
    expect(ud, '摘要未显示次数').toContain('pair.matchCount');
    expect(ud, '摘要未显示分钟').toContain('fmtMin(pair.totalMinutes)');
  });

  it('反向断言：UserDialog 被读到且活动面板仍在', () => {
    expect(ud.length, 'UserDialog.vue 内容异常短').toBeGreaterThan(10000);
    expect(ud, '找不到活动面板').toContain('<TabPanel value="activity">');
  });
});
