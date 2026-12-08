#!/bin/sh
# Bundles the TypeScript sources and renders both PNGs with the local headless Chromium. No network.
# Usage: ./render.sh [frame-output.png] [character-output.png]
set -eu
DIR=$(cd "$(dirname "$0")" && pwd)
CHROME=${CHROME:-$(ls -d "$HOME"/Library/Caches/ms-playwright/chromium_headless_shell-*/chrome-headless-shell-mac-arm64/chrome-headless-shell | tail -1)}
FRAME_OUT=${1:-$DIR/frame.png}
SHEET_OUT=${2:-$DIR/character.png}
bun build "$DIR/src/entry-frame.ts" --outfile "$DIR/bundle/frame.js" --format iife --target browser >/dev/null
bun build "$DIR/src/entry-sheet.ts" --outfile "$DIR/bundle/sheet.js" --format iife --target browser >/dev/null
shot() {
  "$CHROME" --hide-scrollbars --allow-file-access-from-files --virtual-time-budget=4000 \
    --window-size="$2" --screenshot="$3" "file://$DIR/$1" >/dev/null 2>&1
}
shot index.html 1080,1920 "$FRAME_OUT"
shot character.html 1920,1080 "$SHEET_OUT"
