# 未解决问题：连续切换视图后的空白

> 发现于第 70 轮，第 74 轮确认**未根治**。本文记录可复现的证据，供后续排查。

## 现象

在同一浏览器会话里连续切换视图，第 3 次左右开始：

```
  feed -> tools(n=1) -> settings(n=2) -> open(n=0) -> report(n=0) -> 之后全 0
```

`n` = `.main-viewport` 的子节点数。变成 0 后**永久不恢复**（等 10s 仍为 0），只能刷新页面。

## 已知边界（实测对照）

| 条件 | 结果 |
|---|---|
| 直接导航到任意视图（整页加载）| 正常（如 `#view=open` -> 111 字）|
| 同一会话里连续切换 | 第 3 次左右开始空白 |
| 点击导航按钮切换 | 同样复现 |
| 直接改 `location.hash` | 同样复现 |
| 注入 `.view-fade-*-active { transition: none }` | **不再复现** |
| `render-err` 面板 | 不出现 |
| `console.error` / `pageerror` | 无任何输出 |
| `load-error-banner` | 不出现 |

## 已排除的原因

**1. hashchange 里的双重 setView**

原代码 `applyHash(hp)` 先把 `store.view` 改成新值，随后 `setView(store.view)` 设置同一值。
曾怀疑节流导致「设同一值不触发重渲染」，改成只同步元数据后**仍复现** => 排除。
该改动已回滚（未验证的代码不留）。

**2. 视图组件自身缺陷**

直接导航到 `#view=open` 正常渲染 111 字 => 排除。

**3. 节流窗口太小**

第 70 轮加的 120ms 节流当时验证「40 次快速切换正常」，
但第 74 轮用逐次采样发现**间隔 1.3s 也会触发** => 节流只是提高了阈值，没有消除根因。

## 当前证据指向

`<Transition name="view-fade" mode="out-in">` 的过渡状态机。
置 `transition: none` 后不复现，这是最强的线索。

可能的机制：`out-in` 模式下 Vue 等 leave 完成才挂载新组件；
如果 leave 的完成回调（`transitionend` / `animationend`）在某些情况下不触发，
状态机会停在「leave 已发但未完成」，新组件永不挂载 —— 表现就是 0 子节点。

## 下一步可试的排查方向

1. 用 `onBeforeLeave` / `onLeave` / `onAfterLeave` 打点，确认停在哪一阶段
2. 给 Transition 加 `:duration="140"` 强制指定时长（避免依赖 transitionend 事件）
3. 改成不带 `mode` 的默认过渡（新旧同时存在），牺牲 140ms 的视觉换取不会卡死
4. 或彻底去掉 Transition（视图切换的 140ms 淡入是否值得这个风险）

## 为什么第 74 轮没继续

浏览器基础设施多次 `Page.navigate` 超时（服务本身健康：`curl /dashboard` 200 / 11ms），
无法做可靠的逐步采样。**在不能测量的情况下改代码 = 引入未验证的变更**，
比留着这个已知 bug 更糟。

第 70 轮我在同样不确定的情况下写了节流并声称「已验证」—— 事后证明验证不充分。
这次选择记录而不是硬修。