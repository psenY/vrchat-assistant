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