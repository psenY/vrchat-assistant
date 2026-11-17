// @vitest-environment happy-dom
/**
 * ellipsis-needs-title.test.js —— 会被截断的动态文本必须有 title（2026-11-17）
 *
 * 判据来源：第 78 轮扫描「text-overflow: ellipsis 的元素有没有 title」。
 * 截断后看不到全文，而 title 是鼠标悬停时唯一的兜底（也是读屏的第二来源）。
 *
 * **不能一刀切全要求**（第 78 轮实测 54 处，逐个分类）：
 *   · 定长机器串（eventId / avatarId / location）→ 用户要复制，不需要看全文 ⇒ 豁免
 *   · 已经很短的字面量（'未知模型'、'已更换'）→ 不会截断 ⇒ 豁免
 *   · 动态数据（模型名 / 昵称 / 状态文本 / 摘要 / 角色名 / 未知内容）→ **必须 title**
 *
 * 判据只锁「必须有的那几类」，避免变成噪音护栏。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const feed = readFileSync(path.join(SRC, 'views/FeedView.vue'), 'utf8');

describe('截断文本的 title', () => {
  it('FeedView 的动态 ellipsis 字段都必须有 title', () => {
    expect(feed.length, 'FeedView.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(10000);
    // 这些字段的内容长度不可控，必须在截断时能看到全文
    const must = [
      ['x.avatarName', /<b class="ed-ellip" :title="x\.avatarName[^"]*"[^>]*>\{\{ x\.avatarName/],
      ['x.senderUsername', /:title="x\.senderUsername"/],
      // ⚠️ 必须锚定「ed-ellip + :title」组合：`:title="x.summary"` 在 L488 的 .sdesc 上也有，
      // 只查裸的 :title 会被那一处满足 ⇒ 删掉 ed-ellip 那处仍然绿（第 78 轮变异实测）。
      ['x.summary', /class="ed-ellip" :title="x\.summary"/],
      ['x.roleName', /:title="x\.roleName"/],
      ['x.unknownContent', /:title="x\.unknownContent"/],
    ];
    const missing = must.filter(([, re]) => !re.test(feed)).map(([n]) => n);
    expect(missing, '这些动态字段截断后看不到全文: ' + missing.join(', ')).toEqual([]);
  });

  it('反向断言：.ed-ellip 元素数量合理（防整块被删）', () => {
    const n = [...feed.matchAll(/class="ed-ellip"/g)].length;
    expect(n, '.ed-ellip 数量异常（应为 10），实际 ' + n).toBe(10);
  });
});