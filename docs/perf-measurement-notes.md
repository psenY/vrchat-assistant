perf: 记录第 104 轮的性能测量方法与「被测对象必须存在」的判据

## 为什么单独记一次

第 104 轮差点报出一个「性能优化 26 倍」的假结论：

```
v-memo 后测得  p95 16.8ms  max 17ms  0 帧超 33ms   ← 看起来极好
真相：页面已崩（Cannot read properties of u...），rows=0，DOM 只剩 440 节点
```

**空页面当然流畅。**

## 正确的性能测量必须同时断言三件事

```js
// 1. 被测对象真的存在
const rows = document.querySelectorAll('.ev-row').length;
if (rows === 0) return { invalid: 'no rows to measure' };

// 2. DOM 规模在预期范围（防止测了个空壳）
if (nodes < 500) return { invalid: 'dom too small' };

// 3. 无渲染错误
if (document.querySelector('.render-err')) return { invalid: 'render error present' };
```

## 与第 88 轮同一类错误

| 轮次 | 错误 | 后果 |
|---|---|---|
| 88 | 在登录页扫触控目标 | 24 个视图「全部通过」（空集恒真）|
| 104 | 在崩溃页测滚动性能 | 「优化 26 倍」（空页面当然流畅）|

**共同点：测量工具本身没坏，是被测对象不存在。**

## 第 104 轮的真实收益（可复现）

```
onScroll 加 rAF + 200ms 节流
  修复前  p95 66.8ms  max 450ms  超33ms 20 帧
  修复后  p95 33.4ms  max 217ms  超33ms 11 帧（nodes 2180，rows 100，hasErr false）
```

**仍未达标**（p99 83.3ms）。剩余卡顿来自「追加 50 条时 Vue diff 全部行」，
需要虚拟滚动或分片渲染 —— 本轮未做，因为 v-memo 的失败证明了轻易动渲染层风险很高。

## 第二种「未就绪」：DOM 在但数据没到（2026-11-17 第 111 轮）

第 88/104 轮的「未就绪」是 DOM 根本不存在（登录页 / 崩溃页）。
第 111 轮遇到的是**DOM 存在、结构正确、但数据还没加载完**：

```
等 11 秒后读：  通知 | 当前 0 · 历史 0          ← 看起来是「真的没有通知」
等 12 秒后读：  通知 | 当前 0 · 历史 50         ← 真实数据
API 直测：      notifications: 0, history: 50
```

差 1 秒，结论从「历史计数错了」变成「一切正常」。

## 扩充后的判据

```js
// 1. DOM 存在（第 88 轮）
if (!document.querySelector('.app-shell')) return { invalid: 'not logged in' };

// 2. 数据已就绪（第 111 轮新增）
if (document.querySelector('.p-progress-spinner, .loading-mini')) return { invalid: 'still loading' };
if (view.innerText.trim().length < 200) return { invalid: 'content too short' };

// 3. 无渲染错误（第 104 轮）
if (document.querySelector('.render-err')) return { invalid: 'render error' };
```

## 为什么容易漏

「等 3 秒」是凭感觉。真实加载时间取决于该视图最慢的那个端点：

```
好友页   1-2s      通知页   11-12s（打 VRChat /auth/user/notifications）
收藏页   1-3s      群组页   20-50s（逐个走限流队列）
```

**每个视图的「就绪时间」不同，不能用一个固定的 sleep。**
正确做法：轮询直到条件成立（有超时上限），而不是 sleep 固定值。

## 九、视图切换就绪耗时基线（第 184 轮实测，2026-11-17）

用 `scripts/browser-wait.mjs` 的 `waitFor` 轮询（间隔 150ms）测的，不是固定 sleep：

| 视图 | 就绪耗时 | 就绪标志 |
|---|---|---|
| 通知 | 101ms | `.nt, .empty` |
| 好友 | 150ms | `.friend-card` |
| 世界 | 151ms | `[class*="ws-"]` |
| 动态 | 257ms | `.ev-row` |
| 图表 | 301ms | `.chart-sec` |
| 追踪 | 465ms | `.tk-item, .empty` |
| 群组 | 529ms（冷切回） | `.mg-row` |
| 收藏 | 706ms | `[class*="fav-"]` |

**全部 < 1s，最慢的收藏页 706ms。**

误差在 ±150ms（轮询间隔）内。

### 怎么用这个基线

如果哪天某个视图变成 3 秒：

```
1. 用同一脚本重测，确认不是测量问题
2. 对比该视图的接口耗时（performance.getEntriesByType('resource')）
3. 对比 DOM 节点数（是否数据量突增）
```

### 与旧记录的矛盾（已澄清）

本文件第 307 行原写「各视图就绪时间从 1s 到 50s 不等」——那是**冷启动首屏**的数字
（首次加载要等所有接口 + 图片），不是**已加载后的视图切换**。

两者量级不同，不要混用：

```
冷启动首屏    1s~50s（取决于接口与网络）
视图切换      101ms~706ms（数据在 store 里缓存）
```

### 测量脚本两个坑（都踩过）

**① 选择器必须核对实际类名**：我用 `.fc-row` 等好友卡片，实际是 `.friend-card` ⇒ 误判「12s 未就绪」。

**② 多视图连测要留足预算**：先等 feed 的 `.ev-row`（8s 预算）再切 groups（只剩 4s）⇒ 累计超时。

分组测试，每组 6-8 个视图。

## 十、`title` 属性在移动端不可达（第 190/191 轮）

### 现象

`title` 是**桌面专有**机制：鼠标悬停才显示，触屏设备无 hover ⇒ 完全看不到。

### 两次真实缺陷

| 轮次 | 只在 title 里的信息 | 严重度 |
|---|---|---|
| 190 | 安全模式的拦截范围说明 | 中（用户不知道为何操作失败） |
| 191 | **图表的数值**（10 次 / 180 条） | **高**（图表只有形状没有信息） |

### 为什么前 189 轮没发现

我在桌面和移动端用**同一套 DOM 查询**：

```js
el.getAttribute('title')   // 两端都返回字符串
```

这掩盖了「移动端用户根本看不到它」这件事。

**DOM 里有 ≠ 用户看得到。**

### 判定表（以后写代码时自查）

| title 里的内容 | 是否有其他可达途径 | 处置 |
|---|---|---|
| 可见文本的完整版（名字被截断） | 有（可见文本本身） | 可保留 |
| 按钮的用途说明 | 有（按钮文字 或 aria-label） | 可保留 |
| **数据数值** | **无** | **必须加可见元素** |
| **影响操作的机制说明** | **无** | **必须加可点开的方式**（v-clickable + toast） |

### 正确做法

```html
<!-- 移动端也可见的数值 -->
<span class="bar-val">{{ h.value }}</span>
<div :title="...">…</div>

<style>
.bar-val { display: none; }
@media (max-width: 900px) { .bar-val { display: block; } }
</style>
```

或给徽标加 `role="button" tabindex="0" v-clickable="() => toast(...)"`（第 190 轮做法）。

### 全仓现状（第 192 轮核实）

剩余 10 处 `title`（无 aria-label）逐个核实后：

```
8 处：可见文本已存在，title 只是完整版/补充   ⇒ 可接受
1 处：有 aria-label（收藏按钮）                ⇒ 可达
1 处：徽标已加 v-clickable（第 190 轮修）      ⇒ 可达
```

**没有遗漏。**

## 十一、就绪判据：必须用视图自己的标志（第 195 轮）

### 现象

我用 `innerText.trim().length > 20` 当「视图就绪」的判据，测出一批异常小的数字：

```
charts     37 字符    ← 实际 634
logs       75 字符    ← 实际 8136
recommend  96 字符    ← 实际 4578
```

原因：页面刚渲染完标题就超过 20 字符了 ⇒ `waitFor` 立刻返回。

### 正确做法：每个视图用专属选择器

| 视图 | 就绪标志 |
|---|---|
| feed | `.ev-row` |
| friends | `.friend-card` |
| worlds | `[class*="ws-"]` |
| charts | `.chart-sec` |
| logs | `.lv-list, .empty` |
| groups | `.mg-row` |
| tracked | `.tk-item, .empty` |
| recommendations | `.rec-card, .empty, .pi-star` |

（完整表见第九节）

### 三种「等错」的形态（第 10 次记录）

```
1-6   等了固定时间，但数据没到       → 改为轮询
7     缓存返回旧结构                 → 请求两次
8     打印时截断了数据               → 不截断
9     异步渲染未完成                 → 轮询到条件成立
10    就绪判据太松（>20 字符）       → 用专属选择器
```

**「等得不够久」与「判据太松」效果一样（都量到未就绪数据），但排查方向相反。**

### 判别方法

如果一个数字**明显偏小但非零**，先怀疑判据太松：

```js
// 可疑：通用条件
waitFor(() => el.innerText.length > 20)

// 可靠：专属标志
waitFor(() => document.querySelectorAll('.chart-sec').length > 0)
```

如果**完全为 0 / null**，先怀疑时间不够或对象不存在。