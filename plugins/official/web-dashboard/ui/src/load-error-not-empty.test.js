// @vitest-environment happy-dom
/**
 * load-error-not-empty.test.js —— 加载失败不得写成空数据（2026-11-17 第 101 轮）
 *
 * 真实缺陷（3 处，第 101 轮逐个查 catch 块发现）：
 *
 *   XWorldsView        catch: data.value = { worlds: [], creators: [] }
 *   AnnouncementsView  catch: data.value = { announcements: [] }
 *   EventsView         catch: data.value = { events: [] }
 *
 * 后果：加载失败后模板显示「暂无 X」——用户以为**自己确实没有**这些东西。
 * 与第 54 轮 FavoritesView（世界收藏实测 `signal timed out` 却显示「暂无收藏世界」）
 * 是同一形态。
 *
 * 修法：加 `loadErr` 状态，模板在**空态之前**插入可重试的错误块。
 *
 * 已验证正确的形态（作为对照，不改）：
 *   TrackedView / NotificationsView / WorldsView / LogsView
 *     catch: `items.value = items.value || []`  ← 保持旧值，不会造成假空态
 *   RecommendView
 *     catch: `data.value = null`  ← null 与 [] 在模板里已区分
 *
 * 判据：
 *   1. 三个视图的 catch 块不得把 data 设成空数组/空对象
 *   2. 必须有 loadErr 状态且模板里有对应错误块
 *   3. 反向断言：错误块必须在空态**之前**（否则永远看不到）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(path.join(SRC, 'views', f), 'utf8');

const CASES = [
  ['XWorldsView.vue', /data\.value = \{ worlds: \[\], creators: \[\] \}/, 'loadErr'],
  ['AnnouncementsView.vue', /data\.value = \{ announcements: \[\] \}/, 'loadErr'],
  ['EventsView.vue', /data\.value = \{ events: \[\] \}/, 'loadErr'],
];

describe('加载失败不得写成空数据', () => {
  for (const [file, emptyPattern, stateName] of CASES) {
    it(file + ' 的 catch 不得把 data 设成空', () => {
      const src = read(file);
      expect(src.length, file + ' 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(2000);
      // 从代码里剥注释再断言（第 78 轮教训：注释会误命中）
      const code = src.replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(code, file + ' 的 catch 仍把 data 设成空（会把失败显示成「暂无」）').not.toMatch(emptyPattern);
      expect(code, file + ' 缺 ' + stateName + ' 状态').toMatch(new RegExp('const ' + stateName + ' = ref'));
    });

    it(file + ' 的错误块必须在空态之前', () => {
      const src = read(file);
      const errIdx = src.indexOf(stateName + ' &&');
      expect(errIdx, file + ' 模板里没有 ' + stateName + ' 错误块').toBeGreaterThan(-1);
      // ⚠️ 不能取「第一个 class="empty"」——EventsView 有两个空态（日历 / 社区活动），
      // 错误块对应的是后者。改为：错误块之后必须**紧跟**一个空态（中间不超过 600 字符）。
      const after = src.slice(errIdx);
      const emptyAfter = after.indexOf('class="empty"');
      expect(emptyAfter, file + ' 的错误块后面没有空态（结构异常）').toBeGreaterThan(-1);
      expect(emptyAfter, file + ' 的错误块与空态相隔 ' + emptyAfter + ' 字符（应紧邻）').toBeLessThan(600);
    });
  }
});