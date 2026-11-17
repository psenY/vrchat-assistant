// @vitest-environment node
/**
 * no-emoji-in-runtime-output.test.js —— 日志与 API 响应不得有 emoji（2026-11-17）
 *
 * 用户原话：「不喜欢 emoji，界面与日志都要简洁正式」。
 *
 * 第 87 轮实测：后端源码 298 处 emoji，其中 **294 处在代码注释**（审查标记 ⚠️/💡/🔴/🔒，
 * 给人读的，不输出）。真正会到用户眼前的只有 4 处：
 *
 *   core/dashboard-services.js  ⚠️   在 import 行尾注释里 → 修正后确认不渲染
 *   ui/src/store.js             ✓    在 console.log（前端调试台，用户看不到）
 *   server/safe-mode.js         🔒   **进 API 错误消息** → 已删
 *   server/routes/avatars.js    🔒   **进 API 错误消息** → 已删
 *
 * 判据：只在「运行时输出函数」所在行扫 emoji，跳过纯注释行。
 * 覆盖面：logger.* / console.* / opsLog / sendJson / throw new Error。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');

const isEmoji = (ch) => {
  const o = ch.codePointAt(0);
  return (o >= 0x1f300 && o <= 0x1faff) || (o >= 0x2600 && o <= 0x27bf) || o === 0xfe0f;
};

const RUNTIME = /\b(logger\.(?:debug|info|warn|error)|console\.(?:log|warn|error|info)|opsLog|sendJson\(res, \{|throw new Error\()/;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (name === 'node_modules' || name === '.git') continue;
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.js') && !name.endsWith('.test.js')) out.push(p);
  }
  return out;
}

describe('运行时输出无 emoji', () => {
  it('日志 / API 响应 / 异常消息里不得有 emoji', () => {
    const bad = [];
    let scanned = 0;
    for (const sub of ['core', 'plugins/official/web-dashboard']) {
      const base = path.join(REPO, sub);
      for (const p of walk(base)) {
        scanned++;
        const src = readFileSync(p, 'utf8');
        src.split('\n').forEach((line, i) => {
          const s = line.trim();
          if (s.startsWith('//') || s.startsWith('*') || s.startsWith('/*')) return;
          if (!RUNTIME.test(line)) return;
          // ⚠️ 必须只算**字符串字面量内部**的 emoji（2026-11-17 第 87 轮自我修正）：
          // 初版只看「行里有 emoji + 行里有运行时函数」，于是行尾注释里的审查标记
          // （⚠️ / ✓）被误报成「会输出」。行尾注释不渲染、不记日志。
          const literals = line.match(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g) || [];
          for (const lit of literals) {
            const hits = [...lit].filter(isEmoji);
            if (hits.length) {
              bad.push(path.relative(REPO, p) + ':' + (i + 1) + ' ' + hits.join('') + ' | ' + lit.slice(0, 40));
              break;
            }
          }
        });
      }
    }
    expect(scanned, '扫描文件数异常偏少 ⇒ 判据失效').toBeGreaterThanOrEqual(50);
    expect(bad, '这些 emoji 会出现在日志或接口响应里:\n' + bad.join('\n')).toEqual([]);
  });
});