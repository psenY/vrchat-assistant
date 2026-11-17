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
    expect(out, '缺步骤 1').toContain('[1/4]');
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

  it('步骤 4：改法改变「存在性」时要识别出来（第 236 轮的隐蔽坑）', () => {
    // empty-state-guidance 用 /class="empty"[^>]*>…<\/div>/ 精确匹配。
    // 把 class 改名后该正则匹配数下降 ⇒ 变异测的是「元素是否存在」。
    const out = run([
      'plugins/official/web-dashboard/ui/src/empty-state-guidance.test.js',
      '--target', 'views/LogsView.vue',
      '--anchor', 'class="empty"',
      '--replace', 'class="empty-box"',
    ]);
    expect(out, '未识别「改完匹配数下降」').toContain('匹配数下降');
    expect(out, '未指出这是存在性变异').toContain('元素是否存在');
  });

  it('步骤 4：改内容时要说「测的是内容」而非「存在性」', () => {
    // 第 237 轮：errs.worlds → false && worlds 会让 v-else-if 正则匹配数下降（3→2），
    // 但那是因为结构被破坏，测的正是内容 —— 不能笼统报「存在性」。
    const out = run([
      GUARD, '--target', 'views/FavoritesView.vue',
      '--anchor', 'errs.worlds', '--replace', 'false && worlds',
    ]);
    expect(out, '未区分内容变异').toContain('测的是内容');
    expect(out, '误报为存在性变异').not.toContain('元素是否存在');
  });

  it('反向断言：四步标题必须都在（防被改成空壳）', () => {
    const out = run([GUARD, '--target', 'views/FavoritesView.vue', '--anchor', 'x']);
    for (const step of ['[1/4]', '[2/4]', '[3/4]', '[4/4]']) {
      expect(out, '缺 ' + step).toContain(step);
    }
    expect(out.length, '输出异常短').toBeGreaterThan(150);
  });
});