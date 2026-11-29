#!/bin/bash
# Start the Big Pickle /chat proxy (opencode run) and the public tunnel.
# Bind the proxy to loopback only. Do not start OpenCode serve — free Big Pickle
# works through `opencode run`, and serve hits FreeUsageLimitError.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
SANDBOX="$ROOT/hosting/opencode-sandbox"
SECRET_DIR="$HOME/WAR_ROOM/FACTS_MATTER_SECURITY/assistant"
LOG_DIR="$SECRET_DIR/logs"
OPENCODE_BIN="${OPENCODE_BIN:-$HOME/.opencode/bin/opencode}"
PROXY_PORT="${FM_PICKLE_PORT:-4100}"
WATCH=0
if [[ "${1:-}" == "--watch" ]]; then
  WATCH=1
fi

mkdir -p "$SANDBOX" "$SECRET_DIR" "$LOG_DIR"
export FM_PICKLE_PORT="$PROXY_PORT"
export OPENCODE_BIN
unset OPENCODE_SERVER_PASSWORD OPENCODE_SERVER_USERNAME OPENCODE_CLIENT || true

proxy_health() {
  curl -fsS --max-time 3 "http://127.0.0.1:${PROXY_PORT}/health" >/dev/null 2>&1
}

start_once() {
  if [[ ! -x "$OPENCODE_BIN" ]]; then
    echo "opencode binary missing: $OPENCODE_BIN" >&2
    return 1
  fi
  if ! proxy_health; then
    cd "$ROOT"
    nohup /usr/bin/env node "$ROOT/scripts/assistant/big-pickle-proxy.mjs" \
      >>"$LOG_DIR/big-pickle-proxy.log" 2>&1 &
    echo $! > "$SECRET_DIR/big-pickle-proxy.pid"
    for _i in 1 2 3 4 5 6 7 8 9 10; do
      if proxy_health; then
        break
      fi
      sleep 0.3
    done
  fi

  TUNNEL_CFG="$SECRET_DIR/cloudflared.yml"
  if [[ -f "$TUNNEL_CFG" ]] && command -v cloudflared >/dev/null 2>&1; then
    if ! pgrep -f "cloudflared tunnel .*${TUNNEL_CFG}" >/dev/null 2>&1; then
      nohup cloudflared tunnel --config "$TUNNEL_CFG" --protocol http2 run \
        >>"$LOG_DIR/cloudflared.log" 2>&1 &
      echo $! > "$SECRET_DIR/cloudflared.pid"
    fi
  fi

  curl -fsS --max-time 5 "http://127.0.0.1:${PROXY_PORT}/health"
  echo
}

if [[ "$WATCH" -eq 1 ]]; then
  while true; do
    start_once || true
    sleep 20
  done
fi

start_once
