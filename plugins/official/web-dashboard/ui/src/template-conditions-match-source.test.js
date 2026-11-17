// @vitest-environment node
//
// template-conditions-match-source.test.js —— 循环里的条件必须能在数据源里命中（2026-11-17 第 146 轮）
//
// 起因：第 145 轮发现第 137 轮我在移动端底栏写了 `v-else-if="m.view === 'announcements'"`，
// 但 `mobileTabs` 只有 feed/friends/notifications/favorites 四项 ⇒ **那个分支恒假，是死代码**。
//
// 同一次还发现：护栏跟着错误假设一起写错了（断言「底栏必须有 annHasNew」）。
//
// 本护栏查：`v-for` 里用循环变量做的 `===` 条件，其取值必须在数据源数组里存在。
//
// ⚠️ 判据必须**限定循环变量名**：
//   · `m.view === 'x'` 里的 m 是 mobileTabs 的循环变量 ⇒ 要查
//   · `item.view === 'x'` 里的 item 是 NAV_GROUPS 展开的 ⇒ 要查 NAV_GROUPS
//   · `store.view === 'x'` 是当前视图分派 ⇒ **不查**（它的取值来自 setView 调用，不是数组）
//
// 第 146 轮实测：朴素脚本（不限定变量名）会误报 13 处 —— 全是 store.view 的视图分派。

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

/** 收集文件里所有「数组常量 -> 其 view/value 取值集合」 */
function sourceArrays(src) {
  const out = new Map();
  for (const m of src.matchAll(/const (\w+) = \[([\s\S]{0,900}?)\];/g)) {
    const name = m[1];
    const body = m[2];
    const vals = new Set();
    for (const v of body.matchAll(/(?:view|value):\s*'([a-z-]+)'/g)) vals.add(v[1]);
    if (vals.size) out.set(name, vals);
  }
  return out;
}

describe('模板循环条件必须能命中数据源', () => {
  it('v-if 里的循环变量取值必须在对应数组里存在', () => {
    const bad = [];
    let checked = 0;
    for (const p of walk(SRC)) {
      const src = readFileSync(p, 'utf8');
      const arrays = sourceArrays(src);
      if (!arrays.size) continue;
      // 找 `v-for="X in ARR"` 得到变量名 -> 数组名
      const loopVars = new Map();
      for (const m of src.matchAll(/v-for="(\w+) in (\w+)"/g)) loopVars.set(m[1], m[2]);
      if (!loopVars.size) continue;
      for (const [varName, arrName] of loopVars) {
        const vals = arrays.get(arrName);
        if (!vals) continue;  // 数组定义在别的文件/动态生成
        const re = new RegExp('v-(?:if|else-if)="' + varName + '\\.(?:view|value) === \'([a-z-]+)\'', 'g');
        for (const m of src.matchAll(re)) {
          checked += 1;
          if (!vals.has(m[1])) {
            const line = src.slice(0, m.index).split('\n').length;
            bad.push(path.relative(SRC, p) + ':' + line + '  ' + varName + ' 循环（' + arrName + '）里没有 \'' + m[1] + '\' ⇒ 条件恒假');
          }
        }
      }
    }
    // 判别力下限：实测 App.vue 的 mtab 有 1 处 notifications 条件（第 145 轮删掉了 announcements）
    expect(checked, '一处循环条件都没扫到 ⇒ 判据失效（v-for 或被检代码结构变了）').toBeGreaterThanOrEqual(1);
    expect(bad, '这些条件永远为假（死代码）: ' + bad.join(' / ')).toEqual([]);
  });
});