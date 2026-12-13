"""在 PyCharm 里一键启动识舟前端。

为什么不是 npm 运行配置：PyCharm Community 版没有 Node.js 插件（那是专业版功能），
所以这里用「Python 运行配置」去拉起 Node —— Python 支持是 Community 版自带的，
在哪个版本上都能按绿色三角直接跑。

用法：
    直接点 PyCharm 的 Run（已附带 .idea/runConfigurations 里的配置）
    或命令行：  python frontend/run_dev.py
               python frontend/run_dev.py --build      # 只做一次生产构建
               python frontend/run_dev.py --port 5180  # 换端口
               python frontend/run_dev.py --no-open    # 不自动开浏览器

它会：
    1. 找 Node（优先系统 PATH，其次本机 DSH 运行时自带的 Node）
    2. 第一次运行时自动装依赖
    3. 启动 vite，等服务起来后自动打开浏览器
    4. Ctrl+C / 点 Stop 时把 node 子进程一起干净收掉（不会残留占端口）
"""

from __future__ import annotations

import argparse
import os
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from pathlib import Path

FRONTEND_DIR = Path(__file__).resolve().parent

# 本机没有把 Node 装进 PATH 时，退回 DSH 运行时自带的那套
DSH_NODE_CANDIDATES = [
    Path.home()
    / ".dsh/dsh-runtimes/dsh-primary-runtime/dependencies/node/bin/node.exe",
]
DSH_PNPM = (
    Path.home()
    / ".dsh/dsh-runtimes/dsh-primary-runtime/dependencies/pnpm/bin/pnpm.mjs"
)


def find_node() -> Path | None:
    """优先用系统安装的 Node，找不到再用运行时自带的。"""
    exe = shutil.which("node")
    if exe:
        return Path(exe)
    for candidate in DSH_NODE_CANDIDATES:
        if candidate.exists():
            return candidate
    return None


def package_manager_command(node: Path) -> list[str] | None:
    """返回启动 pnpm / npm 的命令前缀。"""
    if DSH_PNPM.exists():
        return [str(node), str(DSH_PNPM)]
    if shutil.which("pnpm"):
        return ["pnpm"]
    if shutil.which("npm"):
        return ["npm"]
    return None


def kill_tree(pid: int) -> None:
    """Windows 上把整棵子进程树收掉，避免 node 残留占端口。"""
    if os.name == "nt":
        subprocess.call(
            ["taskkill", "/PID", str(pid), "/T", "/F"],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return
    try:
        os.killpg(os.getpgid(pid), signal.SIGTERM)
    except OSError:
        pass


def open_browser_when_ready(url: str, port: int, timeout: float = 40.0) -> None:
    """轮询端口，服务真起来了再开浏览器（避免打开一个连接失败的页面）。"""
    deadline = time.time() + timeout
    while time.time() < deadline:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            sock.settimeout(0.4)
            if sock.connect_ex(("127.0.0.1", port)) == 0:
                try:
                    webbrowser.open(url)
                except Exception:
                    pass
                return
        time.sleep(0.4)


def main() -> int:
    parser = argparse.ArgumentParser(description="识舟前端启动器")
    parser.add_argument("--build", action="store_true", help="只做一次生产构建后退出")
    parser.add_argument("--port", type=int, default=5173, help="开发服务器端口（默认 5173）")
    parser.add_argument("--no-open", action="store_true", help="不自动打开浏览器")
    args = parser.parse_args()

    if not (FRONTEND_DIR / "package.json").exists():
        print(f"[错误] {FRONTEND_DIR} 下找不到 package.json")
        return 1

    node = find_node()
    if node is None:
        print("=" * 60)
        print("没有找到 Node.js。")
        print("装一个 Node.js LTS 就能用了：https://nodejs.org/zh-cn/download")
        print("装完重新点 Run 即可。")
        print("=" * 60)
        return 1

    pm = package_manager_command(node)
    if pm is None:
        print("[错误] 既没有 pnpm 也没有 npm，无法继续。")
        return 1

    print(f"[识舟] Node     : {node}")
    print(f"[识舟] 包管理器 : {' '.join(pm)}")

    env = os.environ.copy()
    # 让 vite 内部再调 node 时也能找到它
    env["PATH"] = f"{node.parent}{os.pathsep}{env.get('PATH', '')}"
    env.setdefault("BROWSER", "none")  # 浏览器由脚本自己开，避免重复弹窗

    # 第一次运行：装依赖
    if not (FRONTEND_DIR / "node_modules").exists():
        print("[识舟] 首次运行，正在安装依赖（约 30 秒）…")
        code = subprocess.call([*pm, "install"], cwd=str(FRONTEND_DIR), env=env)
        if code != 0:
            print("[错误] 依赖安装失败")
            return code

    if args.build:
        print("[识舟] 开始生产构建（含类型检查）…")
        return subprocess.call([*pm, "build"], cwd=str(FRONTEND_DIR), env=env)

    url = f"http://localhost:{args.port}/"
    cmd = [*pm, "dev", "--port", str(args.port), "--strictPort"]

    print("=" * 60)
    print(f"  识舟 · 开发服务器   {url}")
    print("  改代码会自动热更新；按 Stop / Ctrl+C 停止")
    print("=" * 60)
    print()

    try:
        proc = subprocess.Popen(cmd, cwd=str(FRONTEND_DIR), env=env)
    except OSError as exc:
        print(f"[错误] 启动失败：{exc}")
        return 1

    if not args.no_open:
        threading.Thread(
            target=open_browser_when_ready, args=(url, args.port), daemon=True
        ).start()

    def handle_term(_signum, _frame):
        raise KeyboardInterrupt

    # PyCharm 的 Stop 按钮发的是 SIGTERM，这里转成 KeyboardInterrupt 走统一收尾
    try:
        signal.signal(signal.SIGTERM, handle_term)
    except (ValueError, OSError):
        pass

    try:
        return proc.wait()
    except KeyboardInterrupt:
        print("\n[识舟] 正在停止开发服务器 …")
        return 0
    finally:
        if proc.poll() is None:
            kill_tree(proc.pid)
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()


if __name__ == "__main__":
    sys.exit(main())
