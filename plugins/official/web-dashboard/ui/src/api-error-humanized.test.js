// @vitest-environment node
// 英文技术串不得出现在中文界面（2026-11-24）
//
// 实测：数据接口断连时足迹页显示「加载足迹失败：Failed to fetch」——
// 浏览器内部措辞直接拼进中文提示。已在网络层（api.js 的 get/post）统一翻译：
// 超时 / 网络不可达 / 数据格式异常 三类各有中文说法。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const api = readFileSync(path.join(SRC, 'api.js'), 'utf8');

describe('网络层错误翻译', () => {
  it('必须存在 humanizeFetchError 并覆盖三类失败', () => {
    expect(api, '缺统一翻译函数').toMatch(/function humanizeFetchError/);
    expect(api, '缺超时文案').toContain('请求超时');
    expect(api, '缺网络不可达文案').toContain('网络不可达');
    expect(api, '缺数据格式异常文案').toContain('数据格式异常');
  });

  it('get 与 post 都必须捕获 fetch 自身失败', () => {
    // 2026-11-24：原先只断言函数体里出现 humanizeFetchError —— 但 get 与 post 各有一处，
    // 把 get 那处改回 throw e 时，post 那处仍能让断言通过（变异实测 caught: False）。
    // 改为分别统计两个函数体各自的翻译次数。
    const getStart = api.indexOf('export async function get');
    const postStart = api.indexOf('export async function post');
    const getBody = api.slice(getStart, postStart);
    const postBody = api.slice(postStart, postStart + 1200);
    const count = (s) => (s.match(/humanizeFetchError\(e\)/g) || []).length;
    expect(count(getBody), 'get 的 fetch 失败与 json 解析都要翻译（应为 2 处）').toBeGreaterThanOrEqual(2);
    expect(count(postBody), 'post 的 fetch 失败与 json 解析都要翻译（应为 2 处）').toBeGreaterThanOrEqual(2);
  });

  it('反向断言：api.js 被读到且仍导出 get/post', () => {
    expect(api.length, 'api.js 内容异常短').toBeGreaterThan(3000);
    expect(api).toContain('export async function get');
    expect(api).toContain('export async function post');
  });
});
