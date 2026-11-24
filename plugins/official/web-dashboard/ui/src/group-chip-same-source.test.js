// @vitest-environment happy-dom
/**
 * group-chip-same-source.test.js —— 世界分组 chip 的「显示」与「点击」必须同源（2026-11-17）
 *
 * 起因（PR #319 第 5-6 轮复审，本机 main 同步时重写）：
 * 组头 chip 显示的是 `g.loc`（由 `locSource` 算出），但点击传的是 `g.list[0].location`。
 * 两者**可能不是同一个人**：
 *
 *   组内第一个人 location = 'offline'（过期）
 *   locSource 选中第三个人（带完整实例串）→ chip 显示「好友+ · JP · 83961」
 *   点开却传 'offline' ⇒ 打开的房间与看到的不是同一间
 *
 * 判据：
 *   1. `locSource` 必须用 `parseLoc(...).instanceId` 判据（不是 startsWith('wrld_')）
 *   2. 视图层 chip 的 openInstance 实参必须来自 `g.list` 中与 locSource 同源的取法
 *   3. 反向断言：两个视图都必须真的找到该 chip（防选择器改名后静默通过）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const comp = readFileSync(path.join(SRC, 'composables/useFriendGroups.js'), 'utf8');
const fv = readFileSync(path.join(SRC, 'views/FriendsView.vue'), 'utf8');
const rb = readFileSync(path.join(SRC, 'components/RightBar.vue'), 'utf8');

describe('世界分组 chip 同源', () => {
  it('locSource 必须用 parseLoc 的 instanceId 判据（不是 startsWith 前缀）', () => {
    const m = comp.match(/const locSource = l\.find\(\(f\) => \{([\s\S]{0,200}?)\}\)/);
    expect(m, 'locSource 解析失败 ⇒ 判据失效').toBeTruthy();
    expect(m[1], 'locSource 仍在用 startsWith 前缀判据（会漏 traveling: 形态）').not.toMatch(/startsWith\(/);
    expect(m[1], 'locSource 应使用 parseLoc(...).instanceId').toMatch(/parseLoc\(/);
    expect(m[1], 'locSource 应判断 instanceId 非空').toMatch(/instanceId/);
  });

  it('两个视图的组头 chip 都必须从 g.loc 同源取点击目标', () => {
    // 断言到「openInstance 的实参」这一使用点，而不是只查 g.loc 存在
    const fvChip = fv.match(/class="fg-loc"[^>]*(?:@click|v-clickable)\.stop="(?:\(\) => )?openInstance\(([^)]+)\)"/);
    const rbChip = rb.match(/class="wg-loc"[^>]*(?:@click|v-clickable)\.stop="(?:\(\) => )?openInstance\(([^)]+)\)"/);
    expect(fvChip, '好友页找不到带 openInstance 的 fg-loc ⇒ 判据失效').toBeTruthy();
    expect(rbChip, '侧栏找不到带 openInstance 的 wg-loc ⇒ 判据失效').toBeTruthy();
    // 点击目标必须是 locFrom（与 loc 标签同源的 location 串），不是 g.loc（那是标签文本）。
    // 保留 `|| g.list[0].location` 兜底：locFrom 为空时退化到旧行为（不传 undefined）。
    expect(fv, '好友页 world 分组 chip 点击目标未用 locFrom（与显示不同源）')
      .toMatch(/openInstance\(g\.locFrom \|\| g\.list\[0\]\.location\)/);
    expect(rb, '侧栏 world 分组 chip 点击目标未用 locFrom（与显示不同源）')
      .toMatch(/openInstance\(g\.locFrom \|\| g\.list\[0\]\.location\)/);
    // 反向断言（计数形式，与元护栏约定一致）：locFrom 必须在 composable 里
    // ① 被定义 ② 被放进 return 对象 —— 两处都数得到才说明链路完整。
    const defined = [...comp.matchAll(/const locFrom = isRealWorld && locSource/g)].length;
    const returned = [...comp.matchAll(/^\s+locFrom,$/gm)].length;
    expect(defined, 'locFrom 定义处应为 1，实际 ' + defined).toBe(1);
    expect(returned, 'locFrom 应在 return 对象里出现 1 次，实际 ' + returned).toBe(1);
  });
});