#!/usr/bin/env bash
# Builds the Firefox add-on from the committed code: tools/build-firefox.sh [out.zip]
# The zip can be uploaded to addons.mozilla.org, or loaded for a test in about:debugging › This Firefox.
set -euo pipefail
cd "$(dirname "$0")/.."
VER=$(node -p 'require("./manifest.json").version')
OUT=$(realpath -m "${1:-dist/Rubi-v$VER-firefox.zip}")
mkdir -p "$(dirname "$OUT")"
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
git archive HEAD -- . ':!docs' ':!.github' ':!tests' ':!tools' ':!package.json' ':!offscreen.html' | tar -x -C "$TMP"
node tools/firefox-manifest.js "$TMP/manifest.json"
rm -f "$OUT"
(cd "$TMP" && zip -qr -X "$OUT" .)
echo "$OUT"
