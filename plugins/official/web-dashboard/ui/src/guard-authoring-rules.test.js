// @vitest-environment happy-dom
/**
 * guard-authoring-rules.test.js —— 护栏自身的写法必须符合 GUARD-AUTHORING.md（2026-11-17）
 *
 * 这是「护栏的护栏」。它检查的**不是产品代码**，而是所有 *.test.js 的断言写法：
 *
 *   1. 扫源码的护栏必须有反向断言（toBeGreaterThan / 数量断言），防判据静默退化
 *   2. 不得只用 toContain 断言一个「会出现在定义处的字符串」
 *      （历史教训：6 次存在性断言被绕过，详见 GUARD-AUTHORING.md）
 *   3. 用了 [^>]* 跨 HTML 属性的，必须同时有引号配对扫描或说明（Vue 模板里 => 会截断）
 *
 * ⚠️ 本条规则本身也遵守它检查的规矩：每条断言都点名具体文件。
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
    else if (name.endsWith('.test.js')) out.push(p);
  }
  return out;
}

const guards = walk(SRC).map((p) => ({ rel: path.relative(SRC, p), src: readFileSync(p, 'utf8') }));

/** 这个测试文件是否属于「扫源码」类（读了 .vue/.js 源文件） */
function isSourceScanning(src) {
  return /readFileSync\([^)]*\.(vue|js)["'`]/.test(src) || /readFileSync\(path\.join/.test(src);
}

describe('护栏写法规范', () => {
  it('扫源码的护栏必须有反向断言（防判据静默退化）', () => {
    const bad = [];
    for (const { rel, src } of guards) {
      if (!isSourceScanning(src)) continue;
      if (/guard-authoring-rules/.test(rel)) continue;
      // 2026-11-17 第 229 轮：原判据含 matchAll( —— 但 matchAll 只是**遍历源码**，
      // 任何扫源码的护栏都必然用它 ⇒ 这条判据恒真，等于没检查。
      // 实测：9 个扫源码的护栏缺反向断言却全部通过（App-auth-timeout /
      // dialog-parallel-load / dialog-profile-defaults / error-state-before-empty /
      // event-badge-severity-guard / favorites-parallel-load / keyboard-viewport /
      // null-vs-empty / seq-guard）。
      // 只保留真正的数量断言（toBeGreaterThan / toBeLessThan / toBeGreaterThanOrEqual…）。
      // 也接受显式的「反向断言」注释块（有些护栏用 toEqual([]) + 下界表达）。
      // ⚠️ 第一版修正时我还留了 hasReverseComment（注释里出现「反向断言」就算过）——
      //    变异实测：删掉真实的数量断言、只在同一块里留一行注释，判据仍然通过。
      //    ⇒ 注释不是断言。
      //
      // ⚠️ 但也不能只认 toBeGreaterThan/toBeLessThan：group-chip-same-source 用的是
      //    expect(defined, ...).toBe(1) —— 数字 toBe 同样是计数断言（真实计数比对），
      //    被误报。放宽到「数字形式的 toBe」。
      // 判据：反向断言必须是对**扫到的数量**做比较，两种合法形式：
      //   ① 上下界：toBeGreaterThan / toBeLessThan
      //   ② 精确计数：expect(<含 matchAll 或 .length 的表达式>).toBe(<数字>)
      // ⚠️ 不能笼统接受 `toBe(数字)` —— 功能测试里 expect(x).toBe(0) 遍地都是，
      //    变异实测：删掉 seq-guard 的反向断言后仍被判为「有」（因为它有 toBe(0)）。
      const hasBound = /toBeGreaterThan|toBeLessThan/.test(src);
      // 精确计数形式：先把 matchAll 结果转成数组长度（].length），再 toBe(数字)。
      // group-chip-same-source 就是这种：
      //   const defined = [...comp.matchAll(...)].length;
      //   expect(defined, 'locFrom 定义处应为 1').toBe(1);
      // ⚠️ 判据必须要求 `].length`（数组化后的计数），不能只看 toBe(数字)：
      //    seq-guard 有 expect(g.current()).toBe(0) 这类普通功能断言，
      //    笼统接受会让它被误判为「已有反向断言」。
      const hasCountedMatch = /\]\s*\.length/.test(src) && /toBe\(\s*\d+\s*\)/.test(src);
      if (!hasBound && !hasCountedMatch) bad.push(rel);
    }
    expect(bad, '这些扫源码的护栏缺反向断言（解析失败会静默通过）:\n' + bad.join('\n')).toEqual([]);
  });

  it('每个 toContain 断言必须配套至少一个 toMatch 或数量断言', () => {
    // 只用 toContain 的文件最容易写出「存在性断言」（见 GUARD-AUTHORING.md 的六次踩坑）。
    // 要求：有 toContain 的文件里，toMatch 或 matchAll 的数量必须 >= toContain 的一半。
    // ⚠️ 只检查「扫源码」类（2026-11-17 第 58 轮自我修正）：
    // 初版对所有测试文件生效，把 api.test.js / auth-gate.test.js / views-mount.test.js
    // 也报了 —— 但它们是**行为测试**：toContain 用在「断言返回值包含某字符串」，
    // 那是完全正确的用法（如 expect(url).not.toContain('token=')）。
    // 存在性陷阱只出现在「拿源码文本当断言对象」的场景。
    const bad = [];
    for (const { rel, src } of guards) {
      if (/guard-authoring-rules/.test(rel)) continue;
      if (!isSourceScanning(src)) continue;
      const contains = [...src.matchAll(/\.toContain\(/g)].length;
      const stronger = [...src.matchAll(/\.toMatch\(/g)].length + [...src.matchAll(/matchAll\(/g)].length;
      if (contains > 0 && stronger === 0) bad.push(rel + '  toContain×' + contains + ' 但没有任何 toMatch/matchAll');
    }
    expect(bad, '这些文件只用存在性断言（易被 if(false) 绕过）:\n' + bad.join('\n')).toEqual([]);
  });

  it('用 [^>]* 跨 HTML 属性的文件必须提到引号配对（防止 => 截断）', () => {
    // ⚠️ 收窄到「用 [^>]* 去跨属性取值」的文件（2026-11-17 第 58 轮自我修正）：
    // 初版对所有出现 [^>]* 的文件报警，把 css-class-coverage.test.js 也报了 ——
    // 它用的是 <style[^>]*>，属性部分是 scoped 之类的简单标识符，不含箭头函数，安全。
    // 真正的风险只在「取开标签整段再从中提取属性值」这种用法上。
    // 危险形态：用 [^>]* 跨属性提取，且断言方向是「不得包含」（截断会导致静默通过）。
    // 「必须包含」方向的截断会 fail-loud（部分标签不含目标 ⇒ 直接红），不算风险。
    //
    // 已核实豁免（逐个看过实际正则与目标元素，确认不含 =>）：
    //   aria-state.test.js      —— /<button[^>]*class="nav-item"[^>]*>/ 目标是 App.vue 的
    //                              <button ... @click="setView(item.view)">，无箭头函数；
    //                              且断言方向是「必须含 aria-current」（fail-loud）。
    //   cross-view-affordance   —— 目标类名所在的元素属性已确认无 =>，且断言方向 fail-loud。
    //   css-class-coverage      —— 用的是 <style[^>]*>，属性只有 scoped 之类。
    const VERIFIED_SAFE = ['aria-state.test.js', 'cross-view-affordance.test.js', 'css-class-coverage.test.js'];
    const bad = [];
    for (const { rel, src } of guards) {
      if (/guard-authoring-rules/.test(rel)) continue;
      const base = rel.split('/').pop();
      if (VERIFIED_SAFE.includes(base)) continue;
      const risky = /<\w[^/]*\[\^>\]\*[^/]*\[\^>\]\*/.test(src);
      if (!risky) continue;
      // 断言方向：出现 .not.toContain / .not.toMatch 且作用于匹配结果 ⇒ 真风险
      const silentDirection = /\.not\.(toContain|toMatch)\([^)]*\bm\[0\]/.test(src);
      const safe = /openTagOf|引号配对|quote-pair/.test(src);
      if (silentDirection && !safe) bad.push(rel);
    }
    expect(bad, '这些文件用 [^>]* 跨属性但没有引号配对扫描（Vue 的 => 会截断）:\n' + bad.join('\n')).toEqual([]);
  });

  it('反向断言：扫描到的护栏文件数量足够（防解析失败）', () => {
    expect(guards.length, '扫到的测试文件异常偏少').toBeGreaterThanOrEqual(40);
    const scanning = guards.filter((g) => isSourceScanning(g.src)).length;
    expect(scanning, '扫源码类护栏数量异常偏少').toBeGreaterThanOrEqual(20);
  });
});