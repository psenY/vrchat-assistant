// @vitest-environment node
//
// error-boundary-recovery-paths.test.js —— 渲染错误面板必须有真正能恢复的出路（2026-11-17 第 262 轮）
//
// 真实缺陷（第 261 轮发现，本轮修）：
//
//   App.vue 的渲染错误面板给了两个按钮：
//     「重试」   → renderErr = ''（重新渲染同一棵坏子树）
//     「刷新页面」→ location.reload()（读到同一个坏值）
//
//   而根因是本地数据损坏时（SearchView 的 sv_recent 存了 '{broken json'），
//   **两个按钮都无效** —— 用户点了都没用，无法自行恢复。
//
// 修法：加第三个按钮「清除本地缓存」→ 清掉本应用的 localStorage 键再重载。
//
// 判据：错误面板必须有「清除本地缓存」这一出路，且它只清本应用的键。

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const app = readFileSync(path.join(SRC, 'App.vue'), 'utf8');

describe('渲染错误恢复出路', () => {
  it('必须有「清除本地缓存」按钮', () => {
    expect(app, '错误面板缺「清除本地缓存」按钮').toContain('清除本地缓存');
    expect(app, '按钮未绑到 clearLocalAndReload').toMatch(/@click="clearLocalAndReload\(\)"/);
  });

  it('清除函数必须只清本应用的键（不能清空整个 localStorage）', () => {
    expect(app, '缺 clearLocalAndReload 函数').toContain('const clearLocalAndReload');
    // 必须有前缀白名单
    expect(app, '缺前缀白名单').toMatch(/PREFIXES = \[[^\]]*'vrc\.'/);
    // 不得用 localStorage.clear()（会清掉同域其他应用的数据）
    const fnBlock = app.match(/const clearLocalAndReload[\s\S]{0,800}?\n\};/);
    expect(fnBlock, '找不到 clearLocalAndReload 的实现').toBeTruthy();
    expect(fnBlock[0], '用了 localStorage.clear() —— 会清掉同域其他应用的数据').not.toMatch(/localStorage\.clear\(\)/);
    expect(fnBlock[0], '缺 removeItem 循环').toContain('removeItem');
  });

  it('前缀列表必须覆盖实测存在的全部脏键（含遗留的 theme / vrc-theme）', () => {
    // 2026-11-17 第 262 轮实测：localStorage 里有 9 个键，
    // 其中 theme / vrc-theme 是遗留脏键（无代码引用）。
    const fnBlock = app.match(/const clearLocalAndReload[\s\S]{0,900}?\n\};/);
    expect(fnBlock, '找不到 clearLocalAndReload').toBeTruthy();
    const listM = fnBlock[0].match(/PREFIXES = \[([^\]]+)\]/);
    expect(listM, '缺 PREFIXES 列表').toBeTruthy();
    const prefixes = [...listM[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    for (const p of ['vrc.', 'vrc-', 'lv_', 'nt_', 'fv_', 'ws_', 'bh_', 'sv_', 'ga_', 'theme']) {
      expect(prefixes, '前缀列表缺 ' + p + '（会漏清该键）').toContain(p);
    }
  });
  it('清除本地缓存必须保留主题键（用户点它是修崩溃，不是重置外观）', () => {
    // 2026-11-17 第 263 轮实测：清掉 vrc.theme 后刷新会回落到 system，
    // 用户以为「我的深色设置丢了」。
    const fnBlock = app.match(/const clearLocalAndReload[\s\S]{0,1200}?\n\};/);
    expect(fnBlock, '找不到 clearLocalAndReload').toBeTruthy();
    expect(fnBlock[0], '缺 KEEP 白名单（主题键会被一起清掉）').toMatch(/KEEP = \[[^\]]*'vrc\.theme'/);
    expect(fnBlock[0], 'removeItem 未排除 KEEP').toMatch(/filter\(\(k\) => !KEEP\.includes\(k\)\)/);
  });
  it('端到端：清除后主题保留 / 筛选重置 / 不崩（第 264 轮实测记录）', () => {
    // 实测数据（2026-11-17 第 264 轮）：
    //   清除前 localStorage = [lv_src, nt_kind, vrc.dash.cache, vrc.theme]
    //   清除后             = [vrc.theme]
    //   刷新后             = { theme: 'dark', htmlCls: 'app-dark', lvSrc: null,
    //                          activeSource: ['数据库'], crashed: false }
    //
    // ⇒ 主题保留、筛选回到默认、页面正常。三层效果都符合预期。
    const fnBlock = app.match(/const clearLocalAndReload[\s\S]{0,1200}?\n\};/);
    expect(fnBlock, '找不到 clearLocalAndReload').toBeTruthy();
    // 三个层次各自的作用点必须在代码里可见
    expect(fnBlock[0], '缺 KEEP（主题保留）').toContain('KEEP');
    expect(fnBlock[0], '缺 removeItem（筛选清除）').toContain('removeItem');
    expect(fnBlock[0], '缺 reloadPage（重新加载）').toContain('reloadPage()');
  });
  it('原有的两个出路必须保留（不是替换）', () => {
    expect(app, '「重试」按钮被删了').toContain('label="重试"');
    expect(app, '「刷新页面」按钮被删了').toContain('label="刷新页面"');
  });

  it('反向断言：App.vue 本体正常（防文件被清空）', () => {
    expect(app.length, 'App.vue 异常短').toBeGreaterThan(20000);
    expect(app, '缺错误边界').toContain('onErrorCaptured');
  });
});
