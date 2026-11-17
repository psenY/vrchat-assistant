# 护栏写法规范

本目录下的 `*.test.js` 有两类：**行为测试**（调用函数、断言返回值）与**护栏测试**（扫源码，断言某种形态存在或不存在）。

护栏测试是维护成本最低、也最容易写出「假护栏」的一类。本文档记录本项目踩过的 6 次坑与对应的四种修法。

## 核心规则

> **「源码里有这个字符串」不能证明「这段逻辑会执行」。**
>
> 断言必须落在**使用点**上，而不是**文本存在**上。

## 四种修法（按优先级）

### ① 断言到使用点

最优先。直接断言「这个调用发生在某个具体的绑定/赋值里」。

```js
// ✗ 会被函数定义处命中
expect(src).toContain('openNotificationTarget(x)');

// ✓ 钉住 v-clickable 的表达式
expect(src).toMatch(/v-clickable="\(e\) => openNotificationTarget\(x\)"/);
```

```js
// ✗ 会被注释/字符串命中
expect(body).toContain('worldGuard.isCurrent(rec)');

// ✓ 钉住完整 if 语句
expect(body).toMatch(/if \(!worldGuard\.isCurrent\(rec\)\) return;/);
```

### ② 断言定义存在（当模板与定义分处两地时）

模板里 `{{ myRoomLabel }}` 在定义改名后仍存在，所以必须同时断言定义：

```js
expect(rb).toMatch(/const myRoomLabel = computed\(\(\) => \{/);
expect(rb).toMatch(/class="wg-loc"[^>]*>\s*\{\{ myRoomLabel \}\}/);
```

### ③ 断言数量（当同一形态出现多次时）

```js
// GroupDialog 有 3 处守卫（land 1 + 主流程 2），改坏一处另两处仍匹配
const n = [...body.matchAll(/if \(!loadGuard\.isCurrent\(rec\)\) return;/g)].length;
expect(n).toBe(3);
```

### ④ 断言完整表达式

```js
// ✗ toContain('locLabelFull') 会被 locLabelFullX 命中
// ✓ 完整三元的返回值
expect(rb).toMatch(/return loc && loc !== 'offline' \? locLabelFull\(loc\) : '';/);
```

## 六次踩坑记录

| 轮次 | 断言写法 | 被什么绕过 |
|---|---|---|
| 46 | `toContain('f.worldName')` | `:title="… f.worldName"` 兜底 |
| 53 | 数 `land(` 调用 3 次 | 定义改名成 `landX` 不影响计数 |
| 55 | 断言 `=== null` 存在 | `if (bNull && mNull)` → `if (false)` |
| 56 | 断言 `isCurrent` 存在 ×2 | `if (!guard.isCurrent(rec))` → `if (false)` |
| 57 | 断言 `openNotificationTarget(x)` 存在 | handler 改成 `void 0` |
| 57 | 断言 `locLabelFull` 存在 | 改成 `locLabel`（前缀不同但 substring 逻辑失效） |
| 57 | 断言 `{{ myRoomLabel }}` 存在 | 定义改名 → 运行时 ReferenceError |

## 每条护栏必须自带的三件事

1. **反向断言**（防判据静默退化）：
   ```js
   expect(扫描到的对象数量, '解析失败 ⇒ 判据失效').toBeGreaterThan(0);
   ```
   下限要接近真实值。写 `>0` 而实际是 58，那个 `0` 永远不会触发警报。

2. **变异自证**（在 PR / commit message 里写下「改成 X 会变红」）：
   ```
   变异：把 openInstance(g.locFrom || ...) 改回 g.list[0].location
   结果：用例「好友页 .fg-loc…」精确变红，侧栏用例仍绿
   ```
   **变异必须先证明真的应用了**（`assert mutant != original`），否则会出现「变异没写进去、测试自然绿」。

3. **失败信息点出具体项**（不要只写 `expected true to be false`）：
   ```js
   expect(missing, '这些字段前端在读但后端不提供: ' + missing.join(', ')).toEqual([]);
   ```

## 常见陷阱

### 在 Vue 模板里用正则：永远不要 `[^>]*` 跨属性

`v-clickable="(e) => ..."` 里的 `=>` 含 `>`，`[^>]*` 会在那里截断。
用**引号配对扫描**找开标签边界（进入引号后忽略 `>`，出引号后才认）：

```js
function openTagOf(src, marker) {
  const i = src.indexOf(marker);
  if (i < 0) return '';
  let q = null;
  for (let j = i; j < src.length; j++) {
    const ch = src[j];
    if (q) { if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; continue; }
    if (ch === '>') return src.slice(i, j + 1);
  }
  return '';
}
```

### 模板字符串用反引号

只扫 `'…'` 和 `"…"` 会漏掉 `` `…` `` 形式的调用（本项目实测漏 16 个路由）。

### `usage` 的取值范围

判断「这个 CSS 类有没有被用」时，`usage` 不能包含 `.css` 文件自身 ——
否则每个定义都能匹配到自己，判据恒绿（实测过）。

## 护栏 vs 抽查工具

不是所有扫描器都该进 CI。判断标准：**误报率**。

- 误报率 0 且能精确点名 ⇒ 进护栏（红了就是真问题）
- 误报率高（如「同型卡片自动发现器」10 条里 9 条是误报）⇒ 只做定期抽查工具，**不进 CI**

把高误报的扫描器塞进 CI，会让人为了通过而改代码，反而制造问题。