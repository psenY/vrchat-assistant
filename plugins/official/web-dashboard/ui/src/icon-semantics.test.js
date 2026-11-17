// @vitest-environment happy-dom
/**
 * icon-semantics.test.js —— 不同功能不得共用同一个语义图标（2026-11-17）
 *
 * 真实缺陷（第 65 轮）：
 *   「关注」（watchlist）用 pi-eye
 *   「非好友追踪」（tracked）的**页面标题与空态图标也用 pi-eye**
 *
 * 两个功能语义接近（都是「盯着这个人」），图标又一样 —— 用户无法靠视觉区分。
 * 而「添加追踪」「追踪此人」「取消追踪」用的都是 pi-user-plus / pi-user-minus 系列，
 * 标题用 eye 是不一致的。
 *
 * 判据：
 *   1. 追踪页不得用 pi-eye（那是「关注」的符号）
 *   2. 反向断言：真的读到了该文件内容（防路径失效）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

describe('图标语义', () => {
  it('追踪页不得使用「关注」的眼睛图标', () => {
    const src = readFileSync(path.join(SRC, 'views/TrackedView.vue'), 'utf8');
    expect(src.length, 'TrackedView.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(3000);
    // 允许出现在注释里（历史说明），只禁模板里的 class 用法
    const tpl = (src.match(/<template>([\s\S]*)<\/template>/) || [, ''])[1];
    expect(tpl, '追踪页模板仍用 pi-eye（与「关注」撞图标）').not.toMatch(/class="pi pi-eye(?!-)/);
    expect(tpl, '追踪页应有 user-plus 图标').toMatch(/pi-user-plus/);
  });
});