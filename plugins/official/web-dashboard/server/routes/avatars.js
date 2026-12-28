import { parseLimit, readJsonBody, sendJson } from '../http.js';
import {
  CACHE_TTLS,
  getCached,
  getStale,
  isCacheablePayload,
  persistGet,
  persistSet,
  setBoundedMap,
  setCached,
  singleflight,
} from '../state.js';

// /auth/user 结果缓存：uid 与当前模型短时间内不变，避免每次冷缓存都串行多 1 个限流请求
let meCache = { at: 0, data: null };
let meInflight = null;
export function clearMeCache() {
  meCache = { at: 0, data: null };
}
// 2026-11-17 第 109 轮：30s → 5min。
// 依据：
//  ① 实测 /me 冷缓存 **5.85s**（loadMe 打 VRChat /auth/user，限流队列）
//  ② 它被首屏 store.js 调用，30s TTL 意味着每分钟必有一次 5.85s 的慢请求
//  ③ 数据本身（userId / displayName）变化极慢；status 变化由 index.js 的
//     `dashboard.latestSelfStatus`（本地 events 表）覆盖，**不依赖这个缓存**
//  ④ index.js:1110 的注释本来就写着「复用 avatars.js 的 5min /auth/user 缓存」——
//     实现与注释不符，这里按注释的语义对齐。
const ME_TTL = 300_000;
function refreshMe(api) {
  if (meInflight) return meInflight;
  meInflight = Promise.resolve()
    .then(() => api.vrchat.fetch('/auth/user'))
    .then((me) => {
      meCache = { at: Date.now(), data: me };
      return me;
    })
    .finally(() => {
      meInflight = null;
    });
  return meInflight;
}
export async function loadMe(api, fresh = false) {
  if (!fresh && meCache.data && Date.now() - meCache.at < ME_TTL) return meCache.data;
  if (!fresh && meCache.data) {
    refreshMe(api).catch((err) => api?.log?.(`[dashboard] SWR loadMe 刷新失败: ${err?.message || err}`));
    return meCache.data;
  }
  return refreshMe(api);
}

// 拉取我的模型列表 + 收藏 + 当前使用（内部：auth/user → avatars 串行，favorites 并行）
async function loadAvatarsPayload(api, limit) {
  const me = await loadMe(api);
  const uid = me && me.id ? me.id : 'me';
  let uploaded = [];
  try {
    uploaded = await api.vrchat.fetch(`/avatars?userId=${encodeURIComponent(uid)}&n=${limit}&sort=updated&releaseStatus=all`);
  } catch {
    uploaded = await api.vrchat.fetch(`/avatars?userId=${encodeURIComponent(uid)}&n=${limit}&sort=updated`);
  }
  const [favoriteResult] = await Promise.allSettled([
    api.vrchat.fetch(`/avatars/favorites?n=${limit}`),
  ]);
  const avatars = (Array.isArray(uploaded) ? uploaded : []).map(avatar => ({
    avatarId: avatar.id,
    name: avatar.name,
    description: avatar.description || '',
    imageUrl: avatar.thumbnailImageUrl || avatar.imageUrl || '',
    releaseStatus: avatar.releaseStatus || '',
    version: avatar.version || 0,
    unityVersion: avatar.unityVersion || '',
    authorName: avatar.authorName || '',
    authorId: avatar.authorId || '',   // 2026-11-17: 供前端点作者名跳用户卡（此前只有名字，无法跳转）
    featured: !!avatar.featured,
  }));
  const favoriteAvatars = (favoriteResult.status === 'fulfilled' && Array.isArray(favoriteResult.value)
    ? favoriteResult.value : []).map(avatar => ({
      avatarId: avatar.id,
      name: avatar.name,
      releaseStatus: avatar.releaseStatus || '',
      imageUrl: avatar.thumbnailImageUrl || avatar.imageUrl || '',
      version: avatar.version || 0,
    }));
  return {
    count: avatars.length,
    avatars,
    favoriteAvatars,
    current: me ? {
      avatarId: me.currentAvatar || '',
      name: (avatars.find(a => a.avatarId === me.currentAvatar) || {}).name || '',
      imageUrl: me.currentAvatarImageUrl || me.currentAvatarThumbnailImageUrl || '',
    } : null,
  };
}

// avatar 详情缓存（VRChat API 限流，模型详情少变：30 分钟 + stale-while-revalidate，对齐 VRCX 本地库思路）
const avatarDetailCache = new Map();
const AVATAR_DETAIL_TTL = 30 * 60_000;
const AVATAR_DETAIL_MAX = 300;
async function loadAvatarDetail(api, avatarId) {
  const avatar = await api.vrchat.fetch(`/avatars/${encodeURIComponent(avatarId)}`);
  return {
    avatarId: avatar.id,
    name: avatar.name,
    description: avatar.description || '',
    imageUrl: avatar.thumbnailImageUrl || avatar.imageUrl || '',
    authorName: avatar.authorName || '',
    releaseStatus: avatar.releaseStatus || '',
    version: avatar.version || 0,
    unityVersion: avatar.unityVersion || '',
    featured: !!avatar.featured,
    tags: Array.isArray(avatar.tags) ? avatar.tags : [],
    stats: avatar.avatarStats || null,
  };
}

// 按 avatarId 取模型名（/me 的 currentAvatar 等），复用 30min 缓存
export async function loadAvatarName(api, avatarId) {
  if (!avatarId || typeof avatarId !== 'string' || !avatarId.startsWith('avtr_')) return '';
  const c = avatarDetailCache.get(avatarId);
  if (c && Date.now() - c.at < AVATAR_DETAIL_TTL) return c.data.name || '';
  try {
    const d = await loadAvatarDetail(api, avatarId);
    setBoundedMap(avatarDetailCache, avatarId, { at: Date.now(), data: d }, AVATAR_DETAIL_MAX, AVATAR_DETAIL_TTL);
    return d.name || '';
  } catch {
    // 过期有旧数据：秒回旧名 + 后台刷新
    if (c) {
      loadAvatarDetail(api, avatarId)
        .then((d) => setBoundedMap(avatarDetailCache, avatarId, { at: Date.now(), data: d }, AVATAR_DETAIL_MAX, AVATAR_DETAIL_TTL))
        .catch((err) => api?.log?.(`[dashboard] SWR avatarName(${avatarId}) 刷新失败: ${err?.message || err}`));
      return c.data.name || '';
    }
    return '';
  }
}

/**
 * 把一个 `GET /auth/user/playermoderations` 条目映射成前端期望的形状：
 *   { userId, displayName, status, trustLevel, avatarImageUrl }
 * （ModerationView.vue 按这些字段渲染行：头像回退、信任色点、状态文案、解除按 userId+type）。
 *
 * ⚠️ 字段名待实测确认：本仓没有任何真实账号对 playermoderations 的字段做过实测采样
 * （旧端点 404 时屏蔽列表必然是空的）。已知/社区观察到的形状通常是
 * `{ created, id, type, targetUserId, targetDisplayName, ... }`——注意它是
 * **playerModeration 记录**（谁在什么时候被 block/mute），不是完整的 User 对象，
 * 因此取不到 status / trustLevel / 头像。故这里按候选字段名依次尝试并**只保留真值**，
 * 缺失就留空串（前端已有 `x.displayName || x.userId`、`avatarLabel(...)` 兜底），
 * 绝不用 `user.id` 之类的旧端点字段名硬取（那会把真实记录也变成 undefined）。
 *
 * @param {any} m playermoderations 单项
 * @returns {{userId:string,displayName:string,status:string,trustLevel:string,avatarImageUrl:string}|null}
 *   拿不到 userId 的脏条目返回 null（由调用方过滤，避免渲染出无法解除的空行）
 */
function normalizePlayerModeration(m) {
  if (!m || typeof m !== 'object') return null;
  // 候选字段名依次尝试（每个都可能是 undefined / 空串 / 非字符串）
  const pick = (...candidates) => {
    for (const c of candidates) {
      if (typeof c === 'string' && c) return c;
    }
    return '';
  };
  const userId = pick(m.targetUserId, m.moderated, m.userId, m.targetId);
  if (!userId) return null;   // 脏条目：无目标用户 ⇒ 不可解除，不渲染
  return {
    userId,
    displayName: pick(m.targetDisplayName, m.displayName, m.moderatedDisplayName, m.targetUserName),
    // 下面三项是完整 User 对象才有的字段；playerModeration 记录通常不带 ⇒ 防御性取值，缺失留空
    status: pick(m.targetStatus, m.status),
    trustLevel: pick(m.targetTrustLevel, m.trustLevel),
    avatarImageUrl: pick(
      m.targetAvatarImageUrl,
      m.currentAvatarImageUrl,
      m.currentAvatarThumbnailImageUrl,
      m.avatarImageUrl,
    ),
  };
}

/**
 * 从 playermoderations 记录里推断 type 是否匹配查询参数。
 * VRChat 服务端按理已按 `?type=` 过滤，但旧端点曾静默忽略过滤参数 ⇒ 拿不到就全量返回，
 * 于是屏蔽页会把静音的人当屏蔽的人、点「解除」发错 type。这里做一次客户端侧兜底过滤：
 * 有 `type` 字段才判，无该字段（未知形状）一律放行（宁可多显示也不吞数据）。
 * @param {any} m
 * @param {'block'|'mute'} want
 */
function matchesModerationType(m, want) {
  const t = m && typeof m.type === 'string' ? m.type.toLowerCase() : '';
  if (!t) return true;
  return t === want;
}

export function registerAvatarRoutes(api, dashboardState) {
  const logSwrErr = (label, err) => api?.log?.(`[dashboard] SWR ${label} 刷新失败: ${err?.message || err}`);

  api.http.registerRoute({
    method: 'GET',
    path: '/api/dashboard/moderation',
    handler: async (_req, res) => {
      const cached = getCached(dashboardState, 'moderation');
      if (cached) return sendJson(res, cached);
      const refresh = () => singleflight(dashboardState, 'moderation', async () => {
        const [blocked, muted] = await Promise.allSettled([
          api.vrchat.fetch('/auth/user/playermoderations?type=block'),
          api.vrchat.fetch('/auth/user/playermoderations?type=mute'),
        ]);
        const normalize = (arr, want) => (Array.isArray(arr)
          ? arr.filter((m) => matchesModerationType(m, want)).map(normalizePlayerModeration).filter(Boolean)
          : []);
        const payload = {
          blocked: blocked.status === 'fulfilled' ? normalize(blocked.value, 'block') : null,
          muted: muted.status === 'fulfilled' ? normalize(muted.value, 'mute') : null,
        };
        if (isCacheablePayload(payload) && (payload.blocked !== null || payload.muted !== null)) {
          setCached(dashboardState, 'moderation', payload);
        }
        return payload;
      });
      const stale = getStale(dashboardState, 'moderation');
      if (stale) {
        refresh().catch((err) => logSwrErr('moderation', err));
        return sendJson(res, stale);
      }
      sendJson(res, await refresh());
    },
  });

  // 解除屏蔽/静音（PUT /auth/user/unplayermoderate {moderated, type}——VRChat 无按 moderationId 删除，
  // 按 userId + type 操作；成功后失效缓存）。旧前端曾调本路由但后端从未实现（补全）。
  api.http.registerRoute({
    method: 'POST',
    path: '/api/dashboard/moderation/delete',
    handler: async (req, res) => {
      try {
        const body = await readJsonBody(req);
        const userId = (body && body.userId) || '';
        const type = (body && body.type) || '';
        if (!userId || !['block', 'mute'].includes(type)) {
          return sendJson(res, { error: 'bad-params: 需要 userId 与 type(block|mute)' });
        }
        // 解除屏蔽/静音属破坏性操作：安全模式下拦截（与 remove_from_watchlist 等走 tools.call 的工具一致）
        try {
          const snap = await api.consume('dashboard.snapshot');
          if (snap && snap.safeMode) {
            return sendJson(res, { error: '安全模式已启用：解除屏蔽/静音（unplayerModerate）属破坏性操作，已被禁用。' });
          }
        } catch { /* 快照不可用时放行（保持可用性） */ }
        await api.vrchat.unplayerModerate(userId, type);
        setCached(dashboardState, 'moderation', null, 0); // 失效缓存，下次拉新
        sendJson(res, { ok: true });
      } catch (e) {
        sendJson(res, { error: String(e.message || e) });
      }
    },
  });

  api.http.registerRoute({
    method: 'GET',
    path: '/api/dashboard/avatars',
    handler: async (req, res) => {
      const url = new URL(req.url, 'http://localhost');
      const limit = parseLimit(url.searchParams.get('limit') || 40, 30, 100);
      const ck = `avatars:${limit}`;
      // 1) 有效缓存：直接返回
      const cached = persistGet(dashboardState, ck);
      if (cached && cached.data && Date.now() - cached.at < CACHE_TTLS.avatars) {
        return sendJson(res, cached.data);
      }
      const refresh = () => singleflight(dashboardState, ck, async () => {
        const payload = await loadAvatarsPayload(api, limit);
        if (isCacheablePayload(payload)) persistSet(dashboardState, ck, payload);
        return payload;
      });
      // 2) 过期但有旧数据：先返回旧数据秒开，后台异步刷新（stale-while-revalidate）
      if (cached && cached.data) {
        refresh().catch((err) => logSwrErr(ck, err));
        return sendJson(res, cached.data);
      }
      // 3) 真正冷缓存：singleflight 拉取
      try {
        sendJson(res, await refresh());
      } catch (e) {
        sendJson(res, { count: 0, avatars: [], favoriteAvatars: [], error: String(e.message || e) });
      }
    },
  });

  // avatar 详情缓存与 loadAvatarDetail/loadAvatarName 已提升到模块级（供 /me 复用）
  api.http.registerRoute({
    method: 'GET',
    path: '/api/dashboard/avatar',
    handler: async (req, res) => {
      const url = new URL(req.url, 'http://localhost');
      const avatarId = url.searchParams.get('avatarId') || '';
      if (!avatarId) return sendJson(res, {});
      const c = avatarDetailCache.get(avatarId);
      if (c && Date.now() - c.at < AVATAR_DETAIL_TTL) return sendJson(res, c.data);
      if (c) {
        // 过期有旧数据：先返回秒开，后台刷新
        sendJson(res, c.data);
        loadAvatarDetail(api, avatarId)
          .then((d) => setBoundedMap(avatarDetailCache, avatarId, { at: Date.now(), data: d }, AVATAR_DETAIL_MAX, AVATAR_DETAIL_TTL))
          .catch((err) => logSwrErr(`avatar(${avatarId})`, err));
        return;
      }
      try {
        const d = await loadAvatarDetail(api, avatarId);
        setBoundedMap(avatarDetailCache, avatarId, { at: Date.now(), data: d }, AVATAR_DETAIL_MAX, AVATAR_DETAIL_TTL);
        sendJson(res, d);
      } catch (e) {
        sendJson(res, { error: String(e.message || e) });
      }
    },
  });
}
