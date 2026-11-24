// @vitest-environment node
// 自定义 header 插槽的弹窗必须自带可访问名（2026-11-24）
//
// PrimeVue Dialog 用 aria-labelledby=headerId 指向 .p-dialog-header，但用 #header 插槽
// 完全替换头部时，那个 id 落不到任何元素上（实测 UserDialog：
// aria-labelledby='pv_id_13_header'，header 元素 id 为空 ⇒ 读屏只知道「对话框」）。
// 修法：两个用 #header 的弹窗都显式指定 aria-labelledby 指向真实名字元素。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(path.join(SRC, 'components', f), 'utf8');

describe('弹窗的可访问名', () => {
  it('UserDialog 的 aria-labelledby 指向用户名元素', () => {
    const s = read('UserDialog.vue');
    expect(s, 'UserDialog 未显式指定 aria-labelledby').toMatch(/<Dialog[\s\S]{0,400}aria-labelledby="'ud-title-'/);
    expect(s, '缺 id 与之对应').toMatch(/:id="'ud-title-'/);
  });

  it('WorldDialog 的 aria-labelledby 指向世界名元素', () => {
    const s = read('WorldDialog.vue');
    expect(s, 'WorldDialog 未指定 aria-labelledby').toMatch(/<Dialog[\s\S]{0,400}aria-labelledby="wd-title-text"/);
    expect(s, '缺 id="wd-title-text"').toContain('id="wd-title-text"');
  });

  it('反向断言：两个文件都被读到（防路径写错导致空转）', () => {
    for (const f of ['UserDialog.vue', 'WorldDialog.vue']) {
      expect(read(f).length, f + ' 内容异常短').toBeGreaterThan(3000);
    }
  });
});
