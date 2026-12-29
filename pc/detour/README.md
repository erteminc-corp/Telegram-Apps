# Detour (Об’їзд) for Windows

The PC version of `games/first-night`, made with Godot 4.7.2 (Forward+, Direct3D 12).

- `game/` – the Godot project. `src/main.gd` holds the rules; the town, car, crowd, props, weather, sound and menus have a file each.
- `engine/` – a small engine patch and the `vendor_upscaling` module: DLSS, Reflex (NVIDIA Streamline), FSR (FidelityFX SDK), XeSS and XeLL, with frame generation for all three. `fetch_sdks.sh` downloads the vendor files; they are never committed.
- `build/` – packs the game data and runs the smoke test.
- `steam/` – uploads a build with steamcmd.
- `tools/` – the scripts that made the textures and sounds.

`.github/workflows/detour-pc.yml` builds the game on every push and leaves the folder `Detour-Windows` (start `Detour.exe`) in the artifacts of the run. `detour-steam.yml` sends such a build to Steam and is started by hand.

The project also opens in the stock Godot 4.7.2 editor: only FSR 2.2, which is part of Godot, is available there.

Pictures for review: `godot --path game --fixed-fps 60 -- --shots <folder> --preset high`.

## Before a commercial release

- NVIDIA asks to be notified before a release that uses DLSS: https://developer.nvidia.com/sw-notification. Its licence also has rules for the NVIDIA marks.
- Keep `licenses/` next to the game and the credits screen in it.
- Part of the sounds come from 0 A.D. under CC BY-SA 3.0. They must keep the attribution, and technical protection must not be put on them. Do not wrap the build in Steam DRM, or replace these sounds first.
