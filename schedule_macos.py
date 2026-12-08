"""Install or remove the project's per-user macOS schedule."""

import argparse
import os
import plistlib
import shutil
import subprocess
import sys
from pathlib import Path


PROJECT = Path(__file__).resolve().parent
LABEL = "local.arxivEveryday.digest"
DESKTOP_CODEX = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex"
LAUNCHCTL = "/bin/launchctl"


def main():
    parser = argparse.ArgumentParser(description="管理 arXiv 日报的 macOS 定时任务")
    parser.add_argument("--codex-bin", help="用于摘要筛选的 Codex CLI 路径")
    parser.add_argument("--remove", action="store_true", help="移除定时任务")
    args = parser.parse_args()

    domain = f"gui/{os.getuid()}"
    service = f"{domain}/{LABEL}"
    agent_file = Path.home() / "Library" / "LaunchAgents" / f"{LABEL}.plist"
    loaded = subprocess.run(
        [LAUNCHCTL, "print", service], capture_output=True,
    ).returncode == 0

    if args.remove:
        if loaded:
            subprocess.run([LAUNCHCTL, "bootout", service], check=True)
        agent_file.unlink(missing_ok=True)
        print("已移除 arXiv 日报定时任务。")
        return

    codex_bin = args.codex_bin or shutil.which(DESKTOP_CODEX) or "codex"
    executable = shutil.which(codex_bin)
    if not executable:
        raise RuntimeError("未找到 Codex CLI，请用 --codex-bin 指定路径。")

    log_dir = PROJECT / ".cache"
    log_dir.mkdir(exist_ok=True)
    configuration = plistlib.dumps({
        "Label": LABEL,
        "ProgramArguments": [
            sys.executable, str(PROJECT / "arxiv_everyday.py"), "--codex-bin", executable,
        ],
        "WorkingDirectory": str(PROJECT),
        "StartCalendarInterval": [{"Hour": 7, "Minute": 15}, {"Hour": 7, "Minute": 45}],
        "StandardOutPath": str(log_dir / "schedule.log"),
        "StandardErrorPath": str(log_dir / "schedule.log"),
    })

    previous = agent_file.read_bytes() if agent_file.is_file() else None
    if loaded and previous == configuration:
        print(agent_file)
        return

    if loaded:
        subprocess.run([LAUNCHCTL, "bootout", service], check=True)
    try:
        agent_file.parent.mkdir(parents=True, exist_ok=True)
        agent_file.write_bytes(configuration)
        subprocess.run([LAUNCHCTL, "bootstrap", domain, str(agent_file)], check=True)
    except (OSError, subprocess.CalledProcessError):
        if previous is None:
            agent_file.unlink(missing_ok=True)
        else:
            agent_file.write_bytes(previous)
            if loaded:
                subprocess.run([LAUNCHCTL, "bootstrap", domain, str(agent_file)], check=True)
        raise
    print(agent_file)


if __name__ == "__main__":
    try:
        main()
    except (OSError, RuntimeError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
