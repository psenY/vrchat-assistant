// @vitest-environment node
// 地标区域必须可区分（2026-11-24）
//
// 排查发现：桌面 nav-rail 与移动 mobile-tabbar 都是无名的 <nav> / <div>，
// 右栏 aside 也没有可访问名。读屏的地标跳转列表里会出现两个「导航区域」，
// 用户无法分辨哪个是主导航、哪个是底部 tab。
//
// 处置：nav-rail → aria-label=主导航；mobile-tabbar 改 <nav aria-label=底部导航>；
// rightbar → aria-label=好友侧栏。实测两个 nav 各有 23 / 5 个按钮，移动端溢出 0。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const app = readFileSync(path.join(SRC, 'App.vue'), 'utf8');

describe('地标区域', () => {
  it('主导航有可访问名', () => {
    expect(app, 'nav-rail 缺 aria-label').toMatch(/<nav class="nav-rail" aria-label="[^"]+"/);
  });

  it('移动底栏是带名字的 nav，而不是无名 div', () => {
    expect(app, 'mobile-tabbar 仍是 div').toMatch(/<nav v-if="store\.isMobile" class="mobile-tabbar" aria-label="[^"]+"/);
    expect(app, 'mobile-tabbar 的 div 闭合残留').not.toMatch(/<div v-if="store\.isMobile" class="mobile-tabbar"/);
  });

  it('右侧栏 asided 有可访问名', () => {
    expect(app, 'rightbar 缺 aria-label').toMatch(/<aside v-if="!store\.isMobile" class="rightbar" aria-label="[^"]+"/);
  });

  it('反向断言：App.vue 被读到且主区仍是 main 元素', () => {
    expect(app.length, 'App.vue 内容异常短').toBeGreaterThan(10000);
    expect(app, '主区不是 main').toContain('<main class="main-viewport"');
  });
});
