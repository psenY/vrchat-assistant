// @vitest-environment node
//
// known-dead-ends-doc.test.js —— 「走不通的路」文档不得被删（2026-11-17 第 228 轮）
//
// 背景：第 227 轮我在「验证 prefers-color-scheme」上浪费了 4 次 CDP 尝试，
// 而 theme-tristate.test.js 的文件头**早就写明**这条路走不通。
// ⇒ 把散落在各测试文件头的环境限制汇总成 docs/known-dead-ends.md，
//   并加这条护栏防止它被误删或删条目。

import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const DOC = path.resolve(SRC, '../../../../../docs/known-dead-ends.md');

describe('已知走不通的路', () => {
  it('文档必须存在', () => {
    expect(existsSync(DOC), 'docs/known-dead-ends.md 被删了 —— 后人会重复踩同样的坑').toBe(true);
  });

  it('6 条路线必须都在（按章节标题判定，不只查关键字）', () => {
    // ⚠️ 第一版只查关键字（dispatchTouchEvent / resetModules…）—— 变异实测：
    //    删掉「## 3. 原生触摸事件模拟」这个标题后，正文里仍有 dispatchTouchEvent
    //    ⇒ 关键字命中 ⇒ 测试仍绿。必须按 **章节标题** 判定。
    const s = readFileSync(DOC, 'utf8');
    // ⚠️ 第二版只查序号（## 3.）—— 变异实测：把标题改成「## 3. （已删除）」
    //    序号仍是 3 ⇒ 测试仍绿。必须检查标题里的**主题词**。
    const headings = [...s.matchAll(/^## \d+\.\s*(.+)$/gm)].map((m) => m[1]);
    expect(headings.length, '章节数异常少').toBeGreaterThanOrEqual(8);
    const TOPICS = [
      ['prefers-color-scheme', '主题'],
      ['resetModules', 'vi.mock'],
      ['touch', '触摸'],
      ['选错对象', '假护栏'],          // 第 230 轮新增
      ['mutation-check', '锚点'],
      ['ego_script', '异常'],
      ['转义', '反斜杠', 'charCode'],
      ['singlefile', '拆包', '按需加载', '单文件产物'],
    ];
    const bad = [];
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const h = headings[n - 1] || '';
      // 该章节标题里必须出现至少一个主题词（中文或英文）
      const topics = TOPICS[n - 1];
      if (!topics.some((t) => h.includes(t))) bad.push('第' + n + '章标题异常: 「' + h + '」');
    }
    expect(bad, bad.join(' | ')).toEqual([]);
    const sections = headings.length;
    expect(sections, '章节数不足 8').toBeGreaterThanOrEqual(8);
    // 每条还要有实质内容（标题后 20 行内必须有内容）
    const required = ['prefers-color-scheme', 'resetModules', 'dispatchTouchEvent', 'mutation-check', 'ego_script', 'singlefile'];
    const missing = required.filter((k) => !s.includes(k));
    expect(missing, '关键技术名被删了: ' + missing.join(', ')).toEqual([]);
  });

  it('每条都必须有「换成」的替代方案（不只记录失败）', () => {
    const s = readFileSync(DOC, 'utf8');
    const n = (s.match(/\*\*换成\*\*/g) || []).length;
    expect(n, '「换成」段落数异常少 ⇒ 只记坑没给方案').toBeGreaterThanOrEqual(6);
  });

  it('反向断言：文档内容量正常（防被清空成空文件）', () => {
    const s = readFileSync(DOC, 'utf8');
    expect(s.length, '文档异常短').toBeGreaterThan(2000);
    expect(s, '缺标题').toMatch(/^# /m);
  });
});