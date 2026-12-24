#!/usr/bin/env bash
# Install @duckdb/node-api into a user-level cache (outside any repo) and print the
# absolute import path as the ONLY stdout line. Idempotent: re-runs reuse the install.
set -euo pipefail

log() { printf '[ensure-js-deps] %s\n' "$*" >&2; }

CACHE_DIR="${OH_MY_CLAUDE_DATA_SCIENTIST_CACHE:-$HOME/.cache/oh-my-claude/data-scientist}"
IMPORT_PATH="$CACHE_DIR/node_modules/@duckdb/node-api/lib/index.js"

if ! command -v npm >/dev/null 2>&1; then
  log "npm is required (it comes with Node.js, https://nodejs.org); install it, or use the uv lane instead."
  exit 1
fi

if [ ! -f "$IMPORT_PATH" ]; then
  log "installing @duckdb/node-api into $CACHE_DIR"
  mkdir -p "$CACHE_DIR"
  npm install --prefix "$CACHE_DIR" --no-audit --no-fund @duckdb/node-api 1>&2
fi

if [ ! -f "$IMPORT_PATH" ]; then
  log "install finished but $IMPORT_PATH is missing; inspect $CACHE_DIR"
  exit 1
fi

printf '%s\n' "$IMPORT_PATH"
