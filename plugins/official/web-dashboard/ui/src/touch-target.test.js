// @vitest-environment happy-dom
/**
 * touch-target.test.js —— 移动端可点元素的高度不得低于 32px（2026-11-17）
 *
 * 第 47 轮 360px 实测发现的真实缺陷：
 *   · .rs-input（右栏好友搜索框）高 30px
 *   · FeedView 的 .search-input 高 21px（没设 height，只靠 line-height 撑）
 *
 * 移动端手指点击精度约 ±10px，32px 是通行下限（Material / Apple HIG 都在 44~48 CSS px 量级，
 * 但本仓整体密度较高，取 32 作为「不得更低」的下限，避免大改版）。
 *
 * 判据：
 *   1. @media (max-width: 899px) 块里，输入框必须有 >=32px 的 height/min-height
 *   2. 反向断言：必须真的找到这些规则（防解析失败静默通过）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

/** 取所有 @media (max-width: 899px) 块的内容 */
function mobileBlocks(src) {
  const out = [];
  const re = /@media\s*\(max-width:\s*899px\)\s*\{/g;
  let m;
  while ((m = re.exec(src))) {
    let depth = 0, i = m.index + m[0].length - 1;
    const start = i;
    while (i < src.length) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') {
        depth--;
        if (depth === 0) break;
      }
      i++;
    }
    out.push(src.slice(start, i + 1));
  }
  return out;
}

describe('移动端触控目标', () => {
  it('输入框在移动端必须有 >=32px 的高度', () => {
    const blocks = mobileBlocks(css).join('\n');
    expect(blocks.length, '没找到 @media (max-width: 899px) 块 ⇒ 判据失效').toBeGreaterThan(200);
    for (const sel of ['\\.rs-input', 'input\\.search-input']) {
      const re = new RegExp(sel + '\\s*\\{[^}]*height:\\s*(\\d+)px');
      const m = blocks.match(re);
      expect(m, sel + ' 在移动端没有显式 height（会低于触控下限）').toBeTruthy();
      expect(parseInt(m[1], 10), sel + ' 的移动端高度 ' + m[1] + 'px 低于 32px').toBeGreaterThanOrEqual(32);
    }
  });
});