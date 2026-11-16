// @vitest-environment happy-dom
/**
 * title-wording.test.js —— title 属性文案规范（2026-11-17）
 *
 * 规范：title 写「动作 + 对象」，**不带「点击」前缀**。
 * 理由：
 *   ① 鼠标悬停本身就是「可点」的暗示，写「点击查看原图」是冗余；
 *   ② 键盘用户看到 title 时已经在焦点上，同样不需要「点击」这个具体设备词；
 *   ③ 全站 31 处纯动作型 vs 14 处「点击…」型 —— 统一到多数派。
 *
 * 判据：title 属性的字面量里不得出现「点击」。
 * 允许例外：title 描述的是**说明性文字**而非操作（如「单击/双击的区别」），登记在此。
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

describe('title 文案规范', () => {
  it('title 字面量里不得出现「点击」（悬停本身已暗示可点）', () => {
    const bad = [];
    for (const f of walk(SRC)) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/title="([^"]*)"/g)) {
        if (m[1].includes('点击')) {
          bad.push(path.relative(SRC, f) + '  title="' + m[1].slice(0, 50) + '"');
        }
      }
    }
    expect(bad, '这些 title 用了「点击」前缀（应改为直接写动作）:\n' + bad.join('\n')).toEqual([]);
  });

  it('至少扫到 50 个 title（防止判据因写法变化静默失效）', () => {
    let n = 0;
    for (const f of walk(SRC)) {
      const src = readFileSync(f, 'utf8');
      n += [...src.matchAll(/title="[^"]*"/g)].length;
    }
    expect(n, 'title 数量异常偏少 ⇒ 可能全部改成绑定写法，判据失效').toBeGreaterThanOrEqual(50);
  });
});
