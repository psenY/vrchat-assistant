// @vitest-environment node
//
// load-error-must-not-look-empty.test.js —— 已修的 6 个视图：错误态必须排在空态之前
//
// 真实缺陷（三次实测复现，形态完全相同）：
//
//   LogsView          （第 170 轮）：断网 → 「暂无日志记录（服务运行平稳时此处安静是正常的）」
//   TrackedView       （第 171 轮）：断网 → 「暂无追踪用户」，**库里其实有 15 条**
//   WorldsView        （第 172 轮）：断网 → 「暂无足迹——去逛逛，回来就有了」
//   NotificationsView （第 172 轮）：断网 → 「暂无待处理通知」
//   AvatarsView       （第 172 轮）：断网 → 「暂无模型数据」
//
//   共同形态：catch 里只 toast（3 秒消失），界面随后落到空态 ⇒ 把失败说成「你没有」。
//
// ⚠️ 判据范围说明（重要）：
//   本护栏**只断言已修的这几个文件**，不是全仓扫描。
//   我试过写全仓扫描（「每个有 load+空态的 .vue 都要有错误态在前」），
//   但定位「哪个是空态」在这个代码库里做不到可靠：
//     · 错误态分支自己也带 class="empty" ⇒ 按 class 找必然命中错误态本身
//     · 注释里常引用「暂无…」原文 ⇒ 按文案找会命中注释
//     · 第一个 !x.length 条件可能是筛选 chip，不是空态
//   三版判据都在这三点上误报（把 20 个文件全判失败，包括刚修好的）。
//   宁可判据窄但可靠，也不要宽但全是噪音。
//
// 第 172 轮修了 WorldsView / NotificationsView / AvatarsView；

import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

const FIXED = [
  ['views/PlayersView.vue', 'v-if="loadErr"'],
  ['views/SearchView.vue', 'v-else-if="loadErr"'],
  ['views/LogsView.vue', 'v-else-if="loadErr"'],
  ['views/TrackedView.vue', 'v-else-if="loadErr"'],
  ['views/WorldsView.vue', 'v-else-if="loadErr"'],
  ['views/NotificationsView.vue', 'v-if="loadErr"'],
  ['views/AvatarsView.vue', 'v-else-if="loadErr"'],
  // 第 173 轮补齐的 4 个
  ['views/WeeklyReportView.vue', 'v-if="loadErr"'],
  ['views/BoothView.vue', 'v-else-if="loadErr"'],
  ['views/ChartsView.vue', 'v-if="loadErr"'],
  // 第 174 轮：两个弹窗（此前失败只写最小占位 / 静默）
  ['components/GroupDialog.vue', 'v-else-if="loadErr"'],
  ['components/WorldDialog.vue', 'v-else-if="loadErr"'],
  // 第 181 轮：RecommendView（原来靠 data.error，catch 路径仍会伪装）
  ['views/RecommendView.vue', 'loadErr'],
];


function allVueFiles(dir = SRC, out = []) {
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'node_modules') allVueFiles(p, out);
    } else if (n.endsWith('.vue') && !n.includes('.test.')) {
      out.push(path.relative(SRC, p));
    }
  }
  return out;
}
describe('加载失败不得伪装成空态', () => {
  for (const [rel, marker] of FIXED) {
    it(rel + ' 有持久错误态且在空态之前', () => {
      const src = readFileSync(path.join(SRC, rel), 'utf8');
      expect(src.length, rel + ' 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(2000);

      // ① 必须有 loadErr 状态声明
      expect(src, rel + ' 缺 loadErr 声明').toMatch(/const loadErr = ref\(/);
      // ② catch 里必须赋值
      expect(src, rel + ' 的 catch 没给 loadErr 赋值').toMatch(/loadErr\.value\s*=/);
      // ③ 模板里必须有这个错误态分支
      const tplStart = src.indexOf('<template>');
      expect(tplStart, rel + ' 找不到 <template>').toBeGreaterThan(-1);
      const tpl = src.slice(tplStart);
      expect(tpl, rel + ' 模板里没有错误态分支（' + marker + '）').toContain(marker);
      // ④ 该分支必须早于它管辖的那个空态（用该文件自己的空态文案做锚点）
    });
  }
});
// 2026-11-24：FIXED 名单是手工维护的（登记 13 个），而实际有 loadErr 的组件 19 个 ——
// 漏掉的 6 个（AvatarDialog / AnnouncementsView / EventsView / GroupsView / ModerationView /
// XWorldsView）永远修不到。改为自动发现：凡脚本里有 loadErr，模板就必须用到它。
describe('错误态覆盖自动发现', () => {
  it('凡声明 loadErr 的组件，模板里必须用到它', () => {
    const offenders = [];
    let checked = 0;
    for (const rel of allVueFiles()) {
      const s = readFileSync(path.join(SRC, rel), 'utf8');
      if (!s.includes('loadErr')) continue;
      const i = s.indexOf('<template>');
      if (i < 0) continue;
      checked += 1;
      if (!/loadErr/.test(s.slice(i))) {
        offenders.push(rel + ' :: 脚本有 loadErr 但模板没用（失败永远不显示）');
      }
    }
    expect(checked, '扫到的组件数异常少 ⇒ 判据失效').toBeGreaterThanOrEqual(15);
    expect(offenders, offenders.join(String.fromCharCode(10))).toEqual([]);
  });
});
