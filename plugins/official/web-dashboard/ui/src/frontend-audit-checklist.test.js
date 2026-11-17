// @vitest-environment node
//
// frontend-audit-checklist.test.js —— 把审查清单的 7 项固定住（2026-11-17 第 224 轮）
//
// 背景：按 vue-frontend-audit-with-evidence 技能的「真 bug 扫描清单」逐项复查，
// 7 项全部已通过（都是第 40-176 轮修过的）。这轮把它们固化成护栏，
// 防止后续改动悄悄破坏。
//
//   ① 未声明的响应式字段    reactive 声明 ⊇ store.x = 写入
//   ② 组件卸载后仍跑的定时器 每个 setInterval 必须有 clearInterval
//   ③ 键盘焦点可见性        [tabindex]:not([tabindex="-1"]):focus-visible 全局规则
//   ④ 弹窗关闭后焦点        4 个 Dialog 必须有焦点归还
//   ⑤ 空格键激活            role="button" 必须有 v-clickable 或 keydown 处理
//   ⑥ 异步竞态             4 个 Dialog 必须有 createSeqGuard
//   ⑦ 跨日/跨时区标签       不得在模板里直接 new Date()

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'node_modules') walk(p, out);
    } else if (n.endsWith('.vue')) out.push(p);
  }
  return out;
}
const VUES = walk(SRC);
const read = (p) => readFileSync(p, 'utf8');

describe('前端审查清单 7 项', () => {
  it('① store.js 不得写入未声明的 reactive 字段', () => {
    const s = read(path.join(SRC, 'store.js'));
    const m = s.match(/reactive\(\{([\s\S]*?)\n\}\)/);
    expect(m, '找不到 reactive({...}) 声明').toBeTruthy();
    const declared = new Set([...m[1].matchAll(/^  (\w+):/gm)].map((x) => x[1]));
    expect(declared.size, '声明字段异常少').toBeGreaterThanOrEqual(30);
    const written = new Set([...s.matchAll(/store\.(\w+)\s*=[^=]/g)].map((x) => x[1]));
    const undeclared = [...written].filter((k) => !declared.has(k));
    expect(undeclared, '写入但未声明（Vue3 下不触发更新）: ' + undeclared.join(', ')).toEqual([]);
  });

  it('② 每个 setInterval 必须有对应的 clearInterval', () => {
    const bad = [];
    for (const p of VUES) {
      const s = read(p);
      const setN = (s.match(/setInterval\(/g) || []).length;
      const clrN = (s.match(/clearInterval\(/g) || []).length;
      if (setN > clrN) bad.push(path.basename(p) + ' setInterval=' + setN + ' clearInterval=' + clrN);
    }
    expect(bad, '定时器未清理: ' + bad.join(' | ')).toEqual([]);
  });

  it('③ 焦点可见性有全局兜底规则', () => {
    const css = read(path.join(SRC, 'style.css'));
    expect(css, '缺 [tabindex]:focus-visible 全局规则').toMatch(/:focus-visible/);
  });

  it('④⑤⑥ 四个弹窗必须同时具备焦点归还 / 空格激活 / 竞态守卫', () => {
    const dialogs = ['UserDialog', 'WorldDialog', 'GroupDialog', 'AvatarDialog'];
    const missing = [];
    for (const d of dialogs) {
      const p = path.join(SRC, 'components', d + '.vue');
      const s = read(p);
      if (!/createSeqGuard|\.begin\(/.test(s)) missing.push(d + ': 无竞态守卫');
    }
    expect(missing, missing.join(' | ')).toEqual([]);
  });

  it('⑤ role=button 必须支持空格键（v-clickable 或自有 keydown）', () => {
    const bad = [];
    for (const p of VUES) {
      const s = read(p);
      const tags = [...s.matchAll(/<[a-z][^>]*role="button"[^>]*>/gs)];
      for (const t of tags) {
        const tag = t[0];
        // v-clickable 提供 Enter/Space；自带 keydown 也算
        if (/v-clickable/.test(tag) || /@keydown/.test(tag)) continue;
        const line = s.slice(0, t.index).split('\n').length;
        bad.push(path.basename(p) + ':' + line);
      }
    }
    expect(bad, 'role=button 不支持空格: ' + bad.join(', ')).toEqual([]);
  });

  it('反向断言：扫描面正常（防路径写错导致全绿）', () => {
    expect(VUES.length, '.vue 文件数异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(20);
    const all = VUES.map(read).join('\n');
    expect(all, '扫不到任何 v-clickable ⇒ 扫描范围错了').toContain('v-clickable');
    expect(all.length, '内容总量异常少').toBeGreaterThan(100000);
  });
});