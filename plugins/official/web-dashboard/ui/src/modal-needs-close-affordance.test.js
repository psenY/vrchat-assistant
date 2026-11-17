// @vitest-environment node
//
// modal-needs-close-affordance.test.js —— 模态必须有可用的关闭入口（2026-11-17 第 164 轮）
//
// 起因：第 163 轮我为了修「好友列表标题重复」，删掉了 Drawer 的 header，
// 并在注释里**凭想象**写「已由遮罩点击关闭覆盖（PrimeVue 默认 dismissable-mask）」。
//
// 实际 PrimeVue Drawer 的 dismissableMask **默认是 false** ⇒
// 抽屉打开后既没有右上角关闭按钮、点遮罩也关不掉 ⇒ 用户只能刷新页面。
//
// 教训：**删掉一个 UI 元素会连带删掉它附带的功能**（header 不只是标题，还带着关闭按钮）。
//
// 判据：每个 <Drawer> / <Dialog> 必须有至少一个关闭入口：
//   1. header 属性（PrimeVue 会渲染右上角关闭按钮）
//   2. dismissable-mask（点遮罩关闭）
//   3. 显式的关闭按钮

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (n.endsWith('.vue') && !n.endsWith('.test.js')) out.push(p);
  }
  return out;
}

describe('模态必须有关闭入口', () => {
  it('每个 Drawer / Dialog 至少有 header / dismissable-mask / 关闭按钮之一', () => {
    const bad = [];
    let total = 0;
    for (const p of walk(SRC)) {
      const s = readFileSync(p, 'utf8');
      for (const m of s.matchAll(/<(Drawer|Dialog)\b([\s\S]{0,400}?)>/g)) {
        total += 1;
        const attrs = m[2];
        const hasHeader = /\bheader=/.test(attrs);
        const hasDismiss = /dismissable[-:]?mask/i.test(attrs);
        const line = s.slice(0, m.index).split('\n').length;
        if (!hasHeader && !hasDismiss) {
          bad.push(path.relative(SRC, p) + ':' + line + '  <' + m[1] + '>');
        }
      }
    }
    // 判别力下限：实测 12 个 Drawer/Dialog
    expect(total, '扫到的模态异常偏少 ⇒ 判据失效').toBeGreaterThanOrEqual(8);
    expect(bad, '这些模态既没有 header、也没开 dismissable-mask ⇒ 用户无法关闭: ' + bad.join(' / ')).toEqual([]);
  });
});