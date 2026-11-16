// @vitest-environment happy-dom
/**
 * css-dead-style.test.js —— CSS 里不得留「定义了但从未使用」的类（2026-11-17）
 *
 * 第 36 轮查的是反向（模板用了但没样式 ⇒ 排版散架）。
 * 这一轮查正向（样式定义了但没元素 ⇒ 死代码）。
 *
 * 实际清掉 8 个：RightBar 的 mp-ok / mp-confirm / mp-cancel / mp-confirm-txt / me-model、
 * WorldDialog 的 wd-local-head / wd-room-meta、WeeklyReportView 的 daily-worlds。
 * 它们的模板侧代码早已删除（或改用了别的类），CSS 留在原地。
 *
 * ⚠️ 判据要点（第一版误报 48 个，记录）：
 *   · 必须只在「选择器」里取类名，不能全文正则匹配 `.xxx` —— 否则属性值里的 `.5`、
 *     对象键、模板表达式都会被当成类名。
 *   · 必须排除运行时类：p-*（PrimeVue）、app-dark / has-vvk（JS 切换）、
 *     view-fade-*（Vue Transition 自动加）、以及拼接形式（'access-' + val）。
 *
 * 判据：
 *   1. CSS 选择器里的类名必须在模板/脚本里出现（含拼接前缀）
 *   2. 反向断言：扫到的类名数量足够（防解析失败）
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
    else if (/\.(vue|css|js)$/.test(name) && !name.endsWith('.test.js')) out.push(p);
  }
  return out;
}

const files = walk(SRC);
const raw = Object.fromEntries(files.map((f) => [path.relative(SRC, f), readFileSync(f, 'utf8')]));

/** 只从 CSS 选择器里取类名 */
function selectorClasses(src) {
  const out = new Set();
  const blocks = [...src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
  if (!blocks.length && src.includes('{') && !src.trimStart().startsWith('<')) blocks.push(src);
  for (let b of blocks) {
    b = b.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of b.matchAll(/([^{}]+)\{/g)) {
      const sel = m[1];
      if (sel.trim().startsWith('@')) continue;
      for (const c of sel.matchAll(/\.([a-zA-Z][\w-]*)/g)) out.add(c[1]);
    }
  }
  return out;
}

// 非模板类：PrimeVue / 运行时切换 / Transition / 工具类
const RUNTIME = [
  /^p-/, /^pi-/, /^app-dark$/, /^has-vvk$/, /^view-fade-/, /^on$/, /^active$/, /^selected$/,
  /^dense$/, /^err$/, /^open$/, /^priv$/, /^unseen$/, /^rounded$/, /^mb-\d+$/, /^mt-\d+$/,
];

describe('CSS 死样式', () => {
  it('CSS 定义的类必须在模板/脚本里被使用（含拼接前缀）', () => {
    // 去掉所有 style 块，剩下的就是「使用侧」
    // 使用侧只取「非 CSS 文件」的内容：.css 文件没有 <style> 块可剥，
    // 若把它算进 usage，每个定义都能匹配到自己 ⇒ 判据恒绿（实测）。
    const usage = Object.entries(raw)
      .filter(([rel]) => !rel.endsWith('.css'))
      .map(([, s]) => s.replace(/<style[^>]*>[\s\S]*?<\/style>/g, ''))
      .join('\n');
    const defined = new Map();
    for (const [rel, src] of Object.entries(raw)) {
      for (const c of selectorClasses(src)) {
        if (!defined.has(c)) defined.set(c, []);
        defined.get(c).push(rel);
      }
    }
    const dead = [];
    for (const [c, where] of defined) {
      if (RUNTIME.some((re) => re.test(c))) continue;
      if (new RegExp('(?<![\\w-])' + c.replace(/[-]/g, '\\-') + '(?![\\w-])').test(usage)) continue;
      // 拼接前缀：'access-' + val / `access-${val}`
      const pref = c.slice(0, c.lastIndexOf('-') + 1);
      if (pref && pref !== c && new RegExp('[[\'"`]' + pref.replace(/[-]/g, '\\-')).test(usage)) continue;
      dead.push(c + '  (' + where[0] + ')');
    }
    expect(dead, 'CSS 里这些类没有任何元素在用（死代码）:\n' + dead.join('\n')).toEqual([]);
  });

  it('反向断言：扫到的类名数量足够（防解析失败）', () => {
    const n = Object.values(raw).reduce((s, src) => s + selectorClasses(src).size, 0);
    expect(n, 'CSS 类名数量异常偏少 ⇒ 判据失效').toBeGreaterThanOrEqual(500);
  });
});