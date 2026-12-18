export const CACHE_TTLS = Object.freeze({
  homeFavorites: 5 * 60_000,     // 首页收藏好友位置：数据变化不频繁，5 分钟
  avatars: 30 * 60_000,          // 我的模型（3 个限流请求 ~5s）：用户模型列表很少变，30 分钟
  moderation: 30 * 60_000,       // 屏蔽管理（2 个限流请求 ~5s）：屏蔽列表很少变，30 分钟
  favoriteWorlds: 30 * 60_000,   // 收藏世界（逐个查详情 ~7s）：30 分钟
  favoriteFriends: 10 * 60_000,  // 收藏好友：10 分钟
  coPlay: 10 * 60_000,           // 最近一起玩（DB 聚合 7 天同屏）：10 分钟
  // 2026-11-17 第 199 轮：prints 此前**完全没有缓存**，每次走 VRChat API 实测 3.1-6.4s。
  // 前端 prints 视图因此是 23 个视图里最慢的（3155ms，98% 花在这个接口）。
  // 照片列表变化不频繁（只有用户在游戏里拍照才变）⇒ 30 分钟足够。
  prints: 30 * 60_000,
  // 2026-11-17 第 200 轮：gallery 与 prints 同型（同样无缓存，实测两次 8.1s / 10.4s）。
  gallery: 30 * 60_000,
  // 2026-11-17 第 201 轮：notifications 无缓存（实测 3.9s / 5.2s）。
  // 通知是时效性数据 ⇒ TTL 只能 30 秒，且**不做** stale-while-revalidate
  // （宁可多等一会儿，也不能让用户看到过期通知）。
  notifications: 30_000,
  // 2026-11-17 第 201 轮：player-list 无缓存（实测 13.2s / 10.4s）。
  // 它串行跑 3 次 API（/auth/user → /instances/... → friends）⇒ 慢。
  // 实例成员变化快（进进出出）⇒ TTL 只 15 秒。
  playerList: 15_000,
});

export function createDashboardState() {
  return {
    homeFavorites: { at: 0, data: null },
    avatars: { at: 0, data: null },
    moderation: { at: 0, data: null },
    favoriteWorlds: { at: 0, data: null },
    favoriteFriends: { at: 0, data: null },
    coPlay: { at: 0, data: null },
    prints: { at: 0, data: null },
    gallery: { at: 0, data: null },
    notifications: { at: 0, data: null },
    playerList: { at: 0, data: null },
    worldRefillRunning: false,
  };
}

export function getCached(state, key) {
  const entry = state[key];
  const ttl = CACHE_TTLS[key];
  if (!entry || !ttl || !entry.data) return null;
  return Date.now() - entry.at < ttl ? entry.data : null;
}

export function setCached(state, key, data, at = Date.now()) {
  if (!state[key]) throw new Error(`未知 Dashboard 缓存: ${key}`);
  state[key].at = at;
  state[key].data = data;
  return data;
}

/**
 * 写入有上限的 Map（LRU 顺序：命中/重设移到尾部，超限先清理过期项再从头部淘汰）
 */
export function setBoundedMap(map, key, val, max = 200, ttlMs = 0) {
  if (map.has(key)) map.delete(key);
  if (ttlMs > 0 && map.size >= max) {
    const now = Date.now();
    for (const [k, v] of map) {
      if (v && typeof v.at === 'number' && now - v.at >= ttlMs) map.delete(k);
    }
  }
  while (map.size >= max) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
  map.set(key, val);
  return val;
}
