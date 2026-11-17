#!/usr/bin/env python3
"""mutation-check.py —— 变异自证助手（2026-11-17 第 79 轮）

为什么要有它：本会话前 78 轮里，**10 次**出现了「变异/断言锚到了错的地方」——
典型形态是同一字符串在注释里、或在多个组件里都出现，于是：

  · 变异改的是注释，被测代码没动 ⇒ 测试仍绿（假自证）
  · 护栏断言被另一处满足 ⇒ 删掉目标也不报警（假护栏）

这两类都会让人误以为「已经验证过」。工具化后无法绕过：

  1. **锚点必须唯一**（count == 1），否则直接报错退出，不给跑
  2. **变异后必须断言文件真的变了**（before != after）
  3. 输出「红/绿」前先打印锚点与变更字节数，让人能核对

用法：

    python3 scripts/mutation-check.py --file src/x.vue --anchor 'old' --replace 'new' \
        --test-cmd 'npx vitest run src/x.test.js' --cwd plugins/official/web-dashboard/ui

"""
import argparse, os, subprocess, sys


def main():
    # 2026-11-17 第 80 轮：--anchor 的值可能以 '-' 开头（如 CSS 变量 '--radius'、'--root'），
    # argparse 会把它当成选项名而报「expected one argument」。
    # 预处理：把 '--flag VALUE' 中 VALUE 以 '-' 开头的，改写成 '--flag=VALUE'。
    argv = sys.argv[1:]
    fixed = []
    i = 0
    takes_value = {'--file', '--anchor', '--replace', '--test-cmd', '--cwd', '--expect'}
    while i < len(argv):
        a = argv[i]
        if a in takes_value and i + 1 < len(argv) and argv[i + 1].startswith('-'):
            fixed.append(a + '=' + argv[i + 1])
            i += 2
        else:
            fixed.append(a)
            i += 1

    ap = argparse.ArgumentParser()
    ap.add_argument('--file', required=True, help='被测文件（相对 --cwd）')
    ap.add_argument('--anchor', required=True, help='要替换的原文（必须唯一）')
    ap.add_argument('--replace', required=True, help='替换成什么')
    ap.add_argument('--test-cmd', required=True, help='变异后要跑的测试命令')
    ap.add_argument('--cwd', default='.', help='工作目录')
    ap.add_argument('--nth', type=int, default=0,
                    help='锚点出现多次时替换第几个（0=默认，要求唯一；1=第一个；-1=最后一个）')
    ap.add_argument('--expect', choices=['fail', 'pass'], default='fail',
                    help='期望测试的结果（默认 fail：变异应该让护栏转红）')
    args = ap.parse_args(fixed)

    path = os.path.join(args.cwd, args.file)
    orig = open(path, encoding='utf-8').read()
    cnt = orig.count(args.anchor)
    if args.nth:
        # 2026-11-17 第 244 轮：允许指定替换第几个。
        # 起因：view-animation 的锚点 `.main-viewport > * { animation: ... }` 在
        # style.css 里出现 2 次（一处是注释里的引用、一处是真规则）。
        # 手工 `replace(old, new, 1)` 替换到了注释里 ⇒ 变异无效 ⇒ 误判「护栏不咬」。
        if cnt < abs(args.nth):
            print(f'[ABORT] 锚点只出现 {cnt} 次，--nth {args.nth} 越界')
            return 2
        if args.nth > 0:
            idx = -1
            for _ in range(args.nth):
                idx = orig.find(args.anchor, idx + 1)
        else:
            idx = orig.rfind(args.anchor)
        line = orig[:idx].count(chr(10)) + 1
        print(f'[INFO] 指定替换第 {args.nth} 处（L{line}）')
        mutated = orig[:idx] + args.replace + orig[idx + len(args.anchor):]
    else:
        if cnt != 1:
            print(f'[ABORT] 锚点出现 {cnt} 次（必须恰好 1 次）')
            print('        锚点不足 1 次说明字符串写错了；多于 1 次说明它会命中别处。')
            print('        请带上结构上下文（class= / 行首 / 相邻属性）让锚点唯一。')
            print('        或用 --nth N 指定替换第几个（1=第一个，-1=最后一个）。')
            if cnt > 1:
                idx = 0
                for _ in range(cnt):
                    i = orig.find(args.anchor, idx)
                    line = orig[:i].count(chr(10)) + 1
                    print(f'        命中 L{line}')
                    idx = i + 1
            return 2
        mutated = orig.replace(args.anchor, args.replace, 1)
    if mutated == orig:
        print('[ABORT] 替换后内容未变（--replace 与 --anchor 相同？）')
        return 2

    delta = len(mutated) - len(orig)
    print(f'[OK] 锚点唯一，已替换（{delta:+d} 字节）')
    try:
        open(path, 'w', encoding='utf-8').write(mutated)
        # 二次确认：真的写进去了
        after = open(path, encoding='utf-8').read()
        if after != mutated:
            print('[ABORT] 写入后读回不一致（磁盘问题？）')
            return 2
        r = subprocess.run(args.test_cmd, shell=True, cwd=args.cwd,
                           capture_output=True, text=True)
        out = r.stdout + r.stderr
        failed = (' failed' in out) or ('FAIL ' in out) or (r.returncode != 0)
        actual = 'fail' if failed else 'pass'
        ok = (actual == args.expect)
        print(f'[{"PASS" if ok else "FAIL"}] 测试结果 {actual}，期望 {args.expect}')
        if not ok:
            print('        变异没有按预期影响测试 ⇒ 护栏可能没覆盖到这条路径。')
        return 0 if ok else 1
    finally:
        open(path, 'w', encoding='utf-8').write(orig)
        print('[RESTORE] 已还原原文件')


if __name__ == '__main__':
    sys.exit(main())