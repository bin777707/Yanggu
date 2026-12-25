#!/usr/bin/env bash
# 豆包 mini 打包脚本: 生成各平台可执行文件 (resources 内嵌进二进制)
set -euo pipefail
cd "$(dirname "$0")"

# 沙箱/代理环境下 Node 需要系统 CA 才能校验证书 (普通环境无此文件会自动跳过)
if [ -f /etc/ssl/certs/ca-certificates.crt ]; then
  export NODE_EXTRA_CA_CERTS="${NODE_EXTRA_CA_CERTS:-/etc/ssl/certs/ca-certificates.crt}"
fi

# 1) 安装 CLI (若未安装)
if [ ! -d node_modules/@neutralinojs/neu ]; then
  npm install
fi

# 2) 拉取该版本对应的 Neutralino 二进制与客户端库 (需要能访问 github release)
npx neu update

# 3) 构建 release 包 (资源内嵌, 单文件分发)
npx neu build --release --embed-resources

echo
echo "构建完成, 产物在 dist/ 目录:"
ls -la dist/ 2>/dev/null || true
