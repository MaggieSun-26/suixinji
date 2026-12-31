#!/bin/sh
# 随心记 · 卸载。你的摘录和稿子留着，不删。
[ -d "$HOME/Library/Application Support/边看边记" ] && W=边看边记 || W=随心记      # 以前叫“边看边记”，装过的继续用原来的位置，摘录和系统权限都不受影响
D="${BKBJ_HOME:-$HOME/Library/Application Support/$W}"; LIB="$D/插件"; TEST="${BKBJ_TEST:-}"; NAME=suixinji
for a in /Applications "$HOME/Applications"; do for c in "$a/ChatGPT.app/Contents/Resources/codex-cli/bin/codex" "$a/Codex.app/Contents/Resources/codex"; do [ -x "$c" ] && { "$c" plugin remove "$NAME@$NAME"; "$c" plugin marketplace remove "$NAME"; } >/dev/null 2>&1; done; done
CC=$(command -v claude 2>/dev/null); [ -n "$CC" ] || CC=$(find "$HOME/Library/Application Support/Claude/claude-code" -maxdepth 6 -type f -name claude -perm +111 2>/dev/null | sort | tail -1)
[ -n "$CC" ] && { "$CC" plugin uninstall "$NAME@$NAME"; "$CC" plugin marketplace remove "$NAME"; } >/dev/null 2>&1
PY=$(sh "$LIB/plugin/server/start.sh" --which 2>/dev/null); C="${WORKBUDDY_CONFIG_DIR:-$HOME/.workbuddy}"
if [ -n "$PY" ]; then for f in "$HOME/Library/Application Support/Claude/claude_desktop_config.json" "$C/mcp.json"; do "$PY" "$LIB/plugin/server/config.py" remove "$f" 2>/dev/null; done; fi
for W in /Applications/WorkBuddy.app "$HOME/Applications/WorkBuddy.app"; do
  J="$W/Contents/Resources/app.asar.unpacked/cli/dist/codebuddy-lite-wb.mjs"; [ -f "$J" ] || continue
  for a in "uninstall $NAME@$NAME" "marketplace remove $NAME"; do WORKBUDDY_CONFIG_DIR="$C" CODEBUDDY_CONFIG_DIR="$C" ELECTRON_RUN_AS_NODE=1 perl -e 'alarm 40; exec @ARGV' "$W/Contents/MacOS/Electron" "$J" plugin $a </dev/null >/dev/null 2>&1; done
done
for B in "Google/Chrome" "Microsoft Edge" "BraveSoftware/Brave-Browser"; do rm -f "$HOME/Library/Application Support/$B/NativeMessagingHosts/com.bkbj.host.json"; done
[ -f "$LIB/plugin/server/helper.sh" ] && BKBJ_TEST="$TEST" sh "$LIB/plugin/server/helper.sh" remove
rm -rf "$LIB" "$D/opened" "$D/.问过开发者工具"
echo "已卸载。你的摘录还在：$D/摘录.sqlite"
echo "如果在 Chrome 里装过网页插件，请到 chrome://extensions 点“移除”。"
