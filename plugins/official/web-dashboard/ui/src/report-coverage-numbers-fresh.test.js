// @vitest-environment node
//
// report-coverage-numbers-fresh.test.js —— 报告里的护栏覆盖率必须与实测一致（2026-11-17 第 246 轮）
//
// 背景：报告新增「七点五、护栏抽查覆盖率」一节，写了三个数字（全仓遍历 127 / 动态 35 /
// 单文件 39）。这些数字会随护栏增减而变，写死在文档里必然过期。
//
// 这条护栏要求：报告里声明的数字必须与 guard-targets.py --all 的实测值一致。

import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const DOC = path.join(REPO, 'docs/dashboard-audit-2026-11-17.md');
const SCRIPT = path.join(REPO, 'scripts/guard-targets.py');

function actualCounts() {
  const out = execFileSync('python3', [SCRIPT, '--all'], { cwd: REPO, encoding: 'utf8' });
  const lines = out.trim().split(String.fromCharCode(10));
  return {
    total: lines.length,
    whole: lines.filter((l) => l.includes('全仓遍历')).length,
    dynamic: lines.filter((l) => l.includes('动态')).length,
    single: lines.filter((l) => !l.includes('全仓遍历') && !l.includes('动态')).length,
  };
}

describe('报告覆盖率数字', () => {
  it('三个分类数字必须与实测一致', () => {
    const doc = readFileSync(DOC, 'utf8');
    const a = actualCounts();

    expect(a.total, '护栏总数异常少').toBeGreaterThanOrEqual(100);

    // 报告里的写法：`全仓遍历（walk(SRC)）  127 条` 这类
    const mWhole = doc.match(/全仓遍历（walk\(SRC\)）\s+(\d+)\s+条/);
    const mDyn = doc.match(/动态（遍历时逐个读）\s+(\d+)\s+条/);
    const mSingle = doc.match(/单文件（readFileSync 直读）\s+(\d+)\s+条/);

    expect(mWhole, '报告里找不到「全仓遍历 N 条」').toBeTruthy();
    expect(mDyn, '报告里找不到「动态 N 条」').toBeTruthy();
    expect(mSingle, '报告里找不到「单文件 N 条」').toBeTruthy();

    expect(Number(mWhole[1]), '全仓遍历数字过期（实测 ' + a.whole + '）').toBe(a.whole);
    expect(Number(mDyn[1]), '动态数字过期（实测 ' + a.dynamic + '）').toBe(a.dynamic);
    expect(Number(mSingle[1]), '单文件数字过期（实测 ' + a.single + '）').toBe(a.single);
  });

  it('抽查条数声明必须与各轮次求和一致', () => {
    const doc = readFileSync(DOC, 'utf8');
    // 报告里有「第 NNN 轮  X 条」的多行表格
    const rows = [...doc.matchAll(/第 (\d+) 轮\s+(\d+) 条/g)];
    expect(rows.length, '抽查记录行异常少').toBeGreaterThanOrEqual(5);
    const sum = rows.reduce((acc, m) => acc + Number(m[2]), 0);
    const declared = doc.match(/已抽查咬合力：约\s*(\d+)\s*条/);
    expect(declared, '找不到「已抽查咬合力：约 N 条」').toBeTruthy();
    expect(Number(declared[1]), '抽查合计 ' + sum + ' 与声明 ' + declared[1] + ' 不符').toBe(sum);
  });

  it('反向断言：报告与脚本都在（防路径写错导致全绿）', () => {
    const doc = readFileSync(DOC, 'utf8');
    // 实测 18265 字符（2026-11-17 第 246 轮）
    expect(doc.length, '报告异常短').toBeGreaterThan(15000);
    expect(doc, '缺七点五节').toContain('护栏抽查覆盖率');
    expect(() => execFileSync('python3', [SCRIPT, '--help'], { cwd: REPO }), '脚本不可用').not.toThrow();
  });
});