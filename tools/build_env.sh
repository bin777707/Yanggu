#!/bin/bash
# Build environment for Aether in the sandbox. Large caches live under ~/.cache (outside the
# workspace snapshot); /tmp is a small tmpfs and is not used. Source with: . tools/build_env.sh
export ANDROID_HOME=/home/user/.cache/build-env/android/sdk
export GRADLE_USER_HOME=/home/user/.cache/build-env/gradle-home
export KTC=/home/user/.cache/build-env/ktc
export JAVA_HOME=/home/user/.cache/build-env/jdk21
export PATH=$JAVA_HOME/bin:$PATH
