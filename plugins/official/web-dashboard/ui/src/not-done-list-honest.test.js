// @vitest-environment node
//
// not-done-list-honest.test.js —— 「没做的」清单里划掉的项必须有对应的护栏（2026-11-17 第 269 轮）
//
// 背景：报告第七节「没做的（明确列出）」里，每项被划掉（~~...~~）表示已做。
// 若做了却无护栏，下一轮无法验证是否被回退 ⇒ 「已做」会再次漂移成「没做」。
//
// 本轮实测发现的漂移：
//   「空集通过的自动检查（三种判据写法误报率 70%+，按自己的规矩不进 CI）」
//   —— 第 268 轮已做出来了（zero-match-needs-floor.test.js，describe 级、误报 0/11），
//      但清单还写着「不进 CI」⇒ 报告与代码不一致。
//
// 判据：清单里每条 ~~已划掉~~ 的项，必须能对应到 SRC 里至少一个 .test.js 文件名关键词。

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const DOC = path.join(REPO, 'docs/dashboard-audit-2026-11-17.md');

const doc = readFileSync(DOC, 'utf8');
const tests = readdirSync(SRC).filter((f) => f.endsWith('.test.js'));

// 「没做的」一节
const section = doc.slice(doc.indexOf('## 七、没做的'), doc.indexOf('## 七点四'));
const struck = [...section.matchAll(/~~([^~]{6,120})~~/g)].map((m) => m[1].trim());

/** 从中文描述里提取可用于匹配护栏文件名的英文关键词 */
function keywords(desc) {
  const en = desc.match(/[a-z][a-z0-9-]{3,}/gi) || [];
  return en.map((x) => x.toLowerCase()).filter((x) => !['true', 'false', 'null'].includes(x));
}

describe('「没做的」清单诚实性', () => {
  it('清单必须存在且已划掉至少 3 项（否则本节形同虚设）', () => {
    expect(section.length, '找不到「没做的」一节').toBeGreaterThan(200);
    expect(struck.length, '已划掉的项异常少 ⇒ 判据可能失效').toBeGreaterThanOrEqual(3);
  });

  it('每个已划掉的项都能对应到护栏文件（或明确标注为「无需护栏」）', () => {
    const unmatched = [];
    for (const s of struck) {
      // 允许显式豁免：描述里写「无需护栏」
      if (s.includes('无需护栏')) continue;
      const kws = keywords(s);
      // ① 英文关键词匹配护栏文件名/正文
      let hit = kws.some((kw) =>
        tests.some((t) => t.toLowerCase().includes(kw)) ||
        tests.some((t) => readFileSync(path.join(SRC, t), 'utf8').toLowerCase().includes(kw)),
      );
      // ② 纯中文描述：看该条被划掉的**整行**里是否列出了护栏文件名
      if (!hit) {
        // 取该条在 section 里的完整行（含划线后的说明）
        const lines = section.split(String.fromCharCode(10));
        const idx = lines.findIndex((l) => l.includes(s.slice(0, 20)));
        // 条目可能跨多行（说明与护栏名在后续行），取该行 + 后 4 行
        const line = idx >= 0 ? lines.slice(idx, idx + 5).join(String.fromCharCode(10)) : '';
        hit = tests.some((t) => line.includes(t.replace('.test.js', '')));
      }
      if (!hit) unmatched.push(s.slice(0, 70));
    }
    expect(unmatched, '这些标了「已做」但找不到对应护栏（可能只是文字上划掉了）:' + String.fromCharCode(10) + unmatched.join(String.fromCharCode(10))).toEqual([]);
  });

  it('反向断言：报告与护栏目录都在（防路径写错导致空转）', () => {
    expect(doc.length, '报告异常短').toBeGreaterThan(15000);
    expect(tests.length, '测试文件异常少').toBeGreaterThan(100);
  });
});
