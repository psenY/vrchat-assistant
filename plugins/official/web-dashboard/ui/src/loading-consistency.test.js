// @vitest-environment happy-dom
/**
 * loading-consistency.test.js —— 加载态的一致性（2026-11-17）
 *
 * 真实问题（本轮扫描出来的）：
 *   ① `.loading-mini` 在 5 个文件里各定义一次，padding 分别是 24/12/12/30/20px
 *      —— 同一套 UI 里同名的东西五种间距，视觉上「有的地方松有的地方挤」。
 *   ② ProgressSpinner 尺寸散落成 22/24/28/32/34 五种，strokeWidth 有 3 和 4 两种。
 *      spinner 大小随视图跳变，切换页面时观感不稳。
 *
 * 判据：尺寸与描边宽度必须收敛到有限集合（新增例外要显式登记理由）。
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

const files = walk(SRC);
const all = files.map((f) => ({ f: path.relative(SRC, f), s: readFileSync(f, 'utf8') }));

describe('加载态一致性', () => {
  it('.loading-mini 只允许在 style.css 里定义一次（禁止各视图各写一份 padding）', () => {
    // 反向断言（2026-11-17）：若所有视图都不再用 .loading-mini，下面的「定义处 === [style.css]」
    // 会因为找不到任何定义而变成「[] === ['style.css']」→ 红；但若 style.css 那处也被删，
    // 断言会变成「[] === []」→ 通过。先证明 style.css 里确实有这条定义。
    expect(all.some((x) => x.f === 'style.css' && x.s.includes('.loading-mini')), 'style.css 里没有 .loading-mini 定义').toBe(true);
    const defs = all.filter(({ s }) => /^\.loading-mini\s*\{/m.test(s)).map((x) => x.f);
    expect(defs, '这些文件里都定义了 .loading-mini，padding 会各写各的').toEqual(['style.css']);
  });

  it('ProgressSpinner 尺寸收敛到 {28px 常规, 32px 大块}', () => {
    const sizes = new Set();
    for (const { s } of all) {
      for (const m of s.matchAll(/ProgressSpinner[^>]*style="[^"]*?width:\s*(\d+)px/g)) {
        sizes.add(Number(m[1]));
      }
    }
    // 2026-11-17 第 268 轮：加判别力下限 —— 原断言「不在允许集合内就报错」在
    // **正则零匹配时也通过**（sizes 空 ⇒ extra 空）。而零匹配可能来自源码改写或
    // 正则被属性值里的箭头函数截断（本项目已因此误报过一次，见 trimmed-name 那条）。
    expect(sizes.size, '扫到的 ProgressSpinner 尺寸种类为 0 ⇒ 判据失效（正则没匹配到任何尺寸）').toBeGreaterThan(0);
    const allowed = [28, 32];
    const extra = [...sizes].filter((x) => !allowed.includes(x));
    expect(extra, '这些尺寸不在收敛集合内：' + extra.map((x) => x + 'px').join(', ')).toEqual([]);
  });

  it('ProgressSpinner 的 strokeWidth 只允许一个值', () => {
    const widths = new Set();
    for (const { s } of all) {
      for (const m of s.matchAll(/strokeWidth="(\d+)"/g)) widths.add(Number(m[1]));
    }
    expect([...widths], '描边宽度应统一').toEqual([4]);
  });
});
