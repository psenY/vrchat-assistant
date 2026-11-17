// @vitest-environment node
//
// guard-diagnose-script.test.js —— 「变异不红」的三步排查必须可用（2026-11-17 第 235 轮）
//
// 背景（第 234 轮）：本轮三次「变异不红」，全部不是假护栏，而是我改错了地方。
// 排查路径固定为三步：
//   1. 护栏读哪些文件（scope）
//   2. 我打算改的文件在不在范围内
//   3. 我要改的字符串有没有被断言到
//
// ⇒ scripts/guard-diagnose.py。这条护栏保证它能正确回答这三问。

import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const SCRIPT = path.join(REPO, 'scripts/guard-diagnose.py');
const GUARD = 'plugins/official/web-dashboard/ui/src/error-state-before-empty.test.js';

function run(args) {
  return execFileSync('python3', [SCRIPT, ...args], { cwd: REPO, encoding: 'utf8' });
}

describe('guard-diagnose.py 三步排查', () => {
  it('脚本存在', () => {
    expect(existsSync(SCRIPT), 'scripts/guard-diagnose.py 被删了').toBe(true);
  });

  it('步骤 1：报出扫描范围', () => {
    const out = run([GUARD]);
    expect(out, '缺步骤 1').toContain('[1/3]');
    expect(out, '未报出 FavoritesView').toContain('views/FavoritesView.vue');
  });

  it('步骤 2：改错文件时必须报警（第 230 轮的真实场景）', () => {
    const out = run([GUARD, '--target', 'views/LogsView.vue']);
    expect(out, '未识别「改错文件」').toContain('不在被扫范围内');
  });

  it('步骤 2：改对文件时不得误报', () => {
    const out = run([GUARD, '--target', 'views/FavoritesView.vue']);
    expect(out, '误报「不在被扫范围内」').toContain('在被扫范围内');
    expect(out, '不该出现错误标记').not.toContain('不在被扫范围内');
  });

  it('步骤 3：被断言的锚点要认出来（含模板字符串形式）', () => {
    const out = run([GUARD, '--target', 'views/FavoritesView.vue', '--anchor', 'errs.worlds']);
    expect(out, '未认出被断言的锚点（模板字符串拼接形式）').toContain('锚点被断言到');
  });

  it('步骤 3：未被断言的锚点要报警', () => {
    const out = run([GUARD, '--target', 'views/FavoritesView.vue', '--anchor', 'zzzNotAsserted']);
    expect(out, '未识别「锚点没被断言」').toContain('未出现在任何断言表达式里');
  });

  it('反向断言：三步标题必须都在（防被改成空壳）', () => {
    const out = run([GUARD, '--target', 'views/FavoritesView.vue', '--anchor', 'x']);
    for (const step of ['[1/3]', '[2/3]', '[3/3]']) {
      expect(out, '缺 ' + step).toContain(step);
    }
    expect(out.length, '输出异常短').toBeGreaterThan(150);
  });
});