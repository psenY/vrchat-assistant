// @vitest-environment happy-dom
/**
 * view-switch-throttle.test.js —— 视图切换必须节流（修「快速切换后永久白屏」）
 *
 * 复现（2026-11-17 第 70 轮，生产实测）：
 *   快速连续切换 40 次（间隔 60ms）→ `.main-viewport` 变成 **0 子节点**，
 *   且**永久不恢复**（等 10s 仍是空白，只能刷新页面）。
 *
 * 根因：`<Transition mode="out-in">` 的过渡状态机在
 *   「leave 回调未执行就来了新的 enter」时卡住。
 *
 * 证据：注入 `.view-fade-*-active { transition: none }` 后，同样 40 次切换**不复现**。
 *
 * 修法：`setView` 节流到最小 120ms（大于 140ms 过渡的一半；人类点不了这么快，
 * 程序化快速切换被合并成最后一次）。保留 out-in 的视觉，不改动画。
 *
 * 判据：
 *   1. setView 必须有节流窗口常量与时间戳比较
 *   2. 节流窗口内的切换必须被延后执行（保留最后一次）
 *   3. 反向断言：源码里确实能找到这些结构（防解析失败）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const store = readFileSync(path.join(SRC, 'store.js'), 'utf8');

describe('视图切换节流', () => {
  it('setView 必须有节流窗口与时间戳比较', () => {
    expect(store.length, 'store.js 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(5000);
    const m = store.match(/const VIEW_SWITCH_MIN_MS = (\d+);/);
    expect(m, '缺节流窗口常量').toBeTruthy();
    expect(parseInt(m[1], 10), '节流窗口应 ≥100ms（小于半个过渡时长挡不住状态机）').toBeGreaterThanOrEqual(100);
  });

  it('窗口内的切换必须被延后（不能直接丢弃）', () => {
    const body = (store.match(/export function setView\(view\)[\s\S]*?\n\}/) || [, ''])[0];
    expect(body.length, 'setView 解析失败').toBeGreaterThan(300);
    // 必须有 pendingSwitch 的 setTimeout 延后执行，而不是 return 丢掉
    expect(body, '窗口内切换被直接丢弃（用户点了没反应）').toMatch(/pendingSwitch = setTimeout\(\(\) => \{/);
    expect(body, '延后执行的必须仍是 setView（递归回来走正常路径）').toMatch(/setView\(view\)/);
    // 反向：必须清理上一个 pending，避免堆积
    expect(body, '未清理上一个 pending（会堆积多个定时器）').toMatch(/clearTimeout\(pendingSwitch\)/);
  });

  it('反向断言：节流的返回值检查确实存在（防止结构被删）', () => {
    const checks = [...store.matchAll(/lastSwitchAt/g)].length;
    expect(checks, 'lastSwitchAt 应至少出现 3 次（定义/比较/赋值），实际 ' + checks).toBeGreaterThanOrEqual(3);
  });
});