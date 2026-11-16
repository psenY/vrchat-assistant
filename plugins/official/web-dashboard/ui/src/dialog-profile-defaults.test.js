// @vitest-environment happy-dom
/**
 * dialog-profile-defaults.test.js —— 资料弹窗的 profile 必须有完整默认值（2026-11-17）
 *
 * 真实缺陷：`profile` 初始值是 `null`，而模板里有 31 处 `profile.xxx` 裸访问
 * （mutualFriends / groups / worlds / avatars…）。profile 为 null 时任何一次访问都抛
 * TypeError，被 App.vue 的 onErrorCaptured 兜住 → 整块换成「渲染出错」面板。
 * 用户点开弹窗、切到「共同好友」时看到的是错误而不是「加载中」或「暂无共同好友」。
 *
 * 判据：
 *   1. profile 初始值必须是对象（不能是 null）
 *   2. 必须有 EMPTY_PROFILE 常量，且模板里用到的字段都在其中
 *   3. 接口返回值必须与默认值合并（否则缺字段的响应会重新引入 undefined）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'components/UserDialog.vue'), 'utf8');

describe('资料弹窗 profile 默认值', () => {
  it('profile 不得初始化为 null', () => {
    expect(src, 'profile 仍是 null 初始化').not.toMatch(/const profile = ref\(null\)/);
    expect(src, '缺 EMPTY_PROFILE 常量').toMatch(/const EMPTY_PROFILE = \{/);
  });

  it('模板里访问的每个 profile 字段都必须在 EMPTY_PROFILE 里', () => {
    const tpl = (src.match(/<template>([\s\S]*)<\/template>/) || [, ''])[1];
    const used = new Set([...tpl.matchAll(/profile\.([a-zA-Z]\w*)/g)].map((m) => m[1]));
    expect(used.size, '模板里没扫到 profile 字段 ⇒ 判据失效').toBeGreaterThan(3);
    const block = (src.match(/const EMPTY_PROFILE = \{([\s\S]*?)\};/) || [, ''])[1];
    const declared = new Set([...block.matchAll(/^\s*([a-zA-Z]\w*)\s*:/gm)].map((m) => m[1]));
    const missing = [...used].filter((f) => !declared.has(f));
    expect(missing, '这些字段没在 EMPTY_PROFILE 里，profile 缺字段时会 undefined: ' + missing.join(', ')).toEqual([]);
  });

  it('接口返回值必须与默认值合并（不能直接赋值）', () => {
    expect(src, '接口返回值直接赋值会丢默认值').toMatch(/profile\.value = \{ \.\.\.EMPTY_PROFILE, \.\.\.\(d \|\| \{\}\) \}/);
  });
});