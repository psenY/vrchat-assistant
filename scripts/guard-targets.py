#!/usr/bin/env python3
'''guard-targets.py —— 查一条护栏读的是哪些文件，并给出可变异锚点建议。

⚠️ 局限（第 233 轮实测）：候选锚点只是「该文件里看起来像类名/属性绑定的字符串」，
   **不理解护栏断言的是哪一段**。用它自动生成变异时，约 1/3 的候选会「改完不红」，
   而那通常不是假护栏，而是：
     · 锚点在另一个文件（护栏扫多文件，脚本只报第一个）
     · 改法破坏语法但文本断言仍成立（如 not.toMatch 类判据）
     · 锚点不在被断言的那个分支里
   ⇒ 候选锚点是**起点**，不是答案。改完不红时先判断「变异是否真的碰到了被断言的路径」。

背景（2026-11-17 第 230 轮）：抽查护栏咬合力时两次误判「假护栏」，
根因是变异改在了护栏根本没读的文件上。这个脚本先回答「它读什么」。

用法：
    python3 scripts/guard-targets.py plugins/official/web-dashboard/ui/src/error-state-before-empty.test.js
    python3 scripts/guard-targets.py --all          # 列出所有护栏的对象
'''
import argparse, os, re, sys

SRC_MARK = 'SRC'

def parse_targets(path):
    src = open(path, encoding='utf-8').read()
    single, walkall = [], False
    # a) 单文件：readFileSync(path.join(SRC, 'x'))
    for m in re.finditer(r"path\.join\(SRC,\s*'([^']+)'\)", src):
        single.append(m.group(1))
    # b) 全仓遍历：walk(SRC) / walkAll / readdirSync(SRC)
    if re.search(r'walk\(SRC', src) or 'readdirSync(SRC' in src:
        walkall = True
    # c) 动态读取（readFileSync(f) / readFileSync(p)）+ 前面有 walk
    dynamic = bool(re.search(r'for \(const \w+ of (?:walk|files)', src))
    return single, walkall, dynamic

def suggest_anchors(filepath, n=6):
    '''从被扫文件里挑出「测试里引用到的」字符串作为候选锚点'''
    try:
        s = open(filepath, encoding='utf-8').read()
    except OSError:
        return []
    cands = []
    # class 名 / 属性名 / 函数调用 —— 都可能被护栏断言到
    for m in re.finditer(r'class="([\w-]{4,})"', s):
        cands.append(('class=' + m.group(1), m.group(0)))
    for m in re.finditer(r'(v-if|v-else-if)="([^"]{6,40})"', s):
        cands.append((m.group(1), m.group(0)))
    seen, out = set(), []
    for label, text in cands:
        if text in seen: continue
        seen.add(text)
        out.append((label, text))
        if len(out) >= n: break
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('guard', nargs='?', help='护栏文件路径（.test.js）')
    ap.add_argument('--all', action='store_true', help='列出所有扫源码的护栏')
    ap.add_argument('--root', default='plugins/official/web-dashboard/ui/src', help='源码根')
    a = ap.parse_args()

    root = a.root
    if a.all:
        for dp, _, fs in os.walk(root):
            if 'node_modules' in dp: continue
            for f in sorted(fs):
                if not f.endswith('.test.js'): continue
                p = os.path.join(dp, f)
                if 'readFileSync' not in open(p, encoding='utf-8').read(): continue
                txt = open(p, encoding='utf-8').read()
                single, walkall, dyn = parse_targets(p)
                scope = '全仓遍历' if walkall else (', '.join(single) or '动态')
                # ⚠️ 用 \.to\w+ 而不是 \.(toMatch|toBe)\( —— 后者会漏掉 toBeGreaterThan /
                #    toBeGreaterThanOrEqual / toBeTruthy（toBe 后面还有字符，不紧跟括号）。
                #    第 233 轮实测：accent2-contrast 被数成 1 条，实际 5 条。
                n_assert = len(re.findall(r'\.to\w+\(', txt))
                print('%-48s  %-30s  %d 断言' % (os.path.relpath(p, root), scope[:30], n_assert))
        return 0

    if not a.guard:
        ap.print_help(); return 2
    if not os.path.exists(a.guard):
        print('文件不存在: ' + a.guard); return 1

    single, walkall, dyn = parse_targets(a.guard)
    print('护栏: ' + a.guard)
    if walkall:
        print('  扫描范围: **全仓**（walk(SRC)）⇒ 变异任何源文件都可能命中')
    if single:
        print('  扫描范围: 单文件')
    if dyn:
        print('  扫描范围: 动态（遍历时逐个读）')
    if not (walkall or single or dyn):
        print('  扫描范围: **解析不出** ⇒ 手工读源码确认')

    base = os.path.dirname(os.path.abspath(a.guard))
    for rel in single:
        fp = os.path.join(base, rel)
        print('')
        print('  %s' % rel)
        if not os.path.exists(fp):
            print('    ⚠ 文件不存在！护栏可能已失效')
            continue
        for label, text in suggest_anchors(fp):
            print('    候选锚点: %s' % text[:70])
    return 0

if __name__ == '__main__':
    sys.exit(main())