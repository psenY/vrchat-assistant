// @vitest-environment node
// 被省略号截断的文本必须能查看全文（2026-11-24）
//
// 实测（浏览器，本地生产构建）：三处 nowrap+ellipsis 的文本被截断却没有 title/aria-label，
// 用户看不到完整内容：
//   TrackedView  变化 10/25·上次检测 01:28 11/24   (125 < 187)
//   WorldsView   .fws-meta「N 位好友去过…」列表       (556 < 565)
//   ChartsView   .tp-name 类型名                      (90 < 125)
// 三处已补 title。happy-dom 不注入 scoped 样式、也没有真实排版，测不到截断本身，
// 因此这里钉规则：这三个类所在的模板标签必须带 title。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(path.join(SRC, 'views', f), 'utf8');

describe('截断文本的可读全文', () => {
  it('ChartsView 的类型名带 title', () => {
    const s = read('ChartsView.vue');
    expect(s, '找不到 .tp-name').toContain('class="tp-name"');
    expect(s, '.tp-name 缺 title ⇒ 长类型名被截断后看不到全文').toMatch(/class="tp-name"\s+:title=/);
  });

  it('WorldsView 的足迹摘要带 title', () => {
    const s = read('WorldsView.vue');
    expect(s, '.fws-meta 缺 title').toMatch(/class="fws-meta"\s+:title=/);
  });

  it('TrackedView 的变化时间行带 title', () => {
    const s = read('TrackedView.vue');
    expect(s, '变化时间行缺 title').toMatch(/<small :title="\[lastChangeAt\(x\)/);
  });

  it('反向断言：三个视图本体正常（防路径写错导致空转）', () => {
    for (const f of ['ChartsView.vue', 'WorldsView.vue', 'TrackedView.vue']) {
      expect(read(f).length, f + ' 内容异常短').toBeGreaterThan(3000);
    }
  });
});
