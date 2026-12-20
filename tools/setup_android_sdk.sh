#!/bin/bash
# Installs the Android SDK pieces needed to build Aether into /tmp (not kept in the workspace).
set -e
SDK=/tmp/android/sdk
mkdir -p /tmp/android
cd /tmp/android
if [ ! -x "$SDK/cmdline-tools/latest/bin/sdkmanager" ]; then
  curl -sfL --max-time 900 -o cmdline.zip https://dl.google.com/android/repository/commandlinetools-linux-11076708_latest.zip
  rm -rf ct && mkdir ct && unzip -q cmdline.zip -d ct
  mkdir -p "$SDK/cmdline-tools" && mv ct/cmdline-tools "$SDK/cmdline-tools/latest"
fi
yes | "$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" --licenses > /tmp/android/lic.log 2>&1 || true
"$SDK/cmdline-tools/latest/bin/sdkmanager" --sdk_root="$SDK" "platform-tools" "platforms;android-36" "build-tools;36.0.0"
echo SDK_DONE
