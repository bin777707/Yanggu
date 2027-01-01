#!/bin/sh
# 收集 Help Root 临时 Root 适配所需的设备指纹。
# 用法：
#   手机上（Termux）：sh collect_device_info.sh
#   电脑上（已连接 ADB）：sh collect_device_info.sh
# 只读取公开的 build / kernel 属性，不读取 IMEI、序列号、手机号码等个人信息。

set -u

if command -v adb >/dev/null 2>&1 && [ "${1:-}" != "--local" ]; then
    if adb devices 2>/dev/null | grep -q 'device$'; then
        RUN() { adb shell "$*"; }
        SOURCE="adb"
    else
        RUN() { sh -c "$*"; }
        SOURCE="local"
    fi
else
    RUN() { sh -c "$*"; }
    SOURCE="local"
fi

getp() {
    RUN "getprop '$1'" 2>/dev/null | tr -d '\r' | head -n 1
}

BRAND=$(getp ro.product.brand)
MODEL=$(getp ro.product.model)
DEVICE=$(getp ro.product.device)
PRODUCT=$(getp ro.product.name)
DISPLAY=$(getp ro.build.display.id)
FINGERPRINT=$(getp ro.build.fingerprint)
RELEASE=$(getp ro.build.version.release)
PATCH=$(getp ro.build.version.security_patch)
SDK=$(getp ro.build.version.sdk)
KERNEL=$(RUN 'uname -r' 2>/dev/null | tr -d '\r' | head -n 1)
PAGE_SIZE=$(RUN 'getconf PAGE_SIZE' 2>/dev/null | tr -d '\r' | head -n 1)
BOARD=$(getp ro.board.platform)
SOC=$(getp ro.hardware)
BUILD_DATE=$(getp ro.build.date.utc)

printf '== Help Root 适配指纹 (%s) ==\n' "$SOURCE"
printf '品牌 / 型号       : %s %s\n' "$BRAND" "$MODEL"
printf '设备代号          : %s\n' "$DEVICE"
printf '产品名称          : %s\n' "$PRODUCT"
printf '软件版本号        : %s\n' "$DISPLAY"
printf 'Android / SDK     : %s / %s\n' "$RELEASE" "$SDK"
printf '安全补丁级别      : %s\n' "$PATCH"
printf '内核版本 uname -r : %s\n' "$KERNEL"
printf '页大小            : %s\n' "$PAGE_SIZE"
printf '平台 / 硬件       : %s / %s\n' "$BOARD" "$SOC"
printf '构建时间戳        : %s\n' "$BUILD_DATE"
printf 'Fingerprint       : %s\n' "$FINGERPRINT"
printf '\n可复制的工单文本（不含 IMEI / 序列号）：\n'
printf '品牌/型号：%s %s\n设备代号：%s\nAndroid：%s\n系统版本：%s\n安全补丁：%s\n内核版本：%s\n页大小：%s\n' \
    "$BRAND" "$MODEL" "$DEVICE" "$RELEASE" "$DISPLAY" "$PATCH" "$KERNEL" "$PAGE_SIZE"
