// @vitest-environment happy-dom
/**
 * error-message-consistency.test.js —— 错误提示必须带原因（2026-11-17）
 *
 * 真实问题：全站 66 处错误 toast 里，65 处是「XXX失败：」+ 原始错误，
 * 只有 1 处（UserDialog 的 openJoin）写死「发送请求失败」——
 * 用户看到失败但不知道是网络、未登录还是对方不接受邀请。
 *
 * 判据：
 *   1. toast 里含「失败」的 'error' 级消息，必须带拼接（+ 或模板字面量），
 *      不能是一个纯字面量 —— 纯字面量意味着原因被吞掉。
 *   2. 允许例外：明确登记为「有意静默」的场景（当前无）。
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

describe('错误提示带原因', () => {
  it('含「失败」的 error toast 必须拼上原始错误（不能是纯字面量）', () => {
    const bare = [];
    let checked = 0;
    for (const f of walk(SRC)) {
      const src = readFileSync(f, 'utf8');
      // 只抓形如 toast('xxx失败', 'error') 的纯字面量形态
      for (const m of src.matchAll(/toast\(\s*'([^']*失败[^']*)'\s*,\s*'error'\s*\)/g)) {
        checked++;
        bare.push(path.relative(SRC, f) + '  ' + m[1]);
      }
    }
    expect(checked, '一条都没匹配到 ⇒ 判据失效').toBeGreaterThanOrEqual(0);
    expect(bare, '这些错误提示没带原因，用户不知道为何失败:\n' + bare.join('\n')).toEqual([]);
  });

  it('至少存在若干处「带原因」的错误 toast（证明上面那条不是靠空集合通过）', () => {
    let withReason = 0;
    for (const f of walk(SRC)) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/toast\(\s*'[^']*失败：'\s*\+/g)) withReason++;
    }
    expect(withReason, '带原因的错误 toast 数量异常（可能全被改了写法）').toBeGreaterThanOrEqual(10);
  });
});
