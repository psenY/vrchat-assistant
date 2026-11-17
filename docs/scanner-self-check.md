# 护栏扫描器自检清单

从第 122 轮起，我发现「**扫描器的 bug 比被测代码的 bug 更危险**」——
它给出的「全部通过」是被污染的，但看起来和真的通过一模一样。

以下是 122-126 轮**实际踩过**的坑，按类别整理。写新护栏或审旧护栏时逐条对照。

## 一、误报（把正确的代码判成错的）

| 坑 | 实例 | 修法 |
|---|---|---|
| 属性里的箭头函数 `=>` 被当成标签结束 | `:placeholder="x.find(t => t.v)"` 里的 `>` | 从 `<` 扫描到**引号外**的 `>` |
| 只查 `'rejected'` 字符串，漏认正判 `'fulfilled'` | 9 处 `status === 'fulfilled' ? v : null` 被判「未处理失败」 | 判据写成「有 fulfilled **或** rejected 判断」|
| 注释里提到关键词，被当成代码 | 注释写「第一版用 Promise.allSettled 是错的」被算作调用点 | 扫描前剥掉 `//` 与 `/* */` |
| 用独立变量判 status | `const ev = events.status === 'fulfilled' ? ...` 里 status 判断在 1200 字符窗口外 | 窗口按**函数体**取，不是固定字符数 |

## 二、漏报（把错的判成对的）

| 坑 | 实例 | 修法 |
|---|---|---|
| 只扫 `<template>`，漏 `<script>` 里的用户可见文案 | 2 处 `toast('已标记喜欢 👍')` 漏了 34 轮 | 用户可见字符串包括 toast / confirm / title / placeholder / aria-label |
| 只看「以 `{` 结尾那行」当选择器 | 11 处多行选择器只记最后一个，前面的被丢弃 | 累积以逗号结尾的行 |
| 对任何含数字的字符串都取前 3 个数字 | `hsl(120, 50%, 50%)` 被当 RGB，算出错误亮度 | 显式校验格式前缀 |
| 空集恒真 | 好友列表只 1 人时「locFrom 与 l[0] 相同」恒成立 | **任何「A 与 B 相同」的断言，必须先证明 A 和 B 有可能不同** |
| 变异形态不对 | 把 `if (x && x.status === 'fulfilled')` 改成 `if (x && x.value)` —— 两者在 rejected 时**都**跳过赋值 | 变异必须**精确复刻原缺陷的语义**，不能只是「看起来更松」|

## 三、必查的三条前置（每次测量/扫描前）

```js
// 1. 对象存在
if (!document.querySelector('.app-shell')) return { invalid: 'not logged in' };
// 2. 数据已就绪（DOM 存在不等于数据到了）
if (document.querySelector('.p-progress-spinner')) return { invalid: 'still loading' };
// 3. 无渲染错误
if (document.querySelector('.render-err')) return { invalid: 'render error' };
```

**各视图就绪时间差异极大**（好友 1-2s、通知 11-12s、群组 20-50s）⇒ 不能用固定 sleep，要轮询。

## 四、判别力下限（每条断言都要有）

```js
// 扫描数量下限：防止正则写错后「扫到 0 个」静默变绿
expect(scanned, '扫到的文件异常偏少 ⇒ 判据失效').toBeGreaterThanOrEqual(20);
// 单条断言的数量下限：防止单元素集让「A === B」恒真
expect(group.list.length, '组内应 >= 2 人，否则这条断言没有判别力').toBeGreaterThanOrEqual(2);
// 变异自证：把实现改回原缺陷，断言必须转红
```

## 五、扫描器自身也要有自检

```js
// 用构造样本验证扫描器能穿过已知干扰
const sample = '<div class="empty" v-if="a > b">文案——请调整筛选</div>';
expect(emptyTexts(sample).length, '属性里的 > 让扫描器误停').toBe(1);
```

**理由**：前 122 轮所有护栏测的都是产品代码，扫描器的 bug 从来没被检查过。

## 六、变异测试的正确姿势

```
1. 变异必须精确复刻**原缺陷**的写法，不是「更松的写法」
2. 变异后先确认「文件真的被改了」（mutation-check.py 会打印 -N 字节）
3. 若测试仍绿，先怀疑「断言没有判别力」，不要先怀疑「测试框架」
4. 必要时手工改文件跑一次，交叉验证脚本行为
```

## 七、本轮（126）新增的具体数据

```
Promise.allSettled 调用点      15 处
其中真缺陷                      1 处（store.js favorites 未判 status）
假阳性                         13 处（9 处正判 fulfilled / 2 处独立变量 / 2 处注释）
```

**假阳性率 87%** —— 这个判据如果不逐个核实，会得出「13 处都该修」的错误结论。