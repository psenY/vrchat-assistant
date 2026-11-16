// @vitest-environment happy-dom
/**
 * css-cascade-guard.test.js —— 防「同一属性被多处定义、后写者悄悄覆盖」（2026-11-17）
 *
 * 真实踩到的坑：移动端 `.chip { height: 40px }` 写在 style.css 第 277 行（媒体块里），
 * 而基础 `.chip { height: 28px }` 在第 345 行（媒体块外）—— 同特异性下**后者胜**，
 * 于是媒体块被基础规则覆盖回去。实测后果：页面里日期/星标 chip 是 40px、
 * 筛选 chip 仍是 28px，13 个 chip 高度不一致，肉眼完全看不出原因。
 *
 * 判据要点（第一版判据写错过，记下来）：
 *   ✅ **媒体查询内外**的同名选择器同名属性不同值 = **正确**的响应式写法，不该报。
 *   ❌ **同一作用域内**（都不在媒体块 / 都在同一媒体块）重复声明不同值 = 后者静默生效，
 *      前一处是死代码或作者误以为它生效 —— 这才是要抓的。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

/** 收集声明：记录每条声明所属的媒体查询（null = 顶层） */
function collect() {
  const out = [];
  const lines = css.split('\n');
  let depth = 0;
  let selector = '';
  let media = null;
  let pendingMedia = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('/*') || line.startsWith('*') || line.startsWith('//')) continue;
    if (line.startsWith('@media')) { pendingMedia = line.replace(/\s*\{\s*$/, ''); depth = 0; continue; }
    if (line.endsWith('{')) {
      depth++;
      if (depth === 1) {
        selector = line.slice(0, -1).trim();
        if (pendingMedia) { media = pendingMedia; pendingMedia = null; }
      }
      continue;
    }
    if (line === '}') {
      depth--;
      if (depth <= 0) { depth = 0; selector = ''; media = null; }
      continue;
    }
    const m = line.match(/^([\w-]+)\s*:\s*(.+?);?$/);
    if (m && selector) {
      out.push({
        selector, media, prop: m[1],
        value: m[2].replace(/\s*\/\*[\s\S]*?\*\//g, '').trim(),
        line: i + 1,
      });
    }
  }
  return out;
}

const decls = collect();

describe('style.css 级联守卫', () => {
  it('解析器能取到足够多的声明（防止正则失效后用例静默变绿）', () => {
    expect(decls.length).toBeGreaterThan(200);
    // 必须识别出媒体块（否则「同作用域」判据会退化成全文件比较，误报一堆响应式覆盖）
    expect(decls.some((d) => d.media), '应识别出媒体查询内的声明').toBe(true);
  });

  it('同一作用域内不得重复声明同一属性（后者静默生效）', () => {
    const groups = new Map();
    for (const d of decls) {
      const k = [d.selector, d.prop, d.media || '(top)'].join('||');
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(d);
    }
    const conflicts = [];
    for (const [k, list] of groups) {
      if (list.length < 2) continue;
      const values = new Set(list.map((x) => x.value));
      if (values.size < 2) continue;
      const [sel, prop, media] = k.split('||');
      conflicts.push(sel + ' { ' + prop + ' }  L' + list.map((x) => x.line).join('/L')
        + '  → ' + [...values].join(' vs ') + (media === '(top)' ? '' : '   [' + media + ']'));
    }
    expect(conflicts, '同作用域重复声明，后者静默生效：\n' + conflicts.join('\n')).toEqual([]);
  });
});
