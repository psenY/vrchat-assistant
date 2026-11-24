// @vitest-environment node
// 界面提示不得只写 MCP 工具名（2026-11-24）
//
// 实测：推荐页空态写「可先 rate_world / mark_world_visited 积累反馈」——
// 那两个是后端工具名，界面上并没有叫这个名字的按钮（实际是「喜欢」和「标记已逛」），
// 用户照着提示在页面上找不到任何可点的东西。
//
// 2026-11-24 加强：原来只钉死 4 个名字，而后端实际声明了 40+ 个工具。
// 改为从 core/tools 与 plugins 的源码里动态提取全部工具名再扫，避免换个名字就漏。
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

function walk(dir, filter, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'node_modules') walk(p, filter, out);
    } else if (filter(n)) {
      out.push(p);
    }
  }
  return out;
}

// 向上找仓库根（含 core/tools 的那一层）；找不到就返回 null，走兜底名单。
function findRepoRoot(start) {
  let dir = start;
  for (let i = 0; i < 8; i++) {
    if (existsSync(path.join(dir, 'core', 'tools'))) return dir;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

const FALLBACK = ['rate_world', 'mark_world_visited', 'get_weekly_report', 'scan_new_worlds'];

function backendToolNames() {
  const root = findRepoRoot(SRC);
  if (!root) return { names: FALLBACK, derived: false };
  const files = [
    ...walk(path.join(root, 'core', 'tools'), (n) => n.endsWith('.js')),
    ...walk(path.join(root, 'plugins'), (n) => n.endsWith('.js')),
  ];
  const names = new Set();
  for (const f of files) {
    const s = readFileSync(f, 'utf8');
    for (const m of s.matchAll(/"name":\s*"([a-z_]{4,})"/g)) {
      if (m[1].includes('_')) names.add(m[1]);
    }
  }
  return names.size >= 10 ? { names: [...names], derived: true } : { names: FALLBACK, derived: false };
}

const uiFiles = walk(SRC, (n) => n.endsWith('.vue') && !n.includes('.test.'));

describe('界面提示的可操作化', () => {
  it('模板文本里不得出现后端工具名', () => {
    const { names, derived } = backendToolNames();
    // 两条分支各自都要有下限断言，避免「提取失败 ⇒ 名单为空 ⇒ 恒绿」。
    if (derived) expect(names.length, '提取到的工具名过少').toBeGreaterThanOrEqual(10);
    else expect(names.length, '兜底名单为空').toBe(FALLBACK.length);
    const bad = [];
    for (const p of uiFiles) {
      const s = readFileSync(p, 'utf8');
      const i = s.indexOf('<template>');
      if (i < 0) continue;
      const visible = s.slice(i).replace(/<!--[\s\S]*?-->/g, '');
      for (const t of names) {
        if (visible.includes(t)) bad.push(path.relative(SRC, p) + ' :: ' + t);
      }
    }
    expect(bad, '这些模板把后端工具名直接写给用户看:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('反向断言：扫到的 .vue 数量合理（防 walk 失效导致空转）', () => {
    expect(uiFiles.length, '扫描文件数异常少').toBeGreaterThanOrEqual(20);
  });
});
