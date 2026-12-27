#!/bin/bash
# Assemble l'appli Android sans la signer : fabriquer.sh <page signee> <sortie.apk>. Lance par GitHub ; le numero de version est deja dans AndroidManifest.xml.
set -e; P=$(realpath "$1"); S=$(realpath "$2" 2>/dev/null || echo "$2"); J=/usr/lib/android-sdk/platforms/android-23/android.jar
T=$(mktemp -d); cp -r "$(dirname "$0")/." "$T"; cd "$T"; cp "$P" assets/page.html; mkdir -p build/classes
javac -nowarn -source 8 -target 8 -bootclasspath "$J" -d build/classes $(find src -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output=build/classes.dex build/classes
aapt package -f -M AndroidManifest.xml -S res -A assets -I "$J" -F build/a.apk
(cd build && aapt add a.apk classes.dex)
python3 type_service.py build/a.apk build/t.apk
zipalign -f 4 build/t.apk "$S"; rm -rf "$T"; echo "Appli assemblee"
