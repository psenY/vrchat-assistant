// @vitest-environment node
// 页脚不得中英混排（2026-11-24）
//
// 实测：页脚读出来是「AUTH ACT WS — SSE connected DB 0 运行 0 秒 24H REMOTE SERVICE」——
// 同一行里 4 个英文标签 + 1 个英文状态值，只有「运行 N 秒」是中文。
// 处置：SSE → 实时流，connected/reconnecting → 已连接/重连中，24H REMOTE SERVICE → 24 小时常驻服务。
// AUTH / WS / DB 三个保留：它们是技术缩写，中文里同样这么用。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const app = readFileSync(path.join(SRC, 'App.vue'), 'utf8');

describe('页脚文案', () => {
  it('SSE 状态必须用中文，不得是 connected / reconnecting', () => {
    expect(app, 'sseText 仍是英文').not.toMatch(/sseStatus === 'connected' \? 'connected'/);
    expect(app, '缺中文状态文案').toMatch(/\? '已连接' : '重连中'/);
  });

  it('页脚 SSE 标签与品牌文案中文化', () => {
    expect(app, 'SSE 标签未中文化').not.toContain('>SSE <b>');
    expect(app, '品牌文案仍是英文').not.toContain('24H REMOTE SERVICE');
    expect(app).toContain('24 小时常驻服务');
  });

  it('反向断言：App.vue 被读到且页脚仍在', () => {
    expect(app.length, 'App.vue 内容异常短').toBeGreaterThan(10000);
    expect(app, '找不到页脚').toContain('app-footer');
  });
});
