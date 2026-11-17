// @vitest-environment happy-dom
/**
 * dialog-parallel-load.test.js —— 弹窗的三个请求必须并发（2026-11-17）
 *
 * 生产实测（WorldDialog，同一 worldId）：
 *   world           10.003s
 *   world-history    0.123s
 *   world-instances  9.128s
 *
 * 三者都只依赖 worldId、互不依赖。串行时合计 ~19.2s 才关闭 loading；
 * 并发后理论上限 = max(三者) ≈ 10.0s。
 *
 * 判据：
 *   1. 三个请求必须由同一个 Promise.all 发起（各自一个 land() 调用）
 *   2. 不得退化成 allSettled（它要等全部 settle，等于没并行）
 *   3. 每个请求必须独立落位（单项失败不影响其它两项）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'components/WorldDialog.vue'), 'utf8');

function loadBody() {
  const i = src.indexOf('const rec = worldGuard.begin(modal.worldId)');
  const j = src.indexOf('const worldGuard = createSeqGuard()');
  return i >= 0 && j > i ? src.slice(i, j) : '';
}

describe('世界弹窗加载', () => {
  it('三个请求必须并发（不得串行 await）', () => {
    const body = loadBody();
    expect(body.length, 'load() 解析失败').toBeGreaterThan(300);
    expect(body, '缺并发发起').toContain('await Promise.all([');
    // 注意：注释里会提到 allSettled（说明为什么不用它），只查「真的调用了」。
    expect(body, '用了 allSettled（要等全部 settle）').not.toMatch(/Promise\.allSettled\(/);
    // 三个 land() 调用必须在 Promise.all 里
    // `const land = async (url, assign)` 里 land 后面跟的是空格+`=`，不匹配 \bland\(；
    // 所以这里只会数到 3 次真正调用。断言写 3 而不是 4（初版写 4 是数错了）。
    const landCalls = [...body.matchAll(/\bland\(/g)].length;
    expect(landCalls, 'land() 调用次数应为 3（world / history / instances）').toBe(3);
  });

  it('每个请求必须独立落位（单项失败不影响其它两项）', () => {
    const body = loadBody();
    // land() 内部有自己的 try/catch
    expect(body, '缺单项 try/catch').toMatch(/const land = async \(url, assign\) => \{\s*try \{/);
    // 每次落位前必须校验序号（防旧响应覆盖新世界）
    // ⚠️ 不能只查字符串存在（2026-11-17 第 56 轮变异实测）：
    // 把 `if (!worldGuard.isCurrent(rec)) return;` 改成 `if (false) return;` 后，
    // isCurrent(rec) 那串仍在源码里 ⇒ 测试绿，但守卫已失效。
    // 必须断言「if 真的在用它」这一完整语句。
    expect(body, '缺序号校验（if 未真正使用 isCurrent）').toMatch(/if \(!worldGuard\.isCurrent\(rec\)\) return;/);
  });

  it('后端 error / message 失败不得写进正常态', () => {
    const body = loadBody();
    expect(body, '缺 error 判定').toContain('!d.error');
    expect(body, '缺 message 失败判定').toMatch(/d\.message[^\n]*失败/);
  });

describe('群组弹窗加载（第 53 轮）', () => {
  // 生产实测：group 6.43s、group-announcements 0.003s、group-posts 0.37s。
  // 旧实现用 allSettled ⇒ 公告 3ms 就好了却要等群组信息 6.4s 才显示。
  const gd = readFileSync(path.join(SRC, 'components/GroupDialog.vue'), 'utf8');
  const body = (gd.match(/async function loadGroup\(\)[\s\S]*?\n\}/) || [, ''])[0];

  it('三路必须各自落位（不得用 allSettled 等最慢的）', () => {
    expect(body.length, 'loadGroup() 解析失败').toBeGreaterThan(300);
    expect(body, '仍在用 allSettled').not.toMatch(/Promise\.allSettled\(/);
    expect(body, '缺并发发起').toContain('await Promise.all([');
    // 三个 land() 调用（world / group 的 helper 同名，各自文件内独立）
    // ⚠️ 只数调用数不够（2026-11-17 变异实测）：把定义改名成 landX 后，
    // 三个调用点仍是 `land(`，计数照样是 3 ⇒ 测试绿，但运行时会 ReferenceError。
    // 所以必须同时断言「定义存在」。
    expect([...body.matchAll(/\bland\(/g)].length, 'land 调用数应为 3').toBe(3);
    expect(body, 'land 的 async 定义缺失（改名后调用点会 ReferenceError）')
      .toContain('const land = async (url, assign)');
  });

  it('每一路都必须保留序号校验与失败判定', () => {
    // 同 L51：只查字符串存在会被 if(false) 绕过，断言完整语句。
    // ⚠️ 还要数**数量**（2026-11-17 第 56 轮第二次变异实测）：GroupDialog 里有 3 处
    // isCurrent 守卫（land() 里 1 处 + 主流程 2 处），把 land 里那处改成 if(false) 后
    // 另外两处仍在 ⇒ match 照样命中，测试绿。必须断言「每一路都有守卫」。
    const guardCount = [...body.matchAll(/if \(!loadGuard\.isCurrent\(rec\)\) return;/g)].length;
    expect(guardCount, 'loadGroup 里的序号守卫数量应为 3（land 1 + 主流程 2），实际 ' + guardCount).toBe(3);
    expect(body, '缺 error 判定').toContain('!v.error');
    expect(body, '缺 message 失败判定').toMatch(/v\.message[^\n]*失败/);
  });
});
});