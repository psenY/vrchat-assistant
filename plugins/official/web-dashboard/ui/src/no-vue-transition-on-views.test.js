// @vitest-environment happy-dom
/**
 * no-vue-transition-on-views.test.js —— 视图切换不得用 Vue Transition 包裹（2026-11-17）
 *
 * 真实缺陷（第 70 轮发现、第 74 轮确认未根治、第 75 轮修好）：
 *
 *   `<Transition name="view-fade" mode="out-in">` 会**死锁**：
 *   连续切换 3 次后 `.main-viewport` 变成 0 子节点且永久不恢复。
 *
 * 打点证据（干净环境，3 次切换）：
 *   transitionstart 4 次，transitionend 只到 2 轮（opacity+transform 各 2 次）
 *   ⇒ 第 3 次 leave 的 transitionend **永不触发**
 *   ⇒ out-in 状态机停在 leaving，新组件挂不上
 *   ⇒ 卡住后即使禁用 CSS 过渡也**不恢复**（死锁不可自愈）
 *
 * 修法：去掉 Transition，改用普通 div + CSS `animation`（keyframes 不依赖事件）。
 * 实测修复后：14 次连续切换 + 50 次快速切换（间隔 300ms）**0 次空白**。
 *
 * 判据：
 *   1. App.vue 不得用 <Transition> 包裹视图链
 *   2. 必须有 .view-anim 容器 + 对应 keyframes
 *   3. 反向断言：视图链本身仍完整（≥20 个 store.view 条件）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const app = readFileSync(path.join(SRC, 'App.vue'), 'utf8');
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

describe('视图切换不用 Transition', () => {
  it('App.vue 不得用 <Transition> 包裹视图链（会死锁）', () => {
    expect(app.length, 'App.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(5000);
    expect(app, '仍有 <Transition> 包裹视图（第 75 轮已证会死锁）').not.toMatch(/<Transition\s+name="view-fade"/);
    expect(app, '缺 .view-anim 容器').toMatch(/<div class="view-anim" :key="store\.view">/);
  });

  it('必须有 .view-anim 的 keyframes 动画', () => {
    expect(css, '缺 .view-anim 规则').toMatch(/\.view-anim\s*\{[^}]*animation:/);
    expect(css, '缺 view-in keyframes').toMatch(/@keyframes view-in\s*\{/);
    // 必须尊重「减少动效」偏好
    expect(css, '未在 prefers-reduced-motion 下关闭动画').toMatch(/prefers-reduced-motion[\s\S]{0,120}\.view-anim\s*\{[^}]*animation:\s*none/);
  });

  it('反向断言：视图链本身仍完整', () => {
    const n = [...app.matchAll(/store\.view === '/g)].length;
    expect(n, '视图链只剩 ' + n + ' 个条件 ⇒ 可能被误删').toBeGreaterThanOrEqual(20);
  });
});