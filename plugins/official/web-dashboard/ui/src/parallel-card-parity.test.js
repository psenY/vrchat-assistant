// @vitest-environment happy-dom
/**
 * parallel-card-parity.test.js —— 同一组件里多份「同型卡片」的功能必须对齐（2026-11-17）
 *
 * 前 44 轮里，「同一组件内两块几乎一样的模板，只修了其中一块」出现过 3 次：
 *   · 43 → 44 轮：当前通知修了 / 历史通知漏了（群组通知点不开）
 *   · 45 轮：好友页离线卡片有「最后所在世界」/ 右栏离线卡片没有
 *   · 36 轮：10 个视图的搜索框样式各补一遍
 *
 * 这类缺陷单看任一块都正确，只有并排比才看得出来。
 *
 * 判据：把同一文件里「成员卡片」类的块抽出来，对功能特征求并集，
 * 然后断言：**离线类卡片之间的特征必须一致**（离线 vs 在线可以不同，那是设计）。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

/** 取一段模板里所有 v-for 成员卡片块（含闭合的 </div>） */
function cards(tpl, marker) {
  const out = [];
  const re = new RegExp('<div v-for="([^"]+)"[^>]*class="' + marker + '"[^>]*>', 'g');
  let m;
  while ((m = re.exec(tpl))) {
    const start = m.index;
    // 从 start 起数 div 深度，找配平的闭合
    let depth = 0, i = start;
    while (i < tpl.length) {
      if (tpl.startsWith('<div', i)) { depth++; i += 4; continue; }
      if (tpl.startsWith('</div>', i)) {
        depth--;
        i += 6;
        if (depth === 0) break;
        continue;
      }
      i++;
    }
    out.push({ loop: m[1], body: tpl.slice(start, i) });
  }
  return out;
}

describe('同型卡片功能对齐', () => {
  it('好友页与右栏的「离线」卡片都必须显示最后所在世界', () => {
    const fv = readFileSync(path.join(SRC, 'views/FriendsView.vue'), 'utf8');
    const rb = readFileSync(path.join(SRC, 'components/RightBar.vue'), 'utf8');
    const fvTpl = (fv.match(/<template>([\s\S]*)<\/template>/) || [, ''])[1];
    const rbTpl = (rb.match(/<template>([\s\S]*)<\/template>/) || [, ''])[1];

    const fvCards = cards(fvTpl, 'friend-card');
    const rbCards = cards(rbTpl, 'rb-friend');
    expect(fvCards.length, '好友页卡片解析失败').toBeGreaterThanOrEqual(4);
    expect(rbCards.length, '右栏卡片解析失败').toBeGreaterThanOrEqual(5);

    // 两边的离线卡片（v-for 的循环源里含 offline）
    const fvOff = fvCards.filter((c) => /offline/.test(c.loop));
    const rbOff = rbCards.filter((c) => /offline/.test(c.loop));
    expect(fvOff.length, '好友页找不到离线卡片').toBe(1);
    expect(rbOff.length, '右栏找不到离线卡片').toBe(1);

    // 生产实测：41 个离线好友里 14 个仍有 worldName ⇒ 这一行不是可选项。
    // ⚠️ 断言要钉到「同一个 <small> 元素上既有 v-if 又有 class」（2026-11-17 修正）：
    // 初版只 toContain('f.worldName')，而两处都还有 :title="… f.worldName" 的兜底，
    // 把 v-if 改掉测试照样绿（变异实测）。
    expect(fvOff[0].body, '好友页离线卡片缺世界名行（v-if + class 同元素）')
      .toMatch(/v-if="f\.worldName"[^>]*class="fc-loc"/);
    expect(rbOff[0].body, '右栏离线卡片缺世界名行（v-if + class 同元素）')
      .toMatch(/v-if="f\.worldName"[^>]*class="rb-loc"/);
  });

  it('通知页「当前」与「历史」两块都必须能打开群组（不是只打开用户）', () => {
    const nv = readFileSync(path.join(SRC, 'views/NotificationsView.vue'), 'utf8');
    // 两块各有一处 nt-name 绑定
    const names = [...nv.matchAll(/class="nt-name"[\s\S]{0,400}?v-clickable="([^"]+)"/g)].map((m) => m[1]);
    expect(names.length, 'nt-name 绑定解析失败').toBeGreaterThanOrEqual(2);
    for (const h of names) {
      expect(h, 'nt-name 只有一个跳转目标（群组通知会点不开）: ' + h.slice(0, 40))
        .toContain('openNotificationTarget');
    }
  });

  it('RightBar 同实例组头必须显示「我所在房间」（与好友页口径一致）', () => {
    // 缺陷：好友页同实例组头早就有 locLabelFull 的 chip，右栏没有 ——
    // 同一组人在两处看，一处能确认「我们确实在同一个房间」，另一处不能。
    const rb = readFileSync(path.join(SRC, 'components/RightBar.vue'), 'utf8');
    const fv = readFileSync(path.join(SRC, 'views/FriendsView.vue'), 'utf8');
    expect(fv, '好友页应显示我所在房间').toContain('locLabelFull(store.me.location)');
    // ⚠️ 断言要钉到「chip 里真的渲染了变量」（2026-11-17 修正）：
    // 初版只查 myRoomLabel 与 wg-loc 共现，把插值改成空串测试照样绿（变异实测）。
    // 注意：class 与插值之间隔着 @click / :title 和一个 '>'，光用 [^>]* 跨不过标签闭合。
    expect(rb, '右栏缺「我所在房间」chip').toMatch(/class="wg-loc"[^>]*>\s*\{\{ myRoomLabel \}\}/);
    // 两处必须用同一个格式化函数，否则标签口径会分叉
    expect(rb, '右栏应复用 locLabelFull').toContain('locLabelFull(loc)');
  });

  it('同一个 class 不得在单文件里重复定义（后写会覆盖前一条）', () => {
    // 本轮自己踩过：给 .wg-loc 补样式时又在文件末尾写了一份，把已有 chip 样式冲掉。
    const targets = ['components/RightBar.vue', 'views/FriendsView.vue', 'style.css'];
    const bad = [];
    for (const rel of targets) {
      const s = readFileSync(path.join(SRC, rel), 'utf8');
      const blocks = [...s.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]);
      const css = blocks.length ? blocks.join('\n') : s;
      const seen = new Map();
      for (const m of css.matchAll(/^\.([a-zA-Z][\w-]*)\s*\{/gm)) {
        const n = seen.get(m[1]) || 0;
        seen.set(m[1], n + 1);
      }
      for (const [cls, n] of seen) {
        if (n > 1) bad.push(rel + '  .' + cls + ' 定义 ' + n + ' 次');
      }
    }
    expect(bad, '这些 class 重复定义:\n' + bad.join('\n')).toEqual([]);
  });
});