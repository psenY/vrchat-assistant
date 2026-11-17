// @vitest-environment happy-dom
/**
 * slow-endpoint-timeout.test.js —— 慢端点的前端超时必须够长（2026-11-17）
 *
 * 真实缺陷（第 69 轮实测）：
 *   /api/dashboard/my-groups 冷加载 **51.09s**（54 个群组逐个走限流队列）
 *   而 `get()` 的默认超时是 **25s** ⇒ 用默认值**必定失败**。
 *
 * 更糟的是 catch 里写 `data.value = { groups: [] }` ⇒ 界面显示
 *   「暂未加入任何群组——在 VRChat 里加入群组后会出现在这里」
 * 把「加载失败」说成「你确实没加群」。
 *
 * 判据：
 *   1. GroupsView 的 my-groups 请求必须传足够的 timeout（≥60s）
 *   2. 失败时必须有独立错误态，不得写成空数组
 *   3. 慢加载必须有可见提示
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/GroupsView.vue'), 'utf8');

describe('慢端点超时', () => {
  it('my-groups 必须传 ≥60s 超时（默认 25s 撑不住 51s 的冷加载）', () => {
    expect(src.length, 'GroupsView.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(3000);
    const m = src.match(/get\('\/api\/dashboard\/my-groups'(?:,\s*(\d+))?\)/);
    expect(m, 'my-groups 调用解析失败').toBeTruthy();
    expect(m[1], 'my-groups 未传自定义超时 ⇒ 用默认 25s 必定失败').toBeTruthy();
    expect(parseInt(m[1], 10), '超时 ' + m[1] + 's 不足以覆盖实测 51s 冷加载').toBeGreaterThanOrEqual(60);
  });

  it('失败不得写成空数组（会把「失败」显示成「你没加群」）', () => {
    // ⚠️ 锚点必须精确到 `async function load()`（2026-11-17 第 69 轮自我修正）：
    // 初版用 /async function load\(/ 会先命中 loadAnn（同名前缀）⇒ 断言对象是错的函数。
    const body = (src.match(/async function load\(\)\s*\{[\s\S]*?\n\}/) || [, ''])[0];
    expect(body.length, 'load() 解析失败（锚到了 loadAnn？）').toBeGreaterThan(200);
    expect(body, '锚到了 loadAnn 而不是 load').not.toContain('annLoading');
    // ⚠️ 必须先剥注释（2026-11-17 第 69 轮，本会话第 7 次踩这个坑）：
    // 修复说明的注释里原样写着「不再写 `data.value = { groups: [] }`」，
    // 不剥注释的断言会命中那句说明 ⇒ 已修也报红。
    const code = body.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(code, 'catch 里仍把 data 写成空 groups（把失败说成没有）').not.toMatch(/data\.value = \{ groups: \[\] \}/);
    expect(body, '缺 loadErr 赋值').toMatch(/loadErr\.value = String/);
    // 还必须「进入 load 就清空」——否则重试成功后仍显示上一次的错误（变异实测这条会漏）。
    expect(body, 'load 开始时未清空旧错误（重试成功后会残留）').toMatch(/loadErr\.value = '';/);
  });

  it('慢加载必须有可见提示（否则用户以为卡死）', () => {
    expect(src, '缺慢加载提示').toMatch(/群组较多时需要几十秒/);
  });
});