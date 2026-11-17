// @vitest-environment happy-dom
/**
 * aria-state.test.js —— 状态语义必须能被读屏读出来（2026-11-17）
 *
 * 两个真实缺陷：
 *   1. 导航项只有视觉上的 .active class，没有 aria-current —— 读屏用户无法知道「我在哪一页」。
 *   2. 44 个筛选/切换型 chip 只有 .active 样式，没有 aria-pressed ——
 *      读屏用户听不出「这个筛选项现在选没选中」。
 *
 * 判据（正反两面）：
 *   1. 导航项（class 含 nav-item）必须带 aria-current 绑定
 *   2. class 含 chip 且 :class="{ active: COND }" 的 button 必须带 aria-pressed
 *   3. 反向断言：至少存在 1 个 aria-current / 8 个 aria-pressed（防判据静默失效）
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
    else if (name.endsWith('.vue')) out.push(p);
  }
  return out;
}

const files = walk(SRC).map((f) => ({ rel: path.relative(SRC, f), src: readFileSync(f, 'utf8') }));

describe('ARIA 状态语义', () => {
  it('导航项必须带 aria-current（视觉 active 读屏读不到）', () => {
    const bad = [];
    for (const { rel, src } of files) {
      for (const m of src.matchAll(/<button[^>]*class="nav-item"[^>]*>/g)) {
        if (!m[0].includes('aria-current')) bad.push(rel + '  ' + m[0].replace(/\s+/g, ' ').slice(0, 70));
      }
    }
    expect(bad, '导航项缺 aria-current，读屏用户不知道当前在哪一页:\n' + bad.join('\n')).toEqual([]);
  });

  it('带 active 状态的 chip 必须带 aria-pressed', () => {
    const bad = [];
    for (const { rel, src } of files) {
      for (const m of src.matchAll(/<button[^>]*class="chip"[^>]*:class="\{ active: [^}]+ \}"[^>]*>/g)) {
        if (!m[0].includes('aria-pressed')) bad.push(rel + '  ' + m[0].replace(/\s+/g, ' ').slice(0, 70));
      }
    }
    expect(bad, '这些 chip 只有视觉选中态，读屏听不出:\n' + bad.join('\n')).toEqual([]);
  });

  it('反向断言：确实存在 aria-current 与 aria-pressed（防判据退化后静默通过）', () => {
    const all = files.map((f) => f.src).join('\n');
    const current = (all.match(/aria-current/g) || []).length;
    const pressed = (all.match(/aria-pressed/g) || []).length;
    // 2026-11-17 第 128 轮：下限从 1 提到 2。
    // App.vue 有**两处** nav 列表（桌面侧栏 + 移动底栏）都带 aria-current ——
    // 改成 >=1 的话，删掉其中一处仍会通过（读屏在那一端就失去当前位置信息）。
    expect(current, 'aria-current 数量异常偏少（两处 nav 都要有）').toBeGreaterThanOrEqual(2);
    expect(pressed, 'aria-pressed 数量异常偏少 ⇒ 判据可能失效').toBeGreaterThanOrEqual(8);
  });
});