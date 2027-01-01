#!/usr/bin/env bash
# Uploads a game folder to Steam: upload.sh <game folder> <app id> <depot id> <branch or ""> <description>
# Needs steamcmd in PATH, STEAM_USERNAME and STEAM_PASSWORD. The account confirms the
# sign-in in the Steam app on the phone, or passes the mailed code in STEAM_GUARD.
set -euo pipefail
content=$(cd "$1" && pwd); app=$2; depot=$3; branch=${4:-}; desc=${5:-Detour}
[[ $app =~ ^[0-9]+$ && $depot =~ ^[0-9]+$ ]] || { echo "The app id and the depot id must be numbers"; exit 1; }
[[ $branch =~ ^[A-Za-z0-9_-]*$ ]] || { echo "Bad branch name"; exit 1; }
[ "$branch" != default ] || { echo "Steam sets the default branch live only from its web site"; exit 1; }
desc=$(printf %s "$desc" | tr -cd 'A-Za-z0-9 ._-')
work=$(mktemp -d)
cat > "$work/app.vdf" <<V
"AppBuild"
{
	"AppID" "$app"
	"Desc" "$desc"
	"ContentRoot" "$content"
	"BuildOutput" "$work/out"
	"SetLive" "$branch"
	"Depots"
	{
		"$depot"
		{
			"FileMapping"
			{
				"LocalPath" "*"
				"DepotPath" "."
				"Recursive" "1"
			}
		}
	}
}
V
guard=()
[ -z "${STEAM_GUARD:-}" ] || guard=(+set_steam_guard_code "$STEAM_GUARD")
steamcmd "${guard[@]}" +login "$STEAM_USERNAME" "$STEAM_PASSWORD" +run_app_build "$work/app.vdf" +quit
