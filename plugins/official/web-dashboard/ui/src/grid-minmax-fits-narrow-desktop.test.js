// @vitest-environment happy-dom
/**
 * grid-minmax-fits-narrow-desktop.test.js —— 所有 minmax 网格在窄桌面必须能放 2 列（2026-11-17）
 *
 * 第 84 轮修好友页：`minmax(240)+gap6` 需 486px，而 900px 桌面时 grid 只有 **442px**
 * ⇒ 掉成 1 列，卡片被拉到 442px 宽。改成 216px 后 2 列。
 *
 * 第 85 轮扫全仓，发现追踪页 `.tk-list` 是**同一个门槛错误**：
 * `minmax(240)+gap6` 需 486px，而 900px 时可用 **452px** ⇒ 同样掉成 1 列。
 *
 * 本护栏把「够不够放 2 列」变成可计算的判据：
 *   900px 桌面 → 主区 484px − padding 32 = **452px** 可用（最窄的桌面档）
 *   断言：`2 × minmax + gap ≤ 452`
 *
 * 为什么用 452 而不是逐视图实测：所有视图共用同一个 `.main-viewport`，
 * 在 900px 桌面档下可用宽度就是 452px。宽屏档更宽，自然满足。
 *
 * 例外：明确定义为「大卡片」的网格（.tw-grid 260 / .ev-detail 230 / .xw-grid 220）
 * 在窄桌面放 1 列是设计意图，登记在 ALLOW 里并写理由。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const NARROW_WIDTH = 452;   // 900px 桌面档：主区 484 − padding 32

const ALLOW = new Map([
  // 'file.vue .class': '理由'
  ['FeedView.vue .ev-detail', '事件详情键值对，2 列时每格 <235px 装不下「时间 + 长值」，设计为单列'],
  ['ToolsView.vue .tw-grid', '工具卡片有标题+描述+按钮三行，260px 是舒适下限'],
  ['XWorldsView.vue .xw-grid', '博主卡片含头像+名字+统计，220px 是舒适下限'],
]);

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.vue') && !name.endsWith('.test.js')) out.push(p);
  }
  return out;
}

describe('minmax 网格在窄桌面的列数', () => {
  it('每个 minmax 网格都必须能在 452px 内容纳 2 列（或有登记的豁免）', () => {
    const bad = [];
    let checked = 0;
    for (const p of walk(SRC)) {
      const rel = path.basename(p);
      const s = readFileSync(p, 'utf8');
      for (const m of s.matchAll(/\.([a-z][\w-]*)\s*\{[^}]*grid-template-columns:\s*repeat\((?:auto-fill|auto-fit),\s*minmax\((\d+)px[^)]*\)\)[^}]*gap:\s*(\d+)px/g)) {
        const cls = m[1], px = +m[2], gap = +m[3];
        checked++;
        const need = 2 * px + gap;
        if (need <= NARROW_WIDTH) continue;
        if (ALLOW.has(rel + ' .' + cls)) continue;
        bad.push(rel + ' .' + cls + ': 需 ' + need + 'px > ' + NARROW_WIDTH + 'px（1000px 以下掉成 1 列）');
      }
    }
    expect(checked, '一个 minmax 网格都没解析到 ⇒ 判据失效').toBeGreaterThanOrEqual(12);
    expect(bad, '这些网格在窄桌面掉成单列:\n' + bad.join('\n')).toEqual([]);
  });

  it('反向断言：豁免清单本身必须仍对得上真实代码（防登记后代码已改）', () => {
    const missing = [];
    for (const key of ALLOW.keys()) {
      const [file, cls] = key.split(' ');
      const p = path.join(SRC, 'views', file);
      const s = readFileSync(p, 'utf8');
      if (!s.includes('.' + cls.slice(1) + ' {')) missing.push(key);
    }
    expect(missing, '豁免清单里的类已不存在（应删除登记）:' + missing.join(', ')).toEqual([]);
  });
});