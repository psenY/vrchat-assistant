// @vitest-environment node
//
// no-hardcoded-color-in-business-js.test.js —— 业务 JS 不得硬编码颜色（2026-11-17 第 250 轮）
//
// 真实缺陷：
//
//   composables/useFriendGroups.js:11
//     if (!f.isOnline) return { background: 'transparent', border: '1px solid #4a4f5a' };
//
//   #4a4f5a 是冷灰蓝，而项目 --text-dim 是 #61616b（中性灰）。
//   这是**全站唯一一处业务代码里的硬编码颜色**——.vue 与 style.css 早已全走令牌。
//
// 允许的位置（调色板定义，不是业务用法）：
//   main.js  —— definePreset 的色阶
//   theme.js —— meta theme-color（浏览器读不到 CSS 变量）

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const ALLOW = new Set(['main.js', 'theme.js']);

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'node_modules') walk(p, out);
    } else if (n.endsWith('.js') && !n.includes('.test.')) out.push(p);
  }
  return out;
}

function walkVue(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'node_modules') walkVue(p, out);
    } else if (n.endsWith('.vue')) out.push(p);
  }
  return out;
}

describe('业务 JS 硬编码颜色', () => {
  it('.vue 的 :style 绑定里不得出现色值字面量', () => {
    // 2026-11-17 第 251 轮：UserDialog 的 ud-dot 兜底色写的是 '#596778'（蓝调），
    // 而 STATUS_COLORS 已改为 var(...) ⇒ 只有兜底那处漏了。
    const bad = [];
    let scanned = 0;
    for (const p of walkVue(SRC)) {
      scanned += 1;
      const s = readFileSync(p, 'utf8');
      const lines = s.split(String.fromCharCode(10));
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (!l.includes(':style=')) continue;
        if (/#[0-9a-fA-F]{6}/.test(l)) {
          bad.push(path.relative(SRC, p) + ':' + (i + 1) + '  ' + l.trim().slice(0, 60));
        }
      }
    }
    expect(scanned, '扫描的 .vue 文件异常少').toBeGreaterThanOrEqual(20);
    expect(bad, '.vue 的 :style 里有硬编码色（应走 var(--token)）:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('除调色板定义外不得出现色值字面量', () => {
    const bad = [];
    let scanned = 0;
    for (const p of walk(SRC)) {
      const base = path.basename(p);
      if (ALLOW.has(base)) continue;
      scanned += 1;
      const s = readFileSync(p, 'utf8');
      // 只查代码行，跳过注释
      const lines = s.split(String.fromCharCode(10));
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (l.trim().startsWith('//') || l.trim().startsWith('*')) continue;
        if (/#[0-9a-fA-F]{6}\b/.test(l)) {
          bad.push(path.relative(SRC, p) + ':' + (i + 1) + '  ' + l.trim().slice(0, 60));
        }
      }
    }
    expect(scanned, '扫描的 .js 文件异常少').toBeGreaterThanOrEqual(10);
    expect(bad, '业务 JS 里硬编码颜色（应走 CSS 变量）:\n' + bad.join('\n')).toEqual([]);
  });

  it('反向断言：白名单文件确实存在（防改名导致豁免失效）', () => {
    for (const f of ALLOW) {
      const p = path.join(SRC, f);
      expect(() => readFileSync(p, 'utf8'), f + ' 不存在 —— 白名单需更新').not.toThrow();
    }
  });
});