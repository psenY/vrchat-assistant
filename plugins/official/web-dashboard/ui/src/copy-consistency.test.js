// @vitest-environment happy-dom
/**
 * copy-consistency.test.js —— 同一功能在不同弹窗的文案必须一致（2026-11-17）
 *
 * 真实缺陷（第 64 轮）：UserDialog 的 tab 叫「原始 JSON」，WorldDialog 叫「原始 JSON 信息」。
 * 同一个功能（给开发者看原始数据）在两处两个名字 —— 用户在两处看到会以为是不同的东西。
 *
 * 判据：
 *   1. UserDialog 与 WorldDialog 的 JSON tab 必须同名
 *   2. 反向断言：两处都真的找到了这个 tab（防解析失败）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

describe('同功能文案一致', () => {
  // 反向断言：两个文件都要真的读到内容（防路径失效时两个 match 都返回 null，
  // 而 toBeTruthy 恰好因为 null 报错、看起来"通过"了但原因是错的）。
  it('两个文件都能解析到（防判据失效）', () => {
    const ud = readFileSync(path.join(SRC, 'components/UserDialog.vue'), 'utf8');
    const wd = readFileSync(path.join(SRC, 'components/WorldDialog.vue'), 'utf8');
    expect(ud.length, 'UserDialog.vue 内容异常偏少').toBeGreaterThan(5000);
    expect(wd.length, 'WorldDialog.vue 内容异常偏少').toBeGreaterThan(5000);
    expect(ud.match(/<Tab value="json">/), 'UserDialog 无 JSON tab').toBeTruthy();
    expect(wd.match(/<Tab value="json">/), 'WorldDialog 无 JSON tab').toBeTruthy();
  });

  it('两个弹窗的 JSON tab 必须同名', () => {
    const ud = readFileSync(path.join(SRC, 'components/UserDialog.vue'), 'utf8');
    const wd = readFileSync(path.join(SRC, 'components/WorldDialog.vue'), 'utf8');
    const udTab = ud.match(/<Tab value="json">([^<]+)<\/Tab>/);
    const wdTab = wd.match(/<Tab value="json">([^<]+)<\/Tab>/);
    expect(udTab, 'UserDialog 找不到 JSON tab ⇒ 判据失效').toBeTruthy();
    expect(wdTab, 'WorldDialog 找不到 JSON tab ⇒ 判据失效').toBeTruthy();
    expect(wdTab[1], '两处 JSON tab 文案不一致：UserDialog「' + udTab[1] + '」vs WorldDialog「' + wdTab[1] + '」')
      .toBe(udTab[1]);
  });
});