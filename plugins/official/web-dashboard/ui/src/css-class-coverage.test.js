// @vitest-environment happy-dom
/**
 * css-class-coverage.test.js —— 模板里用的 class 必须有样式定义（2026-11-17）
 *
 * 真实缺陷：WorldDialog 的「创建房间」区用了 8 个 class
 * （inst-create / ic-title / ic-row / ic-label / ic-go / ic-result / ic-loc / ic-note），
 * 而 CSS 里**一个都没定义** —— 实测计算样式全是默认值（padding 0、font-size 13、无边框），
 * 「创建房间」四个字和下面的 chip 挤在一起，看不出是独立功能区。
 *
 * 这类缺陷极难发现：不报错、不空白、深色浅色都「能看」，只是排版散架。
 *
 * 判据：
 *   1. .vue 模板里的静态 class 必须在同文件 style 块或全局 style.css 里有对应规则
 *   2. 白名单：PrimeVue 类（pi-* / p-*）、纯语义钩子（无样式意图的标记类）
 *   3. 反向断言：扫到的 class 数量必须够多（防解析失败后静默通过）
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
    else if (/\.(vue|css)$/.test(name)) out.push(p);
  }
  return out;
}

const files = walk(SRC).map((f) => ({ rel: path.relative(SRC, f), src: readFileSync(f, 'utf8') }));
const globalCss = files.find((f) => f.rel === 'style.css').src;

/** 文件内所有 CSS 规则里出现的 class 名 */
function definedIn(src) {
  const out = new Set();
  // 只在 <style> 块或 .css 文件里找（避免把模板里的 class="" 误判成定义）
  const blocks = src.match(/<style[^>]*>([\s\S]*?)<\/style>/g) || (src.includes('{') ? [src] : []);
  for (const b of blocks) {
    for (const m of b.matchAll(/\.([a-zA-Z][\w-]*)/g)) out.add(m[1]);
  }
  return out;
}

/** 模板里的静态 class（排除动态绑定与插值） */
function usedIn(src) {
  const tpl = (src.match(/<template>([\s\S]*)<\/template>/) || [, ''])[1];
  const out = new Set();
  for (const m of tpl.matchAll(/(?<![:\w-])class="([^"]+)"/g)) {
    for (const c of m[1].split(/\s+/)) {
      if (!c || c.includes('{') || c.includes('}')) continue;
      out.add(c);
    }
  }
  return out;
}

// 无需样式的类：PrimeVue 组件类 + 纯语义钩子
const ALLOW = [
  /^pi(-|$)/, /^p-/, /^pi$/,          // PrimeVue 图标与组件
  /^mono$/, /^link$/, /^text-dim$/,    // 全局工具类（在 style.css 里）
  /^active$/,                          // 状态类，样式由父选择器提供
];
const allowed = (c) => ALLOW.some((re) => re.test(c));

describe('CSS class 覆盖', () => {
  it('模板里的静态 class 必须有样式定义', () => {
    const globalDefined = definedIn(globalCss);
    const missing = [];
    for (const { rel, src } of files) {
      if (!rel.endsWith('.vue')) continue;
      const localDefined = definedIn(src);
      for (const c of usedIn(src)) {
        if (allowed(c)) continue;
        if (localDefined.has(c) || globalDefined.has(c)) continue;
        missing.push(rel + '  .' + c);
      }
    }
    expect(missing, '这些 class 没有任何样式，排版会散架:\n' + missing.join('\n')).toEqual([]);
  });

  it('反向断言：扫到的 class 数量足够（防解析失败）', () => {
    const total = files.filter((f) => f.rel.endsWith('.vue')).reduce((n, f) => n + usedIn(f.src).size, 0);
    expect(total, 'class 数量异常偏少 ⇒ 判据可能失效').toBeGreaterThanOrEqual(500);
  });
});