#!/usr/bin/env bash
# Downloads the vendor SDKs at pinned versions.
#   fetch_sdks.sh headers <dir>   headers that the engine module needs
#   fetch_sdks.sh runtime <dir>   DLLs and licences that ship with the game
set -euo pipefail

FFX_TAG=v2.4.0
XESS_COMMIT=de0fb9c1c510661c571164e1418ceca8101dab69
STREAMLINE_TAG=v2.14.16

mode=$1
mkdir -p "$2"
out=$(cd "$2" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export GIT_LFS_SKIP_SMUDGE=0

git clone -q --depth 1 --filter=blob:none --sparse -b "$FFX_TAG" https://github.com/GPUOpen-LibrariesAndSDKs/FidelityFX-SDK "$work/ffx"
git -C "$work/ffx" sparse-checkout set --no-cone '/Kits/FidelityFX/signedbin/*dx12.dll' '/Kits/FidelityFX/api/include' '/Kits/FidelityFX/framegeneration/include' '/Kits/FidelityFX/upscalers/include' '/docs/license.md' '/3rdpartynotice.md'
git init -q "$work/xess"
git -C "$work/xess" fetch -q --depth 1 https://github.com/intel/xess "$XESS_COMMIT"
git -C "$work/xess" checkout -q FETCH_HEAD

if [ "$mode" = headers ]; then
	git clone -q --depth 1 -b "$STREAMLINE_TAG" https://github.com/NVIDIA-RTX/Streamline "$work/sl"
	mkdir -p "$out/streamline" "$out/ffx" "$out/xess"
	cp "$work"/sl/include/*.h "$out/streamline/"
	for part in api framegeneration upscalers; do
		mkdir -p "$out/ffx/$part"
		cp -r "$work/ffx/Kits/FidelityFX/$part/include" "$out/ffx/$part/"
	done
	# MinGW declares GetDesc() differently. The module does not use this helper.
	sed -i 's/D3D12_RESOURCE_DESC desc = pRes->GetDesc();/D3D12_RESOURCE_DESC desc = {};/' "$out/ffx/api/include/dx12/ffx_api_dx12.h"
	cp "$work"/xess/inc/xess/*.h "$work"/xess/inc/xess_fg/*.h "$work"/xess/inc/xell/*.h "$out/xess/"
	exit 0
fi

mkdir -p "$out/licenses"
bin="$work/ffx/Kits/FidelityFX/signedbin"
cp "$bin/amd_fidelityfx_loader_dx12.dll" "$bin/amd_fidelityfx_upscaler_dx12.dll" "$bin/amd_fidelityfx_framegeneration_dx12.dll" "$out/"
cp "$work/ffx/docs/license.md" "$out/licenses/AMD FidelityFX SDK.md"
cp "$work/ffx/3rdpartynotice.md" "$out/licenses/AMD FidelityFX SDK third party.md"
cp "$work"/xess/bin/{libxess.dll,libxess_fg.dll,libxell.dll} "$out/"
cp "$work/xess/LICENSE.txt" "$out/licenses/Intel XeSS.txt"
cp "$work/xess/third-party-programs.txt" "$out/licenses/Intel XeSS third party.txt"

curl -fsSL --retry 5 -o "$work/sl.zip" "https://github.com/NVIDIA-RTX/Streamline/releases/download/$STREAMLINE_TAG/streamline-sdk-$STREAMLINE_TAG.zip"
unzip -q "$work/sl.zip" -d "$work/slsdk"
slbin=$(dirname "$(find "$work/slsdk" -path '*bin/x64/sl.interposer.dll' | head -1)")
# Production libraries only: no development overlays, no Nsight Perf.
cp "$slbin"/{sl.interposer.dll,sl.common.dll,sl.dlss.dll,sl.dlss_g.dll,sl.reflex.dll,sl.pcl.dll,nvngx_dlss.dll,nvngx_dlssg.dll} "$out/"
[ -f "$slbin/NvLowLatencyVk.dll" ] && cp "$slbin/NvLowLatencyVk.dll" "$out/" || true
find "$work/slsdk" -maxdepth 3 -iname 'license*.txt' -exec cp {} "$out/licenses/NVIDIA Streamline.txt" \; -quit
find "$work/slsdk" -maxdepth 4 -iname '*3rd-party*' -exec cp {} "$out/licenses/NVIDIA Streamline third party.md" \; -quit
find "$work/slsdk" -iname '*nvngx*license*' -o -iname '*dlss*license*' | while read -r f; do cp "$f" "$out/licenses/NVIDIA $(basename "$f")"; done
ls -la "$out" "$out/licenses"
