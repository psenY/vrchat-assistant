// @vitest-environment node
/**
 * input-accessible-name.test.js —— 有 placeholder 的输入必须有可访问名（2026-11-17 第 122 轮）
 *
 * 缺陷：`QuickSearch.vue` 的搜索框只有 placeholder、没有 aria-label：
 *
 * ```html
 * <InputText v-model="q" placeholder="输入玩家名…（Enter 打开资料）" ... />
 * ```
 *
 * 它在 Dialog 里，Dialog 的 header="快速搜索" 是**对话框标题**，不是输入框的可访问名。
 * 读屏用户只能听到 placeholder —— 而部分读屏软件不读 placeholder。
 *
 * 计入白名单的两种「可访问名」：
 *   1. aria-label / :aria-label / aria-labelledby
 *   2. 与外层 <label for="id"> 配对
 *
 * ⚠️ 扫描器必须正确处理属性里的箭头函数：
 * `:placeholder="TYPES.find(t => t.v === type)?.ph || '搜索…'"` 里的 `>`
 * 会被朴素正则 `[\s\S]{0,400}?>` 当成标签结束 ⇒ 误判「后面的 aria-label 不在标签内」。
 * 第 122 轮实测踩到这个坑（SearchView 被误报）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.vue') && !name.endsWith('.test.js')) out.push(p);
  }
  return out;
}

/** 从 '<' 位置找标签结束的 '>'，跳过引号内内容（含箭头函数的 > ） */
function tagEnd(s, i) {
  let quote = null;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '>') {
      return j;
    }
  }
  return -1;
}

describe('输入框的可访问名', () => {
  it('有 placeholder 的输入必须有 aria-label 或配对的 label', () => {
    const bad = [];
    let total = 0;
    for (const p of walk(SRC)) {
      const s = readFileSync(p, 'utf8');
      const re = /<(input|textarea|InputText)\b/g;
      let m;
      while ((m = re.exec(s))) {
        const e = tagEnd(s, m.index);
        if (e < 0) continue;
        const tag = s.slice(m.index, e + 1);
        if (!tag.includes('placeholder')) continue;
        total += 1;
        if (tag.includes('aria-label') || tag.includes('aria-labelledby')) continue;
        const idm = tag.match(/id="([^"]+)"/);
        if (idm && s.includes('for="' + idm[1] + '"')) continue;
        const line = s.slice(0, m.index).split('\n').length;
        bad.push(path.relative(SRC, p) + ':' + line);
      }
    }
    // 判别力下限：实测 24 处，取 15 防判据失效
    expect(total, '扫到的 placeholder 输入异常偏少 ⇒ 扫法失效').toBeGreaterThanOrEqual(15);
    expect(bad, '这些输入只有 placeholder、没有可访问名（读屏不可靠）: ' + bad.join(' / ')).toEqual([]);
  });
});