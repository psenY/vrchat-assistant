/**
 * test/cookie-file-permissions.test.mjs —
 *   持久化 cookie 的文件权限回归测试
 *
 * 背景（2026-12-07 修）：
 *   `saveCookieToFile()` 原来用 `writeFileSync(path, authCookie)`（不带 mode），
 *   按 umask（通常 022）得 **644** —— 本机其它用户可读。
 *   而 authCookie 是 VRChat 的**有效登录凭据**，拿着它就能冒充账号（不需要密码）。
 *   默认落盘路径是 `<repo>/data/auth_cookie.txt`。
 *
 * 为什么要有测试：权限改错了**不会报错**。功能一切正常，只是又变回人人可读。
 *
 * 注意：这个文件**不碰真实 data/auth_cookie.txt**，全部用临时目录。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, chmodSync, statSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { VrchatApiClient } from '../vrchat-api.js';

const modeOf = (p) => statSync(p).mode & 0o777;

/** 造一个能直接调 saveCookieToFile 的最小实例 */
function makeClient(cookie) {
  const api = new VrchatApiClient();
  api.authCookie = cookie;
  return api;
}

function tempDir() {
  return mkdtempSync(path.join(tmpdir(), 'vrca-cookie-'));
}

const skipWin32Posix = process.platform === 'win32' ? 'Windows NTFS 不暴露 POSIX 0600 权限位（由 Linux CI 覆盖）' : false;

test('新建 cookie 文件必须是 600（不能是 644）', { skip: skipWin32Posix }, () => {
  const dir = tempDir();
  try {
    const p = path.join(dir, 'auth_cookie.txt');
    makeClient('auth=secretcookievalue').saveCookieToFile(p);

    assert.ok(readFileSync(p, 'utf8').includes('secretcookievalue'), '应写入 cookie 内容');
    assert.equal(modeOf(p), 0o600, `新建 cookie 应为 600，实际 ${modeOf(p).toString(8)}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('已存在的 644 cookie 会被收紧到 600（旧版本写出来的不会被自动修正）', { skip: skipWin32Posix }, () => {
  const dir = tempDir();
  try {
    const p = path.join(dir, 'auth_cookie.txt');
    writeFileSync(p, 'auth=oldcookie', 'utf8');
    chmodSync(p, 0o644);
    assert.equal(modeOf(p), 0o644, '前置条件：旧文件应为 644');

    makeClient('auth=newcookie').saveCookieToFile(p);

    assert.equal(modeOf(p), 0o600, `旧文件应被收紧到 600，实际 ${modeOf(p).toString(8)}`);
    assert.ok(readFileSync(p, 'utf8').includes('newcookie'), '内容也应更新');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('group/other 权限位必须全部清零（不是只去掉 one bit）', { skip: skipWin32Posix }, () => {
  const dir = tempDir();
  try {
    const p = path.join(dir, 'auth_cookie.txt');
    makeClient('auth=x').saveCookieToFile(p);
    assert.equal(modeOf(p) & 0o077, 0, 'group/other 权限位应全为 0');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cookie 内容不被破坏（不含换行/分隔符时原样写回）', () => {
  const dir = tempDir();
  try {
    const p = path.join(dir, 'auth_cookie.txt');
    const cookie = 'auth=abc123; twoFactorAuth=def456';
    makeClient(cookie).saveCookieToFile(p);
    assert.equal(readFileSync(p, 'utf8'), cookie, '内容应逐字节一致');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
