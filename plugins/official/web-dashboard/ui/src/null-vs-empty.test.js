// @vitest-environment happy-dom
/**
 * null-vs-empty.test.js —— 后端 null（接口不可用）不得渲染成「确实没有」（2026-11-17）
 *
 * 真实缺陷：`/api/dashboard/moderation` 在 VRChat 端点失败时返回
 *   { blocked: null, muted: null }
 * （实测 /auth/user/blocked 与 /auth/user/muted 稳定 404，VRChat 已改端点）
 *
 * 而前端写 `(r && r.blocked) || []` 把 null 变成 [] ⇒ 界面显示「暂无屏蔽记录」，
 * 把「接口不可用」说成「你没有屏蔽任何人」。
 *
 * 判据：
 *   1. load 里必须区分 null / undefined 与 []
 *   2. null 时必须走错误态（loadErr），不得写正常态
 *   3. 错误态必须排在空态之前且带重试
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/ModerationView.vue'), 'utf8');

describe('null 与空数组的语义区分', () => {
  it('load 必须显式判断 null / undefined', () => {
    const body = (src.match(/async function load\(\)[\s\S]*?\n\}/) || [, ''])[0];
    expect(body.length, 'load() 解析失败').toBeGreaterThan(200);
    expect(body, '缺 null 判断').toMatch(/r\.blocked === null/);
    // ⚠️ 只查「=== null 存在」不够（2026-11-17 变异实测）：把 `if (bNull && mNull)` 改成
    // `if (false)` 后，判断语句仍在源码里 ⇒ 测试绿，但行为已失效。
    // 必须断言那个 if 真的用了这两个变量。
    expect(body, 'null 分支的 if 未真正使用 bNull/mNull').toMatch(/if \(bNull && mNull\)/);
    expect(body, '缺 undefined 判断').toMatch(/r\.blocked === undefined/);
  });

  it('全都为 null 时必须写 loadErr（不得静默写空数组）', () => {
    const body = (src.match(/async function load\(\)[\s\S]*?\n\}/) || [, ''])[0];
    expect(body, '缺 loadErr 赋值').toMatch(/loadErr\.value = 'VRChat 屏蔽/);
    // 反向：null 分支必须 return（不能继续往下写空数组）
    expect(body, 'null 分支未 return').toMatch(/loadErr\.value = '[^']+';\s*\n\s*return;/);
  });

  it('错误态必须排在空态之前且带重试', () => {
    const iErr = src.indexOf('v-else-if="loadErr"');
    const iEmpty = src.indexOf('v-else-if="!list.length"');
    expect(iErr, '缺错误态').toBeGreaterThan(-1);
    expect(iEmpty, '缺空态').toBeGreaterThan(-1);
    expect(iErr, '错误态排在空态之后（永远走不到）').toBeLessThan(iEmpty);
    const block = src.slice(iErr, iErr + 420);
    expect(block, '错误态缺重试按钮').toContain('label="重试"');
  });
});