#!/bin/bash
# build-install.sh
# Rebuild APK y reinstala en el FireStick via adb.
# Uso: ./build-install.sh

set -e

FIRE_IP="${FIRE_IP:-192.168.50.2}"
APK="android/app/build/outputs/apk/debug/app-debug.apk"

export ANDROID_HOME="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
export JAVA_HOME="${JAVA_HOME:-/Applications/Android Studio.app/Contents/jbr/Contents/Home}"
export PATH="$JAVA_HOME/bin:$PATH"

cd "$(dirname "$0")"

echo "=== Capacitor: copy www/ -> android/assets ==="
npx cap copy android

echo ""
echo "=== Gradle: build APK ==="
cd android
./gradlew assembleDebug
cd ..

echo ""
echo "=== adb: conectar a $FIRE_IP:5555 ==="
adb connect "$FIRE_IP:5555" >/dev/null || true
sleep 1

echo ""
echo "=== adb: instalar $APK ==="
adb -s "$FIRE_IP:5555" install -r "$APK"

echo ""
echo "=== adb: lanzar la app ==="
adb -s "$FIRE_IP:5555" shell am start -n com.lisandro.iptvv/.MainActivity

echo ""
echo "Listo."
