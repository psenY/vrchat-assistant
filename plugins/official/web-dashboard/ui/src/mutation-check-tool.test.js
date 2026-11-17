// @vitest-environment happy-dom
/**
 * mutation-check-tool.test.js —— 变异自证工具的元测试（2026-11-17）
 *
 * 为什么要有它：本会话前 78 轮里出现了 **10 次**「变异/断言锚到了错的地方」——
 * 同一字符串在注释里、或在多个组件里都出现，于是变异改的其实是别处，
 * 测试仍绿，人却以为「已验证」。
 *
 * `scripts/mutation-check.py` 强制三件事：
 *   1. 锚点必须唯一（count == 1），否则拒绝执行（exit 2）
 *   2. 写入后必须读回一致（防磁盘/编码问题）
 *   3. 测试结果必须与 --expect 一致，否则报 FAIL（exit 1）且还原原文件
 *
 * ⚠️ 本测试**只在临时文件上验证**，绝不改产品文件。
 * 初版让工具去改 `views/FeedView.vue`，结果与并行的 `ellipsis-needs-title.test.js`
 * 撞成竞态（UTC 那次偶然红、Asia/Shanghai 偶然绿）—— 元测试自己变成了 flaky 源。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, writeFileSync, mkdtempSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const TOOL = path.join(REPO, 'scripts/mutation-check.py');

/** 跑工具，返回 { code, out } */
function run(args) {
  try {
    const out = execFileSync('python3', [TOOL, ...args], { cwd: REPO, encoding: 'utf8', stdio: 'pipe' });
    return { code: 0, out };
  } catch (e) {
    return { code: e.status ?? -1, out: String((e.stdout || '') + (e.stderr || '')) };
  }
}

/** 建一个临时目录 + 样本文件，返回 { dir, file } */
function scratch(content) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'mutcheck-'));
  writeFileSync(path.join(dir, 'sample.txt'), content, 'utf8');
  return { dir, file: 'sample.txt' };
}

describe('变异自证工具', () => {
  it('工具文件存在且含三道防线', () => {
    expect(existsSync(TOOL), 'scripts/mutation-check.py 缺失').toBe(true);
    const s = readFileSync(TOOL, 'utf8');
    expect(s.length, '脚本内容异常偏少').toBeGreaterThan(1000);
    expect(s, '缺唯一性检查').toMatch(/cnt != 1/);
    expect(s, '缺写回校验').toMatch(/after != mutated/);
    expect(s, '缺 finally 还原').toMatch(/finally:/);
  });

  it('非唯一锚点必须被拒绝（exit 2），并报出所有命中行号', () => {
    const { dir, file } = scratch('alpha UNIQUE\nbeta UNIQUE\ngamma\n');
    const r = run(['--file', file, '--anchor', 'UNIQUE', '--replace', 'X',
      '--test-cmd', 'true', '--cwd', dir]);
    expect(r.code, '非唯一锚点未被拒绝:\n' + r.out.slice(0, 300)).toBe(2);
    expect(r.out, '未报告命中行号').toMatch(/命中 L\d+/);
  });

  it('唯一锚点 + 变异有效（判据转失败）时必须 exit 0，且还原原文件', () => {
    const before = 'keep ME_MARK keep\n';
    const { dir, file } = scratch(before);
    // 「护栏」的形态：断言 ME_MARK 存在。变异把它换成 mutated ⇒ 护栏应转红。
    const r = run(['--file', file, '--anchor', 'ME_MARK', '--replace', 'mutated',
      '--test-cmd', 'grep -q ME_MARK ' + file, '--cwd', dir]);
    expect(r.code, '变异有效却未 exit 0:\n' + r.out.slice(0, 300)).toBe(0);
    expect(r.out, '未报告还原').toMatch(/RESTORE/);
    expect(readFileSync(path.join(dir, file), 'utf8'), '工具未还原原文件').toBe(before);
  });

  it('变异无效（判据仍通过）时必须 exit 1（防止假自证被当成成功）', () => {
    const { dir, file } = scratch('keep NOPE keep\n');
    // 变异改了 NOPE，但「护栏」断言的是 keep ⇒ 仍通过 ⇒ 应报 FAIL
    const r = run(['--file', file, '--anchor', 'NOPE', '--replace', 'NOPE2',
      '--test-cmd', 'grep -q keep ' + file, '--cwd', dir]);
    expect(r.code, '变异无效却报成功:\n' + r.out.slice(0, 300)).toBe(1);
    expect(r.out, '未说明原因').toMatch(/护栏可能没覆盖/);
  });
});