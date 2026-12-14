// @vitest-environment node
//
// report-header-numbers-fresh.test.js —— 报告头部的统计数字不得过期（2026-11-17 第 186 轮）
//
// 起因：`docs/dashboard-audit-2026-11-17.md` 头部写着「覆盖轮次 32→90，58 个提交，40+ 个文件」，
// 而实际已到 185 轮 / 141 提交 / 140 文件 —— 数字过期了 95 轮。
//
// 这类过期不影响功能，但会误导读者（以为报告只覆盖到第 90 轮）。
//
// 判据：
//   1. 头部必须声明「滚动更新」及其规则（以 git 为准）
//   2. 头部不得出现明显过期的轮次数字（用一个宽松但有效的下界）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const doc = readFileSync(path.join(REPO, 'docs/dashboard-audit-2026-11-17.md'), 'utf8');

// 基准提交按标题定位（历史重写后短 SHA 会变，标题不变）
const BASE_SHA = execFileSync(
  'git',
  ['log', '--format=%H', '--grep=移动端输入框高度统一到 36px', '-1'],
  { cwd: REPO, encoding: 'utf8' },
).trim();

describe('报告头部数字', () => {
  it('必须声明滚动更新规则（以 git 为准）', () => {
    expect(doc.length, '报告异常偏短 ⇒ 判据失效').toBeGreaterThan(10000);
    const head = doc.slice(0, 1200);
    expect(head, '头部没说明「以 git 为准」⇒ 读者无法判断数字是否可信').toMatch(/以 git 为准/);
  });

  it('头部声明的轮次下界不得严重过期', () => {
    const head = doc.slice(0, 1200);
    const m = head.match(/覆盖轮次\s*\d+\s*→\s*(\d+)/);
    expect(m, '头部没有「覆盖轮次 A→B」的声明').toBeTruthy();
    const claimed = Number(m[1]);
    // 用实际提交数作为轮次的下界代理（每轮至少 1 个提交，通常接近 1:1）
    const commits = Number(
      // 2026-12-14：历史重写后旧短 SHA 45c4d1f 不再是 HEAD 的祖先（同一提交的树未变，
      // 新 SHA 为 988420b）。改用「按提交标题定位基准」而不是硬编码短 SHA，
      // 否则任何一次历史重写都会让本判据变成统计全量历史。
      execFileSync('git', ['rev-list', '--count', `${BASE_SHA}..HEAD`], { cwd: REPO, encoding: 'utf8' }).trim(),
    );
    expect(commits, 'git 统计异常').toBeGreaterThan(0);
    // 声明的轮次不应低于实际提交数的 70%。
    // ⚠️ 第一版用了 50%，实测「声明 90 / 实际 141」仍通过（90 >= 70）⇒ 判别力不足。
    // 70% 下界：90 < 99 会被抓到；而正常同步（声明 185 / 实际 141）轻松通过。
    expect(claimed, '头部声明的轮次 ' + claimed + ' 远低于实际提交数 ' + commits + ' ⇒ 数字过期').toBeGreaterThanOrEqual(Math.ceil(commits * 0.7));
  });
});