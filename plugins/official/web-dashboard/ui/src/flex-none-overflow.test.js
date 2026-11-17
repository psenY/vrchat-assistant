// @vitest-environment node
//
// flex-none-overflow.test.js —— flex 容器内的文本标签不得用 flex: none（2026-11-17 第 204 轮）
//
// 真实缺陷（实测复现，360px）：
//
//   .inst { ... flex: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
//
//   看起来该省略号截断（有 overflow:hidden + ellipsis + max-width:100%），
//   但 `flex: none` = `flex: 0 0 auto` ⇒ **不收缩**，长内容直接撑破父容器。
//
//   实测溢出：
//     「好友+ · JP · 40637」   溢出 34px
//     「公开 · JP · 78068」    溢出 37px
//     「群组房间 · JP · 34775」 溢出 5px
//     「→」(arr)               溢出 11px
//   共 10 处越界。
//
// 修法：flex: 0 1 auto + min-width: 0（允许收缩，ellipsis 才生效）。
//
// 修复后：360px 下越界 0 处。
//
// 判据：
//   1. .inst 不得用 flex: none
//   2. .inst 必须有 min-width: 0（flex item 的省略号必需）
//   3. 反向断言：ellipsis 三件套仍在

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const feed = readFileSync(path.join(SRC, 'views/FeedView.vue'), 'utf8');

describe('.inst 不得撑破容器', () => {
  it('不得用 flex: none', () => {
    const m = feed.match(/\.inst \{[^}]*\}/);
    expect(m, '找不到 .inst 规则').toBeTruthy();
    expect(m[0], '.inst 用了 flex: none ⇒ 不收缩 ⇒ 长内容溢出').not.toMatch(/flex:\s*none/);
  });

  it('必须有 min-width: 0（flex item 省略号的前提）', () => {
    const m = feed.match(/\.inst \{[^}]*\}/);
    expect(m[0], '缺 min-width: 0 ⇒ ellipsis 在 flex 里不生效').toMatch(/min-width:\s*0/);
  });

  it('反向断言：.inst 规则本身仍在（防整段被删导致前两条判据空转）', () => {
    // 第 89 轮的护栏规范要求：扫源码的护栏必须有反向断言，
    // 否则被扫的那段被删掉时，正断言会静默通过（第一条判据会失败，
    // 但若有人把 m 的判据也改了，就没兜底了）。这条锁住「规则存在」这个前提。
    const m = feed.match(/\.inst \{[^}]*\}/);
    expect(m, '.inst 规则被删了整个判据失去意义').toBeTruthy();
    expect(m[0].length, '.inst 规则异常短（内容被删空？）').toBeGreaterThan(60);
  });

  it('反向断言：ellipsis 三件套仍在', () => {
    const m = feed.match(/\.inst \{[^}]*\}/);
    expect(m[0], '缺 overflow: hidden').toMatch(/overflow:\s*hidden/);
    expect(m[0], '缺 text-overflow: ellipsis').toMatch(/text-overflow:\s*ellipsis/);
    expect(m[0], '缺 white-space: nowrap').toMatch(/white-space:\s*nowrap/);
  });
});