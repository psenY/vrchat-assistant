// @vitest-environment happy-dom
/**
 * confirm-label-action.test.js —— 确认弹窗的按钮文案必须是「具体动作」（2026-11-17）
 *
 * 背景：全仓 7 处破坏性操作确认弹窗，acceptLabel 有两种写法：
 *   具体动作：「取消收藏」（2 处）、「删除」、「移除」
 *   泛泛确认：「确认」（ModerationView 的解除屏蔽）
 *
 * 「确认」不告诉用户点下去会发生什么；而「解除」直接说明动作。
 * 第 72 轮统一为具体动作。
 *
 * 判据：
 *   1. 所有 confirm 调用的 acceptLabel 不得是「确认」
 *   2. 反向断言：必须真的扫到 ≥5 个 confirm 调用（防解析失败）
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

describe('确认弹窗按钮文案', () => {
  it('acceptLabel 必须是具体动作，不能是「确认」', () => {
    const bad = [];
    let checked = 0;
    for (const p of walk(SRC)) {
      const rel = path.relative(SRC, p);
      const src = readFileSync(p, 'utf8');
      for (const m of src.matchAll(/acceptLabel:\s*'([^']+)'/g)) {
        checked++;
        if (m[1] === '确认' || m[1] === '确定' || m[1] === 'OK') {
          const line = src.slice(0, m.index).split('\n').length;
          bad.push(rel + ':' + line + '  acceptLabel=「' + m[1] + '」');
        }
      }
    }
    expect(checked, '扫到的 confirm 调用异常偏少 ⇒ 判据失效').toBeGreaterThanOrEqual(5);
    expect(bad, '这些确认弹窗的按钮只写「确认」，不说明动作:\n' + bad.join('\n')).toEqual([]);
  });
});