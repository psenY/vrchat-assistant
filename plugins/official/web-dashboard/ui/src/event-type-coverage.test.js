// @vitest-environment happy-dom
/**
 * event-type-coverage.test.js —— typeOf 必须覆盖后端实际写入的类型（2026-11-17）
 *
 * 这是第三处「跨进程契约」检查（前两处：profile 默认值、userProfile DTO）。
 *
 * 为什么重要：`typeOf()` 把后端多种历史形状归一成前端展示类型。
 * 若后端新写一个子类型而 typeOf 没跟上，前端会把这些事件全部显示成「资料变动」（other）——
 * 不报错、不空白，只是**语义错了**，最难发现。
 *
 * ⚠️ 判据演进（第一版抓错字段，记录）：
 *   初版扫 `type: 'xxx'` 想找 events.type，结果抓到的是
 *   `changes.push({ type: 'avatar' })` —— 那是 contentJson.type（子类型），不是 events.type。
 *   events.type 实际是字面量 'friend-update' / 'user-update'，真正的差异在 updateType。
 *   改为：**扫 changes.push({ type }) 的子类型**，与 typeOf 里 `x.updateType === 'xxx'` 求差集。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TYPE_LABELS, TYPE_ICONS, TYPE_SEVERITIES, typeOf } from './constants/event-types.js';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');
const fnSrc = readFileSync(path.join(SRC, 'constants/event-types.js'), 'utf8');

function typeOfBody() {
  return (fnSrc.match(/export function typeOf\(x\) \{([\s\S]*?)\n\}/) || [, ''])[1];
}

describe('事件类型覆盖', () => {
  it('三张元数据表字段齐全（有 label 就必须有 icon 和 severity）', () => {
    const labels = new Set(Object.keys(TYPE_LABELS));
    const icons = new Set(Object.keys(TYPE_ICONS));
    const sevs = new Set(Object.keys(TYPE_SEVERITIES));
    expect(labels.size, 'LABELS 数量异常').toBeGreaterThanOrEqual(20);
    const missIcon = [...labels].filter((t) => !icons.has(t));
    const missSev = [...labels].filter((t) => !sevs.has(t));
    expect(missIcon, '这些类型没有图标: ' + missIcon.join(', ')).toEqual([]);
    expect(missSev, '这些类型没有严重度: ' + missSev.join(', ')).toEqual([]);
  });

  it('后端写入的每个 updateType 子类型，typeOf 都必须映射', () => {
    const ep = readFileSync(path.join(REPO, 'core/event-pipeline.js'), 'utf8');
    // contentJson 的子类型来自 changes.push({ type: 'xxx', payload })
    const written = new Set([...ep.matchAll(/changes\.push\(\{\s*type:\s*'([a-zA-Z_][\w]*)'/g)].map((m) => m[1]));
    expect(written.size, '后端子类型没解析到 ⇒ 判据失效').toBeGreaterThan(0);
    const handled = new Set([...typeOfBody().matchAll(/x\.updateType === '([a-zA-Z_]+)'/g)].map((m) => m[1]));
    const missing = [...written].filter((t) => !handled.has(t));
    expect(missing, '这些 updateType 没有映射，前端会显示成「资料变动」: ' + missing.join(', ')).toEqual([]);
  });

  it('每个已知 events.type 经 typeOf 后必须得到一个有标签的展示类型', () => {
    const samples = [
      { type: 'friend-location' }, { type: 'friend-online' }, { type: 'friend-offline' },
      { type: 'friend-active' }, { type: 'friend-add' }, { type: 'friend-delete' },
      { type: 'unknown' }, { type: 'content-refresh' }, { type: 'group-joined' },
      { type: 'user-location' }, { type: 'user-update' }, { type: 'friend-update' },
    ];
    const bad = samples.filter((s) => !TYPE_LABELS[typeOf(s)]);
    expect(bad.map((s) => s.type), '这些 type 归一后没有对应标签').toEqual([]);
  });
});