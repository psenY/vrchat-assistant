// @vitest-environment node
// 日志页切筛选不得丢请求（2026-11-24）
//
// 原来 load() 用 loading 全局互斥：加载中再切来源/级别，那次请求被直接丢弃且不重试，
// 用户切了筛选却还看着旧列表。改为请求序号守卫。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const vue = readFileSync(path.join(SRC, 'views', 'LogsView.vue'), 'utf8');

describe('日志页的请求序号', () => {
  it('不再用 loading 全局互斥', () => {
    expect(vue, 'still global mutex').not.toContain('if (loading.value) return;');
    expect(vue, 'no seq').toMatch(/let loadSeq = 0/);
  });
  it('写入、catch、finally 都要比对序号', () => {
    const body = vue.slice(vue.indexOf('async function load()')).slice(0, 2400);
    // 2026-11-24 实测校准：`!==` 只有 3 处（db 写入 / logger 写入 / catch），
    // finally 用的是 `===`。上一版把阈值写成 4 导致恒红；正确口径是 3 + 1。
    const eq = (body.match(/mySeq !== loadSeq/g) || []).length;
    const fin = (body.match(/mySeq === loadSeq\) loading\.value = false/g) || []).length;
    expect(eq, '过期判定应覆盖 db 写入 / logger 写入 / catch 三处').toBeGreaterThanOrEqual(3);
    expect(fin, 'finally 未比对序号（旧请求会把 loading 收掉，界面卡在加载态）').toBe(1);
  });
  it('reverse: readable', () => {
    expect(vue.length).toBeGreaterThan(3000);
    expect(vue).toContain('async function load()');
  });
});
