#!/bin/bash
# Ouvre la page dans Chrome et refuse la publication si elle plante au demarrage.
P=$(realpath "$1"); D=$(mktemp -d); C=$(command -v google-chrome || command -v chromium)
timeout 90 "$C" --headless=new --no-sandbox --disable-gpu --enable-unsafe-swiftshader --user-data-dir="$D" --allow-file-access-from-files --enable-logging=stderr --v=0 --window-size=412,900 --virtual-time-budget=8000 --dump-dom "file://$P" > "$D/dom.html" 2> "$D/journal.txt"
if grep 'CONSOLE' "$D/journal.txt" | grep 'Uncaught' | grep -v 'in promise' | cut -c1-400 | grep .; then echo "::error::La page plante au demarrage : elle n'est pas publiee"; exit 1; fi
if ! grep -q 'leaflet-container' "$D/dom.html"; then echo "::error::La carte ne s'affiche pas : la page n'est pas publiee"; exit 1; fi
echo "La page demarre bien"
