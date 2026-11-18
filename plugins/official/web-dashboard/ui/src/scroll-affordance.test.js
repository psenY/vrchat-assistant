// @vitest-environment happy-dom
/**
 * scroll-affordance.test.js —— 横向滚动容器必须真的可滚 + 有可滚提示（2026-11-17）
 *
 * 真实问题：移动端 5 个 chips 容器在 nowrap + overflow-x:auto 下会把内容裁在滚动区外，
 * 而界面没有任何暗示（无渐隐、无滚动条）⇒ 用户以为只有前面几个筛选项。
 * 我在 style.css 里加了渐隐遮罩，但**类名打错了一个**（写成 lg-chips，实际是 lv-chips）
 * ⇒ 规则在页面上空转，LogsView 的日志筛选仍然没有提示。
 *
 * 判据（扫真实源码，正反两面都查）：
 *   1. style.css 里出现的每个「-chips」类名，必须在某个 .vue 模板里真实存在
 *      （防拼错类名导致规则空转 —— 这正是本轮踩的坑）
 *   2. 模板里每个带 overflow-x:auto 的容器，必须有 mask-image 渐隐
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
const css = files.find((f) => f.rel === 'style.css').src;
const allVue = files.filter((f) => f.rel.endsWith('.vue')).map((f) => f.src).join('\n');

describe('横向滚动容器可滚提示', () => {
  it('style.css 里的 -chips 类名必须在模板中真实存在（防拼错导致规则空转）', () => {
    const inCss = new Set([...css.matchAll(/\.([\w-]*chips[w-]*)/g)].map((m) => m[1]));
    // 2026-11-17 第 268 轮：加判别力下限 —— 原断言「不在模板里就报错」在**零匹配时也通过**
    // （CSS 里的 -chips 类名被重命名/删除后 inCss 空 ⇒ typo 空 ⇒ 绿，规则空转无从发现）。
    expect(inCss.size, 'style.css 里扫到的 -chips 类名为 0 ⇒ 判据失效（规则可能已重命名）').toBeGreaterThan(0);
    const typo = [...inCss].filter((cls) => !allVue.includes(cls));
    expect(typo, '这些类名在模板里不存在，对应的 CSS 规则是死代码: ' + typo.join(', ')).toEqual([]);
  });

  it('模板里 overflow-x:auto 的容器必须在 style.css 里有 mask-image 渐隐', () => {
    // 收集「模板中真实存在的、且在 .vue 样式里声明 overflow-x:auto 的容器类」。
    // ⚠️ 必须允许前导空白：这些声明都写在 @media 块里（有缩进），
    //    初版正则用 ^\. 锚死行首 ⇒ 一个容器都收集不到、断言永远通过（变异证明过）。
    const needHint = [];
    for (const { rel, src } of files) {
      if (!rel.endsWith('.vue')) continue;
      for (const m of src.matchAll(/^\s*\.([\w-]+)\s*\{([^}]*overflow-x:\s*auto[^}]*)\}/gm)) {
        const cls = m[1];
        if (!src.includes(cls)) continue;
        needHint.push({ rel, cls });
      }
    }
    expect(needHint.length, '一个滚动容器都没收集到 ⇒ 判据失效').toBeGreaterThanOrEqual(6);   // 实测 12 个候选
    // style.css 里必须给这些类声明 mask-image 渐隐
    const missing = needHint.filter(({ cls }) => {
      const re = new RegExp('\\.' + cls + '[^{]*\\{[^}]*mask-image');
      return !re.test(css);
    }).map((x) => x.rel + '  .' + x.cls);
        // 2026-11-17 第 241 轮自检：判据用 \.cls[^{]*\{[^}]*mask-image，其中 [^{]* 可以跨注释。
    // 若有人把 .xxx-chips, 写进注释块、后面跟着含 mask-image 的规则，正则就会误判「有渐隐」。
    // 这条自检要求：至少一个候选在剥掉注释后仍匹配，证明判据不依赖注释文字。
    const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const stillMatched = needHint.filter(({ cls }) =>
      new RegExp('\\.' + cls + '[^{]*\\{[^}]*mask-image').test(stripped),
    );
    expect(stillMatched.length, '剥掉注释后没有任何 class 匹配 ⇒ 判据可能靠注释文字通过').toBeGreaterThanOrEqual(1);
expect(missing, '这些滚动容器没有可滚提示，用户不知道右边还有内容:\n' + missing.join('\n')).toEqual([]);
  });
});
