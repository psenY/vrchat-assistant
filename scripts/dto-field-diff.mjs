#!/usr/bin/env node
//
// dto-field-diff.mjs —— 后端真实 DTO 字段 vs 前端读取字段的差集（2026-11-17 第 151 轮）
//
// 为什么需要脚本：第 148/150 轮靠这个方法抓到 2 个「功能从来没工作过」的缺陷
// （favorites 的 userId 取错、tracked 的 SELECT 漏了 platform）。
// 但那是手工做的，覆盖 4 个端点花了很久。
//
// ⚠️ 三条必须遵守的判据（前几轮踩过的坑）：
//   1. 对 stale-while-revalidate 端点必须请求**两次**（第一次返回旧缓存结构）
//   2. 打印字段列表时**不要截断**（第 150 轮我用了 [:14]，误报 4 个「缺失」）
//   3. `a.field || b.field` 是兜底写法，两边字段任一存在即可，不算缺失
//
// 用法：
//   node scripts/dto-field-diff.mjs <token> <viewFile> <backendVar> <endpoint> [fieldList]
//
// 例：node scripts/dto-field-diff.mjs $TOK views/PrintsView.vue p /api/dashboard/prints

import { readFileSync } from 'node:fs';
import path from 'node:path';

const [, , TOKEN, VIEW, VAR, ENDPOINT] = process.argv;
if (!TOKEN || !VIEW || !VAR || !ENDPOINT) {
  console.error('用法: node dto-field-diff.mjs <token> <viewFile> <backendVar> <endpoint>');
  process.exit(1);
}

const BASE = 'http://127.0.0.1:8799';
const H = { Authorization: 'Bearer ' + TOKEN };

async function getJson(p) {
  const r = await fetch(BASE + p, { headers: H });
  return r.json();
}

// 判据 1：请求两次，用第二次（stale-while-revalidate）
await getJson(ENDPOINT);
await new Promise((r) => setTimeout(r, 800));
const d = await getJson(ENDPOINT);

// 找第一个「对象数组」字段作为 DTO 元素
let arrKey = null;
let sample = null;
for (const [k, v] of Object.entries(d)) {
  if (Array.isArray(v) && v.length && typeof v[0] === 'object' && v[0] !== null) {
    arrKey = k;
    sample = v[0];
    break;
  }
}
if (!sample) {
  console.log('跳过：响应里没有对象数组（可能是 null / 空 / 纯标量）');
  console.log('  顶层 keys:', Object.keys(d));
  process.exit(0);
}

// 判据 2：不截断
const backend = new Set(Object.keys(sample));
console.log('后端 ' + ENDPOINT + ' → ' + arrKey + '[0] 字段（' + backend.size + ' 个）:');
console.log('  ' + [...backend].join(', '));

// 前端读取
const src = readFileSync(path.resolve(VIEW), 'utf8');
const BUILTIN = new Set('length map filter find some every slice forEach indexOf includes join split toLowerCase trim replace sort concat push pop shift unshift keys values entries has size get set delete add toFixed toString'.split());
const used = new Set();
for (const m of src.matchAll(new RegExp('\\b' + VAR + '\\.([a-zA-Z]+)', 'g'))) used.add(m[1]);
for (const b of BUILTIN) used.delete(b);

// 判据 3：`a.field || b.field` 兜底 —— 两侧都要抓。
// 第 151 轮实测：只抓「在 || 前面」的会漏掉 `p.printId || p.fileId` 里的 fileId。
const fallback = new Set();
// 形式一：VAR.field ||  (在左侧)
for (const m of src.matchAll(new RegExp('\\b' + VAR + '\\.([a-zA-Z]+)\\s*\\|\\|', 'g'))) fallback.add(m[1]);
// 形式二：|| VAR.field  (在右侧)
for (const m of src.matchAll(new RegExp('\\|\\|\\s*' + VAR + '\\.([a-zA-Z]+)', 'g'))) fallback.add(m[1]);

const missing = [...used].filter((f) => !backend.has(f));
const realMissing = missing.filter((f) => !fallback.has(f));

console.log('');
console.log('前端读 ' + used.size + ' 个字段');
if (missing.length === 0) {
  console.log('  ✓ 无缺失');
} else {
  console.log('  后端无此字段 ' + missing.length + ' 个: ' + missing.join(', '));
  if (realMissing.length) {
    console.log('  ⚠️ 无 || 兜底（更可能是真缺陷）: ' + realMissing.join(', '));
    process.exitCode = 2;
  } else {
    console.log('  ✓ 全部有 || 兜底（属正常写法，两个端点字段名不同）');
  }
}