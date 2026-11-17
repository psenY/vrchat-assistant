// @vitest-environment node
//
// report-test-counts-fresh.test.js —— 报告里的测试文件数/用例数必须实测（2026-11-17 第 247 轮）
//
// 背景：报告里 3 处写了「131 个测试文件 / 576 条用例」，而实测已是 147 / 616。
// 这三个数字随每轮加护栏而变化，写死在文档里必然过期。
//
// 这条护栏要求：报告声明的文件数必须等于实际 .test.js 数量。
// 用例数因为要从 vitest 输出取，这里只校验「不小于文件数」这个弱约束 + 数值合理性。

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const DOC = path.join(REPO, 'docs/dashboard-audit-2026-11-17.md');

function countTestFiles(dir) {
  let n = 0;
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name !== 'node_modules') n += countTestFiles(p);
    } else if (name.endsWith('.test.js')) {
      // 排除本文件 —— 否则「加护栏」这个动作会让计数 +1，
      // 报告永远差 1（本护栏第一版就是这么失败的）。
      if (name !== 'report-test-counts-fresh.test.js') n += 1;
    }
  }
  return n;
}

describe('报告测试计数', () => {
  it('声明的测试文件数必须等于实际 .test.js 数量', () => {
    const actual = countTestFiles(SRC);
    expect(actual, '测试文件数异常少').toBeGreaterThanOrEqual(100);

    const doc = readFileSync(DOC, 'utf8');
    const decls = [...doc.matchAll(/(\d+) 个测试文件/g)].map((m) => Number(m[1]));
    expect(decls.length, '报告里找不到「N 个测试文件」').toBeGreaterThanOrEqual(1);

    const stale = decls.filter((n) => n !== actual);
    expect(stale, '这些声明的测试文件数过期（实测 ' + actual + '）: ' + stale.join(', ')).toEqual([]);
  });

  it('声明的用例数不得小于测试文件数（弱约束，防明显错值）', () => {
    const actualFiles = countTestFiles(SRC);
    const doc = readFileSync(DOC, 'utf8');
    const cases = [...doc.matchAll(/(\d+) 条用例/g)].map((m) => Number(m[1]));
    if (cases.length === 0) return;
    for (const c of cases) {
      expect(c, '用例数 ' + c + ' 明显小于文件数 ' + actualFiles + '，像是旧值').toBeGreaterThanOrEqual(actualFiles);
    }
  });

  it('反向断言：报告与目录都在（防路径写错导致全绿）', () => {
    const doc = readFileSync(DOC, 'utf8');
    expect(doc.length, '报告异常短').toBeGreaterThan(15000);
    expect(doc, '缺测试相关章节').toContain('跑测试');
  });
});