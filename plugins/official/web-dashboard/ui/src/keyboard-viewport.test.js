// @vitest-environment happy-dom
/**
 * keyboard-viewport.test.js —— 软键盘弹出时壳体不能被顶飞（2026-11-17）
 *
 * 真实缺陷（本轮发现两个）：
 *   1. 原实现只在 UA 匹配 iP(hone|ad|od) 时挂载 —— Android Chrome 的软键盘
 *      同样遮住 fixed 底栏（visualViewport 行为一致），却被整段跳过。
 *   2. `apply()` 首次执行时 `.app-shell` 可能还不存在（登录页是 v-else 分支）
 *      ⇒ querySelector 返回 null，静默什么都不做，登录后进面板也拿不到状态。
 *
 * 判据：
 *   1. main.js 不得用 UA 判断限制 visualViewport 监听
 *   2. 必须有「查到才 toggle」的守卫（不允许裸 querySelector().classList）
 *   3. 必须有 DOM 就绪补充执行（readyState / DOMContentLoaded / setTimeout）
 *   4. style.css 必须有 .app-shell.has-vvk 使用 --vvh 的规则
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const main = readFileSync(path.join(SRC, 'main.js'), 'utf8');
const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');

describe('软键盘视口', () => {
  it('不得用 UA 判断限制 visualViewport 监听（Android 同样需要）', () => {
    // 只检查 visualViewport 相关的代码块，不看整个文件
    const i = main.indexOf('visualViewport');
    expect(i, 'main.js 里找不到 visualViewport').toBeGreaterThan(-1);
    const block = main.slice(Math.max(0, i - 500), i + 1200);
    expect(block, '仍在按 iOS UA 门控').not.toMatch(/iP\(hone\|ad\|od\)/);
  });

  it('必须「查到 .app-shell 才 toggle」——不能裸 querySelector().classList', () => {
    expect(main, '缺 shell 存在性守卫').toMatch(/const shell = document\.querySelector\('\.app-shell'\)/);
    expect(main, '应由 shell 变量调用 toggle').toMatch(/shell\.classList\.toggle\('has-vvk'/);
  });

  it('必须有 DOM 就绪后的补充执行', () => {
    expect(main, '缺 readyState / DOMContentLoaded / setTimeout 补跑').toMatch(/DOMContentLoaded|readyState|setTimeout\(apply/);
  });

  it('style.css 必须有 .app-shell.has-vvk 使用 --vvh', () => {
    expect(css).toMatch(/\.app-shell\.has-vvk[^{]*\{[^}]*var\(--vvh/);
  });
});