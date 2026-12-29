#!/bin/zsh
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.local/bin:$HOME/.local/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
export PORT=8787
url="http://127.0.0.1:$PORT/"
ready() {
  curl --max-time 1 -fsS "$url" 2>/dev/null | grep -q '万言界 · 河谷沙盘'
}
if ready; then
  open "$url"
  exit 0
fi
if ! command -v node >/dev/null || ! node -e 'process.exit(+process.versions.node.split(".")[0] < 22 ? 1 : 0)'; then
  echo '请先安装 Node.js 22 或更高版本。'
  exit 1
fi
if [[ ! -f node_modules/three/build/three.module.js || ! -f node_modules/lucide/dist/umd/lucide.min.js ]]; then
  npm ci --ignore-scripts --no-audit --no-fund
fi
node server.js &
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT
for attempt in {1..30}; do
  if ready; then
    open "$url"
    echo '关闭本窗口或按 Ctrl+C 可停止沙盘。'
    wait "$server_pid"
    exit 0
  fi
  kill -0 "$server_pid" 2>/dev/null || exit 1
  sleep .2
done
echo '启动超时，请检查 8787 端口。'
exit 1
