#!/bin/sh
# 随心记的后台助手：读 ChatGPT 云端聊天的窗口、跟着左边滚动、在任何浏览器里打开面板（localhost:7777）。
# 用法：helper.sh install | remove。重复安装就是更新；已经开过的系统权限不会失效。
here=$(cd "$(dirname "$0")" && pwd); src="$here/../helper"
[ -d "$HOME/Library/Application Support/边看边记" ] && W=边看边记 || W=随心记      # 以前叫“边看边记”，装过的继续用原来的位置，摘录和系统权限都不受影响
D="${BKBJ_HOME:-$HOME/Library/Application Support/$W}"; A="$HOME/Applications/$W.app"; G="$HOME/Library/LaunchAgents"; ID=local.suixinji.app; TEST="${BKBJ_TEST:-}"; PORT=7777
die() { echo "$1" >&2; exit 1; }
L="$G/$ID.plist"; for p in "$G"/*.plist; do [ -f "$p" ] && grep -q "$W.app/Contents/MacOS/bkbj" "$p" && L=$p; done      # 以前装过的，沿用原来那份登记
stop() { [ -n "$TEST" ] || launchctl bootout "gui/$(id -u)" "$L" 2>/dev/null; }

if [ "$1" = remove ]; then
  stop; rm -f "$L"; rm -rf "$A" "$D/程序"; exit 0
fi
[ "$1" = install ] || die "用法：helper.sh install | remove"
[ -d "$src/SuiXinJi.app" ] && [ -f "$src/side" ] || die "安装文件不完整。"
sh "$here/start.sh" --which >/dev/null || exit 1
stop; mkdir -p "$D" "$HOME/Applications" "$G" || die "没有写入权限。"; chmod 700 "$D"
[ -x "$A/Contents/MacOS/bkbj" ] || { rm -rf "$A"; cp -R "$src/SuiXinJi.app" "$A" || die "没能复制程序。"; }
rm -rf "$D/程序.新"; mkdir "$D/程序.新" && cp -R "$here/." "$D/程序.新/" && cp "$src/side" "$D/程序.新/side" || die "没能复制程序。"
printf '#!/bin/sh\nexec /bin/sh "$(dirname "$0")/start.sh" core "$@"\n' > "$D/程序.新/host.sh"; chmod +x "$D/程序.新/host.sh" "$D/程序.新/side" "$A/Contents/MacOS/bkbj"
rm -rf "$D/程序"; mv "$D/程序.新" "$D/程序"
xattr -dr com.apple.quarantine "$A" "$D/程序" 2>/dev/null
[ -f "$L" ] || cat > "$L" <<P
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key><string>$ID</string><key>ProgramArguments</key><array><string>$A/Contents/MacOS/bkbj</string></array>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/><key>ProcessType</key><string>Interactive</string><key>LimitLoadToSessionType</key><string>Aqua</string></dict></plist>
P
[ -n "$TEST" ] && exit 0
i=0; while lsof -nP -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 8 ] && die "$PORT 端口被别的程序占着。"; sleep .5; done
launchctl bootstrap "gui/$(id -u)" "$L" 2>/dev/null || { sleep 1; launchctl bootstrap "gui/$(id -u)" "$L" || die "后台助手没能启动。"; }
i=0; until curl -s --noproxy '*' -o /dev/null --max-time 1 "http://localhost:$PORT/"; do i=$((i+1)); [ $i -gt 40 ] && die "后台助手没有回应。"; sleep .3; done
exit 0
