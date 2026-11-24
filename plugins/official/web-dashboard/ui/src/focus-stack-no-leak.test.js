// @vitest-environment node
// 视图切换不得让焦点栈残留（2026-11-24）
//
// 场景：快速搜索开着时切视图。原实现只置 store.quickSearchOpen = false，
// 而打开时压的栈条目没人归还 ⇒ 栈里留下一条永不用的记录，
// 下一次关闭别的弹窗会把它当来源「还」掉，焦点跑到早已不可见的地方。
//
// 修法：setView 里调 closeQuickSearchIfOpen()，走正规关闭路径（可见性与栈同步）。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const store = readFileSync(path.join(SRC, 'store.js'), 'utf8');

describe('焦点栈不留孤儿', () => {
  it('setView 必须关闭快速搜索（走 close 路径）', () => {
    const start = store.indexOf('export function setView');
    expect(start, '找不到 setView').toBeGreaterThan(-1);
    // setView 体内含嵌套大括号，用「下一个顶层 export」作边界，避免正则被内层 } 截断。
    const next = store.indexOf('\nexport ', start + 10);
    const body = store.slice(start, next > start ? next : start + 2000);
    expect(body, 'setView 未关闭快速搜索 ⇒ 压栈条目会残留').toContain('closeQuickSearchIfOpen()');
  });

  it('closeQuickSearchIfOpen 必须复用 closeQuickSearch', () => {
    expect(store, 'closeQuickSearchIfOpen 未复用关闭路径').toMatch(/export function closeQuickSearchIfOpen\(\) \{\s*if \(store\.quickSearchOpen\) closeQuickSearch\(\);/);
  });

  it('反向断言：源码长度合理（防解析失败后静默通过）', () => {
    expect(store.length, 'store.js 内容异常短').toBeGreaterThan(5000);
    expect(store, '找不到 openQuickSearch').toMatch(/export function openQuickSearch/);
  });
});
