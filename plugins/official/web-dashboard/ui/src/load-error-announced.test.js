// @vitest-environment node
// 加载失败必须被读屏播报（2026-11-24）
//
// 排查：页面里唯一自带 aria-live 的是 PrimeVue 的 toast（role="alert" aria-live="assertive"），
// 而各视图的**持久**错误态（loadErr）大多是普通 div —— toast 3 秒后消失，
// 依赖它播报等于「读屏用户错过就再也没有」。
//
// 处置：所有带 loadErr 条件的错误块补 role="status"（polite，不打断当前朗读）。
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
    } else if (n.endsWith('.vue')) {
      out.push(p);
    }
  }
  return out;
}

describe('加载失败的播报', () => {
  it('每个 loadErr 错误块都必须带 role', () => {
    const bad = [];
    let checked = 0;
    for (const p of walk(SRC)) {
      const s = readFileSync(p, 'utf8');
      const lines = s.split(String.fromCharCode(10));
      for (let i = 0; i < lines.length; i++) {
        const l = lines[i];
        if (!/v-(else-)?if="loadErr/.test(l)) continue;
        if (/loadErr\.value\s*=/.test(l)) continue;   // 脚本里的赋值行
        checked += 1;
        // role 可能在自身、下一行（多行标签），或外层容器（错误分支被嵌在带 role 的空态里）。
        // 因此取上下三行作判定窗口，而不是只看紧邻一行。
        const near = lines.slice(Math.max(0, i - 3), i + 2).join(String.fromCharCode(10));
        if (!/role=/.test(near)) bad.push(path.relative(SRC, p) + ':' + (i + 1));
      }
    }
    expect(checked, '扫到的 loadErr 分支异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(10);
    expect(bad, '这些错误块没有 role，读屏不会播报:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('反向断言：项目里确实存在带 role 的错误块（防全部删除后空转）', () => {
    const withRole = walk(SRC).filter((p) => /role="status"[^>]*class="empty"|role="status"\s+class="empty"/.test(readFileSync(p, 'utf8')));
    expect(withRole.length, '找不到任何带 role 的错误块').toBeGreaterThanOrEqual(5);
  });
});
