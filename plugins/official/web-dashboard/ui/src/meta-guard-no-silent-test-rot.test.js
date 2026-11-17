// @vitest-environment node
//
// meta-guard-no-silent-test-rot.test.js —— 测试文件本身不得静默坏掉（2026-11-17 第 129 轮）
//
// 起因：连续两轮我都在「测试绿了但测试本身坏了」上栽跟头。
//
//   第 127 轮：error-message-consistency 的判据 0 命中 + 下限写 >=0 ⇒ 从第 47 轮起空转。
//   第 128 轮：我自己用替换脚本改测试，把 `' + chr(10) + '` 字面写进了 JS 文件
//             ⇒ 整条断言被 // 注释掉 ⇒ 测试仍绿。
//
// 两次都是靠偶然（变异测试报「pass，期望 fail」）才发现的。
//
// 三种静默腐坏：
//   ① Python 替换脚本残留：文件里出现 chr(10) / chr(39) / chr(92) 字面量
//   ② 断言被注释掉：注释行里出现 expect(
//   ③ 无约束力下限：toBeGreaterThanOrEqual(0)
//
// ② 用**白名单**而非启发式：「注释里合理提到 expect」是常见写法（讲历史教训），
// 靠中文/分号判断都试过、都会误报（第 129 轮实测两版都被自己的变异测试打回）。
// 改成：全部登记 + 写明理由；新增未登记 ⇒ 报警。人工确认一次，之后任何新增都被拦住。

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

const testFiles = readdirSync(SRC).filter((f) => f.endsWith('.test.js') && f !== 'meta-guard-no-silent-test-rot.test.js');

// 已核实为「说明文字」的注释（2026-11-17 第 129 轮逐个看过原文）
const COMMENTED_EXPECT_OK = [
  ['error-message-consistency.test.js', '讲第 127 轮的历史教训：原下限写 >=0 导致空转'],
  ['guard-authoring-rules.test.js', '讲「toContain 配 toMatch」的正确用法举例'],
  ['views-mount.test.js', '讲「typeof 断言恒真」的历史修正（3 处，同一段说明）'],
];

describe('测试文件不得静默腐坏', () => {
  it('不得残留 Python 脚本的字面量（chr(10) / chr(39)）', () => {
    const bad = [];
    let scanned = 0;
    for (const f of testFiles) {
      scanned += 1;
      const src = readFileSync(path.join(SRC, f), 'utf8');
      const hits = [...src.matchAll(/chr\((?:10|39|92)\)/g)];
      if (hits.length) bad.push(f + '  ' + hits.length + ' 处');
    }
    expect(scanned, '扫到的测试文件异常偏少 ⇒ 判据失效').toBeGreaterThanOrEqual(80);
    expect(bad, '这些文件残留了 Python 替换脚本的字面量（会让断言被注释掉）: ' + bad.join(' / ')).toEqual([]);
  });

  it('注释里的 expect 必须全部登记（防断言被注释掉）', () => {
    const hits = [];
    for (const f of testFiles) {
      const src = readFileSync(path.join(SRC, f), 'utf8');
      src.split('\n').forEach((line, i) => {
        const st = line.trim();
        if (!st.startsWith('//')) return;
        if (!st.includes('expect(')) return;
        hits.push({ file: f, line: i + 1 });
      });
    }
    // 判别力下限：实测有 5 处说明文字提到 expect
    expect(hits.length, '一处都没扫到 ⇒ 判据失效').toBeGreaterThanOrEqual(3);
    const allowed = new Set(COMMENTED_EXPECT_OK.map(([f]) => f));
    const unregistered = hits.filter((h) => !allowed.has(h.file));
    expect(
      unregistered.map((h) => h.file + ':' + h.line),
      '这些注释里的 expect 未登记。若确是说明文字请加入 COMMENTED_EXPECT_OK；' +
        '若是被误注释掉的断言，请恢复它（否则测试会静默通过）',
    ).toEqual([]);
  });

  it('不得有无约束力的数量下限 toBeGreaterThanOrEqual(0)', () => {
    const bad = [];
    for (const f of testFiles) {
      const src = readFileSync(path.join(SRC, f), 'utf8');
      src.split('\n').forEach((line, i) => {
        const st = line.trim();
        if (st.startsWith('//') || st.startsWith('*')) return;
        if (/toBeGreaterThanOrEqual\(0\)/.test(line)) bad.push(f + ':' + (i + 1));
      });
    }
    expect(bad, '这些下限等于 0，永远通过（第 127 轮就是它让一条护栏空转 80 轮）: ' + bad.join(' / ')).toEqual([]);
  });
});