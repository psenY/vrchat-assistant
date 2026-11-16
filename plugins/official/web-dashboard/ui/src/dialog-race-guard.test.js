// @vitest-environment happy-dom
/**
 * dialog-race-guard.test.js —— 实体弹窗的异步竞态守卫（2026-11-17）
 *
 * 真实缺陷：5 个实体弹窗里，UserDialog / WorldDialog / InstanceDialog 有守卫
 * （createSeqGuard + isCurrent），但 **AvatarDialog / GroupDialog 没有** ——
 * await 之后直接写状态。另外 WorldDialog 里两个「tab 内加载」函数
 * （loadWorldPrints / loadAuthorWorlds）也只有声明没有校验。
 *
 * 用户可见后果：
 *   - 点开模型 A，没等响应就点开 B ⇒ A 的数据写进 B 的界面；
 *   - 世界弹窗切 tab 期间切世界 ⇒ 新世界的「相册」被误标为已加载，从此不再请求。
 *
 * ⚠️ 判据演进记录（第一版太弱，变异自证抓不出来）：
 *   初版只检查「文件里有没有 isCurrent(」+「它出现在某个 await 之后」。
 *   把 await 后那句校验删掉、只留 finally 里的 isCurrent，测试**依然全绿** ——
 *   因为 finally 里也有 isCurrent，位置也在 await 之后。
 *   现改为：**每一处「await 之后的状态赋值」之前，必须有一个 isCurrent 检查**。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const COMP = path.join(SRC, 'components');

/** 取出组件里所有 async 函数体 */
function asyncFns(src) {
  const out = [];
  for (const m of src.matchAll(/async function (\w+)\s*\([^)]*\)\s*\{/g)) {
    const name = m[1];
    const start = m.index + m[0].length - 1;
    let depth = 0;
    let i = start;
    while (i < src.length) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}') {
        depth--;
        if (depth === 0) break;
      }
      i++;
    }
    out.push({ name, body: src.slice(start, i + 1) });
  }
  return out;
}

const dialogFiles = readdirSync(COMP)
  .filter((f) => f.endsWith('Dialog.vue'))
  .map((f) => ({ name: f, src: readFileSync(path.join(COMP, f), 'utf8') }));

/** 状态赋值：xxx.value = ... / xxx = ... （排除本地变量与 guard 自身） */
function stateWrites(body) {
  const out = [];
  for (const m of body.matchAll(/^\s*([\w.$]+?)\.value\s*=[^=]/gm)) {
    out.push({ pos: m.index, target: m[1] });
  }
  return out;
}

describe('实体弹窗异步竞态守卫', () => {
  it('至少扫到 3 个含 await 的弹窗函数（防止用例静默失效）', () => {
    const n = dialogFiles.filter((d) => asyncFns(d.src).some((f) => f.body.includes('await'))).length;
    expect(n).toBeGreaterThanOrEqual(3);
  });

  it('弹窗必须声明守卫（createSeqGuard）', () => {
    const missing = dialogFiles
      .filter((d) => asyncFns(d.src).some((f) => f.body.includes('await') && stateWrites(f.body).length > 0))
      .filter((d) => !/Guard\.begin\(/.test(d.src))
      .map((d) => d.name);
    expect(missing, '这些弹窗 await 后直接写状态，切换对象会串数据:\n' + missing.join('\n')).toEqual([]);
  });

  it('每一处 await 之后的状态赋值，前面必须有 isCurrent 校验', () => {
    const bad = [];
    for (const { name, src } of dialogFiles) {
      for (const { name: fn, body } of asyncFns(src)) {
        const awaitIdx = body.indexOf('await ');
        if (awaitIdx === -1) continue;
        for (const w of stateWrites(body)) {
          if (w.pos < awaitIdx) continue;           // await 之前的初始化，不算
          // 排除：finally 里收尾的 loading 类、错误文案（只在失败时写，不会串数据）
          if (/loading|Loading|error|Error/i.test(w.target)) continue;
          // 排除：用户动作的结果（不是「按实体加载」，动作自带身份，无切对象场景）
          const callAfterAwait = body.slice(awaitIdx, awaitIdx + 60);
          const isAction = /^await (post|put|del|delete|set|toggle|create|rate|mark|remove|save|confirm)\b/.test(callAfterAwait);
          if (isAction) continue;
          // 从 await 到该赋值之间，必须出现 isCurrent
          const between = body.slice(awaitIdx, w.pos);
          if (!/isCurrent\(/.test(between)) {
            bad.push(name + '::' + fn + '  ' + w.target + '.value = （await 后无校验）');
          }
        }
      }
    }
    expect(bad, '这些赋值前没有 isCurrent 校验，过期响应会覆盖新数据:\n' + bad.join('\n')).toEqual([]);
  });
});
