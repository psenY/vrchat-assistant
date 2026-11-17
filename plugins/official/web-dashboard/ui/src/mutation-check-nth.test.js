// @vitest-environment node
//
// mutation-check-nth.test.js —— --nth 必须真的替换指定位置（2026-11-17 第 245 轮）
//
// 真实缺陷（第 244 轮）：加 --nth 分支后忘了删旧的那行
//   mutated = orig.replace(args.anchor, args.replace, 1)
// ⇒ 新分支算出的 mutated 被覆盖 ⇒ --nth 无效但日志仍打印「指定替换第 N 处」。
//
// 验证方式：构造「替换第一处 vs 最后一处结果不同」的用例，
// 要求只有 --nth=-1 时测试才转红。

import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { writeFileSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const SCRIPT = path.join(REPO, 'scripts/mutation-check.py');
const NL = String.fromCharCode(10);

function run(args, opts) {
  try {
    return execFileSync('python3', [SCRIPT, ...args], { encoding: 'utf8', ...opts });
  } catch (e) {
    return String((e.stdout || '') + (e.stderr || ''));
  }
}

describe('mutation-check --nth', () => {
  it('--nth=1 与 --nth=-1 必须替换不同位置', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'mc-nth-'));
    try {
      writeFileSync(path.join(dir, 'target.txt'), 'KEY=1' + NL + 'KEY=1' + NL, 'utf8');
      // 测试脚本：最后一行是 KEY=9 时退出码 1
      writeFileSync(
        path.join(dir, 'check.sh'),
        '#!/bin/bash' + NL + 'last=$(tail -1 ' + path.join(dir, 'target.txt') + ')' + NL +
          '[ "$last" = "KEY=9" ] && exit 1' + NL + 'exit 0' + NL,
        'utf8',
      );
      execFileSync('chmod', ['+x', path.join(dir, 'check.sh')]);

      const base = ['--file', 'target.txt', '--anchor', 'KEY=1', '--replace', 'KEY=9',
                    '--test-cmd', path.join(dir, 'check.sh'), '--cwd', dir];

      const out1 = run([...base, '--nth=1']);
      expect(out1, '--nth=1 应替换第一行（测试不转红）').toContain('[FAIL]');

      writeFileSync(path.join(dir, 'target.txt'), 'KEY=1' + NL + 'KEY=1' + NL, 'utf8');
      const out2 = run([...base, '--nth=-1']);
      expect(out2, '--nth=-1 应替换最后一行（测试转红）').toContain('[PASS]');
      expect(out2, '应打印指定位置').toContain('指定替换第 -1 处');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('不给 --nth 时锚点必须唯一（否则 ABORT）', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'mc-nth2-'));
    try {
      writeFileSync(path.join(dir, 'target.txt'), 'KEY=1' + NL + 'KEY=1' + NL, 'utf8');
      const out = run(['--file', 'target.txt', '--anchor', 'KEY=1', '--replace', 'KEY=9',
                       '--test-cmd', 'true', '--cwd', dir]);
      expect(out, '锚点不唯一时应 ABORT').toContain('[ABORT]');
      expect(out, '应提示 --nth').toContain('--nth');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('反向断言：脚本本体仍在（防被清空 / 防旧 bug 复发）', () => {
    const s = readFileSync(SCRIPT, 'utf8');
    expect(s.length, 'mutation-check.py 异常短').toBeGreaterThan(1500);
    expect(s, '缺 --nth 参数定义').toContain("'--nth'");
    expect(s, '缺 rfind（最后处）逻辑').toContain('rfind');
    const overwrites = (s.match(/^    mutated = orig\.replace\(args\.anchor, args\.replace, 1\)$/gm) || []).length;
    expect(overwrites, '又出现了无条件的 mutated 覆盖赋值（第 244 轮的 bug）').toBe(0);
  });
});