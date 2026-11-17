// @vitest-environment happy-dom
/**
 * horizontal-chip-scroller.test.js —— 横向 chips 容器必须真的能滚（2026-11-17）
 *
 * 第 76 轮 360px 复查发现 4 个视图有「元素 right > 视口宽」，逐个分析后
 * **全部落在可横向滚动的 chips 容器内**（设计如此，不是越界）。
 *
 * 但这个豁免有个前提：那个容器必须真的有 `overflow-x: auto/scroll`。
 * 否则元素会被真的裁掉，而不是「可以滚出来看」。
 *
 * 判据：
 *   1. 所有横向 chips 容器必须声明 overflow-x（auto 或 scroll）
 *   2. 必须有 `touch-action: pan-x` 或 `overscroll-behavior-x`（移动端手势不冲突）
 *   3. 反向断言：必须扫到 ≥4 个 chips 容器类（防选择器改名后静默通过）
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

/** 收集所有 -chips 类的 CSS 规则体 */
function chipRules() {
  const out = new Map();
  for (const p of walk(SRC)) {
    const s = readFileSync(p, 'utf8');
    const blocks = [...s.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
    const css = (blocks.length ? blocks.join('\n') : (p.endsWith('.css') ? s : '')).replace(/\/\*[\s\S]*?\*\//g, '');
    // 2026-11-17 第 76 轮自我修正：同一类可能有多条规则（基础 + 媒体查询）。
    // 初版只取第一条 ⇒ .lv-chips 的 flex-wrap:wrap 在第二条里，被误报成"不换行"。
    // 改为**合并所有同名规则体**再判断。
    for (const m of css.matchAll(/\.([a-z][\w-]*-chips)\s*\{([^}]*)\}/g)) {
      const key = m[1];
      out.set(key, (out.get(key) || '') + ' ' + m[2]);
    }
  }
  return out;
}

describe('横向 chips 容器', () => {
  it('每个 *-chips 类都必须声明 overflow-x 可滚动', () => {
    const rules = chipRules();
    expect(rules.size, '一个 -chips 类都没解析到 ⇒ 判据失效').toBeGreaterThanOrEqual(4);
    // 2026-11-17 第 76 轮自我修正：有 `flex-wrap: wrap` 的容器会换行，不需要横向滚动。
    // 初版对所有 -chips 报警，把 .ga-chips（wrap: wrap）也报了 —— 它是正确的。
    const bad = [];
    for (const [cls, body] of rules) {
      const scalable = /overflow-x:\s*(auto|scroll)/.test(body);
      const wraps = /flex-wrap:\s*wrap/.test(body);
      if (!scalable && !wraps) bad.push('.' + cls + ' 既不能横向滚也不换行（会溢出视口）');
    }
    expect(bad, '这些 chips 容器不会滚动（元素会被真的裁掉）:\n' + bad.join('\n')).toEqual([]);
  });

  it('至少有一个 chips 容器考虑了移动端手势', () => {
    const all = [...chipRules().values()].join('\n');
    // 这些属性可能在 style.css 的统一规则里（第 22 轮加的）
    const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');
    const combined = all + css;
    expect(combined, '未考虑 pan-x / overscroll（移动端横向滑动会带动整页）')
      .toMatch(/touch-action:\s*pan-x|overscroll-behavior-x/);
  });
});