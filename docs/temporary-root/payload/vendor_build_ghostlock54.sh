#!/bin/sh
# 把为本机生成好的 target.h / registry 条目，装进 GhostLock 5.4 端口并编译。
#
# 用法：sh vendor_build_ghostlock54.sh <target.h> <registry-entry.c> <工作目录>
# 产物：<工作目录>/ghostlock/dist/*.zip 与 build.log
#
# 说明：R0rt1z2/GhostLock 的 5.4 分支是目前唯一公开的 5.4 内核 GhostLock 端口
# （CVE-2026-43499 的 5.4 适配，上游 sshell 移植）；它按 src/targets/<p>/target.h
# 编译，并在 src/registry.c 里按内核 banner / 指纹选择偏移表。

set -eu

TARGET_H=${1:?需要 target.h}
REGISTRY_ENTRY=${2:?需要 registry-entry.c}
WORK=${3:-build/payload}
PROJECT=${PROJECT:-pgim10}
GL_REPO=${GL_REPO:-https://github.com/R0rt1z2/GhostLock}
GL_REF=${GL_REF:-5.4}

mkdir -p "$WORK"
LOG="$WORK/build.log"
: > "$LOG"

say() {
    echo "$@" | tee -a "$LOG"
}

say "== 克隆 $GL_REPO ($GL_REF) =="
if [ -d "$WORK/ghostlock/.git" ]; then
    git -C "$WORK/ghostlock" fetch --depth 1 origin "$GL_REF" >>"$LOG" 2>&1 || true
    git -C "$WORK/ghostlock" checkout -q FETCH_HEAD 2>>"$LOG" || true
else
    if ! git clone --depth 1 -b "$GL_REF" "$GL_REPO" "$WORK/ghostlock" >>"$LOG" 2>&1; then
        say "克隆失败：$GL_REPO@$GL_REF"
        tail -20 "$LOG"
        exit 2
    fi
fi
GL_DIR="$WORK/ghostlock"
say "commit: $(git -C "$GL_DIR" rev-parse --short HEAD 2>/dev/null || echo unknown)"

say "== 安装 target =="
mkdir -p "$GL_DIR/src/targets/$PROJECT"
cp "$TARGET_H" "$GL_DIR/src/targets/$PROJECT/target.h"

say "== 打 registry 补丁 =="
python3 - "$GL_DIR/src/registry.c" "$REGISTRY_ENTRY" <<'PY' | tee -a "$LOG"
import sys

reg_path, entry_path = sys.argv[1], sys.argv[2]
src = open(reg_path, encoding="utf-8").read()
entry = open(entry_path, encoding="utf-8").read()
marker = "static const struct target_entry g_targets[] = {\n"
if "PGIM10" in src:
    print("registry 里已有 PGIM10 条目，跳过")
    raise SystemExit(0)
idx = src.index(marker) + len(marker)
src = src[:idx] + entry + src[idx:]
open(reg_path, "w", encoding="utf-8").write(src)
print("registry.c 已插入 1 个条目（%d 行）" % entry.count("\n"))
PY

say "== 编译 =="
cd "$GL_DIR"
NDK_TRY=""
if [ -n "${ANDROID_NDK_HOME:-}" ]; then
    NDK_TRY="$ANDROID_NDK_HOME"
elif [ -d "$HOME/android-ndk-cache/android-ndk-r29" ]; then
    NDK_TRY="$HOME/android-ndk-cache/android-ndk-r29"
fi

build_with_make() {
    say "-- make PROJECT=$PROJECT preload --"
    make PROJECT="$PROJECT" preload 2>&1 | tee -a "$LOG"
}

build_with_dist() {
    say "-- makedist.sh（会下载 NDK 并打包 dist/）--"
    sh ./makedist.sh 2>&1 | tee -a "$LOG"
}

ok=0
if [ -n "$NDK_TRY" ]; then
    say "使用 NDK：$NDK_TRY"
    if make PROJECT="$PROJECT" preload >>"$LOG" 2>&1; then ok=1; fi
else
    say "本机没有 NDK，先试 makedist.sh"
    if sh ./makedist.sh >>"$LOG" 2>&1; then ok=1; fi
fi

if [ "$ok" -ne 1 ]; then
    say "上面失败，再试一次 makedist.sh"
    if sh ./makedist.sh >>"$LOG" 2>&1; then ok=1; fi
fi

say "== 结果 =="
find "$GL_DIR" -maxdepth 3 -name '*.zip' -o -maxdepth 3 -name 'preload' -o -maxdepth 3 -name 'ghostlock*' 2>/dev/null | head -20 | tee -a "$LOG"
if [ "$ok" -ne 1 ]; then
    say "编译未成功，日志尾部："
    tail -40 "$LOG"
    exit 3
fi
say "编译成功"
