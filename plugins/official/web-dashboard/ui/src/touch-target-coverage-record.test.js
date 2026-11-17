// @vitest-environment node
//
// touch-target-coverage-record.test.js —— 触控目标全量验证的数字必须留在报告里（2026-11-17 第 256 轮）
//
// 背景：253→255 三轮逐步扩大扫描范围（5 → 6 → 23 个视图），每轮都有新发现。
// 第 256 轮补完全 360px 档，全量数字必须写进报告，否则下次又得重扫。
//
// 这条护栏保证：报告的「双端」一节里必须有覆盖证据，且数字与代码里的 min-height 修复对应。

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const DOC = path.join(REPO, 'docs/dashboard-audit-2026-11-17.md');

describe('触控目标覆盖记录', () => {
  it('报告必须记录 23 个视图与 5 个断点的覆盖', () => {
    const doc = readFileSync(DOC, 'utf8');
    expect(doc, '缺「23 个视图」的覆盖声明').toContain('23 个视图');
    expect(doc, '缺断点列表').toMatch(/360[\/／].*480.*600.*768.*899|360\/480\/600\/768\/899/);
  });

  it('报告必须记录 4 处具体修复（worlds / notifications / avatars / xworlds）', () => {
    const doc = readFileSync(DOC, 'utf8');
    for (const k of ['.fws-name', '.nt-name', '.av-author', '.xc-remove']) {
      expect(doc, '报告缺 ' + k + ' 的修复记录').toContain(k);
    }
  });

  it('反向断言：报告与修复都在（防文档被清空或修复被回退）', () => {
    const doc = readFileSync(DOC, 'utf8');
    expect(doc.length, '报告异常短').toBeGreaterThan(15000);
    const wv = readFileSync(path.join(SRC, 'views/WorldsView.vue'), 'utf8');
    const nv = readFileSync(path.join(SRC, 'views/NotificationsView.vue'), 'utf8');
    expect(wv, 'WorldsView 的 .fws-name min-height 被回退').toMatch(/\.fws-name[^}]*min-height:\s*2[4-9]px/);
    expect(nv, 'NotificationsView 的 .nt-name min-height 被回退').toMatch(/\.nt-name[^}]*min-height:\s*2[4-9]px/);
  });
});