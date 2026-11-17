// @vitest-environment happy-dom
/**
 * feed-empty-shows-filters.test.js —— 动态页空态必须说明「哪条筛选生效」（2026-11-17 第 110 轮）
 *
 * 真实缺陷：
 *
 * 动态页有 **9 个筛选条件**（类型多选 / 搜索 / 日期范围 / 仅星标 / 仅关注 / 仅我 /
 * 仅追踪 / 指定用户 / 指定世界），但空态只有 5 个分支：
 *
 *   feedOnlyWatch / feedOnlyMe / feedOnlyUser / feedOnlyTracked / 默认
 *
 * **漏了**：feedFilter（12 种类型多选）/ feedSearch / 日期范围 / feedOnlyFav / feedOnlyWorld。
 *
 * 实测：点「戳一戳」筛选（少见的类型）后，之前只看到「暂无动态」——
 * 用户不知道是自己筛太严还是真的没数据。
 *
 * 修复后实测：
 *
 *   暂无动态
 *   当前筛选：戳一戳——试试放宽条件
 *
 * 判据：
 *   1. 必须有 activeFilters computed，且覆盖 类型/搜索/日期/星标/世界 五类
 *   2. 空态的默认分支必须引用 activeFilters
 *   3. 反向断言：4 个专属分支（Watch/Me/User/Tracked）仍保留
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/FeedView.vue'), 'utf8');

describe('动态页空态说明筛选', () => {
  it('activeFilters 必须覆盖 5 类筛选', () => {
    expect(src.length, 'FeedView.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(10000);
    const m = src.match(/const activeFilters = computed\(\(\) => \{([\s\S]*?)\n\}\);/);
    expect(m, '缺 activeFilters computed').toBeTruthy();
    const body = m[1];
    const must = ['feedFilter', 'feedSearch', 'feedDateFrom', 'feedOnlyFav', 'feedOnlyWorld'];
    const missing = must.filter((f) => !body.includes(f));
    expect(missing, 'activeFilters 漏了这些筛选: ' + missing.join(', ')).toEqual([]);
  });

  it('空态的默认分支必须引用 activeFilters', () => {
    const idx = src.indexOf('activeFilters.length');
    expect(idx, '空态未引用 activeFilters').toBeGreaterThan(-1);
    // 必须在 .empty 块内
    const emptyIdx = src.indexOf('class="empty"');
    const emptyEnd = src.indexOf('</div>', emptyIdx);
    expect(idx, 'activeFilters 不在空态块内').toBeGreaterThan(emptyIdx);
    expect(idx, 'activeFilters 不在空态块内').toBeLessThan(emptyEnd + 400);
  });

  it('反向断言：4 个专属分支仍保留', () => {
    // 2026-11-17 第 110 轮：原来用 toContain（只查存在，可被注释或 if(false) 绕过）。
    // 元护栏 guard-authoring-rules 当场抓到 ⇒ 改为断言「v-if/v-else-if 里引用了它」的完整结构。
    // ⚠️ 第一个分支是 v-if（不是 v-else-if）—— 第 110 轮实测抓到过这个细节。
    const branches = [
      ['feedOnlyWatch', 'v-if'],
      ['feedOnlyMe', 'v-else-if'],
      ['feedOnlyUser', 'v-else-if'],
      ['feedOnlyTracked', 'v-else-if'],
    ];
    for (const [f, dir] of branches) {
      const re = new RegExp(dir + '="store\.' + f + '"');
      expect(src, '专属空态分支丢失（须是 ' + dir + ' 条件，不是注释里提到）: ' + f).toMatch(re);
    }
    // 数量断言：4 个分支都在
    const matched = branches.filter(([f, dir]) => new RegExp(dir + '="store\.' + f + '"').test(src));
    expect(matched.length, '专属分支数应为 4，实际 ' + matched.length).toBe(4);
  });
});