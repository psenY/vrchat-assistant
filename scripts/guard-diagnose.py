import argparse, os, re, sys

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('guard', help='护栏文件')
    ap.add_argument('--target', help='你打算变异的文件（相对护栏所在目录）')
    ap.add_argument('--anchor', help='你打算替换的字符串')
    ap.add_argument('--replace', help='替换成什么（给第 4 步判断「改完还能匹配吗」）')
    ap.add_argument('--root', default='plugins/official/web-dashboard/ui/src')
    a = ap.parse_args()

    if not os.path.exists(a.guard):
        print('文件不存在: ' + a.guard); return 1
    gsrc = open(a.guard, encoding='utf-8').read()
    print('护栏: ' + a.guard)

    # 步骤 1：护栏读哪些文件
    singles = re.findall(r"path\.join\(SRC,\s*'([^']+)'\)", gsrc)
    walkall = bool(re.search(r'walk\(SRC', gsrc)) or 'readdirSync(SRC' in gsrc
    if walkall:
        print('')
        print('[1/4] 扫描范围: 全仓遍历 ⇒ 改任何源文件都可能命中')
    elif singles:
        print('')
        print('[1/4] 扫描范围: 单文件')
        for s in set(singles): print('      ' + s)
    else:
        print('')
        print('[1/4] 扫描范围: 解析不出 ⇒ 手工读 readFileSync 行')
        for m in re.finditer(r'.*readFileSync.*', gsrc):
            print('      ' + m.group(0).strip()[:90])
        return 0

    # 步骤 2：--target 是否在扫描范围内
    if not a.target:
        print('')
        print('[2/4] 未给 --target，跳过「你改的文件是否被扫」检查')
    else:
        base = os.path.basename(a.target)
        ok = walkall or (base in [os.path.basename(s) for s in singles])
        print('')
        print('[2/4] 你打算改 %s ⇒ %s' % (a.target, '在被扫范围内 ✓' if ok else '**不在被扫范围内** ✗ 大概率是选错对象'))

    # 步骤 3：--anchor 是否被护栏断言到
    if not a.anchor:
        print('')
        print('[3/4] 未给 --anchor，跳过「它是否被断言」检查')
        return 0
    print('')
    # 护栏里是否有引用该字符串的正则/字符串字面量
    hits = []
    for m in re.finditer(r'(toMatch|toContain|not\.toMatch|not\.toContain)\(([^\n]{0,120})', gsrc):
        if a.anchor in m.group(2) or any(p and p in m.group(2) for p in a.anchor.split()):
            hits.append(m.group(0)[:100])
    # 也扫 indexOf(...) / includes(...) / 模板字符串拼接（很多护栏用它们而非正则）
    for m in re.finditer(r'(indexOf|includes)\(\s*[`\'"]([^`\'"]{0,60})', gsrc):
        if a.anchor in m.group(2):
            hits.append(m.group(0)[:100])
    # 模板字符串里的片段（如 `errs.${key}` 里的 errs.）
    for m in re.finditer(r'`([^`]{0,80})`', gsrc):
        frag = m.group(1)
        head = re.split(r'\$\{', frag)[0]
        if head and len(head) >= 4 and a.anchor.startswith(head.strip()):
            hits.append('模板字符串前缀: ' + head[:50])
    if hits:
        print('[3/4] 锚点被断言到 ✓')
        for h in hits[:3]: print('      ' + h)
    else:
        print('[3/4] 锚点**未出现在任何断言表达式里** ⇒ 改它大概率不会红')
        # 给出护栏实际断言了什么
        print('      护栏实际断言的字符串（前 5 条）:')
        n = 0
        for m in re.finditer(r'to(?:Match|Contain)\(\s*[\'"]([^\'"]{6,60})', gsrc):
            print('        ' + m.group(1)[:60]); n += 1
            if n >= 5: break

    # 第 4 步：改完之后，护栏的选择器还匹配得到吗（第 236 轮补充）
    print('')
    if not a.replace:
        print('[4/4] 未给 --replace，跳过「改完还能匹配吗」检查')
        return 0
    tp = None
    base_dir = os.path.dirname(os.path.abspath(a.guard))
    for cand in singles or ([a.target] if a.target else []):
        q = os.path.join(base_dir, cand)
        if os.path.exists(q): tp = q; break
    if not tp:
        print('[4/4] 找不到目标文件，跳过')
        return 0
    ts = open(tp, encoding='utf-8').read()
    if a.anchor not in ts:
        print('[4/4] 目标文件里找不到该锚点，跳过')
        return 0
    mutated = ts.replace(a.anchor, a.replace, 1)
    # 收集护栏里的选择器/正则，看变异前后匹配数变化
    lost = []
    # ⚠️ 提取 JS 正则字面量时必须允许 \/ 转义 —— 直接 [^/]+ 会在 <\/div> 处截断，
    #    截断后的串不是合法正则，被 re.error 跳过 ⇒ 第 4 步误报「匹配数不变」（第 237 轮实测）。
    for m in re.finditer(r'(toMatch|matchAll)\(/((?:\\.|[^/\\\n]){4,120})/', gsrc):
        pat = m.group(2).replace('\\/', '/')
        try:
            before_n = len(re.findall(pat, ts))
            after_n = len(re.findall(pat, mutated))
        except re.error:
            continue
        if before_n > after_n:
            lost.append((pat[:50], before_n, after_n))
    if lost:
        # ⚠️ 「匹配数下降」有两种含义（第 237 轮修正）：
        #   ① 元素被移出检查范围（把 class="empty" 改名 ⇒ 该元素不再被扫）
        #      ⇒ 测的是「存在性」
        #   ② 内容被破坏导致结构不完整（把 errs.worlds 改 false ⇒ 该条 v-else-if 不再匹配）
        #      ⇒ 测的正是「内容」，这是我们想要的
        # 区分：看被替换的字符串**本身是否就是选择器要匹配的文本**。
        sel_text = a.anchor.strip()
        scope_lost = any(sel_text in pat for pat, _, _ in lost)
        print('[4/4] 改完之后这些选择器匹配数下降:')
        for pat, b, af in lost[:3]:
            print('      /%s/  %d -> %d' % (pat[:46], b, af))
        if scope_lost:
            print('      ⇒ 锚点本身就是选择器匹配文本 ⇒ 这次变异测的是「元素是否存在」')
            print('        仍是有效变异，但别当成「内容断言咬住了」')
        else:
            print('      ⇒ 锚点不是选择器匹配文本 ⇒ 下降是因为结构被破坏，测的是内容 ✓')
    else:
        print('[4/4] 改完之后选择器匹配数不变 ⇒ 这次变异测的是内容/属性，不是存在性 ✓')
    return 0

if __name__ == '__main__':
    sys.exit(main())