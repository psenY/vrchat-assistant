// @vitest-environment node
//
// view-ready-selectors.test.js —— 就绪标志表必须完整且有效（2026-11-17 第 196 轮）
//
// 背景：用通用判据 `innerText.length > 20` 等视图就绪会立刻满足（页面刚出标题就超了），
// 量到未就绪数据（charts 画 37 字符 vs 实际 634）。
//
// 改为每个视图用专属选择器（scripts/browser-wait.mjs 的 VIEW_READY）。
//
// 本轮实测校正：
//   prints  .pr-card → .pr-card, .pr-grid, .empty（两者都存在，.pr-card 在画廊 tab 可能为空）
//   open    .op-form → .op-input      （.op-form 确实不存在）
//   recommend .rec-card → .rc-list, .rc-card, .empty（.rec-card 不存在）
//   events    .ce-item  → .ev-list, .ev-card, .empty（.ce-item 不存在）
//   report    .wr-card  → .wr-body, .empty          （.wr-card 不存在）
//   moderation .md-tab  → .md-count, .empty         （.md-tab 不存在）
//   tools     .tl-sec   → .tw-grid, .empty          （.tl-sec 不存在）
//
// 判据：
//   1. VIEW_READY 必须覆盖 App.vue 里 NAV_GROUPS 的全部 23 个视图
//   2. 选择器不得是视图根容器（.xxx 一级），否则挂载即满足 = 没等
//   3. 反向断言：waitForView 存在

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIEW_READY, waitForView } from '../../../../../scripts/browser-wait.mjs';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const app = readFileSync(path.join(SRC, 'App.vue'), 'utf8');

describe('视图就绪标志表', () => {
  it('必须覆盖 NAV_GROUPS 的全部视图', () => {
    // 从 App.vue 提取所有 view: 'xxx'
    const navViews = [...new Set([...app.matchAll(/view:\s*'([a-z-]+)'/g)].map((m) => m[1]))];
    expect(navViews.length, 'App.vue 里没扫到视图定义 ⇒ 判据失效').toBeGreaterThanOrEqual(15);

    const missing = navViews.filter((v) => !(v in VIEW_READY));
    expect(missing, '这些视图没有就绪标志: ' + missing.join(', ')).toEqual([]);
  });

  it('每个选择器的 class 必须在源码里真实存在', () => {
    // ⚠️ 这条是本护栏第一版缺失的：只查「不是根容器」抓不到「选择器写错/不存在」
    // （实测把 prints 从 .pr-grid 改回 .pr-card 不会失败，因为 .pr-card 只是「不是根」）。
    const all = [];
    const walk = (dir) => {
      for (const n of readdirSync(dir)) {
        const p = path.join(dir, n);
        if (statSync(p).isDirectory()) walk(p);
        else if ((n.endsWith('.vue') || n.endsWith('.css')) && !n.endsWith('.test.js')) {
          all.push(readFileSync(p, 'utf8'));
        }
      }
    };
    walk(SRC);
    const srcAll = all.join('\n');

    const missing = [];
    for (const [view, sel] of Object.entries(VIEW_READY)) {
      // 取选择器里所有 .cls（忽略 :not 等）
      for (const m of sel.matchAll(/\.([\w-]+)/g)) {
        const cls = m[1];
        // 2026-11-17 第 239 轮：原判据含 `\\.cls\\b` —— 它会匹配 CSS 里的 `.lv-list {` 定义，
        // 于是「模板里的 class 被删掉、CSS 定义还留着」时仍判为存在（变异实测：
        // 把 LogsView 的 class="lv-list" 改成 lv-listX，护栏仍绿）。
        // 就绪标志必须**真的作为 class 用在元素上**，所以只看：
        //   class="...cls..."  |  class='...cls...'  |  :class 里的 'cls' / "cls"
        const re = new RegExp(
          '(class="[^"]*\\b' + cls + '\\b|class=\x27[^\x27]*\\b' + cls + '\\b|\x27' + cls + '\x27|"' + cls + '")',
        );
        if (!re.test(srcAll)) missing.push(view + ' → .' + cls);
      }
    }
    expect(missing, '这些就绪选择器的 class 在源码里不存在（写错了）: ' + missing.join(' / ')).toEqual([]);
  });

  it('选择器不得是视图根容器（挂载即满足 = 没等）', () => {
    const bad = [];
    for (const [view, sel] of Object.entries(VIEW_READY)) {
      // 单选择器且形如 .xxx（无逗号、无子元素）—— 若它恰好是根容器就会立刻命中。
      // 用「以视图名派生」启发式：.feed / .friends / .logs / .charts 这类
      const rootLike = new RegExp('^\\.' + view.replace(/s$/, '') + '$');
      if (rootLike.test(sel)) bad.push(view + ' → ' + sel);
    }
    expect(bad, '这些就绪标志可能是根容器: ' + bad.join(' / ')).toEqual([]);
  });

  it('反向断言：waitForView 是函数且未登记视图会抛错', () => {
    expect(typeof waitForView).toBe('function');
    expect(() => waitForView('__nope__')).toThrow(/未登记/);
  });
});