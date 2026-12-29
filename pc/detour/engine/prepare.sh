#!/usr/bin/env bash
# Prepares a Godot source tree with the vendor upscaling module: prepare.sh <dir>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
src=$1
[ -d "$src/.git" ] || git clone -q --depth 1 -b 4.7.2-stable https://github.com/godotengine/godot "$src"
git -C "$src" apply "$here/vendor_hooks.patch"
cp "$here/module/vendor_upscaling_hooks.h" "$src/servers/rendering/"
cp -r "$here/module" "$src/modules/vendor_upscaling"
"$here/fetch_sdks.sh" headers "$src/modules/vendor_upscaling/thirdparty"
