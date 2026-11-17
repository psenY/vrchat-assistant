// @vitest-environment happy-dom
/**
 * error-state-before-empty.test.js —— 有「空态」的列表必须有「错误态」，且错误态在前（2026-11-17）
 *
 * 真实缺陷：收藏页三个 tab 此前只有「暂无收藏世界/模型/好友」的空态。
 * 加载失败时 toast 闪一下，关掉后界面回到空态 —— 把「加载失败」说成「你确实没有收藏」。
 *
 * 这比「什么都不显示」更糟：用户会去检查自己是不是真的没收藏，而不是去重试。
 *
 * 判据：
 *   1. 每个有 .empty 空态的 TabPanel，必须也有错误态（errs.xxx + 重试按钮）
 *   2. 错误态的 v-else-if 必须排在空态**之前**（否则永远走不到）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/FavoritesView.vue'), 'utf8');

describe('收藏页三态顺序', () => {
  it('三个 tab 都必须在空态之前有可重试的错误态', () => {
    for (const key of ['worlds', 'avatars', 'friends']) {
      const iErr = src.indexOf(`errs.${key} && !${key}`);
      const iEmpty = src.indexOf(`!${key}.length`);
      expect(iErr, key + ' 缺错误态').toBeGreaterThan(-1);
      expect(iEmpty, key + ' 缺空态').toBeGreaterThan(-1);
      expect(iErr, key + ' 的错误态排在空态之后（永远走不到）').toBeLessThan(iEmpty);
    }
  });

  it('错误态必须带重试按钮（不能只告诉用户失败）', () => {
    const blocks = [...src.matchAll(/v-else-if="errs\.\w+ && !\w+"[\s\S]{0,400}?<\/div>/g)].map((m) => m[0]);
    expect(blocks.length, '错误态解析失败').toBe(3);
    for (const b of blocks) {
      expect(b, '错误态缺重试按钮').toContain('label="重试"');
      expect(b, '错误态缺 @click 处理器').toMatch(/@click="reload"/);
    }
  });

  it('每次 load 必须清空旧错误（否则重试成功后还显示上次的错）', () => {
    expect(src, '缺 errs 重置').toMatch(/errs\.value = \{ worlds: '', avatars: '', friends: '' \}/);
  });
});