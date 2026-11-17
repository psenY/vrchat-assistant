// @vitest-environment happy-dom
/**
 * grid-item-min-width.test.js —— grid 项含 nowrap 内容时必须有 min-width:0（2026-11-17）
 *
 * 真实缺陷（第 59 轮 360px 实测）：`.friend-card` 是 `.fg-body` 的 grid 子项，
 * 内部 `<b>` / `<small>` 都写了 `white-space: nowrap`。
 *
 * grid 的 `1fr` 默认是 `minmax(auto, 1fr)`，auto 最小值取内容的 **min-content** ——
 * nowrap 文本的 min-content 就是它不换行时的宽度。于是：
 *
 *     容器 326px  →  track 被撑到 364px  →  卡片右侧被裁 38px
 *
 * 实测 6 张卡片全部 right=376（视口 360），页面 scrollWidth 却是 360（因为被 overflow 裁掉）。
 * **这是「不溢出但内容被切」的隐蔽形态** —— scrollWidth 检测发现不了。
 *
 * 加 `min-width: 0` 后 track 回到 326px，卡片完整可见。
 *
 * 判据：
 *   1. 已知含 nowrap 文本的 grid 卡片必须有 min-width:0
 *   2. 反向断言：必须真的找到这些规则（防解析失败）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

/** 取某个 class 的完整 CSS 规则体 */
// 注意：不能用 new RegExp('\\.' + cls + ...) —— 字符串里 '\\\\.' 经过三层转义后
// 变成「匹配反斜杠再匹配任意字符」，永远匹配不到 .friend-card（第 59 轮实测）。
// 用字符串拼接前先写出字面量的等价形式：\. 在正则字面量里是「字面点」。
function ruleBody(css, cls) {
  const m = css.match(new RegExp('\\.' + cls + '\\s*\\{([^}]*)\\}'));
  if (!m) return '';
  // ⚠️ 必须剥掉注释（2026-11-17 第 59 轮变异实测）：.friend-card 的注释里写着
  // 「加 min-width:0 后 grid 回到 326px」，删掉真正的 min-width:0 声明后，
  // 断言 /min-width:\s*0/ 仍会命中注释文本 ⇒ 测试绿，但缺陷已回来。
  return m[1].replace(/\/\*[\s\S]*?\*\//g, '');
}

describe('grid 项的最小宽度', () => {
  it('.friend-card 必须 min-width:0（内部有 nowrap 文本，否则会被 grid track 撑破）', () => {
    const css = readFileSync(path.join(SRC, 'views/FriendsView.vue'), 'utf8');
    const body = ruleBody(css, 'friend-card');
    expect(body.length, '.friend-card 规则解析失败').toBeGreaterThan(50);
    expect(body, '.friend-card 缺 min-width:0（grid 项的 min-content 会撑破容器）' )
      .toMatch(/min-width:\s*0/);
  });

  it('该容器确实是 grid（否则这条护栏的前提不成立）', () => {
    const css = readFileSync(path.join(SRC, 'views/FriendsView.vue'), 'utf8');
    const body = ruleBody(css, 'fg-body');
    expect(body, '.fg-body 不再是 grid ⇒ 本护栏前提失效，应重新评估')
      .toMatch(/display:\s*grid/);
    expect(body, '.fg-body 用的是 1fr（minmax(auto,1fr) 才有 min-content 问题）')
      .toMatch(/grid-template-columns:[^;}]*1fr/);
  });

  it('反向断言：两个规则都能解析到（防路径/正则失效）', () => {
    const css = readFileSync(path.join(SRC, 'views/FriendsView.vue'), 'utf8');
    expect(css.length, 'FriendsView.vue 内容异常偏少').toBeGreaterThan(5000);
    expect(ruleBody(css, 'friend-card'), 'friend-card 规则缺失').not.toBe('');
    expect(ruleBody(css, 'fg-body'), 'fg-body 规则缺失').not.toBe('');
  });

// 2026-11-17 第 60 轮：把「逐元素越界」这条判据也纳入护栏 ——
// 之前的 overflow 检查全用 scrollWidth - clientWidth，它在「父级 overflow:hidden 裁掉子项」时恒为 0。
// 第 59 轮实测：好友页 6 张卡片 right=376（视口 360），scrollWidth 仍是 360 ⇒ 20 多轮检查全漏。
// 这条护栏检查**样式层**的成因：含 nowrap 文本的 grid 项必须有 min-width:0。
it('所有 grid 卡片容器的直接子项都必须能收缩（min-width:0 或 minmax(0,…)）', () => {
  const files = ['views/FriendsView.vue', 'views/AvatarsView.vue', 'views/PrintsView.vue',
                 'views/BoothView.vue', 'views/FavoritesView.vue'];
  const bad = [];
  let checked = 0;
  for (const rel of files) {
    const css = readFileSync(path.join(SRC, rel), 'utf8');
    // 找所有 grid 容器定义
    for (const m of css.matchAll(/\.([a-z][\w-]*)\s*\{([^}]*grid-template-columns[^}]*)\}/g)) {
      const body = m[2].replace(/\/\*[\s\S]*?\*\//g, '');
      if (!/1fr/.test(body)) continue;
      // 已经用 minmax(<显式长度>, 1fr) 的容器本身安全（2026-11-17 第 60 轮修正）：
      // minmax(auto, 1fr) 才有 min-content 撑破问题；写成 minmax(110px, 1fr) 或 minmax(0, 1fr)
      // 时 track 的最小值被钉死，不会被内容撑开。
      // 初版只放行 minmax(0,…)，把 av-grid/prints 等 minmax(110px,…) 误报成风险。
      if (/minmax\(\s*(?:0|\d+(?:\.\d+)?(?:px|rem|em|%))\s*,/.test(body)) { checked++; continue; }
      checked++;
      // 否则要求子项规则里有 min-width:0 —— 这里只能检查「同文件内存在 min-width:0」，
      // 精确到子项需要解析模板，超出护栏能力；此处做**提示性**检查（发现即人工核对）。
      if (!/min-width:\s*0/.test(css.replace(/\/\*[\s\S]*?\*\//g, ''))) {
        bad.push(rel + '  .' + m[1] + ' 用 1fr 但文件内无 min-width:0');
      }
    }
  }
  expect(checked, '一个 grid 容器都没解析到 ⇒ 判据失效').toBeGreaterThanOrEqual(5);
  expect(bad, '这些 grid 容器可能撑破子项（父级 overflow 会掩盖）:\n' + bad.join('\n')).toEqual([]);
});
});