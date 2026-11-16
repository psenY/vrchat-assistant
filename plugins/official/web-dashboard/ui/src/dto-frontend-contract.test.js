// @vitest-environment happy-dom
/**
 * dto-frontend-contract.test.js —— 后端 DTO 字段与前端读取必须对得上（2026-11-17）
 *
 * 前几轮用「模板实际访问 × 默认值常量」求差集抓到了 profile 缺字段（第 32 轮）。
 * 这一轮把它推到源头：**后端 DTO 提供了哪些字段，前端有没有真的在读；
 * 前端读的字段，后端有没有真的给。**
 *
 * 做法：从 `core/dashboard-services.js` 里 dashboard.userProfile 的 return 对象
 * 提取顶层字段，与 UserDialog.vue 模板里的 profile.xxx 求差集。
 *
 * 判据（双向）：
 *   1. 前端读的每个 profile 字段，后端必须提供（否则永远 undefined）
 *   2. 反向断言：两边都能扫到足够多的字段（防解析失败后静默通过）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');   // 仓库根

const svc = readFileSync(path.join(REPO, 'core/dashboard-services.js'), 'utf8');
const dlg = readFileSync(path.join(SRC, 'components/UserDialog.vue'), 'utf8');

/** 从 userProfile 服务的 return 对象里取顶层字段名 */
function backendFields() {
  const i = svc.indexOf('const userProfileCache');
  expect(i, '找不到 userProfile 服务').toBeGreaterThan(-1);
  const seg = svc.slice(i, i + 14000);
  const k = seg.indexOf('return {\n      user,');
  if (k < 0) return [];
  const tail = seg.slice(k, k + 2000);
  const end = tail.indexOf('\n    };');
  const body = end > 0 ? tail.slice(0, end) : tail;
  return [...body.matchAll(/^      (\w+)[,:]/gm)].map((m) => m[1]);
}

/** 模板里读取的 profile 字段 */
function frontendFields() {
  const tpl = (dlg.match(/<template>([\s\S]*)<\/template>/) || [, ''])[1];
  return [...new Set([...tpl.matchAll(/profile\.([a-zA-Z]\w*)/g)].map((m) => m[1]))];
}

describe('后端 DTO × 前端读取', () => {
  it('两端字段都能解析到（防判据失效）', () => {
    expect(backendFields().length, '后端字段解析失败').toBeGreaterThanOrEqual(8);
    expect(frontendFields().length, '前端字段解析失败').toBeGreaterThanOrEqual(5);
  });

  it('前端读的每个 profile 字段后端都必须提供', () => {
    const be = new Set(backendFields());
    const fe = frontendFields();
    // stats 是嵌套对象，模板里通过 profile.stats.xxx 访问，顶层只判断 stats
    const missing = fe.filter((f) => !be.has(f));
    expect(missing, '这些字段前端在读但后端不提供，永远是 undefined: ' + missing.join(', ')).toEqual([]);
  });
});