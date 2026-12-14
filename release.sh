#!/usr/bin/env bash
# Baut eine neue Coocks-Version:  ./release.sh 1.1.0 "Was ist neu"
set -euo pipefail
cd "$(dirname "$0")"
VERSION="${1:?Versionsnummer angeben, z.B. 1.1.0}"
NOTES="${2:-}"
GRADLE=android/app/build.gradle
CODE=$(( $(grep -oP 'versionCode \K\d+' $GRADLE) + 1 ))
sed -i -E "s/versionCode [0-9]+/versionCode $CODE/; s/versionName \"[^\"]+\"/versionName \"$VERSION\"/" $GRADLE
export ANDROID_HOME=${ANDROID_HOME:-/opt/android-sdk}
npx cap sync android
(cd android && ./gradlew assembleRelease -q)
mkdir -p updates
cp android/app/build/outputs/apk/release/app-release.apk updates/coocks.apk
cat > updates/version.json <<JSON
{
  "versionCode": $CODE,
  "versionName": "$VERSION",
  "apkUrl": "coocks.apk",
  "notes": $(python3 -c 'import json,sys;print(json.dumps(sys.argv[1]))' "$NOTES")
}
JSON
echo "Fertig: updates/coocks.apk + updates/version.json (versionCode $CODE)"
echo "Veröffentlichen:  git add -A && git commit -m \"Version $VERSION\" && git push"
