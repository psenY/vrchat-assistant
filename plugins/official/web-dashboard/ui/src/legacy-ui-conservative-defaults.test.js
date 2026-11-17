// @vitest-environment node
//
// legacy-ui-conservative-defaults.test.js —— 显示类判据不得默认「更宽松的声明」（2026-11-17 第 144 轮）
//
// 起因：扫全仓的「默认成功」类判据（`x !== false`），找到旧版 UI 的一处：
//
//   <b>{{ group.isPublic !== false ? '公开' : '私密' }}</b>
//
// `isPublic` 字段缺失时，`undefined !== false` = true ⇒ 显示「公开」。
// 而 VRChat 的群组**默认是私密**，字段缺失应当按私密显示（保守默认）。
// 显示「公开」是更宽松的声明，会误导用户。
//
// 新 UI（ui/）不显示这一项，所以此缺陷只在 `?legacy=1` 回退模式可见 ——
// 但 legacy 路径仍在服务（index.js 的 `/dashboard?legacy=1`），是活代码。
//
// 判据：
//   1. 不得出现 `isPublic !== false` 这种「字段缺失即公开」的判据
//   2. 反向断言：legacy 路径仍存在（不能靠删功能绕过）

import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const PLUG = path.join(REPO, 'plugins/official/web-dashboard');

describe('legacy UI 的保守默认', () => {
  it('公开状态不得「字段缺失即公开」', () => {
    const f = path.join(PLUG, 'client/js/vue/dialogs.js');
    expect(existsSync(f), 'dialogs.js 不存在（legacy 被删了？）').toBe(true);
    const src = readFileSync(f, 'utf8');
    expect(src.length, '内容异常偏少 ⇒ 判据失效').toBeGreaterThan(1000);
    expect(src, 'isPublic 缺失时仍显示「公开」（应保守显示私密）').not.toMatch(/isPublic\s*!==\s*false/);
    expect(src, '应改为显式 === true').toMatch(/isPublic\s*===\s*true/);
  });

  it('反向断言：legacy 回退路径仍存在（不能靠删功能绕过）', () => {
    const idx = readFileSync(path.join(PLUG, 'index.js'), 'utf8');
    expect(idx, 'legacy 回退被删了 ⇒ 这条护栏失去意义').toMatch(/legacy/);
  });
});