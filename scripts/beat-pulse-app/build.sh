#!/bin/bash
# Builds "Beat Pulse.app" into ~/Applications (or the folder given as $1).
# Run it again if the project folder or Node moves.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
project="$(cd "$here/../.." && pwd)"
node="$(command -v node)"
dest="${1:-$HOME/Applications}"
app="$dest/Beat Pulse.app"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

sed -e "s|__PROJECT__|$project|" -e "s|__NODE__|$node|" "$here/main.applescript" > "$tmp/main.applescript"
osacompile -s -o "$tmp/Beat Pulse.app" "$tmp/main.applescript"

mkdir "$tmp/icon.iconset"
for s in 16 32 128 256 512; do
  sips -z $s $s "$here/icon.png" --out "$tmp/icon.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) "$here/icon.png" --out "$tmp/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
res="$tmp/Beat Pulse.app/Contents/Resources"
iconutil -c icns "$tmp/icon.iconset" -o "$res/applet.icns"
rm -f "$res/Assets.car" # the stock script icon, which would win over ours

plist="$tmp/Beat Pulse.app/Contents/Info.plist"
plutil -remove CFBundleIconName "$plist" 2>/dev/null || true
plutil -replace CFBundleIdentifier -string local.missioncontrol.beatpulse "$plist"
codesign --force --deep -s - "$tmp/Beat Pulse.app" 2>/dev/null

mkdir -p "$dest"
rm -rf "$app"
mv "$tmp/Beat Pulse.app" "$app"
echo "Built $app"
