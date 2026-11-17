// @vitest-environment happy-dom
/**
 * cross-view-affordance.test.js —— 同名元素在不同视图里的可点性要一致（2026-11-17）
 *
 * 真实问题：FeedView 与 TrackedView 里的世界名都挂了 v-clickable 能打开世界弹窗，
 * 但 WorldsView 的 .fws-name 不可点 —— 只有右侧一个小外链按钮能点。
 * 用户在同一套 UI 里学到「点名字看详情」，到这个视图就失效。
 *
 * 判据：凡是渲染「世界名 / 模型名 / 群组名」的视图，如果同文件里已经 import 了对应的
 * 打开函数（openWorld / openAvatar / openGroup），那么名字元素必须挂 v-clickable。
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
const NAME_CLASSES = ['fws-name', 'ws-name', 'world-link', 'tc-wlink', 'ac-name', 'ev-glink', 'bh-name'];

describe('世界名可点性跨视图一致', () => {
  it('名字元素（世界/模型/群组/素材）在能打开的视图里必须可点', () => {
    // 反向断言（2026-11-17 补）：若 NAME_CLASSES 全部改名，下面的循环一个都扫不到、    // bad 恒空 ⇒ 判据静默退化。先证明真的扫到了元素。    // 反向断言（2026-11-17）：若候选类名全部改名，循环一个都扫不到、bad 恒空 ⇒ 判据静默退化。
    // 断言「真的扫到了元素」，而不是只断言类名表非空（那太弱）。
    let scanned = 0;
    for (const { src } of files) {
      for (const cls of NAME_CLASSES) {
        scanned += [...src.matchAll(new RegExp('class="[^"]*\\b' + cls + '\\b', 'g'))].length;
      }
    }
    // 2026-11-17 第 128 轮：下限从 >0 提到 >=8（实测 12）。
    // >0 的约束力太弱：只要还剩 1 个元素就通过，12 个里改坏 11 个也发现不了。
    expect(scanned, '一个名字元素都没扫到 ⇒ 候选类名可能全部失效').toBeGreaterThanOrEqual(8);
    const bad = [];
    for (const { name, src } of files) {
      // 门槛按类名对应的打开函数分别判断（2026-11-17 修正）：
      // 初版统一要求 import openWorld ⇒ ac-name（需要 openAvatar）/ ev-glink（需要 openGroup）
      // 被整段跳过，变异测试证明它们根本没被检查。
      const needs = {
        'fws-name': 'openWorld', 'ws-name': 'openWorld',
        'world-link': 'openWorld', 'tc-wlink': 'openWorld',
        'ac-name': 'openAvatar',
        'ev-glink': 'openGroup',
        'bh-name': 'openDetail',   // BoothView 自己的函数，不是 store 的 open*
      };
      for (const cls of NAME_CLASSES) {
        const re = new RegExp('<[^>]*class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*>', 'g');
        const fn = needs[cls];
        if (!fn || !new RegExp('\\b' + fn + '\\b').test(src)) continue;   // 该视图没用这个打开函数 ⇒ 不适用
        for (const m of src.matchAll(re)) {
          const tag = m[0];
          if (/v-clickable|@click/.test(tag)) continue;
          // 2026-11-17 第 253 轮：允许「外层容器已可点」——嵌套两层 role=button 是
          // 可访问性问题（内层往往小于 24px，且点击语义重复）。
          // 判定：该元素所在行的**前 3 行**内有 v-clickable（即它的父容器可点）。
          const before = src.slice(0, m.index).split(String.fromCharCode(10)).slice(-4).join(String.fromCharCode(10));
          if (/v-clickable|@click/.test(before)) continue;
          // 允许：该元素是纯展示（title 里有说明「不可点」）或已有独立的操作按钮且元素本身是 b/small
          bad.push(name + '  .' + cls + '  ' + tag.replace(/\s+/g, ' ').slice(0, 70));
        }
      }
    }
    expect(bad, '这些名字元素不可点，与其它视图不一致:\n' + bad.join('\n')).toEqual([]);
  });

  it('可点的名字元素必须有 hover 反馈', () => {
    const bad = [];
    for (const { name, src } of files) {
      for (const cls of NAME_CLASSES) {
        const clickable = new RegExp('class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*v-clickable', 'g');
        if (!clickable.test(src)) continue;
        // 2026-11-17 第 243 轮：加尾部边界，防 .cls:hoverX 这类不存在的伪类误判
        const hover = new RegExp('\\.' + cls + ':hover(?![\\w-])', 'g');
        if (!hover.test(src)) bad.push(name + '  .' + cls);
      }
    }
    expect(bad, '可点但无 hover 反馈（用户不知道能点）').toEqual([]);
  });
});
