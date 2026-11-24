// @vitest-environment node
// 界面上不得直接渲染 undefined（2026-11-24）
//
// 实测（本地构建 + 空数据夹具）：群组页头部读作「共 undefined 个 · 点击打开群组详情」，
// X 推荐页读作「… · 共 undefined 个」。原因都是把后端没返回的计数字段直接拼进模板：
//   {{ data ? '共 ' + data.count + ' 个' : '' }}   ← data 存在但 count 缺失
// 用户看到的是技术词 undefined，而不是「0 个」或干脆不显示。
//
// 判据：模板里出现 data.<字段> 直接拼进字符串时，该字段必须走兜底（?? / || / Number() !== ）
// 或者用 v-if 保证存在。这里只钉已经修掉的两处，避免回退。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(path.join(SRC, 'views', f), 'utf8');

describe('计数缺失时的兜底', () => {
  it('群组页计数字段缺失时不渲染 undefined', () => {
    const s = read('GroupsView.vue');
    // 直接拼原始字段（无 Number.isFinite 包裹）才算缺陷；现在的写法是
    // '共 ' + data.count，但外层已用 Number.isFinite(Number(...)) 守卫。
    expect(s, '仍直接拼 data.count 且无兜底').not.toMatch(/\{\{ data \? '共 ' \+ data\.count/);
    expect(s, '缺 Number.isFinite 兜底').toMatch(/Number\.isFinite/);
  });

  it('X 推荐页计数字段缺失时不渲染 undefined', () => {
    const s = read('XWorldsView.vue');
    expect(s, '仍直接拼 data.total 且无兜底').not.toMatch(/\{\{ data \? ' · 共 ' \+ data\.total/);
    expect(s, '缺 Number.isFinite 兜底').toMatch(/Number\.isFinite/);
  });

  it('反向断言：两个文件都被读到（防路径写错导致空转）', () => {
    for (const f of ['GroupsView.vue', 'XWorldsView.vue']) {
      expect(read(f).length, f + ' 内容异常短').toBeGreaterThan(3000);
    }
  });
});
