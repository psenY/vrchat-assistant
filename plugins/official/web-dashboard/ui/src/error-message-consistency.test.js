// @vitest-environment happy-dom
//
// error-message-consistency.test.js —— 错误提示必须带原因（第 47 轮建，第 127 轮重写）
//
// ⚠️ 这个护栏自第 47 轮起**一直在空转**：
//
// 原判据只抓「纯字面量单引号」形态，而全仓 127 处 toast 里 **0 处**命中
// （代码质量好，所有失败提示都拼了原因）。
// 下限又写成 `expect(checked).toBeGreaterThanOrEqual(0)` —— 0 也通过 ⇒ 永远绿。
//
// 第 127 轮重写判据：**只拦第一参数是纯引号字面量**的 error toast。
//
// 三种合法形态（都会带原因，不算违规）：
//   1. `toast('前缀：' + e.message, 'error')`        拼接
//   2. `toast(msg, 'error')`                        变量（调用方已拼好原因）
//   3. `toast((r && r.error) || '取消失败', 'error')` 降级（有原因时用原因）
//
// 只有 `toast('保存失败', 'error')` 这种纯字面量才是缺陷。
//
// 第 127 轮实测：这三类各有多少、只拦纯字面量后命中几处。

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

/** 从 '(' 位置取到配对的 ')' —— 跳过字符串与模板字面量 */
function callText(s, start) {
  let depth = 0;
  let quote = null;
  let inTpl = false;
  for (let i = start; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (c === '\\') { i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (inTpl) {
      if (c === '`') inTpl = false;
      continue;
    }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '`') { inTpl = true; continue; }
    if (c === '(') depth += 1;
    else if (c === ')') {
      depth -= 1;
      if (depth === 0) return s.slice(start + 1, i);
    }
  }
  return '';
}

/** 取第一参数（到顶层逗号为止） */
function firstArg(args) {
  let depth = 0;
  let quote = null;
  for (let i = 0; i < args.length; i++) {
    const c = args[i];
    if (quote) {
      if (c === '\\') { i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '(' || c === '[' || c === '{') depth += 1;
    else if (c === ')' || c === ']' || c === '}') depth -= 1;
    else if (c === ',' && depth === 0) return args.slice(0, i).trim();
  }
  return args.trim();
}

describe('错误提示带原因', () => {
  it('error toast 的第一参数不得是纯字面量', () => {
    const bare = [];
    let checked = 0;
    for (const f of walk(SRC)) {
      const src = readFileSync(f, 'utf8');
      const re = /toast\(/g;
      let m;
      while ((m = re.exec(src))) {
        const args = callText(src, m.index + 5);
        if (!args) continue;
        if (!/'error'/.test(args)) continue;
        const a1 = firstArg(args);
        // 只关心含「失败」的提示（其他 error 文案可能本身就是完整说明）
        if (!a1.includes('失败')) continue;
        checked += 1;
        // 纯引号字面量 = 缺陷（原因被吞掉）
        const pureLiteral = /^(['"])[^'"\\]*\1$/.test(a1);
        if (pureLiteral) {
          const line = src.slice(0, m.index).split('\n').length;
          bare.push(path.relative(SRC, f) + ':' + line + '  ' + a1.slice(0, 60));
        }
      }
    }
    // 判别力下限：实测含「失败」的 error toast 有几十处
    expect(checked, '扫到的「失败」error toast 异常偏少 ⇒ 判据失效（原来这里写 >=0，永远绿）').toBeGreaterThanOrEqual(20);
    expect(bare, '这些错误提示是纯字面量，原因被吞掉:' + String.fromCharCode(10) + bare.join(String.fromCharCode(10))).toEqual([]);
  });
});