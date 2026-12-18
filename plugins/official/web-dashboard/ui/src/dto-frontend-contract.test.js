// @vitest-environment happy-dom
/**
 * dto-frontend-contract.test.js —— 后端 DTO 字段与前端读取必须对得上（2026-11-17）
 *
 * 前几轮用「模板实际访问 × 默认值常量」求差集抓到了 profile 缺字段（第 32 轮）。
 * 这一轮把它推到源头：**后端 DTO 提供了哪些字段，前端有没有真的在读；
 * 前端读的字段，后端有没有真的给。**
 *
 * 做法：从 `core/dashboard-services.js` 里 dashboard.userProfile 的 return 对象
 * 提取顶层字段，与 UserDialog.vue 模板里的 profile.xxx 求差集。
 *
 * 判据（双向）：
 *   1. 前端读的每个 profile 字段，后端必须提供（否则永远 undefined）
 *   2. 反向断言：两边都能扫到足够多的字段（防解析失败后静默通过）
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(SRC, '../../../../..');   // 仓库根

const svc = readFileSync(path.join(REPO, 'core/dashboard-services.js'), 'utf8').replace(/\r\n/g, '\n');
const dlg = readFileSync(path.join(SRC, 'components/UserDialog.vue'), 'utf8').replace(/\r\n/g, '\n');

/** 从 userProfile 服务的 return 对象里取顶层字段名 */
function backendFields() {
  const i = svc.indexOf('const userProfileCache');
  expect(i, '找不到 userProfile 服务').toBeGreaterThan(-1);
  const seg = svc.slice(i, i + 14000);
  const k = seg.indexOf('return {\n      user,');
  if (k < 0) return [];
  const tail = seg.slice(k, k + 2000);
  const end = tail.indexOf('\n    };');
  const body = end > 0 ? tail.slice(0, end) : tail;
  return [...body.matchAll(/^      (\w+)[,:]/gm)].map((m) => m[1]);
}

/** 模板里读取的 profile 字段 */
function frontendFields() {
  const tpl = (dlg.match(/<template>([\s\S]*)<\/template>/) || [, ''])[1];
  return [...new Set([...tpl.matchAll(/profile\.([a-zA-Z]\w*)/g)].map((m) => m[1]))];
}

describe('后端 DTO × 前端读取', () => {
  it('两端字段都能解析到（防判据失效）', () => {
    expect(backendFields().length, '后端字段解析失败').toBeGreaterThanOrEqual(8);
    expect(frontendFields().length, '前端字段解析失败').toBeGreaterThanOrEqual(5);
  });

  it('前端读的每个 profile 字段后端都必须提供', () => {
    const be = new Set(backendFields());
    const fe = frontendFields();
    // stats 是嵌套对象，模板里通过 profile.stats.xxx 访问，顶层只判断 stats
    const missing = fe.filter((f) => !be.has(f));
    expect(missing, '这些字段前端在读但后端不提供，永远是 undefined: ' + missing.join(', ')).toEqual([]);
  });

});
describe('通知 DTO 的 groupId 提取（2026-11-17）', () => {
  // 生产实测（106 条 group.* 通知）：94 条能从 data.groupId 取到，
  // 12 条没有 data.groupId、但 link 里有 'group:grp_xxx' / 'event:grp_xxx,cal_yyy'。
  // 修复前这 12 条点不开群组。
  const src = readFileSync(path.join(REPO, 'core/dashboard-services.js'), 'utf8');

  it('notiGroupId 必须同时支持 data.groupId 与 link 提取', () => {
    expect(src, '缺 data.groupId 分支').toMatch(/src\.data && src\.data\.groupId/);
    expect(src, '缺 link 提取分支').toMatch(/group\|event\):\(grp_/);
  });

  it('link 提取的正则能覆盖生产里的两种形态', () => {
    const re = /^(?:group|event):(grp_[0-9a-f-]+)/i;
    expect('group:grp_6f7facb6-14d1-49a3-8079-2cf89433d397'.match(re)[1])
      .toBe('grp_6f7facb6-14d1-49a3-8079-2cf89433d397');
    expect('event:grp_b33be984-4b29-46f2-a19b-3acfff8aac00,cal_9fa5b304'.match(re)[1])
      .toBe('grp_b33be984-4b29-46f2-a19b-3acfff8aac00');
    // 不该误伤：user: 链接不是群组
    expect('user:usr_01234567-0123-4123-8123-0123456789ab'.match(re)).toBeNull();
  });
});

describe('通知群组跳转的字段名（2026-11-17）', () => {
  // 缺陷：/api/dashboard/notifications 由 server/routes/social.js 构造 DTO，群组字段名是 groupId；
  // 而 NotificationsView 一直读 notiGroupId（dashboard 服务的字段名）⇒ 群组通知点不开。
  // 生产实测：50 条通知里 39 条有 groupId，notiGroupId 一条都没有。
  const view = readFileSync(path.join(SRC, 'views/NotificationsView.vue'), 'utf8');
  const social = readFileSync(path.join(REPO, 'plugins/official/web-dashboard/server/routes/social.js'), 'utf8');

  it('后端 DTO 里群组字段的实际名字（用来钉住这份契约）', () => {
    expect(social, 'social.js 应产出 groupId').toMatch(/groupId:\s*\(n\.data/);
  });

  it('前端必须同时认 notiGroupId 与 groupId（两个 DTO 来源字段名不同）', () => {
    expect(view, '缺 groupId 兼容（const gid 赋值处）').toMatch(/const gid = x\.notiGroupId \|\| x\.groupId;/);
    expect(view, '打开群组时应使用合并后的变量').toMatch(/openGroup\(String\(gid\)\)/);
  });

  it('可点状态也要认 groupId（否则能点但不变色）', () => {
    expect(view).toMatch(/'nt-link':[^}]*x\.groupId/);
  });

  it('历史通知区必须复用 openNotificationTarget（不能只管用户跳转）', () => {
    // 缺陷：历史区此前只写 `openUser(...)`，群组通知点不开 ——
    // 与「当前通知」区同型的分叉（第 43 轮修了前者、漏了后者）。
    const hist = view.slice(view.indexOf('历史通知'), view.indexOf('图片放大预览'));
    // ⚠️ 不能只 toContain（2026-11-17 第 57 轮变异实测）：把 handle 改成 `(e) => void 0`
    // 后，字符串 openNotificationTarget(x) 只剩函数定义处 ⇒ 断言照样绿，但点击已无反应。
    // 必须断言「在 v-clickable 里被调用」这个使用点。
    expect(hist, '历史区的 v-clickable 未真正调用 openNotificationTarget')
      .toMatch(/v-clickable="\(e\) => openNotificationTarget\(x\)"/);
    expect(hist, '历史区仍在直接调 openUser').not.toMatch(/v-clickable="\(e\) => \(x\.senderUserId\?\.startsWith\('usr_'\) && openUser/);
    expect(hist, '历史区的可点状态漏了 groupId').toMatch(/'nt-link':[^}]*x\.groupId/);
  });
});

describe('friends DTO 契约（2026-11-17）', () => {
  // 生产实测 /api/dashboard/friends 返回 20 个字段。
  // 其中 worldCacheUpdatedAt 前端 0 次引用；bio / pronouns 只在事件对象上用，friend 对象上未用。
  // 这组用例钉住「前端确实在用的那批字段」后端必须给，防止将来字段改名后静默 undefined。
  const view = readFileSync(path.join(SRC, 'views/FriendsView.vue'), 'utf8');
  const comp = readFileSync(path.join(SRC, 'composables/useFriendGroups.js'), 'utf8');
  const svc = readFileSync(path.join(REPO, 'core/dashboard-services.js'), 'utf8');

  it('好友卡片显示用到的字段后端都必须提供', () => {
    // 从模板里反推：这些字段出现在 friend 卡片的绑定里
    const used = ['userId', 'displayName', 'trustLevel', 'memo', 'worldName', 'worldId', 'platform', 'status'];
    for (const f of used) {
      expect(view + comp, '前端在读 ' + f + '，但模板里找不到').toContain('.' + f);
    }
    // 后端 friends DTO 必须产出这些（选择器/键名）
    for (const f of ['userId', 'displayName', 'trustLevel', 'memo', 'worldName', 'worldId', 'platform', 'status']) {
      expect(svc, '后端 friends DTO 缺 ' + f).toMatch(new RegExp('\\b' + f + ':'));
    }
  });

  it('avatarOf 必须兼容 userIcon 与 avatarUrl 两种字段名', () => {
    expect(comp, 'avatarOf 只看一个字段，另一个来源会丢头像')
      .toMatch(/f\.userIcon \|\| f\.avatarUrl/);
  });
});
