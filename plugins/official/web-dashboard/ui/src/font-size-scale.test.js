// @vitest-environment happy-dom
/**
 * font-size-scale.test.js —— 字号必须收敛在有限档位（2026-11-17）
 *
 * 现状扫描（全仓 22 种取值，含 8/9/9.5/10/10.5/11/11.5/12/12.5/13/13.5 共 11 档密集区）：
 *
 *   8px    2 处   9px   17 处   9.5px  2 处
 *   10px  55 处  10.5px 27 处  11px  112 处
 *   11.5px 13 处 12px  63 处   12.5px 31 处  13px 39 处
 *
 * 这些「半像素递增」（10.5 / 11.5 / 12.5 / 13.5）在 1x 屏上肉眼几乎无差别，
 * 却让「这个位置该用多大字」失去参照 —— 新增一处时只能凭感觉挑一个。
 *
 * 但**不能一刀切收编**：360px 实测 <10px 文字为 0 处（说明移动端已处理），
 * 而现有档位是长期演进的结果，强行合并会大面积改版式，风险远超收益。
 *
 * 所以本护栏只做两件事：
 *   1. 锁住**上限**：不允许新增比现有最小更小的字号（防止继续往下飘）
 *   2. 锁住**档位数**：新增字号档位必须显式更新这里的数字（迫使考虑复用）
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
    else if (/\.(vue|css)$/.test(name) && !name.endsWith('.test.js')) out.push(p);
  }
  return out;
}

/** 收集所有 font-size 取值（剥注释，只取样式块） */
function fontSizes() {
  const set = new Map();
  for (const p of walk(SRC)) {
    const s = readFileSync(p, 'utf8');
    const blocks = [...s.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
    const css = (blocks.length ? blocks.join('\n') : (p.endsWith('.css') ? s : '')).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of css.matchAll(/font-size:\s*([0-9.]+)px/g)) {
      const v = parseFloat(m[1]);
      if (!set.has(v)) set.set(v, path.relative(SRC, p));
    }
  }
  return set;
}

describe('字号档位', () => {
  it('不得出现比 8px 更小的字号（继续往下飘会让移动端不可读）', () => {
    const sizes = fontSizes();
    expect(sizes.size, '一个字号都没解析到 ⇒ 判据失效').toBeGreaterThanOrEqual(10);
    const tooSmall = [...sizes.entries()].filter(([v]) => v < 8).map(([v, f]) => v + 'px @ ' + f);
    expect(tooSmall, '出现 <8px 字号:\n' + tooSmall.join('\n')).toEqual([]);
  });

  it('字号档位数不得增加（新增档位需显式更新本数字）', () => {
    // 基线：2026-11-17 实测 22 种。新增档位说明又引入了新的「半像素递增」，
    // 应优先复用现有档位；确实需要时把这里的 22 改成新值并说明理由。
    const sizes = fontSizes();
    expect(sizes.size, '字号档位数从 22 增加了（' + sizes.size + '）—— 优先复用现有档位').toBeLessThanOrEqual(22);
  });
});