// @vitest-environment happy-dom
/**
 * scroll-touch-action.test.js —— 横向滚动容器必须声明触摸行为（2026-11-17）
 *
 * 真实缺陷：390px 实测 `touch-action: auto`（默认）⇒ 手指斜着滑时同时触发页面纵向滚动，
 * chips 行滑到一半就跟着页面上下跑，很难精确停在某个筛选项上。
 *
 * 判据：
 *   1. 每个横向滚动容器（overflow-x: auto）在 style.css 里必须有 touch-action: pan-x
 *   2. 必须有 overscroll-behavior-x: contain（防滑到边界后把滚动链传给页面）
 *   3. 反向断言：至少覆盖 5 个容器（防漏配）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

// 已知的横向滚动容器（与 style.css 的 mask 块一致）
const CONTAINERS = ['ft-chips', 'nt-chips', 'lv-chips', 'fv-chips', 'sv-types', 'lv-filebar'];

describe('横向滚动容器的触摸行为', () => {
  it('每个容器都必须声明 touch-action: pan-x', () => {
    const block = (css.match(/\.[\w-]*chips[\s\S]{0,400}?touch-action:\s*pan-x/) || [])[0] || '';
    const bad = CONTAINERS.filter((c) => {
      // 该容器名必须出现在声明 touch-action 的那个规则块的选择器列表里
      const re = new RegExp('\\.' + c + '[^{]*\\{[^}]*touch-action:\\s*pan-x');
      return !re.test(css);
    });
    expect(bad, '这些容器缺 touch-action: pan-x（斜滑会带动页面滚动）: ' + bad.join(', ')).toEqual([]);
  });

  it('必须声明 overscroll-behavior-x: contain', () => {
    expect(css, '缺 overscroll-behavior-x').toMatch(/overscroll-behavior-x:\s*contain/);
  });

  it('反向断言：touch-action 覆盖至少 5 个容器', () => {
    const m = css.match(/([^{}]*)\{\s*touch-action:\s*pan-x/);
    expect(m, '找不到 touch-action 声明').toBeTruthy();
    const n = CONTAINERS.filter((c) => m[1].includes('.' + c)).length;
    expect(n, '只覆盖 ' + n + ' 个容器').toBeGreaterThanOrEqual(5);
  });
});