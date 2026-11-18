// @vitest-environment node
//
// truncated-name-needs-title.test.js —— 会被截断的名字必须能在 title 里看到全名
//
// 历史：
//   2026-11-17 第 265 轮：发现 FriendsView 的 title 被第 221 轮的「信任等级」覆盖了
//     → 修了 FriendsView（4 处）+ RightBar 好友行（5 处）
//     → 但判据只读这 2 个文件
//   2026-11-17 第 266 轮：系统扫全仓 :title 发现还有 2 处（TrackedView + RightBar 自己）
//     → 修完，但仍只读 3 个文件
//   2026-11-17 第 267 轮：**改成全仓扫** —— 否则下次新增视图又会漏
//
// 判据：
//   任何含 trustColor(...) 的元素，其 title 必须含名字（nameFor / displayName / userId）
//   或至少 aria-label 含名字（读屏可用）；title 只有信任等级 ⇒ 不达标。

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

function walk(dir, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'node_modules') walk(p, out);
    } else if (n.endsWith('.vue')) {
      out.push(p);
    }
  }
  return out;
}

describe('截断名字的 title', () => {
  it('全仓：所有含 trustColor 的元素 title 必须含名字', () => {
    const bad = [];
    let scanned = 0;
    for (const p of walk(SRC)) {
      const s = readFileSync(p, 'utf8');
      // 抓 <b ... trustColor ...> 或 <span ... trustColor ...>
      // ⚠️ 不能直接用 [^>]* —— 属性值里的箭头函数（fr => fr.userId）会让它在 > 处截断，
      //    导致匹配到半截标签、误报「缺 title」（本判据第一版就是这么错的）。
      //    做法：先把箭头函数的 => 替换成占位符，匹配后再还原。
      const ARROW = String.fromCharCode(0) + 'ARROW' + String.fromCharCode(0);
      const masked = s.split('=>').join(ARROW);
      for (const raw of masked.matchAll(/<(b|span)\b[^>]*trustColor\([^>]*>/g)) {
        const m = { 0: raw[0].split(ARROW).join('=>'), index: raw.index };
        scanned += 1;
        const tag = m[0];
        // title 里必须出现名字来源
        const titleM = tag.match(/\btitle="([^"]*)"/);
        const hasNameInTitle = titleM && /nameFor\(|playerNameOf\(|nameOf\(|displayName|userId|userName|groupName/.test(titleM[1]);
        // 或 aria-label 里含名字（读屏可用，鼠标用户仍看不到全名，但至少不是「只有等级」）
        const ariaM = tag.match(/\baria-label="([^"]*)"/);
        const hasNameInAria = ariaM && /nameFor\(|displayName|userId/.test(ariaM[1]);
        // 豁免：所在行/附近没有 ellipsis 的容器（flex-wrap: wrap 会换行，不截断）
        // 实测：UserDialog 的 .ud-name { display:flex; flex-wrap:wrap } ⇒ 名字永远完整显示。
        const near = s.slice(Math.max(0, m.index - 200), m.index + 400);
        const inWrap = /\.ud-name\s*\{[^}]*flex-wrap:\s*wrap/.test(s);
        if (inWrap && /ud-name/.test(near)) continue;
        if (!hasNameInTitle && !hasNameInAria) {
          const line = s.slice(0, m.index).split('\n').length;
          bad.push(path.relative(SRC, p) + ':' + line + '  ' + tag.replace(/\s+/g, ' ').slice(0, 70));
        }
      }
    }
    // 判别力：实测全仓 6 处
    expect(scanned, '扫到的 trustColor 元素异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(5);
    expect(bad, '这些元素的 title/aria-label 都不含名字（超长被截断后看不到全名）:' + String.fromCharCode(10) + bad.join(String.fromCharCode(10))).toEqual([]);
  });

  it('反向断言：全仓确实存在带名字的 title（防全部被删导致上面空转）', () => {
    const all = walk(SRC).map((p) => readFileSync(p, 'utf8')).join('\n');
    const withName = [...all.matchAll(/<b\b[^>]*trustColor\([^>]*title="([^"]*)"/g)]
      .filter((m) => /nameFor\(|displayName/.test(m[1]));
    expect(withName.length, '全仓找不到「title 含名字」的 trustColor 元素').toBeGreaterThanOrEqual(3);
  });
});
