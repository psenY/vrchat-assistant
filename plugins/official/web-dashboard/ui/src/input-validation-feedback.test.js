// @vitest-environment happy-dom
/**
 * input-validation-feedback.test.js —— 格式校验必须有内联反馈 + aria（2026-11-17 第 103 轮）
 *
 * 真实缺陷（2 处）：
 *
 *   OpenView      粘贴非法 VRChat ID 时只弹 toast（一闪而过），输入框本身无标记
 *   TrackedView   粘贴非 usr_ 开头的 ID 时同样只有 toast
 *
 * 用户侧问题：
 *   · toast 2.6s 后消失，用户回头看不出哪里错了
 *   · 读屏用户完全不知道输入无效（没有 aria-invalid）
 *
 * 修法：`idErr` / `directErr` 状态 + 内联红字 + `aria-invalid` + `aria-describedby`。
 *
 * 判据：
 *   1. 这两个输入必须有 aria-invalid 与 aria-describedby 的动态绑定
 *   2. 必须有对应的错误提示元素（role="alert" 或 id 可被 describedby 引用）
 *   3. 反向断言：错误状态必须在输入时清空（@input 里）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(path.join(SRC, 'views', f), 'utf8');

const CASES = [
  ['OpenView.vue', 'idErr', 'open-id-err'],
  ['TrackedView.vue', 'directErr', 'tk-direct-err'],
];

describe('格式校验的内联反馈', () => {
  for (const [file, state, errId] of CASES) {
    it(file + ' 必须有 aria-invalid + aria-describedby', () => {
      const src = read(file);
      expect(src.length, file + ' 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(800);
      expect(src, file + ' 缺 aria-invalid 绑定').toMatch(new RegExp(':aria-invalid="' + state + ' \\?'));
      expect(src, file + ' 缺 aria-describedby 绑定').toMatch(new RegExp(':aria-describedby="' + state + ' \\?'));
    });

    it(file + ' 必须有可被引用的错误提示元素', () => {
      const src = read(file);
      expect(src, file + ' 缺 id="' + errId + '" 的错误提示').toContain('id="' + errId + '"');
      expect(src, file + ' 错误提示应有 role="alert"').toMatch(new RegExp('id="' + errId + '"[^>]*role="alert"|role="alert"[^>]*id="' + errId + '"'));
    });

    it(file + ' 错误状态必须在输入时清空（否则改对了还显示红字）', () => {
      const src = read(file);
      expect(src, file + ' 缺 @input 清空错误').toMatch(new RegExp('@input="' + state + ' = ' + String.fromCharCode(39, 39) + '"'));
    });
  }
});