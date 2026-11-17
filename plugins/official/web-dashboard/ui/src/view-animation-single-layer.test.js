// @vitest-environment happy-dom
/**
 * view-animation-single-layer.test.js —— 视图切换动画只能有一层（2026-11-17）
 *
 * 真实缺陷（第 75 轮引入、第 77 轮发现）：
 *   第 75 轮为修 Transition 死锁，加了 `.view-anim { animation: view-in }`；
 *   但 style.css **早就有** `.main-viewport > * { animation: viewFade 0.16s ease }`。
 *
 *   第 75 轮的 `.view-anim` 是 `<div class="view-anim">` 包在 `.main-viewport` 里 ⇒
 *   两层同时有动画：外层 view-in、内层 viewFade。视觉重复 + 多一次合成。
 *
 * 实测（第 77 轮，生产）：
 *   `.main-viewport > *`          → div.view-anim  anim=viewFade
 *   `.main-viewport .view-anim > *` → div.feed-view  anim=none
 *   ⇒ 只有一层，已正确。
 *
 * 判据：
 *   1. 作用于 `.main-viewport > *` 的动画规则只允许一条
 *   2. `.view-anim` 本身不得再挂 animation（容器只承载 :key 强制重建）
 *   3. 反向断言：viewFade 的 keyframes 必须存在且含 opacity
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(vue|css)$/.test(name) && !name.endsWith('.test.js')) out.push(p);
  }
  return out;
}

function allCss() {
  let out = '';
  for (const p of walk(SRC)) {
    const s = readFileSync(p, 'utf8');
    const blocks = [...s.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
    out += '\n' + (blocks.length ? blocks.join('\n') : (p.endsWith('.css') ? s : ''));
  }
  return out.replace(/\/\*[\s\S]*?\*\//g, '');
}

describe('视图切换动画层级', () => {
  it('.view-anim 本身不得挂动画（容器只承载 :key）', () => {
    const css = allCss();
    expect(css.length, 'CSS 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(20000);
    const m = css.match(/\.view-anim\s*\{([^}]*)\}/);
    if (m) {
      expect(m[1], '.view-anim 又挂上了 animation（会与 .main-viewport > * 重复）')
        .not.toMatch(/animation\s*:/);
    }
  });

  it('作用于视图容器的动画规则只能有一条', () => {
    const css = allCss();
    const hits = [...css.matchAll(/\.main-viewport\s*>\s*\*\s*\{[^}]*animation\s*:[^}]*\}/g)];
    expect(hits.length, '「.main-viewport > *」的动画规则数量异常: ' + hits.length).toBe(1);
  });

  it('反向断言：viewFade keyframes 存在且含 opacity', () => {
    const css = allCss();
    const kf = css.match(/@keyframes\s+viewFade\s*\{([\s\S]{0,200}?)\}\s*\}/);
    expect(kf, '缺 viewFade keyframes').toBeTruthy();
    expect(kf[1], 'viewFade 缺 opacity').toMatch(/opacity/);
  });
});