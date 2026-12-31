#!/bin/zsh
# 给改代码的人用：重新编译后台助手，并把面板同步给网页插件。只是安装使用的话，不用管这个文件。
# 重新编译 main.swift 会让已经开过的“辅助功能”权限失效，所以没改就沿用上一份；要强制重编译用 FORCE=1。
set -eu
S="${0:A:h}"; T=$(mktemp -d); ARCHS=(arm64 x86_64); OUT="$S/plugin/helper"; A="$OUT/SuiXinJi.app/Contents"
build() { local o=$1 a l=(); shift; for a in $ARCHS; do swiftc -O -swift-version 5 -target $a-apple-macosx13.0 "$@" -o "$o.$a" & done; wait; for a in $ARCHS; do l+=("$o.$a"); done; lipo -create $l -output "$o"; codesign --force -s - "$o"; rm -f $l; }
mkdir -p "$OUT"
swiftc -O -swift-version 5 "$S/src/mac/icon.swift" -o "$T/icon" && "$T/icon" "$T" && iconutil -c icns "$T/i.iconset" -o "$T/icon.icns"
if [ -n "${FORCE:-}" ] || ! [ -x "$A/MacOS/bkbj" ]; then
  rm -rf "$OUT/SuiXinJi.app"; mkdir -p "$A/MacOS" "$A/Resources"; build "$A/MacOS/bkbj" "$S/src/mac/main.swift"; cp "$T/icon.icns" "$A/Resources/"
  cat > "$A/Info.plist" <<P
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>CFBundleName</key><string>随心记</string><key>CFBundleDisplayName</key><string>随心记</string><key>CFBundleIdentifier</key><string>local.suixinji.app</string>
<key>CFBundleExecutable</key><string>bkbj</string><key>CFBundleIconFile</key><string>icon</string><key>CFBundlePackageType</key><string>APPL</string><key>CFBundleShortVersionString</key><string>2.0.0</string><key>CFBundleVersion</key><string>2</string>
<key>LSMinimumSystemVersion</key><string>13.0</string><key>LSUIElement</key><true/><key>NSHighResolutionCapable</key><true/><key>NSDocumentsFolderUsageDescription</key><string>把你选好的摘录和稿子存进你指定的文件夹。</string></dict></plist>
P
  codesign --force -s - "$OUT/SuiXinJi.app"
fi
# 侧边栏助手：读窗口的代码跟后台程序共用一份，从 main.swift 里取
mkdir -p "$T/side"
{ echo 'import Cocoa'; echo 'import ApplicationServices'; sed -n '/^let TARGETS/p;/^struct Oops/p;/^enum Reader/,/^}/p' "$S/src/mac/main.swift" | sed 's/n\["w"\] = Int(z.width)/n["w"] = Int(z.width); n["h"] = Int(z.height)/; s/^    n\["r"\] = role;/    n["e"] = seen.count; seen.append(e); n["r"] = role;/'; echo 'var seen: [AXUIElement] = []      // 最近一次整页读到的元素，按编号取'; } > "$T/side/reader.swift"
cp "$S/src/mac/side.swift" "$T/side/main.swift"; build "$OUT/side" "$T/side/main.swift" "$T/side/reader.swift"
cp "$T/icon-32.png" "$S/plugin/server/panel/icon.png"; cp "$T/icon-128.png" "$S/plugin/assets/icon.png"; cp "$T"/icon-32.png "$T"/icon-128.png "$S/web-extension/"
rm -rf "$S/web-extension/panel"; cp -R "$S/plugin/server/panel" "$S/web-extension/panel"
rm -rf "$T"; echo "好了"
