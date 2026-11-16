// @vitest-environment happy-dom
/**
 * refresh-button-consistency.test.js —— 刷新按钮的一致性（2026-11-17）
 *
 * 真实问题：15 个视图都有「刷新」按钮（pi pi-refresh），但**没有一个**接 :loading ——
 * 用户点下去，网络慢的时候按钮毫无变化，不知道点没点上，会反复点。
 *
 * 判据（扫真实源码，不维护名单）：
 *   1. 每个带 pi pi-refresh 的 Button 必须同时有 :loading（给出点击反馈）
 *   2. 可访问名：要么有可见 label，要么有 aria-label 或 title
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.vue')) out.push(p);
  }
  return out;
}

/** 取出所有含 pi pi-refresh 的 <Button> 标签（自闭合或多行） */
function refreshButtons(src) {
  const out = [];
  for (const m of src.matchAll(/<Button\b[\s\S]*?\/>/g)) {
    const tag = m[0];
    if (!tag.includes('pi pi-refresh')) continue;
    const line = src.slice(0, m.index).split('\n').length;
    out.push({ tag, line });
  }
  return out;
}

const files = walk(SRC);

describe('刷新按钮一致性', () => {
  it('至少扫到 10 个刷新按钮（防止用例因重命名静默失效）', () => {
    const total = files.reduce((n, f) => n + refreshButtons(readFileSync(f, 'utf8')).length, 0);
    expect(total).toBeGreaterThanOrEqual(10);
  });

  it('每个刷新按钮都要有 :loading（点击后要有反馈）', () => {
    const missing = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      for (const { tag, line } of refreshButtons(src)) {
        // 只有「异步操作」才需要 loading 反馈。判据：@click 里调用的是函数（load / reload / loadX），
        // 而不是纯同步赋值（如 renderErr = ''）。给同步赋值加 loading 反而是假反馈。
        const clickExpr = (tag.match(/@click="([^"]*)"/) || [, ''])[1];
        const isAsyncCall = /^[a-zA-Z_$][\w$]*\(?[^=]*\)?$/.test(clickExpr.trim()) && !/=/.test(clickExpr);
        if (!isAsyncCall) continue;
        if (!/:loading=|\sloading\b/.test(tag)) {
          missing.push(path.relative(SRC, f) + ':' + line + '  ' + tag.replace(/\s+/g, ' ').slice(0, 80));
        }
      }
    }
    expect(missing, '点下去没有任何反馈，用户会反复点：\n' + missing.join('\n')).toEqual([]);
  });

  it('每个刷新按钮都要有可访问名（label 或 aria-label / title）', () => {
    const missing = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      for (const { tag, line } of refreshButtons(src)) {
        const hasLabel = /\slabel=/.test(tag);
        const hasAria = /aria-label=|\stitle=/.test(tag);
        if (!hasLabel && !hasAria) {
          missing.push(path.relative(SRC, f) + ':' + line);
        }
      }
    }
    expect(missing, '纯图标按钮缺可访问名').toEqual([]);
  });
});
