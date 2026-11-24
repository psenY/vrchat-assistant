// @vitest-environment node
// 云端不可逆操作必须有二次确认（2026-11-24）
//
// 判据：凡调用以下接口的地方，同一函数体内必须出现 await confirm(：
//   favorite-remove      取消收藏（世界/模型/好友）
//   prints/remove        删除相册照片
//   gallery/remove       删除画廊图片
//   moderation/delete    解除屏蔽
//   x-creators/remove    移除博主
// tracked/remove（移除追踪）属本地可恢复的软删除，不在此列。
//
// 本轮核对：6 处调用点全部带 confirm，零缺口。
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const DESTRUCTIVE = ['favorite-remove', 'prints/remove', 'gallery/remove', 'moderation/delete', 'x-creators/remove'];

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

function body(s, start) {
  let depth = 1;
  let i = start;
  while (i < s.length && depth > 0) {
    if (s[i] === '{') depth += 1;
    else if (s[i] === '}') depth -= 1;
    i += 1;
  }
  return s.slice(start, i);
}

describe('不可逆操作的二次确认', () => {
  it('每个破坏性接口调用都必须先 confirm', () => {
    const bad = [];
    let checked = 0;
    for (const p of walk(SRC)) {
      const s = readFileSync(p, 'utf8');
      for (const m of s.matchAll(/async function ([\w$]+)\s*\([^)]*\)\s*\{/g)) {
        const b = body(s, m.index + m[0].length);
        const hit = DESTRUCTIVE.find((api) => b.includes(api));
        if (!hit) continue;
        checked += 1;
        if (b.includes('await confirm(')) continue;
        bad.push(path.relative(SRC, p) + ' :: ' + m[1] + ' (' + hit + ')');
      }
    }
    expect(checked, '扫到的破坏性调用异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(5);
    expect(bad, '这些不可逆操作没有二次确认:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('反向断言：confirm 仍在被使用（防整体删除后空转）', () => {
    const users = walk(SRC).filter((p) => readFileSync(p, 'utf8').includes('await confirm('));
    expect(users.length, '找不到任何使用 confirm 的文件').toBeGreaterThanOrEqual(3);
  });
});
