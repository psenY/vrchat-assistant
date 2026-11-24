// @vitest-environment node
// 相册的世界筛选 chip 必须在窄屏可收缩折行（2026-11-24）
//
// 实测缺陷（320 CSS 像素，本地生产构建 + 合成数据）：
//   .ws-chips 只有 flex-wrap，没有 min-width:0 / overflow-wrap；
//   长世界名（无空格）把单个 chip 撑到 right=381 > 容器 320 ⇒ 越界 61 像素。
//   flex 子项默认 min-width:auto，wrap 拦不住「单条内容本身超宽」。
//
// 该缺陷 happy-dom 测不到（不注入 scoped 样式、无真实排版），
// 因此这里只钉规则存在性；布局结果由浏览器实测定量（见 docs/DASHBOARD-DEV-STATUS.md）。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const vue = readFileSync(path.join(SRC, 'views/PrintsView.vue'), 'utf8');

describe('相册筛选 chip 的窄屏收缩', () => {
  it('必须有 .ws-chips .chip 的收缩与折行规则', () => {
    const m = vue.match(/\.ws-chips \.chip\s*\{([^}]*)\}/);
    expect(m, '缺 .ws-chips .chip 规则 ⇒ 长世界名会在窄屏越界').toBeTruthy();
    expect(m[1], '缺 min-width: 0 ⇒ flex 子项无法收缩到内容宽度以下').toMatch(/min-width:\s*0/);
    expect(m[1], '缺 overflow-wrap ⇒ 无空格长词无法折行').toMatch(/overflow-wrap:\s*anywhere/);
    expect(m[1], '缺 max-width: 100%').toMatch(/max-width:\s*100%/);
  });

  it('反向断言：筛选容器仍允许换行（防把布局改回单行）', () => {
    const box = vue.match(/\.ws-chips\s*\{([^}]*)\}/);
    expect(box, '找不到 .ws-chips').toBeTruthy();
    expect(box[1], '.ws-chips 缺 flex-wrap: wrap').toMatch(/flex-wrap:\s*wrap/);
  });

  it('公告页群组筛选 chip 同样必须可收缩（同类容器）', () => {
    const ann = readFileSync(path.join(SRC, 'views/AnnouncementsView.vue'), 'utf8');
    const m = ann.match(/\.ga-chips \.chip\s*\{([^}]*)\}/);
    expect(m, '缺 .ga-chips .chip 规则 ⇒ 长群组名会在窄屏越界').toBeTruthy();
    expect(m[1], '缺 min-width: 0').toMatch(/min-width:\s*0/);
    expect(m[1], '缺 overflow-wrap').toMatch(/overflow-wrap:\s*anywhere/);
    const box = ann.match(/\.ga-chips\s*\{([^}]*)\}/);
    expect(box, '找不到 .ga-chips').toBeTruthy();
    expect(box[1], '.ga-chips 缺 flex-wrap: wrap').toMatch(/flex-wrap:\s*wrap/);
  });

  it('反向断言：源码确实被读到（防路径写错导致前两条空转）', () => {
    expect(vue.length, 'PrintsView.vue 内容异常短').toBeGreaterThan(2000);
    expect(vue, '找不到世界筛选容器').toContain('class="ws-chips"');
    expect(vue, '找不到世界筛选 chip 循环').toContain('v-for="w in worldChips"');
  });
});
