// @vitest-environment node
//
// guard-targets-script.test.js —— 「变异前先查护栏扫什么」的脚本必须可用（2026-11-17 第 231 轮）
//
// 背景（第 230 轮）：抽查护栏咬合力时两次误判「假护栏」，
// 根因是变异改在了护栏根本没读的文件上（error-state 只扫 FavoritesView、
// aria-state 只测 .nav-item 的 aria-current）。
//
// ⇒ 写了 scripts/guard-targets.py 先回答「这条护栏读哪个文件」。
// 这条护栏保证那个脚本还能用，并且对已知样本分类正确。

import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const SCRIPT = path.join(REPO, 'scripts/guard-targets.py');

function run(args) {
  return execFileSync('python3', [SCRIPT, ...args], { cwd: REPO, encoding: 'utf8' });
}

describe('guard-targets.py', () => {
  it('脚本存在', () => {
    expect(existsSync(SCRIPT), 'scripts/guard-targets.py 被删了 —— 后人又要重踩第 230 轮的坑').toBe(true);
  });

  it('单文件护栏：能报出它读的那个文件', () => {
    const out = run(['plugins/official/web-dashboard/ui/src/error-state-before-empty.test.js']);
    expect(out, '未识别为单文件').toContain('单文件');
    expect(out, '未报出 FavoritesView.vue').toContain('views/FavoritesView.vue');
  });

  it('全仓遍历护栏：能报出「全仓」而非误报某个单文件', () => {
    const out = run(['plugins/official/web-dashboard/ui/src/aria-state.test.js']);
    expect(out, '未识别为全仓遍历').toContain('全仓');
  });

  it('--all 能列出全部扫源码的护栏（数量下界）', () => {
    const out = run(['--all']);
    const n = out.trim().split('\n').length;
    expect(n, '列出的护栏数异常少 ⇒ 脚本可能坏了').toBeGreaterThanOrEqual(40);
    expect(out, '缺 design-tokens').toContain('design-tokens.test.js');
  });

  it('反向断言：脚本自身可被 --help 调用（不是空文件）', () => {
    const out = run(['--help']);
    expect(out.length, '--help 输出异常短').toBeGreaterThan(100);
    expect(out, '缺用法说明').toContain('guard');
  });
});