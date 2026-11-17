// @vitest-environment happy-dom
/**
 * template-bindings 的补充：toast 文案里引用的标识符必须在作用域内（2026-11-17）
 *
 * 真实事故：我把「操作失败」改成按动作区分的文案时，在 UserDialog 里写了 `fav`
 * —— 那个文件里没有这个变量（正确是 isFavFriend.value）。**vitest 全绿**，
 * 因为模板/脚本里的未定义标识符只有真跑到那个 catch 分支才会 ReferenceError。
 *
 * 这里做一个粗糙但有效的静态检查：抓 toast(...) 里出现的裸标识符（非字面量、非已知全局），
 * 断言它们能在同文件里找到声明（const/let/var/function/参数/import）。
 *
 * 粗糙之处与取舍：只查「toast 参数里以 ??? ? 形态出现的标识符」，
 * 宁可漏报也不要把 this/true/false 之类误报成问题。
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

const GLOBALS = new Set(['true', 'false', 'null', 'undefined', 'this', 'Math', 'JSON', 'Number',
  'String', 'Boolean', 'Array', 'Object', 'Date', 'console', 'window', 'document',
  'e', 'err', 'error', 'msg', 'r', 'd', 'x', 'it', 'p', 'a', 'f', 'w', 's', 'v', 'n', 'i', 't']);

/** 收集文件里所有可能的声明名 */
function declared(src) {
  const names = new Set();
  const pats = [
    /\b(?:const|let|var)\s+([\w$]+)/g,
    /\bfunction\s+([\w$]+)/g,
    /\basync\s+function\s+([\w$]+)/g,
    /import\s+\{([^}]+)\}/g,
    /\(([^)]*)\)\s*=>/g,
    /\bcatch\s*\(\s*([\w$]+)/g,
  ];
  for (const re of pats) {
    for (const m of src.matchAll(re)) {
      if (m[1].includes(',')) {
        // import { a, b as c } 或参数列表
        for (const part of m[1].split(',')) {
          const nm = part.trim().split(/\s+as\s+/).pop().trim();
          if (/^[\w$]+$/.test(nm)) names.add(nm);
        }
      } else {
        names.add(m[1]);
      }
    }
  }
  return names;
}

describe('toast 文案的标识符作用域', () => {
  it('toast(...) 里以三元条件出现的标识符必须在同文件有声明', () => {
    const bad = [];
    let checked = 0;
    for (const f of walk(SRC)) {
      const src = readFileSync(f, 'utf8');
      const names = declared(src);
      for (const m of src.matchAll(/toast\s*\(\s*\(?\s*([\w$]+)(?:\.value)?\s*\?/g)) {
        const id = m[1];
        checked++;
        if (GLOBALS.has(id) || names.has(id)) continue;
        bad.push(path.relative(SRC, f) + '  toast(...) 里的 ' + id);
      }
    }
    // 2026-11-17 第 128 轮：实测 5（不是 127 —— 127 是 toast 总数，
    // checked 只统计「三元条件里出现的标识符」，是子集）。下限取 3 留余量。
    expect(checked, '一个都没扫到 ⇒ 判据失效').toBeGreaterThanOrEqual(3);
    expect(bad, '这些 toast 引用了未声明的标识符（真跑到该分支会 ReferenceError）:\n' + bad.join('\n')).toEqual([]);
  });
});
