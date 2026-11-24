// @vitest-environment node
// 好友世界统计不得被旧响应覆盖（2026-11-24）
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const vue = readFileSync(path.join(SRC, 'views', 'WorldsView.vue'), 'utf8');

describe('好友世界统计的竞态防护', () => {
  it('loadFws 必须有请求序号并在写入前比对', () => {
    expect(vue, 'competitor: 缺 fwsSeq').toMatch(/let fwsSeq = 0/);
    expect(vue, 'competitor: 缺取号').toMatch(/const mySeq = \+\+fwsSeq/);
    expect(vue, 'competitor: 未比对').toMatch(/if \(mySeq !== fwsSeq\) return;/);
  });
  it('catch 分支同样要比对', () => {
    const idx = vue.indexOf('catch (err)');
    expect(idx).toBeGreaterThan(-1);
    expect(vue.slice(idx, idx + 200)).toContain('if (mySeq !== fwsSeq) return;');
  });
  it('反向断言：WorldsView 被读到', () => {
    expect(vue.length).toBeGreaterThan(3000);
    expect(vue).toContain('async function loadFws()');
  });
});
