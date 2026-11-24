// @vitest-environment node
// 界面提示不得只写 MCP 工具名（2026-11-24）
//
// 实测：推荐页空态写「暂无推荐（可先 rate_world / mark_world_visited 积累反馈）」——
// 那两个是后端工具名，界面上并没有叫这个名字的按钮（实际按钮是「喜欢」和「标记已逛」），
// 用户照着提示在页面上找不到任何可点的东西。
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const TOOL_NAMES = ['rate_world', 'mark_world_visited', 'get_weekly_report', 'scan_new_worlds'];

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'node_modules') walk(p, out);
    } else if (n.endsWith('.vue') && !n.includes('.test.')) {
      out.push(p);
    }
  }
  return out;
}

describe('界面提示的可操作化', () => {
  it('模板文本里不得出现 MCP 工具名', () => {
    const bad = [];
    for (const p of walk(SRC)) {
      const s = readFileSync(p, 'utf8');
      const tpl = s.slice(s.indexOf('<template>'));
      // 去掉注释再判：注释里提工具名是为了说明数据来源，不算用户可见文案。
      const visible = tpl.replace(/<!--[\s\S]*?-->/g, '');
      for (const t of TOOL_NAMES) {
        if (visible.includes(t)) bad.push(path.relative(SRC, p) + ' :: ' + t);
      }
    }
    expect(bad, '这些模板把工具名直接写给用户看:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('反向断言：扫到的 .vue 数量合理（防 walk 失效导致空转）', () => {
    expect(walk(SRC).length, '扫描文件数异常少').toBeGreaterThanOrEqual(20);
  });
});
