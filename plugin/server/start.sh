#!/bin/sh
# 找一个能用的 Python（3.9 以上）启动随心记。用法：start.sh [模块名] [参数…]，不写就是给 AI 软件用的插件服务。
[ -d "$HOME/Library/Application Support/边看边记" ] && W=边看边记 || W=随心记      # 以前叫“边看边记”，装过的继续用原来的位置，摘录和系统权限都不受影响
here=$(cd "$(dirname "$0")" && pwd); D="$HOME/Library/Application Support/$W"; PY=
try() { [ -z "$PY" ] && [ -x "$1" ] && "$1" -c 'import sys,sqlite3;sys.exit(sys.version_info<(3,9))' >/dev/null 2>&1 && PY=$1; }
# 系统自带的那个，要装过苹果的“命令行开发者工具”才真的能用；没装时碰它会弹安装框，所以先问一声
/usr/bin/xcode-select -p >/dev/null 2>&1 && try /usr/bin/python3
if [ -z "$PY" ]; then      # 再找别处装好的，包括 ChatGPT、WorkBuddy 自己带的
  for p in /opt/homebrew/bin/python3 /usr/local/bin/python3 /Library/Frameworks/Python.framework/Versions/3.*/bin/python3 \
    "$HOME"/.cache/codex-runtimes/*/dependencies/python/bin/python3 "$HOME"/.workbuddy/binaries/python/versions/*/bin/python3 "$HOME"/.local/share/uv/python/*/bin/python3; do try "$p"; done
fi
if [ -z "$PY" ]; then
  if [ ! -f "$D/.问过开发者工具" ]; then mkdir -p "$D"; : > "$D/.问过开发者工具"; /usr/bin/xcode-select --install >/dev/null 2>&1; fi
  echo "随心记：还缺苹果官方的“命令行开发者工具”。请在弹出的窗口里点“安装”，装完重开一次。" >&2; exit 1
fi
[ "${1:-}" = "--which" ] && { echo "$PY"; exit 0; }
m=${1:-mcp_app}; [ $# -gt 0 ] && shift
export PYTHONDONTWRITEBYTECODE=1
exec "$PY" "$here/$m.py" "$@"
