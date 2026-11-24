// @vitest-environment node
// HTTP 状态码不得裸给用户看（2026-11-24）
//
// 实测：接口 500 时足迹页显示「加载足迹失败：HTTP 500」—— 用户既不知道哪一环坏了，
// 也不知道该不该重试。已按状态段给说明，同时保留原始码便于对日志。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const api = readFileSync(path.join(SRC, 'api.js'), 'utf8');

describe('HTTP 状态码说明', () => {
  it('常见状态码都有中文说明', () => {
    for (const s of ['403', '404', '429']) {
      expect(api, s + ' 缺少说明').toMatch(new RegExp("code === " + s));
    }
    expect(api, '缺 5xx 段说明').toContain('code >= 500');
    expect(api, '缺 4xx 段说明').toContain('code >= 400');
  });

  it('说明里必须保留原始状态码便于对日志', () => {
    expect(api, '5xx 未保留码').toContain("'服务端出错（HTTP ' + code");
    expect(api, '401 说明被改坏').toContain('会话过期或服务未就绪');
  });

  it('反向断言：api.js 被读到且仍有 errMsg', () => {
    expect(api.length, 'api.js 内容异常短').toBeGreaterThan(3000);
    expect(api).toContain('const errMsg =');
  });
});
