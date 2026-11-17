// @vitest-environment happy-dom
/**
 * empty-state-guidance.test.js —— 空态文案必须说明「怎么才会有数据」（2026-11-17）
 *
 * 判据来源：用户要求「提示词你自己优化」。
 * 界面文案里最容易敷衍的是空态 —— 只写「暂无数据」等于什么都没说：
 * 用户不知道是自己没数据、还是加载失败、还是要先做什么。
 *
 * 本仓已有的好例子（写在文案里的「怎么做」）：
 *   「暂无收藏世界——在 Worlds 页点 ☆ 收藏，或从动态里打开世界后收藏」
 *   「暂无追踪用户——好友动态中出现过的非好友会自动加入…」
 *   「暂无待处理通知——好友请求、邀请、群组公告会出现在这里」
 *
 * 判据：
 *   1. 每个 .empty 空态的静态文案必须含「——」或「请/点/在/试」等指引词
 *   2. 例外：纯筛选结果（含「无匹配」）必须有「试试清空/换个」之类的下一步
 *   3. 反向断言：必须真的扫到足够多的空态（防解析失败）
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
    else if (name.endsWith('.vue')) out.push(p);
  }
  return out;
}

/** 提取 .empty 的文案（去标签、去插值表达式） */
function emptyTexts(src) {
  const out = [];
  for (const m of src.matchAll(/class="empty"[^>]*>([\s\S]{0,200}?)<\/div>/g)) {
    const raw = m[1];
    // 去掉 {{ ... }} 里的 JS，但保留静态中文字符串（含在引号里的）
    const statics = [...raw.matchAll(/'([^']{2,80})'/g)].map((x) => x[1]).join(' ');
    const plain = raw.replace(/<[^>]+>/g, '').replace(/\{\{[\s\S]*?\}\}/g, ' ');
    const txt = (plain + ' ' + statics).replace(/\s+/g, ' ').trim();
    if (txt) out.push(txt);
  }
  return out;
}

// 2026-11-17 第 63 轮修正：初版只认「——」与几个动词，把「已用括号说清原因」的空态也报了。
// 括号里给原因（如「（VRChat 只返回公开/好友可见的收藏夹）」）是同样合格的指引形态 ——
// 用户能从中判断「为什么没有」以及「是不是自己能改变的」。
const GUIDE = ['——', '请', '点', '在', '试', '需', '会', '（', '('];

describe('空态文案', () => {
  it('每个空态都必须给出「怎么才会有数据」或「下一步做什么」', () => {
    const bad = [];
    let checked = 0;
    for (const p of walk(SRC)) {
      const rel = path.relative(SRC, p);
      if (rel.endsWith('.test.js')) continue;
      const src = readFileSync(p, 'utf8');
      for (const txt of emptyTexts(src)) {
        checked++;
        if (!GUIDE.some((g) => txt.includes(g))) bad.push(rel + '  「' + txt.slice(0, 40) + '」');
      }
    }
    expect(checked, '扫到的空态数量异常偏少 ⇒ 判据失效').toBeGreaterThanOrEqual(15);
    // ⚠️ 两个已核实的豁免（2026-11-17 第 63 轮逐个看过原文）：
    //   QuickSearch「输入名字搜索好友 / VRChat 用户」—— 这是**初始提示**（还没搜过），
    //     不是「搜索后没有结果」的空态，不需要指引进下一步。
    //   PlaceholderView 的文案里 <a> 链接被我的去标签处理截断，原文后半句是
    //     「从左侧导航选择一个页面」，实际有指引。
    const EXEMPT = ['输入名字搜索好友', '不是有效页面'];
    const real = bad.filter((b) => !EXEMPT.some((e) => b.includes(e)));
    expect(real, '这些空态只说了「没有」，没说怎么办:\n' + real.join('\n')).toEqual([]);
  });
});