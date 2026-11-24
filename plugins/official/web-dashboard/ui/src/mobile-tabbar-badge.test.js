// @vitest-environment node
//
// mobile-tabbar-badge.test.js —— 移动端底栏必须有未读/新标记（2026-11-17 第 137 轮）
//
// 真实缺陷：
//
//   桌面 nav-item 有徽标（未读数 + 公告「新」）：
//     <span v-if="item.view === 'notifications' && store.notifCount" class="nav-badge">…</span>
//     <span v-else-if="item.view === 'announcements' && store.annHasNew" class="nav-badge">新</span>
//
//   而移动端底栏 mtab 此前**只有图标 + 文字**，没有徽标 ⇒
//   移动用户看不到「有未读通知」，必须点进通知页才知道。
//
// 修法：把同一套徽标加进 mtab（数据源相同：store.notifCount / store.annHasNew）。
// 并补 CSS：`.nav-badge` 的 margin-left:auto 在 column 布局里失效，需移动端专属尺寸。
//
// 判据：
//   1. 移动端底栏模板里必须有 store.notifCount 与 store.annHasNew
//   2. 必须有 .mtab .nav-badge 的 CSS（否则 column 布局里定位错乱）
//   3. 反向断言：桌面 nav-item 的徽标仍存在（不能只顾移动端）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const app = readFileSync(path.join(SRC, 'App.vue'), 'utf8');
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

describe('移动端底栏徽标', () => {
  it('底栏模板必须同时有未读数与公告新标记', () => {
    expect(app.length, 'App.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(10000);
    // 取 mobile-tabbar 那一块
    const start = app.indexOf('class="mobile-tabbar"');
    expect(start, '找不到 mobile-tabbar').toBeGreaterThan(-1);
    // ⚠️ 不能用 indexOf('</div>') 截断 —— 内层还有 </div>，会切在错误位置。
    // 2026-11-24：底栏容器由 <div> 改成 <nav>（地标语义），配对逻辑随之按实际标签名算，
    // 否则 </nav> 永远不会被认作结束 ⇒ 块会吞到文件末尾。
    const openTag = app.lastIndexOf('<', start);
    const tagName = /^<([a-zA-Z]+)/.exec(app.slice(openTag, start))[1];
    let i = app.indexOf('>', start) + 1;
    let depth = 1;
    const reOpen = new RegExp('<' + tagName + '\\b', 'g');
    const reClose = new RegExp('</' + tagName + '>', 'g');
    while (i < app.length && depth > 0) {
      reOpen.lastIndex = i;
      reClose.lastIndex = i;
      const o = reOpen.exec(app);
      const c = reClose.exec(app);
      if (!c) break;
      if (o && o.index < c.index) { depth += 1; i = o.index + tagName.length + 1; }
      else { depth -= 1; i = c.index + tagName.length + 3; }
    }
    const block = app.slice(start, i);
    expect(block.length, '块异常偏小 ⇒ 判据失效').toBeGreaterThan(200);
    // ⚠️ 必须剥掉注释再断言：第 137 轮的说明注释里就提到 store.notifCount / store.annHasNew，
    // 不剥会导致「把徽标删了但注释还在」照样通过（变异实测抓到）。
    const code = block.replace(/<!--[\s\S]*?-->/g, '');
    expect(code.length, '剥注释后块异常偏小 ⇒ 判据失效').toBeGreaterThan(200);
    // 2026-11-24：原先只断言块里出现 store.notifCount —— 但把 v-if 改成 false 后，
    // 徽标内部的 {{ store.notifCount }} 插值仍在，判据照样通过（变异实测 caught: False）。
    // 改为钉住徽标**显示条件**本身，而不只是令牌出现过。
    expect(code, '移动端底栏缺未读数徽标（显示条件不见了）').toMatch(/v-if="m\.view === 'notifications' && store\.notifCount"/);
    // 2026-11-17 第 145 轮修正：原判据还要求底栏有 annHasNew，但 mobileTabs 只有
    // feed/friends/notifications/favorites 四项，**没有 announcements** ⇒ 那个分支是死代码。
    // 公告只能从「更多」抽屉到达，抽屉用的是桌面同款 nav-item 模板（已有徽标）。
    // 现在改为断言「底栏不得出现死代码」（announcements 不在 mobileTabs 时不该写它的分支）。
    expect(code, '底栏写了 announcements 分支，但 mobileTabs 无该项 ⇒ 死代码').not.toMatch(/store\.annHasNew/);
  });

  it('必须有移动端专属的徽标样式', () => {
    expect(css, '缺 .mtab .nav-badge 样式（column 布局里 margin-left:auto 会失效）').toMatch(/\.mtab \.nav-badge\s*\{/);
  });

  it('反向断言：桌面 nav-item 的徽标仍存在', () => {
    const deskIdx = app.indexOf('class="nav-item"');
    expect(deskIdx, '找不到桌面 nav-item').toBeGreaterThan(-1);
    // 桌面那块（含徽标的那个模板）必须在两份 nav 里都出现
    const n = [...app.matchAll(/nav-badge/g)].length;
    expect(n, 'nav-badge 出现次数应 >= 3（桌面 2 处 + 底栏 1 处），实际 ' + n).toBeGreaterThanOrEqual(3);
  });
});