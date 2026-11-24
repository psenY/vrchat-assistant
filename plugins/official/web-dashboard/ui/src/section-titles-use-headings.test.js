// @vitest-environment node
//
// section-titles-use-headings.test.js —— 区段标题必须用 h1-h6，不能只用 <b>/<strong>（2026-11-17 第 178 轮）
//
// 真实缺陷（实测复现）：
//
//   WorldsView 的「好友常去的世界」原本是 <b>好友常去的世界</b>：
//     <div class="fws-head">
//       <i class="pi pi-users"></i>
//       <b>好友常去的世界</b>              ← 视觉加粗，无语义
//       <span class="fws-sub">最近 7 天 · 按去过的好友数排序</span>
//
//   屏幕阅读器不会把它当分组标题，而它是本区段 12 个世界卡片的唯一标题。
//
//   浏览器实测（修复前）：worlds 视图只有 1 个 heading（h2「足迹」），
//   分组标题完全缺席。修复后：h2「足迹」→ h3「好友常去的世界」，层级正确。
//
// 判据：
//   「只在视觉上像标题」的元素（`<b>` 独占一行做分组标题）必须改成 h2-h4。
//
//   ⚠️ 不能用「bold + 字号 >= 13px + 短文本」这类视觉判据扫——
//      实测会把统计数字（sb-val「23」「9521」）、世界名（fws-name）、头像占位符全抓进来。
//      本护栏只查**已知的**几个区段标题类名（白名单式，可靠优先）。

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

// 已知的「区段标题」容器 -> 该容器里必须出现 h2/h3/h4
const SECTION_HEADS = [
  ['views/WorldsView.vue', 'fws-head', '好友常去的世界'],
  // 第 179 轮补：设置页两个分组标题
  ['views/SettingsView.vue', 'set-title', '外观主题'],
  ['views/SettingsView.vue', 'set-title', '动态状态'],
  // 2026-11-24：自动扫描发现其余区段标题仍是 div/span/b，逐个改成语义标签并登记。
  ['views/FavoritesView.vue', 'fv-group-head', '收藏夹'],
  ['views/NotificationsView.vue', 'nt-sec', '当前通知'],
  ['components/WorldDialog.vue', 'ic-title', '创建房间'],
];

describe('区段标题语义化', () => {
  for (const [rel, cls, label] of SECTION_HEADS) {
    it(rel + ' 的 .' + cls + ' 必须用 h2-h4 承载标题', () => {
      const src = readFileSync(path.join(SRC, rel), 'utf8');
      expect(src.length, rel + ' 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(2000);

      const tplStart = src.indexOf('<template>');
      expect(tplStart, rel + ' 找不到 <template>').toBeGreaterThan(-1);
      const tpl = src.slice(tplStart);

      const idx = tpl.indexOf('class="' + cls + '"');
      expect(idx, rel + ' 找不到 .' + cls + ' 容器').toBeGreaterThan(-1);

      // 2026-11-24：容器自身可能就是标题标签（<h3 class="nt-sec">），
      // 原判据只在 class 之后 400 字符内往后找 <h2-h4>，这种写法会被误判为「没有标题」。
      // 改为同时看「class 之前紧邻的起始标签」与「class 之后 400 字符」。
      const tagStart = tpl.lastIndexOf('<', idx);
      const openTag = tpl.slice(tagStart, idx);
      const seg = tpl.slice(idx, idx + 400);
      const selfIsHeading = /^<h[234][\s>]/.test(openTag);
      const hasNested = /<h[234][\s>]/.test(seg);
      expect(selfIsHeading || hasNested, rel + ' 的 .' + cls + ' 里没有 h2/h3/h4（标题只剩视觉加粗）').toBe(true);
      expect(seg, rel + ' 的 .' + cls + ' 里仍用 <b> 当标题').not.toMatch(new RegExp('<b>\\s*' + label));
    });
  }
});