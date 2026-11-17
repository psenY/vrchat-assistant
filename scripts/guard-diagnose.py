import argparse, os, re, sys

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('guard', help='护栏文件')
    ap.add_argument('--target', help='你打算变异的文件（相对护栏所在目录）')
    ap.add_argument('--anchor', help='你打算替换的字符串')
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
        print('[1/3] 扫描范围: 全仓遍历 ⇒ 改任何源文件都可能命中')
    elif singles:
        print('')
        print('[1/3] 扫描范围: 单文件')
        for s in set(singles): print('      ' + s)
    else:
        print('')
        print('[1/3] 扫描范围: 解析不出 ⇒ 手工读 readFileSync 行')
        for m in re.finditer(r'.*readFileSync.*', gsrc):
            print('      ' + m.group(0).strip()[:90])
        return 0

    # 步骤 2：--target 是否在扫描范围内
    if not a.target:
        print('')
        print('[2/3] 未给 --target，跳过「你改的文件是否被扫」检查')
    else:
        base = os.path.basename(a.target)
        ok = walkall or (base in [os.path.basename(s) for s in singles])
        print('')
        print('[2/3] 你打算改 %s ⇒ %s' % (a.target, '在被扫范围内 ✓' if ok else '**不在被扫范围内** ✗ 大概率是选错对象'))

    # 步骤 3：--anchor 是否被护栏断言到
    if not a.anchor:
        print('')
        print('[3/3] 未给 --anchor，跳过「它是否被断言」检查')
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
        print('[3/3] 锚点被断言到 ✓')
        for h in hits[:3]: print('      ' + h)
    else:
        print('[3/3] 锚点**未出现在任何断言表达式里** ⇒ 改它大概率不会红')
        # 给出护栏实际断言了什么
        print('      护栏实际断言的字符串（前 5 条）:')
        n = 0
        for m in re.finditer(r'to(?:Match|Contain)\(\s*[\'"]([^\'"]{6,60})', gsrc):
            print('        ' + m.group(1)[:60]); n += 1
            if n >= 5: break
    return 0

if __name__ == '__main__':
    sys.exit(main())