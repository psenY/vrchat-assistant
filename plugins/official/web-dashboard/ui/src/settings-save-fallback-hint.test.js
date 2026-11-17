// @vitest-environment node
/**
 * settings-save-fallback-hint.test.js —— 空值兜底必须有提示（2026-11-17 第 119 轮）
 *
 * 真实缺陷：
 *
 * 后端 `core/status-sync.js:181-182` 对空值**静默兜底**：
 *
 * ```js
 * next.template  = (typeof next.template === 'string' && next.template.trim()) ? next.template : DEFAULT_TEMPLATE;
 * next.separator = (typeof next.separator === 'string' && next.separator.length) ? next.separator : DEFAULT_SEPARATOR;
 * ```
 *
 * 实测（curl POST 空 template）：
 *
 * ```
 * 提交  template: ''
 * 返回  template: '在线 {total} 人'
 * ```
 *
 * 而前端当时只 toast「已保存」⇒ 用户以为「清空 = 不要状态文本」，实际变成了默认模板。
 *
 * 修法：save() 在提交前检测空模板 / 空分隔符，明确告知会被替换成什么。
 *
 * 判据（解析源码结构，因为这是模板代码不是可调函数）：
 *   1. 必须有「模板为空 → 提示默认模板」的分支
 *   2. 必须有「分隔符为空 → 提示默认值」的分支
 *   3. 反向断言：这两个分支必须在 `post('/api/dashboard/dynamic-status'` **之前**
 *      （提交后才提示等于没提示）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/SettingsView.vue'), 'utf8');

describe('设置保存的空值兜底提示', () => {
  it('空模板必须提示「将使用默认模板」', () => {
    expect(src.length, 'SettingsView.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(4000);
    expect(src, '缺空模板提示').toMatch(/if \(!tpl\) \{[\s\S]{0,200}?toast\([^)]*默认模板/);
  });

  it('空分隔符必须提示「将使用默认值」', () => {
    expect(src, '缺空分隔符提示').toMatch(/if \(!separator\.value\) \{[\s\S]{0,160}?toast\([^)]*默认值/);
  });

  it('反向断言：提示必须在提交之前', () => {
    const saveIdx = src.indexOf('async function save()');
    expect(saveIdx, '找不到 save()').toBeGreaterThan(-1);
    const body = src.slice(saveIdx, saveIdx + 1800);
    const emptyTplIdx = body.indexOf('if (!tpl)');
    const emptySepIdx = body.indexOf('if (!separator.value)');
    const postIdx = body.indexOf("post('/api/dashboard/dynamic-status'");
    expect(emptyTplIdx, '缺空模板分支').toBeGreaterThan(-1);
    expect(emptySepIdx, '缺空分隔符分支').toBeGreaterThan(-1);
    expect(postIdx, '找不到 post 调用').toBeGreaterThan(-1);
    expect(emptyTplIdx, '空模板提示必须在 post 之前').toBeLessThan(postIdx);
    expect(emptySepIdx, '空分隔符提示必须在 post 之前').toBeLessThan(postIdx);
  });
});