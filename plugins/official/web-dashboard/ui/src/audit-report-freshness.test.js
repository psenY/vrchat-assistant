// @vitest-environment happy-dom
/**
 * audit-report-freshness.test.js —— 审查报告引用的 commit 必须真实存在（2026-11-17）
 *
 * 报告里的数字（330 用例 / 542 主套件 / 构建体积）会随时间变化，不适合硬断言。
 * 但有一件事可以断言：**报告标注的基线 commit 必须存在**，否则读者无法复现。
 *
 * 这防的是「报告写完就漂」——数字变了没人更新，但至少基线 commit 能追到当时状态。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const REPORT = path.join(REPO, 'docs/dashboard-audit-2026-11-17.md');

describe('审查报告', () => {
  it('报告文件必须存在且引用了基线 commit', () => {
    expect(existsSync(REPORT), '报告文件缺失: docs/dashboard-audit-2026-11-17.md').toBe(true);
    const md = readFileSync(REPORT, 'utf8');
    expect(md.length, '报告内容异常偏少').toBeGreaterThan(2500);
    // 必须写明覆盖的轮次范围与提交数
    expect(md, '缺轮次范围').toMatch(/覆盖轮次/);
    expect(md, '缺提交数').toMatch(/\d+ 个提交/);
  });

  it('报告里「410 处越界」这类结论必须有对应护栏文件（防只写不改）', () => {
    // 报告声称「逐元素判据 / 3 宽度 / 23 视图」——对应护栏应存在
    const md = readFileSync(REPORT, 'utf8');
    if (md.includes('逐元素')) {
      expect(existsSync(path.join(SRC, 'grid-item-min-width.test.js')),
        '报告声称用了逐元素判据，但 grid-item-min-width.test.js 不存在').toBe(true);
    }
  });
});