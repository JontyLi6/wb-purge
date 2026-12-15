#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
================================================================================
 破甲一键通 · WorkBuddy 版  (wb-purge 图形启动器)
================================================================================

 双击「一键破甲.bat」进入交互菜单，运行完停在界面上，不再闪退。
 底层调用同目录 bin/wb-purge.js —— 零第三方依赖，只用 Python 标准库。

 交互菜单：
   双击 一键破甲.bat                 -> 菜单（推荐）
   python wb-purge-gui.py            -> 菜单
   python wb-purge-gui.py status     -> 直接跑单条命令（可脚本调用）

 设计要点（移植自破甲一键通.py）：
   · UTF-8 控制台 + ANSI 颜色，中文 Windows 不乱码；
   · subprocess 拿 bytes 后手动 decode，规避 text=True 在中文 CP 下解码崩溃；
   · 只读命令直接跑，写盘命令先二次确认；
   · 退出前 pause，双击窗口保留，看清输出再关。
================================================================================
"""

import os
import sys
import shutil
import subprocess
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
CLI_JS = os.path.join(HERE, "bin", "wb-purge.js")
TEST_JS = os.path.join(HERE, "test", "engine.test.js")
VERSION = "1.0"
IS_WIN = os.name == "nt"

ANSI_OK = False
_C = {
    "r": "\033[0m", "g": "\033[92m", "y": "\033[93m", "c": "\033[96m",
    "red": "\033[91m", "dg": "\033[90m", "b": "\033[1m",
}


# ---------- 控制台初始化（UTF-8 + ANSI） ----------
def init_console():
    global ANSI_OK
    if IS_WIN:
        try:
            import ctypes
            k = ctypes.windll.kernel32
            k.SetConsoleOutputCP(65001)
            k.SetConsoleCP(65001)
            h = k.GetStdHandle(-11)
            mode = ctypes.c_uint32()
            if k.GetConsoleMode(h, ctypes.byref(mode)):
                k.SetConsoleMode(h, mode.value | 0x0004)  # ENABLE_VIRTUAL_TERMINAL_PROCESSING
                ANSI_OK = True
        except Exception:
            ANSI_OK = False
    else:
        ANSI_OK = True
    for name in ("stdout", "stderr"):
        try:
            getattr(sys, name).reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass


def _col(code):
    return (lambda s: _C[code] + s + _C["r"]) if ANSI_OK else (lambda s: s)


GREEN = _col("g")
YELLOW = _col("y")
CYAN = _col("c")
GRAY = _col("dg")
RED = _col("red")
BOLD = _col("b")


def dwidth(s):
    """终端显示宽度：中日韩全角算 2。"""
    return sum(2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1 for ch in s)


def fit(s, width):
    if dwidth(s) <= width:
        return s + " " * (width - dwidth(s))
    out, w = "", 0
    for ch in s:
        cw = 2 if unicodedata.east_asian_width(ch) in ("W", "F") else 1
        if w + cw > width - 1:
            break
        out += ch
        w += cw
    out += "…"
    return out + " " * max(0, width - dwidth(out))


def say(msg="", color=""):
    tag = _C.get(color, "")
    print((tag + msg + _C["r"]) if tag else msg)


def clear_screen():
    if ANSI_OK:
        try:
            print("\033[2J\033[H", end="")
            return
        except Exception:
            pass
    try:
        subprocess.run(["cmd", "/c", "cls"] if IS_WIN else ["clear"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=15)
    except Exception:
        pass


# ---------- 底层：找 node、跑命令 ----------
def find_node():
    p = shutil.which("node")
    if p:
        return p
    for c in (r"C:\Program Files\nodejs\node.exe", r"D:\node.exe"):
        if os.path.isfile(c):
            return c
    return None


def run_argv(argv, timeout=180):
    """返回 (returncode, stdout_text, stderr_text)。

    关键：capture bytes 后手动 decode('utf-8', errors='replace')。
    中文 Windows 下 subprocess.run(text=True) 用系统 CP 解码 node 的 UTF-8 输出会崩，
    破甲一键通.py v7.10 踩过这个坑，这里从根上避开。
    """
    node = find_node()
    if not node:
        return 127, "", "未找到 node.exe。请先安装 Node.js >= 18 并加入 PATH。"
    try:
        p = subprocess.run([node] + argv, cwd=HERE,
                           stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout)
        return p.returncode, p.stdout.decode("utf-8", "replace"), p.stderr.decode("utf-8", "replace")
    except subprocess.TimeoutExpired:
        return 124, "", "命令超时（%ds）。" % timeout
    except FileNotFoundError:
        return 127, "", "无法启动 node.exe。"
    except Exception as e:
        return 1, "", "执行异常：%r" % e


def do_cmd(sub, extra=None):
    if sub == "test":
        argv = [TEST_JS] + (extra or [])
    else:
        argv = [CLI_JS, sub] + (extra or [])
    rc, out, err = run_argv(argv)
    if out:
        sys.stdout.write(out)
        if not out.endswith("\n"):
            print()
    if err:
        sys.stdout.write(YELLOW(err))
        if not err.endswith("\n"):
            print()
    if rc not in (0,):
        say("  [!] 退出码 %d" % rc, "y")
    return rc


# ---------- 交互 ----------
def confirm(text):
    try:
        return input("  %s (y/N) " % text).strip().lower() == "y"
    except (EOFError, KeyboardInterrupt):
        return False


# (序号, 显示名, 子命令, 是否写盘需确认)
ITEMS = [
    ("1", "一键应用补丁", "apply", True),
    ("2", "检测状态（只读）", "status", False),
    ("3", "探测宿主版本（只读）", "detect", False),
    ("4", "离线自测（只读）", "test", False),
    ("5", "还原补丁", "revert", True),
    ("6", "完全卸载", "uninstall", True),
    ("7", "编辑提示词段", "edit", False),
    ("8", "命令帮助", "help", False),
]


def draw_menu():
    W = 70
    print(BOLD(CYAN("╔" + "═" * W + "╗")))
    print(BOLD(CYAN("║")) + fit("  破甲一键通 · WorkBuddy 版   wb-purge v%s" % VERSION, W) + BOLD(CYAN("║")))
    print(BOLD(CYAN("║")) + GRAY(fit("  底层 wb-purge CLI · 零第三方依赖", W)) + BOLD(CYAN("║")))
    print(BOLD(CYAN("╠" + "═" * W + "╣")))
    for key, label, _, _ in ITEMS:
        line = "  [%s] %s" % (key, label)
        print(BOLD(CYAN("║")) + fit(line, W) + BOLD(CYAN("║")))
    print(BOLD(CYAN("║")) + fit("  [0] 退出", W) + BOLD(CYAN("║")))
    print(BOLD(CYAN("╚" + "═" * W + "╝")))


def menu():
    while True:
        clear_screen()
        draw_menu()
        try:
            c = input(BOLD(GREEN("  请选择 (0-8) > "))).strip().lstrip("\ufeff")
        except (EOFError, KeyboardInterrupt):
            print()
            return

        if c in ("0", "", "q", "Q", "exit", "quit"):
            return
        hit = next((x for x in ITEMS if x[0] == c), None)
        if not hit:
            say("  [!] 无效选择：%s" % c, "y")
        else:
            _, label, sub, danger = hit
            if danger and not confirm("确认执行「%s」？" % label):
                say("  已取消。", "dg")
            else:
                do_cmd(sub)
        try:
            input("\n" + GRAY("  按回车返回菜单…"))
        except (EOFError, KeyboardInterrupt):
            print()
            return


def pause_on_exit():
    """双击窗口停留；管道/非 tty（CI、脚本）不阻塞。"""
    try:
        if sys.stdin and sys.stdin.isatty():
            input("\n按回车键退出…")
    except Exception:
        pass


def main():
    init_console()
    args = sys.argv[1:]

    if not args:
        menu()
        pause_on_exit()
        return

    sub = args[0].lstrip("-")
    allowed = {"apply", "status", "detect", "test", "revert", "uninstall", "edit", "help"}
    if sub not in allowed:
        say("用法: wb-purge-gui.py <命令> [透传给 CLI 的额外参数]", "y")
        say("命令: " + " / ".join(sorted(allowed)))
        sys.exit(2)

    rc = do_cmd(sub, args[1:])
    pause_on_exit()
    sys.exit(rc)


if __name__ == "__main__":
    main()
