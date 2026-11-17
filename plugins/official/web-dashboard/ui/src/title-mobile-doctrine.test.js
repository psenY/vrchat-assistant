// @vitest-environment node
//
// title-mobile-doctrine.test.js —— 必须保留「title 在移动端不可达」的判定表（2026-11-17 第 192 轮）
//
// 第 190/191 轮各修了一处「关键信息只在 title」的缺陷。
// 为防止后人（或未来的我）再写出同类代码，把判定表写进了
// `docs/perf-measurement-notes.md` 第十节。
//
// 本护栏只断言那份文档还在、且判定表的关键行没被删 —— 不试图扫代码：
// 「title 里的内容是不是关键信息」无法静态判断（第 189 轮试过视觉判据，误报率高）。

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const doc = readFileSync(path.join(REPO, 'docs/perf-measurement-notes.md'), 'utf8');

describe('title 移动端不可达的判定表', () => {
  it('文档必须包含该章节与判定表', () => {
    // 实测 4021 字符（6620 字节，中文多字节）⇒ 下界取 3000
    expect(doc.length, 'perf 笔记异常偏短 ⇒ 判据失效').toBeGreaterThan(3000);
    expect(doc, '章节标题被删了').toMatch(/title.*移动端不可达/);
    expect(doc, '判定表缺「数据数值」这一行（最关键的一类）').toMatch(/数据数值\*\* \| \*\*无\*\* \| \*\*必须加可见元素/);
    expect(doc, '判定表缺「机制说明」这一行').toMatch(/影响操作的机制说明\*\* \| \*\*无\*\* \| \*\*必须加可点开/);
  });

  it('必须记录两处真实缺陷（190/191 轮）', () => {
    expect(doc, '缺第 190 轮的案例（安全模式说明）').toMatch(/安全模式的拦截范围说明/);
    expect(doc, '缺第 191 轮的案例（图表数值）').toMatch(/图表的数值/);
  });

  it('反向断言：必须说明「DOM 里有 ≠ 用户看得到」这个根因', () => {
    expect(doc, '根因说明被删了 ⇒ 后人无法理解为何要查这条').toMatch(/DOM 里有 ≠ 用户看得到/);
  });
});