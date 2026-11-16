// @vitest-environment happy-dom
/**
 * dialog-width-consistency.test.js —— 双端弹窗宽度策略（2026-11-17）
 *
 * 真实问题：5 个 Dialog 的宽度表达式里，窄屏兜底比例混用 94vw 与 95vw：
 *   AvatarDialog / GroupDialog / InstanceDialog → 94vw
 *   UserDialog / WorldDialog                    → 95vw
 *
 * 实测 390px 视口：94vw = 366px（边距 12px）、95vw = 370px（边距 10px）。
 * 10px 边距在圆角弹窗上几乎贴边，手指从屏幕边缘滑动容易误触，且同站两套边距。
 *
 * 判据：
 *   1. 所有 Dialog 的窄屏兜底必须用同一个 vw 值
 *   2. 该值必须 ≤ 93vw（保证 ≥ 13px 边距 @390px）
 *   3. 必须用 min(px, vw) 形式（避免大屏被拉满）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.vue')) out.push(p);
  }
  return out;
}

/** 抓每个 Dialog 组件里 width: 'min(Xpx, Yvw)' 形态 */
function widths() {
  const out = [];
  for (const f of walk(SRC)) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/width:\s*'min\((\d+)px,\s*(\d+)vw\)'/g)) {
      out.push({ file: path.relative(SRC, f), maxPx: Number(m[1]), vw: Number(m[2]) });
    }
  }
  return out;
}

const list = widths();

describe('弹窗宽度策略', () => {
  it('至少扫到 4 个弹窗宽度（防止用例静默失效）', () => {
    expect(list.length).toBeGreaterThanOrEqual(4);
  });

  it('所有弹窗的窄屏兜底 vw 必须一致', () => {
    const vals = [...new Set(list.map((x) => x.vw))];
    expect(vals, '混用会导致不同弹窗在手机上边距不同：' + JSON.stringify(list)).toHaveLength(1);
  });

  it('窄屏兜底必须 ≤ 93vw（390px 下留出 ≥ 13px 边距）', () => {
    const bad = list.filter((x) => x.vw > 93);
    expect(bad, '边距过小，手指从屏幕边缘滑动易误触').toEqual([]);
  });

  it('必须用 min(px, vw) 形式（大屏不被拉满）', () => {
    // widths() 的 regex 本身就要求 min(..px, ..vw)，这里断言每个都拿到了 maxPx
    const bad = list.filter((x) => !x.maxPx || x.maxPx < 300);
    expect(bad, '缺少合理的大屏上限').toEqual([]);
  });
});
