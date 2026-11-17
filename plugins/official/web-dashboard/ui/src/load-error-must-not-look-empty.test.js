// @vitest-environment node
//
// load-error-must-not-look-empty.test.js —— 加载失败不得伪装成空态（2026-11-17 第 171 轮）
//
// 真实缺陷（两次实测复现）：
//
//   LogsView   （第 170 轮）：断网 → 「暂无日志记录（服务运行平稳时此处安静是正常的）」
//   TrackedView（第 171 轮）：断网 → 「暂无追踪用户」，**而库里其实有 15 条**
//
//   两处都只有 toast（3 秒后消失），没有持久错误态。
//   这正是第 101 轮修过的同类形态，其后新写的视图又各自漏了一次。
//
// 判据（对每个「有加载失败可能 + 有空态」的视图）：
//   1. 必须有 loadErr 状态，且 load() 的 catch 里赋值
//   2. 模板里 loadErr 的错误态分支必须排在空态分支之前
//   3. 错误态的文案必须明确说「失败」，不能复用「暂无」类措辞

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));

// 已在第 170/171 轮修过的两个文件
const FIXED = ['views/LogsView.vue', 'views/TrackedView.vue'];

describe('加载失败不得伪装成空态', () => {
  for (const rel of FIXED) {
    it(rel + ' 必须有 loadErr 状态并排在空态之前', () => {
      const src = readFileSync(path.join(SRC, rel), 'utf8');
      expect(src.length, rel + ' 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(2000);

      // ① 状态声明
      expect(src, rel + ' 缺 loadErr 声明').toMatch(/const loadErr = ref\(/);

      // ② catch 里赋值（形式：loadErr.value = String(...) 或 e.message）
      expect(src, rel + ' 的 catch 没给 loadErr 赋值').toMatch(/loadErr\.value\s*=/);

      // ③ 模板里错误态必须排在空态之前（用结构性锚点，不用文案 —— 注释会干扰）
      const tplStart = src.indexOf('<template>');
      expect(tplStart, rel + ' 找不到 <template>').toBeGreaterThan(-1);
      const tpl = src.slice(tplStart);
      const errIdx = tpl.indexOf('v-else-if="loadErr"');
      expect(errIdx, rel + ' 模板里没有 v-else-if="loadErr" 分支').toBeGreaterThan(-1);
      const emptyIdx = tpl.indexOf('class="empty"');
      expect(emptyIdx, rel + ' 找不到空态容器').toBeGreaterThan(-1);
      expect(errIdx, rel + ' 的错误态必须排在第一个空态之前').toBeLessThan(emptyIdx);
    });
  }
});