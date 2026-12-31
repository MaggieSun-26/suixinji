#!/bin/sh
# 随心记 · 安装。会自动找到这台 Mac 上的 ChatGPT（Codex）、Claude、WorkBuddy，逐个接好。
# 重复运行就是更新，已经摘录的内容不会动。
#   curl -fsSL https://raw.githubusercontent.com/MaggieSun-26/suixinji/main/install.sh | sh
set -u
[ -d "$HOME/Library/Application Support/边看边记" ] && W=边看边记 || W=随心记      # 以前叫“边看边记”，装过的继续用原来的位置，摘录和系统权限都不受影响
REPO="${BKBJ_REPO:-MaggieSun-26/suixinji}"; D="${BKBJ_HOME:-$HOME/Library/Application Support/$W}"; LIB="$D/插件"; TEST="${BKBJ_TEST:-}"; NAME=suixinji; OLD=biankan-bianji      # OLD：改名前登记过的插件，换成新的
say() { printf '%s\n' "$1"; }
die() { say ""; say "没装成：$1"; exit 1; }
[ "$(uname -s)" = Darwin ] || die "目前只支持 Mac。"
say "正在安装随心记…"

# 1. 拿到文件：从下载好的文件夹里运行就用旁边的，否则从 GitHub 下载
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
here=$(cd "$(dirname "$0")" 2>/dev/null && pwd); SRC=
[ -f "$here/plugin/server/mcp_app.py" ] && [ -f "$here/install.sh" ] && SRC=$here
if [ -z "$SRC" ]; then
  if [ -z "${https_proxy:-}${HTTPS_PROXY:-}" ]; then      # 终端不会自动用系统里设的代理，这里替它接上
    P=$(scutil --proxy | awk '/HTTPSEnable : 1/{e=1}/HTTPSProxy/{h=$3}/HTTPSPort/{p=$3}END{if(e&&h)print "http://"h":"p}'); [ -n "$P" ] && export https_proxy="$P"
  fi
  curl -fsSL --retry 2 "${BKBJ_URL:-https://codeload.github.com/$REPO/tar.gz/refs/heads/main}" -o "$T/p.tgz" || die "没能从 GitHub 下载。检查一下网络或代理，再运行一次。"
  mkdir "$T/x" && tar -xzf "$T/p.tgz" -C "$T/x" || die "下载的文件不完整，再运行一次。"
  SRC=$(ls -d "$T"/x/*/ | head -1); SRC=${SRC%/}
fi
[ -f "$SRC/plugin/server/mcp_app.py" ] || die "文件不完整。"
PY=$(sh "$SRC/plugin/server/start.sh" --which) || die "还缺苹果官方的“命令行开发者工具”。请在弹出的窗口里点“安装”，等它装完，再运行一次。"

# 2. 放到固定的地方，几个软件都从这里装
mkdir -p "$D" || die "没有写入权限。"; chmod 700 "$D"
rm -rf "$LIB.新"; mkdir "$LIB.新"
for x in .agents .claude-plugin .codebuddy-plugin plugin web-extension uninstall.sh; do cp -R "$SRC/$x" "$LIB.新/" || die "没能复制文件。"; done
xattr -dr com.apple.quarantine "$LIB.新" 2>/dev/null
rm -rf "$LIB"; mv "$LIB.新" "$LIB"
# 早先的版本把 Chrome 插件放在“网页插件”里，Chrome 认的是那个位置，一起更新
[ -d "$D/网页插件" ] && { rm -rf "$D/网页插件.新"; cp -R "$LIB/web-extension" "$D/网页插件.新" && rm -rf "$D/网页插件" && mv "$D/网页插件.新" "$D/网页插件"; }

# 3. 后台助手：读 ChatGPT 云端聊天、跟着左边滚动
if BKBJ_TEST="$TEST" sh "$LIB/plugin/server/helper.sh" install 2>"$T/err"; then say "✓ 后台助手"; else say "× 后台助手没装上：$(tail -1 "$T/err")"; fi

# 4. 逐个接入
ok=0; next=""
add() { say "✓ $1"; ok=$((ok+1)); next="$next
· $1：$2"; }
app() { for a in "$@"; do [ -d "$a" ] && { echo "$a"; return; }; done; }

GPT=$(app /Applications/ChatGPT.app "$HOME/Applications/ChatGPT.app" /Applications/Codex.app "$HOME/Applications/Codex.app")
CX=; for c in "$GPT/Contents/Resources/codex-cli/bin/codex" "$GPT/Contents/Resources/codex" "$(command -v codex 2>/dev/null)"; do [ -z "$CX" ] && [ -x "$c" ] && [ ! -d "$c" ] && CX=$c; done
if [ -n "$CX" ]; then
  "$CX" plugin marketplace remove "$NAME" >/dev/null 2>&1
  grep -q "$OLD" "${CODEX_HOME:-$HOME/.codex}/config.toml" 2>/dev/null && { "$CX" plugin remove "$OLD@$OLD"; "$CX" plugin marketplace remove "$OLD"; } >/dev/null 2>&1
  if "$CX" plugin marketplace add "$LIB" >"$T/err" 2>&1 && "$CX" plugin add "$NAME@$NAME" >"$T/err" 2>&1; then add "ChatGPT / Codex" "退出 ChatGPT 再打开（⌘Q），点右边栏的“＋”，选“随心记”"; else say "× ChatGPT / Codex 没接上：$(tail -1 "$T/err")"; say "  把 ChatGPT 更新到最新版，再运行一次。"; fi
else say "– 没找到 ChatGPT 桌面版，跳过"; fi

CC=$(command -v claude 2>/dev/null); [ -n "$CC" ] || CC=$(find "$HOME/Library/Application Support/Claude/claude-code" -maxdepth 6 -type f -name claude -perm +111 2>/dev/null | sort | tail -1); [ -n "$CC" ] || { [ -x "$HOME/.local/bin/claude" ] && CC="$HOME/.local/bin/claude"; }
if [ -n "$CC" ]; then
  for o in "$NAME@$NAME" "$OLD@$OLD" bian-kan-bian-ji@bkbj-local; do "$CC" plugin uninstall "$o" >/dev/null 2>&1; done; for o in "$NAME" "$OLD" bkbj-local; do "$CC" plugin marketplace remove "$o" >/dev/null 2>&1; done
  if "$CC" plugin marketplace add "$LIB" >"$T/err" 2>&1 && "$CC" plugin install "$NAME@$NAME" >"$T/err" 2>&1; then add "Claude Code" "新开一个对话，输入 /ji，或者说“打开随心记”"; else say "× Claude Code 没接上：$(tail -1 "$T/err")"; fi
else say "– 没找到 Claude Code，跳过"; fi

if [ -n "$(app /Applications/Claude.app "$HOME/Applications/Claude.app")" ]; then
  if "$PY" "$LIB/plugin/server/config.py" add "$HOME/Library/Application Support/Claude/claude_desktop_config.json" "$LIB/plugin/server/start.sh" claude 2>"$T/err"; then add "Claude 桌面版" "退出 Claude 再打开（⌘Q），在聊天里说“打开随心记”"; else say "× Claude 桌面版没接上：$(tail -1 "$T/err")"; fi
fi

WB=$(app /Applications/WorkBuddy.app "$HOME/Applications/WorkBuddy.app")
if [ -n "$WB" ]; then
  J="$WB/Contents/Resources/app.asar.unpacked/cli/dist/codebuddy-lite-wb.mjs"; C="${WORKBUDDY_CONFIG_DIR:-$HOME/.workbuddy}"
  wb() { WORKBUDDY_CONFIG_DIR="$C" CODEBUDDY_CONFIG_DIR="$C" ELECTRON_RUN_AS_NODE=1 perl -e 'alarm 40; exec @ARGV' "$WB/Contents/MacOS/Electron" "$J" plugin "$@" </dev/null >"$T/err" 2>&1; }
  wb marketplace remove "$NAME"
  grep -q "$OLD@$OLD" "$C/settings.json" 2>/dev/null && { wb uninstall "$OLD@$OLD"; wb marketplace remove "$OLD"; }
  if [ -f "$J" ] && wb marketplace add "$LIB" && wb install "$NAME@$NAME" && grep -q "$NAME@$NAME" "$C/settings.json" 2>/dev/null; then add "WorkBuddy" "新开一个对话，说“打开随心记”"
  elif "$PY" "$LIB/plugin/server/config.py" add "$C/mcp.json" "$LIB/plugin/server/start.sh" workbuddy 2>"$T/err"; then add "WorkBuddy" "退出 WorkBuddy 再打开，新开一个对话，说“打开随心记”"
  else say "× WorkBuddy 没接上：$(tail -1 "$T/err")"; fi
else say "– 没找到 WorkBuddy，跳过"; fi

# 5. Chrome 网页插件的登记
ID=$(cat "$LIB/plugin/server/extension.id")
for B in "Google/Chrome" "Microsoft Edge" "BraveSoftware/Brave-Browser"; do
  [ -d "$HOME/Library/Application Support/$B" ] || continue
  N="$HOME/Library/Application Support/$B/NativeMessagingHosts"; mkdir -p "$N"
  printf '{"name":"com.bkbj.host","description":"随心记","path":"%s/程序/host.sh","type":"stdio","allowed_origins":["chrome-extension://%s/"]}\n' "$D" "$ID" > "$N/com.bkbj.host.json"
done

say ""
[ $ok -gt 0 ] || die "没找到能接的软件。先装好 ChatGPT、Claude 或 WorkBuddy 的桌面版，再运行一次。"
say "装好了。接下来：$next"
say "· 其他软件：在浏览器里打开 http://localhost:7777，功能一样"
