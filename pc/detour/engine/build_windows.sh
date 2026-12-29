#!/usr/bin/env bash
# Builds the Windows release template on Linux: build_windows.sh <godot dir>
set -euo pipefail
cd "$1"
off=(module_mono_enabled module_openxr_enabled module_mobile_vr_enabled module_webxr_enabled module_webrtc_enabled module_websocket_enabled module_upnp_enabled module_enet_enabled module_multiplayer_enabled module_theora_enabled module_godot_physics_2d_enabled module_navigation_2d_enabled module_csg_enabled module_gridmap_enabled opengl3 angle)
args=()
for name in "${off[@]}"; do args+=("$name=no"); done
# The workflow keeps the symbol names for crash reports and strips the program itself.
sed -i 's/env.AppendUnique(LINKFLAGS=\["-s"\])/pass/' SConstruct
scons platform=windows target=template_release arch=x86_64 use_mingw=yes production=yes lto=none optimize=speed debug_symbols=no d3d12=yes vulkan=yes "${args[@]}" -j"$(nproc)"
ls -la bin
