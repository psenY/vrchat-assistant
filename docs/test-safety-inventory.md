# 测试安全性清单：会写真实数据的前端操作

本文档记录**哪些操作会在测试中改动真实数据**，以及它们能否恢复。

起因：第 138 轮为触发一条 toast，我把设置页的动态状态模板清空后保存，
测完才想起来要恢复。虽然恢复了，但如果当时忘了，线上状态文案就变了。

## 一、不可逆（云端删除，无法用 API 恢复）

| 路由 | 影响 |
|---|---|
| `/api/dashboard/favorite-remove` | 取消收藏（世界/模型/好友）|
| `/api/dashboard/gallery/remove` | 删除相册图片 |
| `/api/dashboard/prints/remove` | 删除照片 |
| `/api/dashboard/moderation/delete` | 删除屏蔽/静音记录 |
| `/api/dashboard/tracked/remove` | 移除追踪（软删除，可重新添加）|
| `/api/dashboard/watchlist/remove` | 移出关注名单 |

**测试规则：这些一律不在生产环境点。**
如需验证，先记录当前 ID 清单，操作后立即用 `favorite-add` / 重新追踪恢复。

## 二、可逆（改后可写回原值）

| 路由 | 恢复方式 |
|---|---|
| `/api/dashboard/dynamic-status` | 记下原 `template` / `separator` / `enabled` / `mode`，测完 POST 回去 |
| `/api/dashboard/nickname` | 记下原昵称，测完写回（或传空串清除）|
| `/api/dashboard/world-note` | 同上 |
| `/api/dashboard/tracked/memo` | 同上 |
| `/api/dashboard/watchlist` / `tracked` | 添加后移除即可 |
| `/api/dashboard/favorites/group` / `move` | 分组名/归属改回 |

### 可逆性实测状态（2026-11-17 第 140-141 轮）

| 路由 | 实测结果 | 备注 |
|---|---|---|
| `nickname` | **原本不可逆，已修** | 空串被 `if (!nickname) throw` 拒绝（500）。第 140 轮改为空串 = DELETE |
| `world-note` | 可逆 ✓ | 空串清除正常；副作用：会在 `world_cache` 插入一行 name 为空的记录 |
| `tracked/memo` | 可逆 ✓ | 写 → 清 都返回 `updated: true`，数据库残留 0 |
| `dynamic-status` | 可逆 ✓ | 第 138 轮实测：清空后写回原值成功 |

**已验 4 个，其中 1 个原本不可逆。** 说明「归类为可逆」不等于「真的可逆」——必须实测。
## ⚠️ 第五类约束：安全模式（第 141 轮补，此前完全遗漏）

**这一维度在最初的清单里没有。** 实测才发现：

```
当前生产 VRC_MONITOR_SAFE_MODE=true

加入关注  POST /api/dashboard/watchlist          → {"success":true}      ✓ 可用
移除关注  POST /api/dashboard/watchlist/remove   → 403 安全模式已禁用       ✗ 不可用
```

**后果：「加入 → 移除」的往返在安全模式下断掉了。**
加入类操作可逆的前提是「能移除」，而安全模式恰恰禁用的就是移除类。

受影响的操作（清单里原本标为「可逆」但安全模式下不可逆）：

| 操作 | 安全模式下 |
|---|---|
| `watchlist` 加入后移除 | ✗ remove_from_watchlist 被禁 |
| `tracked` 添加后移除 | ✗ remove 类工具被禁（需确认）|
| `favorite-add` 后取消 | ✗ unfavorite_* 被禁 |
| 上传 prints/gallery 后删除 | ✗ remove_* 被禁 |

**测试规则（新增）：凡「加入 → 移除」类往返，先在安全模式下确认移除是否可用；
不可用则一律不测，否则会留下无法清理的残留。**

### 本轮造成的残留（如实记录）

```
watchlist 多了 1 条：usr_f064f319-2e88-44c3-a111-1af0c60fbcb6（我加入的，安全模式下移除不掉）
```

清理需要：`VRC_MONITOR_SAFE_MODE=false` + 重启 + 移除 + 改回（两次重启，需用户同意）。
或者直接改数据库（绕过产品逻辑，风险更高）。**两者都未执行，留待用户决定。**

**测试规则：操作前必须先 GET 读原值并存下来。**

## 三、有外部副作用（会改 VRChat 账号状态）

| 路由 | 副作用 | 恢复 |
|---|---|---|
| `/api/dashboard/status` | 改 VRChat 在线状态文案 | 写回原状态 |
| `/api/dashboard/notifications/see*` | 标记通知已读 | **不可逆**（已读状态无法改回未读）|
| `/api/dashboard/notifications/respond` | 接受/拒绝好友请求 | **不可逆** |
| `/api/dashboard/notifications/invite-response` | 接受/拒绝邀请 | **不可逆** |
| `/api/dashboard/invite-request` | 向他人发邀请 | **会给对方发通知，不可撤回** |
| `/api/dashboard/instance/create` | 创建实例 | 可关闭但会留记录 |
| `/api/dashboard/avatar/select` | 切换当前模型 | 可切回 |
| `/api/dashboard/avatar/favorite` | 收藏模型 | 可取消 |
| `/api/dashboard/uploads`（prints/gallery）| 上传内容 | 可删除 |

**测试规则：涉及他人的操作（invite / respond）一律不做。**

## 四、本轮之后的做法

```
1. 凡是 POST 到上述路由的测试，先 GET 读原值写进变量
2. 测完在 finally 里写回（不是「记得恢复」，是写进代码）
3. 不可逆路由只在本地 stub 环境测，不碰生产
4. 涉及他人的操作永不测试
```

## 五、当前生产环境的基线值（2026-11-17 记录）

```json
{
  "dynamicStatus": {
    "enabled": true,
    "mode": "suffix",
    "template": "{gameOnline}在线好友",
    "separator": " |"
  }
}
```

测完可以对照这份基线确认没被改动。