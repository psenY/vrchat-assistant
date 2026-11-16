// @vitest-environment happy-dom
/**
 * cross-view-affordance.test.js —— 同名元素在不同视图里的可点性要一致（2026-11-17）
 *
 * 真实问题：FeedView 与 TrackedView 里的世界名都挂了 v-clickable 能打开世界弹窗，
 * 但 WorldsView 的 .fws-name 不可点 —— 只有右侧一个小外链按钮能点。
 * 用户在同一套 UI 里学到「点名字看详情」，到这个视图就失效。
 *
 * 判据：凡是渲染「世界名」的视图，如果同文件里已经 import 了 openWorld，
 * 那么名字元素必须挂 v-clickable（或 @click）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const VIEWS = path.join(SRC, 'views');

const files = readdirSync(VIEWS)
  .filter((f) => f.endsWith('.vue'))
  .map((f) => ({ name: f, src: readFileSync(path.join(VIEWS, f), 'utf8') }));

/** 元素渲染世界名的候选类名（跨视图不一致是历史原因，这里列全） */
// ws-latest 是「最近」角标（不是世界名），waste 掉；ws-name 是世界卡片标题，才是该查的。
const NAME_CLASSES = ['fws-name', 'world-link', 'tc-wlink', 'ws-name'];

describe('世界名可点性跨视图一致', () => {
  it('渲染世界名且已 import openWorld 的视图，名字元素必须可点', () => {
    const bad = [];
    for (const { name, src } of files) {
      if (!/import[^;]*\bopenWorld\b/.test(src)) continue;   // 没引入 openWorld 的视图不适用
      for (const cls of NAME_CLASSES) {
        const re = new RegExp('<[^>]*class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*>', 'g');
        for (const m of src.matchAll(re)) {
          const tag = m[0];
          if (/v-clickable|@click/.test(tag)) continue;
          // 允许：该元素是纯展示（title 里有说明「不可点」）或已有独立的操作按钮且元素本身是 b/small
          bad.push(name + '  .' + cls + '  ' + tag.replace(/\s+/g, ' ').slice(0, 70));
        }
      }
    }
    expect(bad, '这些视图的世界名不可点，与其它视图不一致:\n' + bad.join('\n')).toEqual([]);
  });

  it('可点的名字元素必须有 hover 反馈', () => {
    const bad = [];
    for (const { name, src } of files) {
      for (const cls of NAME_CLASSES) {
        const clickable = new RegExp('class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*v-clickable', 'g');
        if (!clickable.test(src)) continue;
        const hover = new RegExp('\\.' + cls + ':hover', 'g');
        if (!hover.test(src)) bad.push(name + '  .' + cls);
      }
    }
    expect(bad, '可点但无 hover 反馈（用户不知道能点）').toEqual([]);
  });
});
