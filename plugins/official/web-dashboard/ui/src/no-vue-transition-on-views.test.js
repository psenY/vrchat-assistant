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

  it('视图切换必须有淡入动画，且尊重「减少动效」偏好', () => {
    // 2026-11-17 第 77 轮修正：初版要求 `.view-anim` 上有 animation ——
    // 但那正是第 77 轮删掉的**重复动画**（style.css 早就有
    // `.main-viewport > * { animation: viewFade }`）。
    // 判据改为「存在任意 keyframes 动画作用于视图容器 + reduced-motion 有处理」，
    // 不绑定具体类名/关键帧名。
    expect(css, '视图切换没有任何淡入动画').toMatch(/\.main-viewport\s*>\s*\*\s*\{[^}]*animation:/);
    expect(css, '缺 keyframes 定义').toMatch(/@keyframes\s+viewFade\s*\{/);
    expect(css, '未处理 prefers-reduced-motion').toMatch(/prefers-reduced-motion/);
    // 反向断言：偏移与透明度都要有（不是白给一个空 keyframes）
    const kf = (css.match(/@keyframes\s+viewFade\s*\{([\s\S]{0,200}?)\}/) || [, ''])[1];
    expect(kf, 'viewFade 缺 opacity').toMatch(/opacity/);
    expect(kf.length, 'viewFade 内容异常偏少').toBeGreaterThan(30);
  });

  it('反向断言：视图链本身仍完整', () => {
    const n = [...app.matchAll(/store\.view === '/g)].length;
    expect(n, '视图链只剩 ' + n + ' 个条件 ⇒ 可能被误删').toBeGreaterThanOrEqual(20);
  });
});