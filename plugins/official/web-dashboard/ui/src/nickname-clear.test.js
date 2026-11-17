// @vitest-environment node
//
// nickname-clear.test.js —— 空昵称必须能清除（2026-11-17 第 140 轮）
//
// 真实缺陷（实测复现）：
//
//   1. POST /api/dashboard/nickname { nickname: '' }
//      → 500 {"error":"Internal Server Error","message":"nickname is required"}
//   2. 而旧版前端 client/js/app.js 的 UI 文案是「输入本地备注（留空清除）」
//      ⇒ 前端承诺「留空清除」，后端拒绝 ⇒ 功能不存在
//   3. 后果：仓库里**永远清不掉**一条昵称。实测时我写入一条测试昵称后清不掉，
//      数据残留，直到修了这个才删掉。
//
// 修法：handleSetNickname 里空串/纯空白 ⇒ DELETE，非空 ⇒ upsert。
//
// 判据（解析源码，因为 handleSetNickname 依赖 ctx 单例无法直接调）：
//   1. 不得再有 `if (!nickname) throw` 这种「空串即错误」的拦截
//   2. 必须有 DELETE FROM nicknames 分支
//   3. 必须 trim（纯空白也应视为清除）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const misc = readFileSync(path.join(REPO, 'core/tools/misc.js'), 'utf8');

describe('空昵称可清除', () => {
  it('不得再有「nickname is required」的拦截', () => {
    expect(misc.length, 'misc.js 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(10000);
    expect(misc, '空串仍被拒绝 ⇒ 昵称永远清不掉').not.toMatch(/if \(!nickname\) throw new Error\('nickname is required'\)/);
  });

  it('DELETE 分支必须可达（不能只存在）', () => {
    const idx = misc.indexOf('export function handleSetNickname');
    expect(idx, '找不到 handleSetNickname').toBeGreaterThan(-1);
    const body = misc.slice(idx, idx + 1200);
    const delIdx = body.search(/DELETE FROM nicknames/i);
    expect(delIdx, '缺删除分支（空串无法清除）').toBeGreaterThan(-1);
    const trimIdx = body.indexOf('.trim()');
    expect(trimIdx, '缺 trim').toBeGreaterThan(-1);
    // DELETE 必须在 trim 之后（即：先算出 name 再判断空）
    expect(delIdx, 'DELETE 在 trim 之前 ⇒ 那段是死代码').toBeGreaterThan(trimIdx);
    // trim 与 DELETE 之间不得有抛错（否则空串永远到不了 DELETE）
    const between = body.slice(trimIdx, delIdx);
    expect(between, '在 trim 与 DELETE 之间抛错 ⇒ 空串无法清除').not.toMatch(/throw\s+new\s+Error/);
    // 且 trim 之前不得有无条件抛错（否则空串永远到不了 trim）
    const head = body.slice(0, trimIdx);
    const unconditionalThrows = head.split('\n').filter((l) => /^\s*throw\s+new\s+Error/.test(l));
    expect(unconditionalThrows, 'trim 之前有无条件抛错 ⇒ 空串无法到达清除逻辑: ' + unconditionalThrows.join(' / ')).toEqual([]);
  });

  it('必须 trim（纯空白也应视为清除）', () => {
    const idx = misc.indexOf('export function handleSetNickname');
    const body = misc.slice(idx, idx + 1200);
    expect(body, '缺 trim ⇒ 传 "   " 会写进一条空白昵称').toMatch(/\.trim\(\)/);
  });
});