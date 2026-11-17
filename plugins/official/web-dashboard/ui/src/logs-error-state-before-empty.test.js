// @vitest-environment node
//
// logs-error-state-before-empty.test.js —— 加载失败不得显示成「暂无日志」（2026-11-17 第 170 轮）
//
// 真实缺陷（实测复现）：
//
//   断网（fetch 全部 reject）→ 切到 logs 视图：
//     toast「加载服务日志失败：Failed to fetch」出现 **3 秒后消失**
//     界面随即显示「暂无日志记录（服务运行平稳时此处安静是正常的）」
//
//   ⇒ **把加载失败说成了正常结论**。用户若没看到那 3 秒，会以为真的没有日志。
//
//   这是第 101 轮同类缺陷的又一个漏网文件（LogsView 当时没有 loadErr 状态）。
//
// 修法：加 loadErr ref + 模板错误态排在「暂无」分支之前。
//
// 判据：
//   1. 必须有 loadErr 状态，且 catch 里赋值
//   2. 模板里错误态分支必须排在「暂无日志记录」之前（v-else-if 顺序）
//   3. 反向断言：「暂无」文案仍在（不能靠删掉空态绕过）

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(SRC, 'views/LogsView.vue'), 'utf8');

describe('服务日志页的错误态', () => {
  it('必须有 loadErr 状态且在 catch 里赋值', () => {
    expect(src.length, 'LogsView.vue 内容异常偏少 ⇒ 判据失效').toBeGreaterThan(3000);
    expect(src, '缺 loadErr 声明').toMatch(/const loadErr = ref\(/);
    expect(src, 'catch 里没给 loadErr 赋值 ⇒ 失败仍无持久提示').toMatch(/loadErr\.value\s*=\s*String/);
  });

  it('模板错误态必须排在「暂无日志」之前', () => {
    // 只在 <template> 段内找 —— 文件里另有注释引用了同一句文案（load() 上方那段），
    // 全局 indexOf 会命中注释 ⇒ 误判顺序（本护栏第一版就这么误报了一次）。
    const tplStart = src.indexOf('<template>');
    expect(tplStart, '找不到 <template> 段').toBeGreaterThan(-1);
    const tpl = src.slice(tplStart);
    const errIdx = tpl.indexOf('v-else-if="loadErr"');
    // ⚠️ 不能用文案找空态：模板注释里也引用了同一句（本护栏前两版都栽在这）。
    // 用结构性锚点 —— 空态分支的条件是 !shown.length。
    const emptyIdx = tpl.indexOf('v-else-if="!shown.length"');
    expect(errIdx, '模板里没有 loadErr 的错误态分支').toBeGreaterThan(-1);
    expect(emptyIdx, '空态分支（!shown.length）不见了').toBeGreaterThan(-1);
    expect(errIdx, '错误态必须排在空态之前（否则失败会先命中空态）').toBeLessThan(emptyIdx);
  });

  it('反向断言：空态文案仍在（不能靠删空态绕过）', () => {
    expect(src, '空态被删了 ⇒ 真的没日志时用户看不到任何说明').toMatch(/暂无日志记录/);
  });
});