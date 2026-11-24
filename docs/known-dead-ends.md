# 本环境已知走不通的路

> 记录时间：2026-11-17（第 228 轮汇总）
> 用途：这份文档记录**试过、确认走不通、已换方案**的技术路线。
> 新轮次想用某条路前先看这里，能省掉重复试错。
> 每条都附「试了什么 / 观察到什么 / 换成了什么」。

## 1. 浏览器里模拟 `prefers-color-scheme`

**试过**

```js
// CDP
Emulation.setEmulatedMedia({ features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
// 刷新后重新应用也无效
```

**观察到**

```
window.matchMedia('(prefers-color-scheme: dark)').matches  // 仍是 false
document.documentElement.className                          // 仍无 app-dark
```

**换成**

模块层纯函数验证（`theme-tristate.test.js`）：给 `window.matchMedia` 装可切换的桩，
再动态 import `theme.js`，直接测 `resolve()` / `apply()` 的判定逻辑。

**代价**：无法验证「系统切换时 UI 真的跟着变」这一整条链路，只能验证判定逻辑正确。
第 83 轮首次记录，第 227 轮又踩一次（说明这条记录的必要性）。

## 2. `vi.resetModules()` 会打掉 `vi.mock` 的桩

**试过**

```js
vi.resetModules();
vi.mock('./store.js', () => ({ toast: vi.fn() }));
const mod = await import('./x.js');
mod.copyText('abc');
// 期望 toast 被调用 —— 但 0 次
```

**观察到**

`copy-text-feedback.test.js:18` 原文：

> 实测不生效（store.js 里拿到的是真 toast，而真 toast 的 instance 为 null ⇒ 静默丢弃）。

`resetModules` 重新解析模块图，桩失效 ⇒ 被测代码拿到的是真模块。

**换成**

不用 `resetModules`，模块只 import 一次；用 spy 包裹已导入的真实模块。

## 3. 原生触摸事件模拟（触屏链路）

**试过 4 种，全部失败**

```js
// ① 合成 TouchEvent
new TouchEvent('touchstart', { touches: [new Touch({...})] })
// ② PointerEvent 序列
new PointerEvent('pointerdown', { pointerType: 'touch' })
// ③ page.touchscreen.tap()
//    → ego-browser 精简封装无此 API（undefined）
// ④ CDP Input.dispatchTouchEvent
Input.dispatchTouchEvent({ type: 'touchStart', touchPoints: [...] })
```

**观察到**

```
① ② 不走 UA 的触摸手势识别，不会转成 click 事件
③ undefined
④ 两次调用之间状态不连续（touchStart 后 touchEnd 找不到活动点）
```

**换成**

代码层静态扫描：确认 0 处桌面专有交互（`dblclick` / `mouseenter` / `contextmenu` / `wheel` 各 0），
所有可点元素走 `@click` 或 `v-clickable`（后者同时处理 Enter / Space）。

**代价**：无法证明「真手指按下去会触发」。需要真机或带 touchscreen 的完整 Playwright。

## 4. 变异验证时「选错对象」会得出假的「假护栏」结论

**试过**

抽查护栏咬合力时，直接按「这个功能在哪修过」找文件，然后变异那处：

```
想验 error-state-before-empty.test.js
  ⇒ 变异 views/LogsView.vue 的错误态（第 170 轮在这里修过）
  ⇒ 测试仍绿
  ⇒ 结论「这是假护栏」  ← **错了**
```

**观察到**

`error-state-before-empty.test.js` 第 21 行写的是：

```js
const src = readFileSync(path.join(SRC, 'views/FavoritesView.vue'), 'utf8');
```

它只扫 **FavoritesView.vue**，和 LogsView 无关。变异完全没碰到被测对象。

同样的事还发生了一次：想验 `aria-state.test.js`，去删安全模式徽标的 `aria-label` ——
而那条护栏测的是 `.nav-item` 的 `aria-current`。

**换成**

变异前先问「这条护栏读什么」。已有脚本（第 231 轮补）：

```bash
# 单条：报出它读的文件 + 候选变异锚点
python3 scripts/guard-targets.py plugins/official/web-dashboard/ui/src/error-state-before-empty.test.js

# 输出示例：
#   护栏: .../error-state-before-empty.test.js
#     扫描范围: 单文件
#     views/FavoritesView.vue
#       候选锚点: class="empty"
#       候选锚点: class="chip"

# 全部护栏一览（文件 → 扫描范围）
python3 scripts/guard-targets.py --all
```

扫描范围有三种，含义不同：

| 输出 | 含义 | 变异建议 |
|---|---|---|
| `单文件` + 文件名 | 只读那一个文件 | 改那个文件 |
| `全仓遍历` | `walk(SRC)` 扫全部 | 改任何源文件都可能命中 |
| `动态` | 遍历时逐个读 | 同上 |

脚本已验证（`guard-targets-script.test.js` 5 条，含变异自证）。

正确对象下重验，两条都是真护栏（都咬住）：

```
aria-state.test.js           删 aria-current（2 处）      => 红（2 条断言）
error-state-before-empty     把 errs.worlds 条件改 false  => 红（"expected -1 to be > -1"）
```

**教训**："测试没变红" 有两种可能 —— 护栏是假的，或**我变异错了地方**。
先排除第二种，再下结论。

### 第 234 轮补充：三步排查，且已工具化

三次「变异不红」（第 230 轮 2 次、第 234 轮 1 次）全部不是假护栏。固定的排查路径：

```bash
# 1. 护栏读哪些文件 → 2. 我改的文件在不在范围 → 3. 我改的字符串有没有被断言
python3 scripts/guard-diagnose.py <护栏> --target <你要改的文件> --anchor '<你要改的字符串>'
```

输出示例（第 230 轮的真实失败场景）：

```
[1/3] 扫描范围: 单文件
      views/FavoritesView.vue

[2/3] 你打算改 views/LogsView.vue ⇒ **不在被扫范围内** ✗ 大概率是选错对象

[3/3] 锚点**未出现在任何断言表达式里** ⇒ 改它大概率不会红
```

改对之后：

```
[2/3] 你打算改 views/FavoritesView.vue ⇒ 在被扫范围内 ✓
[3/3] 锚点被断言到 ✓
      模板字符串前缀: errs.
```

三步都通过、变异仍不红，再看第 4 步。

### 第 236 轮补充：第四步 —— 改法是否还在判据的作用域内

`guard-diagnose.py` 的三步只能回答「文件对不对 / 字符串被断言了吗」，
但**改法本身可能把被测对象移出了检查范围**，这时前两步全都通过、测试仍不红：

```
· 护栏只解析 <template> 段（剥掉 <script>），我改的是 script 里的 hint:
  ⇒ 改的是真代码，但那段不被扫

· 护栏精确匹配 class="empty"，我把 class 改成 "empty-box"
  ⇒ 元素还在，但它不再匹配选择器 —— 等于把它移出了检查范围
```

**「改个名字」是最隐蔽的一种**：它看起来在破坏这个元素，实际上在**改变它是谁**。

第四步的问题形式：

> 我删掉/改掉的这个东西，**改完之后还能不能匹配到护栏的选择器 / 还在它解析的那段里**？

具体做法：把护栏的选择器/正则，在**变异后的文件**上再跑一遍，看还匹不匹配。
匹配不到了 ⇒ 这次变异测的是「元素是否存在」，不是「它的内容对不对」。
那也算有效变异（存在性也是约束），但要**先明确自己在测哪一条**，不能把它当成
「内容断言咬住了」。

## 5. `mutation-check.py` 对特殊锚点的限制

**试过**

锚点里含换行 / 反引号 / 单双引号混排 / `===` 时直接调用。

**观察到**

```
[ABORT] 锚点匹配 0 次（或匹配多次）
```

**换成**

- 锚点含换行 ⇒ 手工变异（备份 → python 替换 → 跑测试 → 还原）
- 锚点含 `===` 或引号 ⇒ 用更短的唯一子串，或改用 `--replace-all`

第 152 / 221 轮各踩一次。

## 6. `ego_script` 静默吞掉 JS 异常

**试过**

```js
// 在 page.evaluate 里有个类型错误：bodyBg.slice 而 bodyBg 是 {rgb, a}
const res = await page.evaluate(() => { ... });
console.log(JSON.stringify(res));
```

**观察到**

`ego_script` **返回空输出**，不报错、不提示。连续 3 次无输出后才发现是代码 bug。

**换成**

- 调试页面内异常时改用 `ego_js`（它会返回完整 stack trace）
- 或在使用 `ego_script` 前先 `ego_js` 跑一遍简化版确认表达式合法

第 215 轮踩。

## 7. 三层以上转义时不要数反斜杠

**试过**

写一条「检查源码里有没有 `\\.` 这个写法」的护栏。转义层数：

```
JS 源码里的字符串    '\\.'          （源码里 4 个字符）
→ 正则要匹配它        /'\\\\\.'/      （再乘 2）
→ 我用 python 写文件    '''...'''     （再乘 1，且 \n 会被解释）
```

**观察到**

三版都错：

```
第 1 版：/new RegExp\(\s*'\(\\\\\.'\s*\+/        ⇒ 永远 false
第 2 版：includes("'\\\\\\\\\.' + cls")            ⇒ 层数算错
第 3 版：python 三引号里的 \n 变成真换行 ⇒ 生成的 JS 语法错误
```

**换成**

```js
// 用 charCode 直接构造判据字符，不写反斜杠
const TWO_BACKSLASH_DOT = String.fromCharCode(92, 92, 46);

// 写文件用 base64 传输，绕开所有解释层的转义
```

**判据**：当需要在 ≥3 层之间表达同一个字符序列时，**不要数反斜杠**，
而是用「构造字符」（charCode / base64 / heredoc 的引号变体）绕开这一层。

## 8. 单文件产物无法「按需加载」

**试过**

考虑拆包减小 1025 KB 产物。

**观察到**

```
vite-plugin-singlefile 的设计前提就是不拆
拆后 24 个视图各自加载，首屏多几次 RTT
实测收益 < 10%（1025 → 约 950 KB）
```

**换成**

不拆。字体已单独优化（提交 `67b0293`：824 KB → 34 KB）。详见报告「没做的」一节。

## 13. 用网络节流观察周报加载态时，单点采样可能错过过渡

**观察**：切换已打开页面的 hash 后，周报字符数不变，未看到加载指示。一次 DOM 采样只能确定当时的显示结果。周报组件挂载时会调用自己的接口，时段切换也会重新请求。

**复现方式**：挂载真实周报组件，控制请求何时完成。先返回 7 天报告，再切到 14 天并暂缓响应。此时加载指示应出现，旧指标应隐藏。收到新报告后应展示新指标。首次请求成功返回的零值也应照常显示。

## 14. roving tabindex 会被「键盘可达性扫描」误判为不可聚焦

**症状**：写一个扫描器统计「可点但 Tab 到不了」的元素，
在收藏页（PrimeVue Tabs）命中 2 个 `button.p-tab[tabindex="-1"]`，
看起来像是键盘用户切不了页签。

**实际情况**：这是 ARIA tabs 的**标准 roving tabindex 模式**——
整组页签只有一个 `tabindex="0"`（当前选中项），其余为 `-1`，
用户先用 Tab 进入该组，再用左右方向键在组内移动。

实测（本地构建）：

```
切换前  tabindex = ["0", "-1", "-1"]   ← 只有选中项可 Tab 进入
按下 →  tabindex = ["-1", "0", "-1"]   ← 焦点与选中一起移动，activeIndex 0 → 1
```

**判据修正**：扫描「键盘不可聚焦」时必须**分组**——同一 `role="tablist"` 内
只要有一个 `tabindex="0"` 即合规，不能逐个元素判 `tabindex="-1"` 为缺陷。

**合成事件的坑**：只传 `{key:'ArrowRight'}` 有时不触发（组件可能读 `keyCode`/`code`）。
需要同时给 `key` / `code` / `keyCode` / `which`，否则会得到「方向键无效」的假阴性。
