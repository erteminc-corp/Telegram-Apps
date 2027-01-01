#!/usr/bin/env bash
# Packs the Godot project into the game folder: pack.sh <stock Godot editor> <game folder>
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
godot=$1
out=$(cd "$2" && pwd)
project="$here/../game"
"$godot" --headless --path "$project" --import
cat > "$project/export_presets.cfg" <<'P'
[preset.0]
name="pack"
platform="Windows Desktop"
runnable=true
export_filter="all_resources"
include_filter="*.json,*.bin,*.txt,*.md"
exclude_filter=""
script_export_mode=2

[preset.0.options]
texture_format/s3tc_bptc=true
P
"$godot" --headless --path "$project" --export-pack pack "$out/Detour.pck"
rm -f "$project/export_presets.cfg"
[ -s "$out/Detour.pck" ]
cp "$project/CREDITS.md" "$out/licenses/Detour credits.md"
