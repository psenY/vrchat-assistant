// @vitest-environment node
//
// status-colors-tokenized.test.js —— 好友状态色必须走令牌且两套主题各一组（2026-11-17 第 252 轮）
//
// 背景（第 250-251 轮）：
//
//   原实现：composables/useFriendGroups.js 硬编码 6 个色值
//     active #52c41a / join me #4287f5 / ask me #fa8c16 / busy #f5222d / offline #596778
//     以及 UserDialog.vue 的内联兜底 '#596778'
//   ⇒ 白底对比度：active 2.4:1 / ask me 2.5:1（8px 图形门槛 3:1 都不够）
//   ⇒ offline #596778 是蓝调灰，与项目 --text-dim 不一致
//
// 修法：5 个 `--status-*` 变量，两套主题各一组。

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');
const js = readFileSync(path.join(SRC, 'composables/useFriendGroups.js'), 'utf8');

const VARS = ['active', 'joinme', 'askme', 'busy', 'offline'];

function varsIn(blockStart, blockEnd) {
  const i = css.indexOf(blockStart);
  expect(i, '找不到 ' + blockStart).toBeGreaterThan(-1);
  const j = blockEnd ? css.indexOf(blockEnd, i + 1) : -1;
  const seg = j > i ? css.slice(i, j) : css.slice(i);
  const out = {};
  for (const m of seg.matchAll(/--status-(\w+):\s*(#[0-9a-fA-F]{6})/g)) out[m[1]] = m[2];
  return out;
}

describe('好友状态色令牌化', () => {
  it('useFriendGroups.js 只返回 var(...)，不得有色值字面量', () => {
    // 只查代码行（注释里会引用旧值作为说明）
    const code = js.split(String.fromCharCode(10)).filter((l) => !l.trim().startsWith('//')).join(String.fromCharCode(10));
    expect(code, 'useFriendGroups.js 仍有色值字面量').not.toMatch(/#[0-9a-fA-F]{6}/);
    for (const v of VARS) {
      expect(js, '缺 --status-' + v + ' 引用').toContain('var(--status-' + v + ')');
    }
  });

  it('CSS 两套主题都要定义全部 5 个变量', () => {
    // 深色在末尾的 :root 块；浅色在 html:not(.app-dark) 块
    const all = [...css.matchAll(/--status-(\w+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => m[1]);
    for (const v of VARS) {
      const n = all.filter((x) => x === v).length;
      expect(n, '--status-' + v + ' 应出现 2 次（深浅各一），实际 ' + n).toBe(2);
    }
  });

  it('反向断言：两套主题的值必须不同（否则等于没做主题适配）', () => {
    // 找所有 :root 块与 html:not(.app-dark) 块里的 status 变量
    const darkBlocks = [...css.matchAll(/^:root\s*\{([\s\S]*?)\n\}/gm)].map((m) => m[1]).join(' ');
    const lightBlocks = [...css.matchAll(/html:not\(\.app-dark\)\s*\{([\s\S]*?)\n\}/gm)].map((m) => m[1]).join(' ');

    const d = {};
    for (const m of darkBlocks.matchAll(/--status-(\w+):\s*(#[0-9a-fA-F]{6})/g)) d[m[1]] = m[2].toLowerCase();
    const l = {};
    for (const m of lightBlocks.matchAll(/--status-(\w+):\s*(#[0-9a-fA-F]{6})/g)) l[m[1]] = m[2].toLowerCase();

    const same = VARS.filter((v) => d[v] && l[v] && d[v] === l[v]);
    expect(same, '这些状态色深浅主题相同（白底很可能不达标）: ' + same.join(', ')).toEqual([]);
  });
});