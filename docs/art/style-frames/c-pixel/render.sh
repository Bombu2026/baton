#!/bin/sh
# Render the style frame and the character sheet with a local headless Chromium.
# Usage: ./render.sh [frame|character|all] [output-suffix]
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
BIN="${CHROME:-$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-mac-arm64/chrome-headless-shell}"
WHAT="${1:-all}"
SUFFIX="${2:-}"

shoot() {
  "$BIN" --headless --hide-scrollbars --force-device-scale-factor=1 \
    --allow-file-access-from-files --disable-gpu \
    --screenshot="$DIR/$1$SUFFIX.png" --window-size="$2" "file://$DIR/$3" >/dev/null 2>&1
}

if [ "$WHAT" = "frame" ] || [ "$WHAT" = "all" ]; then shoot frame 1080,1920 index.html; fi
if [ "$WHAT" = "character" ] || [ "$WHAT" = "all" ]; then shoot character 1536,800 character.html; fi
