#!/bin/zsh
# tools/snap.sh <dir> : frozen copy of the code (assets shared) so tuning is not disturbed by parallel edits. Serve it with its own Vite.
set -e; D=$1; R="$(cd "$(dirname "$0")/.." && pwd)"; mkdir -p "$D"; for x in src tools build; do rsync -a --delete --exclude '._*' --exclude 'vite-cache' "$R/$x/" "$D/$x/"; done; cp "$R/index.html" "$R/package.json" "$R/vite.config.js" "$D/"; ln -sfn "$R/public" "$D/public"; ln -sfn "$R/node_modules" "$D/node_modules"; echo "snapshot in $D"
