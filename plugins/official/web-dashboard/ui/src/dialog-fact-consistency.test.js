// @vitest-environment happy-dom
/**
 * dialog-fact-consistency.test.js —— 弹窗事实行必须共用一套样式（2026-11-17）
 *
 * 真实问题：`.fact` 在 UserDialog 与 WorldDialog 里**各写一份**，差异是
 *   - gap: 12px vs 10px
 *   - 溢出处理: word-break: break-all vs overflow:hidden + ellipsis
 *   - 移动端覆盖：只有 UserDialog 有
 * 同一套 UI 里同名的东西两套行为，切换弹窗时行距和对齐会变。
 *
 * 另外 UserDialog 用的是后代选择器 `.fact span:first-child`，
 * 而 WorldDialog 用 `.fact > span:first-child` —— 前者会被嵌套 span 误命中。
 *
 * 判据：`.fact` 相关规则只允许出现在 style.css，且必须用直接子选择器。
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

describe('弹窗事实行一致性', () => {
  it('.fact 规则只允许在 style.css 里定义（禁止各弹窗各写一份）', () => {
    const offenders = [];
    for (const { rel, src } of files) {
      if (rel === 'style.css') continue;
      // 只看 style 块里的选择器定义
      for (const blk of src.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) {
        if (/^\.fact(?![\w-])/m.test(blk[1])) offenders.push(rel);
      }
      if (rel.endsWith('.css') && /^\.fact(?![\w-])/m.test(src)) offenders.push(rel);
    }
    expect(offenders, '这些文件里各自定义了 .fact，行距/对齐会各写各的').toEqual([]);
  });

  it('.fact 的子元素规则必须用直接子选择器（避免被嵌套 span 误命中）', () => {
    const css = files.find((f) => f.rel === 'style.css').src;
    const bad = [];
    let scanned = 0;
    for (const m of css.matchAll(/^\.fact ([^{]+)\{/gm)) {
      scanned++;
      const sel = m[1].trim();
      // 允许 > span:first-child / > span:last-child；不允许裸 span:first-child
      if (/^span:/.test(sel) || /^span\s/.test(sel)) bad.push('.fact ' + sel);
    }
    // 2026-11-17 第 89 轮：加数量下限。没有这条时，若 `.fact span…` 规则被整体删除，
    // 循环一次都不执行、bad 恒空 ⇒ **空集通过**（第 88 轮在登录页上「24 视图全通过」是同一类错误）。
    expect(scanned, '.fact 子元素规则一条都没扫到 ⇒ 判据失效（空集通过）').toBeGreaterThanOrEqual(1);
    expect(bad, '后代选择器会命中嵌套元素，应改为 > span:...').toEqual([]);
  });

  it('全局 .fact 必须包含这两条关键约束（防止被简化掉）', () => {
    const css = files.find((f) => f.rel === 'style.css').src;
    const block = (css.match(/^\.fact \{[^}]*\}/m) || [''])[0];
    expect(block, '找不到 .fact 主定义').toBeTruthy();
    expect(block, '缺少 flex 布局').toMatch(/display:\s*flex/);
    expect(block, '缺少分隔线').toMatch(/border-bottom/);
  });
});
