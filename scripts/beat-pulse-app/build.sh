#!/bin/bash
# Builds "T3.app" into ~/Applications (or the folder given as $1).
# Run it again if the project folder or Node moves.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
project="$(cd "$here/../.." && pwd)"
node="$(command -v node)"
dest="${1:-$HOME/Applications}"
app="$dest/T3.app"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

sed -e "s|__PROJECT__|$project|" -e "s|__NODE__|$node|" "$here/main.applescript" > "$tmp/main.applescript"
osacompile -s -o "$tmp/T3.app" "$tmp/main.applescript"

mkdir "$tmp/icon.iconset"
for s in 16 32 128 256 512; do
  sips -z $s $s "$here/icon.png" --out "$tmp/icon.iconset/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) "$here/icon.png" --out "$tmp/icon.iconset/icon_${s}x${s}@2x.png" >/dev/null
done
res="$tmp/T3.app/Contents/Resources"
cp "$here/guard.sh" "$res/guard.sh"
chmod +x "$res/guard.sh"
iconutil -c icns "$tmp/icon.iconset" -o "$res/applet.icns"
rm -f "$res/Assets.car" # the stock script icon, which would win over ours

plist="$tmp/T3.app/Contents/Info.plist"
plutil -remove CFBundleIconName "$plist" 2>/dev/null || true
plutil -replace CFBundleIdentifier -string local.missioncontrol.beatpulse "$plist"
codesign --force --deep -s - "$tmp/T3.app" 2>/dev/null

mkdir -p "$dest"
# Swap the contents, not the app itself, so a Dock icon keeps pointing at it.
mkdir -p "$app"
rm -rf "$app/Contents"
mv "$tmp/T3.app/Contents" "$app/Contents"
chmod a-w "$app/Contents/Resources/Scripts/main.scpt" # an older copy still running can't save over it
echo "Built $app"
