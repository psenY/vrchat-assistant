// @vitest-environment happy-dom
/**
 * img-error-fallback.test.js —— 图片必须有加载失败兜底（2026-11-17）
 *
 * 真实问题：57 个 <img> 里只有 1 个有 @error。VRChat CDN 的缩略图 URL 有有效期，
 * 面板长时间开着必然遇到失效图 —— 没有兜底会留一个破图标，还可能撑坏布局（图片占位尺寸）。
 *
 * 判据：
 *   1. 每个 <img> 必须带 @error
 *   2. 反向断言：至少扫到 40 个 img（防判据因 JSX/动态写法变化静默失效）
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

/** 取 img 标签：从 <img 到最近的 '/>' 或 '>'（属性值里的 > 不算，用引号配对判断） */
function imgTags(src) {
  const out = [];
  let i = 0;
  while ((i = src.indexOf('<img', i)) !== -1) {
    let j = i + 4;
    let inQuote = null;
    while (j < src.length) {
      const c = src[j];
      if (inQuote) {
        if (c === inQuote) inQuote = null;
      } else if (c === '"' || c === "'") {
        inQuote = c;
      } else if (c === '>') {
        break;
      }
      j++;
    }
    // 跳过 HTML 注释里的 <img>（注释是给维护者的说明，不是真标签）
    const before = src.lastIndexOf('<!--', i);
    const close = src.lastIndexOf('-->', i);
    if (before > close) { i = j + 1; continue; }
    out.push({ text: src.slice(i, j + 1), line: src.slice(0, i).split('\n').length });
    i = j + 1;
  }
  return out;
}

const files = walk(SRC).map((f) => ({ rel: path.relative(SRC, f), src: readFileSync(f, 'utf8') }));

describe('图片加载失败兜底', () => {
  it('每个 <img> 必须带 @error', () => {
    const bad = [];
    for (const { rel, src } of files) {
      for (const t of imgTags(src)) {
        if (!t.text.includes('@error')) bad.push(rel + ':' + t.line + '  ' + t.text.replace(/\s+/g, ' ').slice(0, 70));
      }
    }
    expect(bad, '这些图片失效时会留破图标：\n' + bad.join('\n')).toEqual([]);
  });

  it('反向断言：至少扫到 40 个 img（防判据退化）', () => {
    const n = files.reduce((s, f) => s + imgTags(f.src).length, 0);
    expect(n, 'img 数量异常偏少 ⇒ 判据可能失效').toBeGreaterThanOrEqual(40);
  });
});