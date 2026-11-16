// @vitest-environment happy-dom
/**
 * developer-copy.test.js —— 界面文案不能是「给开发者看的」（2026-11-17）
 *
 * 真实问题：PlaceholderView 原本写
 *   「该视图将在后续迭代中迁移至新 UI / 旧版功能仍完整可用（XX 数据与接口不变）」
 * 而全站 23 个导航项**都已实现**，这个组件只在「URL 里写了不存在的视图名」时出现。
 * 用户看到「将在后续迭代中迁移」只会困惑：他不是开发者，也不关心迁移计划。
 *
 * 判据：面向用户的 .vue 文案里不允许出现这些开发者词汇。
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

// 开发者术语：出现在用户可见文案里会让人困惑（注释里出现不算，所以只看模板区）
const BANNED = [
  '后续迭代',
  '迁移至',
  '数据与接口',
  '接口不变',
  '返回 null',
  'undefined',
  'TODO',
  'FIXME',
  '待实现',
];

describe('界面文案面向用户', () => {
  it('模板区不得出现开发者术语', () => {
    const bad = [];
    for (const f of walk(SRC)) {
      const src = readFileSync(f, 'utf8');
      // 只取 <template> 段
      const m = src.match(/<template>([\s\S]*)<\/template>/);
      if (!m) continue;
      const tpl = m[1];
      // 去掉 HTML 注释（注释是给维护者的，不是用户可见）
      // 只保留文本节点：先去掉 HTML 注释，再把所有标签（含属性）整段剥掉。
      // 初版没剥标签，把 :severity="x ? 'danger' : undefined" 这类属性绑定误报成用户可见文案。
      const visible = tpl
        .replace(/<!--[\s\S]*?-->/g, '');
      const textOnly = visible.replace(/<[^>]+>/g, ' ');
      for (const word of BANNED) {
        if (textOnly.includes(word)) {
          bad.push(path.relative(SRC, f) + '  「' + word + '」');
        }
      }
    }
    expect(bad, '这些文案是给开发者看的，用户读到会困惑:\n' + bad.join('\n')).toEqual([]);
  });

  it('每个 .vue 的 SFC 块顺序必须是 script → template → style', () => {
    const bad = [];
    for (const f of walk(SRC)) {
      const src = readFileSync(f, 'utf8');
      const order = [...src.matchAll(/^<(script|template|style)\b/gm)].map((m) => m[1]);
      const expected = ['script', 'template', 'style'].filter((b) => order.includes(b));
      if (order.join(',') !== expected.join(',')) {
        bad.push(path.relative(SRC, f) + '  实际顺序: ' + order.join(' → '));
      }
    }
    expect(bad, 'SFC 块顺序错误（style 写在 template 之前会让解析异常）:\n' + bad.join('\n')).toEqual([]);
  });
});
