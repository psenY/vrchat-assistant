// @vitest-environment node
// 所有列表入口都必须走 cleanList（2026-11-24）
//
// 前一轮修了七个，本轮把剩下九个（avatars / favoriteAvatars / images / booth results /
// logs items / search results / addResults / invites / history / authorWorlds）也接上，
// 否则「只修一部分」等于把同类缺陷留在原地。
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
    } else if ((n.endsWith('.vue') || n.endsWith('.js')) && !n.includes('.test.')) {
      out.push(p);
    }
  }
  return out;
}

describe('列表入口的清洗覆盖', () => {
  it('不得存在未走 cleanList 的裸列表赋值', () => {
    const bad = [];
    let scanned = 0;
    for (const p of walk(SRC)) {
      if (p.endsWith('listShapes.js')) continue;
      const s = readFileSync(p, 'utf8');
      for (const line of s.split(String.fromCharCode(10))) {
        if (!/\.value = \(r && r\./.test(line)) continue;
        if (line.includes('cleanList(')) continue;
        scanned += 1;
        bad.push(path.relative(SRC, p) + ' :: ' + line.trim().slice(0, 60));
      }
    }
    expect(scanned, '裸列表赋值应已全部收敛').toBe(0);
    expect(bad, bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('反向断言：确实扫到了项目文件（防 walk 失效导致空转）', () => {
    const files = walk(SRC);
    expect(files.length, '扫描文件数异常少').toBeGreaterThanOrEqual(50);
    const withClean = files.filter((p) => readFileSync(p, 'utf8').includes('cleanList('));
    expect(withClean.length, '使用 cleanList 的文件太少').toBeGreaterThanOrEqual(10);
  });
});
