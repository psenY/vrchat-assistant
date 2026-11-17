// @vitest-environment node
//
// selector-existence-not-css.test.js —— 就绪选择符的存在性不得靠 CSS 定义（2026-11-17 第 240 轮）
//
// 真实缺陷（第 239 轮实测）：
//
//   view-ready-selectors.test.js 用「名字在文件里出现过」判断 class 存在，
//   而该判据会匹配 CSS 里的 .lv-list 定义。
//   ⇒ 把模板里的 class 删掉、CSS 定义还留着时，护栏仍绿
//   ⇒ 实际页面上该元素没有这个类，浏览器就绪判据会一直等到超时
//
// 而其他 5 条用点号转义的护栏（scroll-affordance / scroll-touch-action /
// focus-visible-required / grid-item-min-width / cross-view-affordance）本来就该查 CSS
// （它们断言的是「这条 CSS 规则存在」），所以不能用同一条判据要求它们。
//
// 本护栏写错过两次（反斜杠转义），第三次改用 String.fromCharCode 构造判据文本。

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const guard = readFileSync(path.join(SRC, 'view-ready-selectors.test.js'), 'utf8');

// 两个反斜杠 + 点 —— 回退写法（用 CSS 定义判断 class 存在）的必然片段。
const TWO_BACKSLASH_DOT = String.fromCharCode(92, 92, 46);
const NL = String.fromCharCode(10);

describe('就绪选择符存在性判据', () => {
  it('代码行不得用 两个反斜杠+点 拼 cls（会匹配 CSS 定义）', () => {
    const codeLines = guard.split(NL).filter((l) => !l.trim().startsWith('//'));
    const bad = codeLines.filter(
      (l) => l.includes('new RegExp') && l.includes('cls') && l.includes(TWO_BACKSLASH_DOT),
    );
    expect(bad, '又改回用点号转义判断了: ' + bad.join(' ; ')).toEqual([]);
  });

  it('必须仍然检查 class 属性（不能干脆不查）', () => {
    expect(guard, '判据里没有 class= 检查').toContain('class=');
  });

  it('反向断言：护栏本体仍在（防文件被清空）', () => {
    expect(guard.length, 'view-ready-selectors.test.js 异常短').toBeGreaterThan(2000);
    expect(guard, '缺 VIEW_READY 引用').toContain('VIEW_READY');
    expect(guard, '缺原有的 missing 断言').toContain('就绪选择器的 class 在源码里不存在');
    // 数量断言（guard-authoring-rules 要求：不能只有存在性断言）
    expect(guard, 'cls 变量名应出现在判据里').toMatch(/\bcls\b/);
    const nCls = (guard.match(/\bcls\b/g) || []).length;
    expect(nCls, 'cls 出现次数异常少 ⇒ 判据可能被删光').toBeGreaterThanOrEqual(2);
  });
});
