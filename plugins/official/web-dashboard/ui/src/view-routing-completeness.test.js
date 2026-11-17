// @vitest-environment happy-dom
/**
 * view-routing-completeness.test.js —— 导航项与实际渲染的视图必须一一对应（2026-11-17）
 *
 * 判据：
 *   1. 导航里的每个 view 都必须在模板里有对应的渲染条件（否则点了空白）
 *   2. 模板渲染的每个 view 都必须在导航里（否则只能靠手改 URL 进入）
 *   3. 必须有兜底：未知 view 走 PlaceholderView 而不是空白
 *
 * 第 3 条来自实测：手改 URL 为 #view=nonexistent-page 时，界面显示
 *   「「nonexistent-page」不是有效页面 / 链接可能过期，或 #view= 后面的名字拼错了」
 * 并给出「回到动态」，不是空白页。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const app = readFileSync(path.join(SRC, 'App.vue'), 'utf8');

describe('视图路由完整性', () => {
  it('导航项与模板渲染必须一一对应', () => {
    const nav = new Set([...app.matchAll(/view:\s*'([a-z-]+)'/g)].map((m) => m[1]));
    const rendered = new Set([...app.matchAll(/store\.view === '([a-z-]+)'/g)].map((m) => m[1]));
    expect(nav.size, '导航项解析失败').toBeGreaterThanOrEqual(20);
    expect(rendered.size, '渲染条件解析失败').toBeGreaterThanOrEqual(20);
    const missing = [...nav].filter((v) => !rendered.has(v));
    const orphan = [...rendered].filter((v) => !nav.has(v));
    expect(missing, '导航有但模板不渲染（点了会空白）: ' + missing.join(', ')).toEqual([]);
    expect(orphan, '模板渲染但导航没有（只能靠 URL）: ' + orphan.join(', ')).toEqual([]);
  });

  it('未知 view 必须有兜底（不能白屏）', () => {
    // 兜底形态：最后一个 v-else 渲染 PlaceholderView，并把当前 view 传进去
    // （实测：传的是 :view 而不是 :title —— 组件内部据此显示「「xxx」不是有效页面」）
    expect(app, '缺 PlaceholderView 兜底').toMatch(/<PlaceholderView\s+v-else\s+:view="/);
    // 反向：占位组件必须真的被 import
    expect(app, 'PlaceholderView 未 import').toMatch(/import PlaceholderView from/);
  });
});