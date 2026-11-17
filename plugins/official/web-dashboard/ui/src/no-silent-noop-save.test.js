// @vitest-environment node
/**
 * no-silent-noop-save.test.js —— 保存类操作不得「点了没反应」（2026-11-17 第 120 轮）
 *
 * 真实缺陷（FavoritesView.saveGroup）：
 *
 * ```js
 * if (!body.displayName && !body.visibility) { grpBusy.value = false; return; }
 * ```
 *
 * 用户点了「保存」但既没填新名称、也没选可见性时，函数**静默返回**：
 * 按钮无 loading、无 toast、界面毫无变化 ⇒ 看起来像「按钮坏了」。
 *
 * 修法：改成明确的提示。
 *
 * 判据：
 *   1. 该分支必须存在 toast 提示
 *   2. 反向断言：提示必须在 post 之前（提交后才提示等于没提示）
 *   3. 不得再出现「置 busy=false 后直接 return」的静默形态
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/FavoritesView.vue'), 'utf8');

describe('保存操作不得静默无反应', () => {
  it('空操作分支必须给提示', () => {
    expect(src.length, 'FavoritesView.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(4000);
    const idx = src.indexOf('async function saveGroup');
    expect(idx, '找不到 saveGroup').toBeGreaterThan(-1);
    const body = src.slice(idx, idx + 1200);
    const guard = body.indexOf('!body.displayName && !body.visibility');
    expect(guard, '缺空操作判断').toBeGreaterThan(-1);
    // 该分支内必须有 toast
    // 2026-11-17 第 120 轮（变异自证时发现）：不能只看「guard 之后 300 字符内有没有 toast」——
    // 该分支后面紧跟着 `toast('收藏夹已更新')`，删掉分支内的 toast 仍会命中那里 ⇒ 误判通过。
    // 必须精确取「if (...) { ... }」的块内内容（花括号配对）。
    const braceStart = body.indexOf('{', guard);
    expect(braceStart, '找不到 if 的左花括号').toBeGreaterThan(-1);
    let depth = 0;
    let end = -1;
    for (let i = braceStart; i < body.length; i++) {
      if (body[i] === '{') depth += 1;
      else if (body[i] === '}') {
        depth -= 1;
        if (depth === 0) { end = i; break; }
      }
    }
    expect(end, '找不到 if 的右花括号').toBeGreaterThan(braceStart);
    const block = body.slice(braceStart, end + 1);
    expect(block.length, '分支块异常偏小 ⇒ 判据失效').toBeGreaterThan(10);
    expect(block, '空操作分支必须 toast 提示（否则用户以为按钮坏了）').toMatch(/toast\(/);
  });

  it('反向断言：提示必须在 post 之前', () => {
    const idx = src.indexOf('async function saveGroup');
    const body = src.slice(idx, idx + 1200);
    const guard = body.indexOf('!body.displayName && !body.visibility');
    const post = body.indexOf("post('/api/dashboard/favorites/group'");
    expect(post, '找不到 post').toBeGreaterThan(-1);
    expect(guard, '空操作判断必须在 post 之前').toBeLessThan(post);
  });

  it('不得再出现「置 busy=false 后直接 return」的静默形态', () => {
    // 精确匹配原缺陷写法（第 120 轮修掉的那个）
    expect(src, '静默 return 形态重新出现').not.toMatch(/grpBusy\.value = false;\s*return;/);
  });
});