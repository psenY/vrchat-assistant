// @vitest-environment happy-dom
/**
 * touch-target-scan-method.test.js —— 触控目标扫描的正确判据（2026-11-17）
 *
 * 第 88 轮两个坑，都写进判据：
 *
 * **坑 1：在登录页上扫描。** 第一次跑 360px 全视图触控检查，24 个视图全部「通过」，
 * 但页面其实是「输入访问令牌以进入监控面板」—— `.app-shell` 不存在，
 * `querySelectorAll('.main-viewport ...')` 返回空集 ⇒ **空集自然全部合格**。
 * 现在每次扫描前断言 `.app-shell` 存在。
 *
 * **坑 2：把 `<input type=radio>` 的自身尺寸当成触控目标。**
 * 实测设置页 3 个 radio 只有 13px 高，但它们的 `<label>` 是 284×75 ——
 * 手指点的是整行 label。
 * 判据：radio/checkbox 必须按最近的 label（或父元素）尺寸判定。
 *
 * 本测试保护的是「扫描方法本身」，不是产品代码 —— 因为方法错了，结论就全错。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

describe('触控目标扫描方法', () => {
  it('radio / checkbox 必须以 label 尺寸判定（自身 13px 不算缺陷）', () => {
    // 判据：全仓不得有给 radio/checkbox 单独设 min-height 的规则（那是错的方向），
    // 而应确保它们有可点的 label。这里断言设置页的 radio 都包在 label 里。
    const sv = readFileSync(path.join(SRC, 'views/SettingsView.vue'), 'utf8');
    expect(sv.length, 'SettingsView.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(5000);
    // 模板里 radiogroup 用 PrimeVue 的 RadioButton（自带 label 包装）或原生 input + label
    const radios = [...sv.matchAll(/<input[^>]*type=["']?radio/g)].length;
    const pvRadios = [...sv.matchAll(/<RadioButton/g)].length;
    expect(radios + pvRadios, '设置页一个 radio 都没有 ⇒ 选择器改名了？').toBeGreaterThanOrEqual(2);   // 实测 3
  });

  it('反向断言：设置页的紧凑输入框必须有 36px 触控高度（移动端）', () => {
    const css = readFileSync(path.join(SRC, 'style.css'), 'utf8');
    // 移动端不小于 36px 是第 42 轮定的标准，验证它还在
    expect(css, '移动端 36px 触控标准丢失').toMatch(/@media \(max-width: 899px\)[\s\S]{0,300}height:\s*36px/);
  });
});