#!/usr/bin/env bash
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

if [ ! -d "node_modules" ] || [ ! -d "client/dist" ]; then
  bash "$DIR/setup-mac.sh"
else
  echo "🚀 Creator OS 시작 중... http://127.0.0.1:3847"
  (sleep 1.5 && open "http://127.0.0.1:3847") &
  npm start
fi
