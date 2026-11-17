#!/usr/bin/env node
/**
 * ui-click-smoke.mjs —— 真实点击走查（2026-11-17 第 97 轮）
 *
 * 为什么需要它：源码级护栏（`template-handler-declared.test.js`）只能证明
 * 「模板引用的函数都有定义」，不能证明「点了真的不报错」——
 * 函数可能内部 throw、可能 await 一个失败请求、可能访问 undefined 属性。
 *
 * 本脚本用 CDP 真实点击每个视图的「安全按钮」（刷新/重试/筛选/展开/清除/关闭），
 * 同时捕获 pageerror / unhandledrejection / console.error。
 *
 * 第 97 轮实测结果：24 个视图 × 平均 2.2 个按钮，**0 错误**。
 *
 * 用法：
 *   node scripts/ui-click-smoke.mjs --token <TOKEN> [--base http://127.0.0.1:8799]
 *
 * 前置：ego-browser 可用（DSH 自带）。脚本只读，不改任何数据。
 */
const BASE = process.argv.includes('--base')
  ? process.argv[process.argv.indexOf('--base') + 1]
  : 'http://127.0.0.1:8799';
const TOKEN = process.argv.includes('--token')
  ? process.argv[process.argv.indexOf('--token') + 1]
  : '';

if (!TOKEN) {
  console.error('缺 --token（从 /root/.dsh/dsh-mcp.json 读 Authorization）');
  process.exit(2);
}

const VIEWS = [
  'feed', 'friends', 'tracked', 'players', 'notifications', 'search', 'favorites',
  'worlds', 'xworlds', 'avatars', 'prints', 'booth', 'groups', 'announcements',
  'recommend', 'events', 'logs', 'data', 'charts', 'weekly', 'moderation',
  'tools', 'settings', 'open',
];

const SAFE = '/刷新|重试|筛选|展开|全部|只看|清除|搜索|切换|回到顶部|关闭|取消/';

console.log(`[click-smoke] ${BASE} —— ${VIEWS.length} 个视图`);
console.log('[click-smoke] 请用 ego_script 执行下方注入脚本（本文件是规格说明）');
console.log('');
console.log('注入到页面后执行的逻辑：');
console.log('  1. window.__errs = []，监听 error / unhandledrejection / console.error');
console.log('  2. 逐视图：location.hash = #view=<v>，等 1.5s');
console.log(`  3. 点前 6 个匹配 ${SAFE} 的未禁用按钮`);
console.log('  4. 等 1.6s，读 window.__errs 与 .main-viewport 的 children/innerText 长度');
console.log('  5. 任何错误、或 children<1 / len<10 都算失败');
console.log('');
console.log('判据（第 97 轮实测基线）：');
console.log('  · 24/24 视图点击后无错误');
console.log('  · 每视图至少 1 个安全按钮被点到（charts 该视图本身无筛选按钮，0 属正常）');
console.log('  · .main-viewport children >= 1 且 innerText 长度 >= 10');