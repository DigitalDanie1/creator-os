#!/usr/bin/env bash
set -euo pipefail

# Creator OS — 어떤 맥(집 맥 / 사무실 맥)에서든 1명령으로 세팅 & 실행하는 스크립트
DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$DIR"

echo "============================================"
echo "  Creator OS — Mac 자동 설치 & 시작 스크립트"
echo "============================================"

export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

# 1. Node.js check
if ! command -v node >/dev/null 2>&1; then
  echo "[!] Node.js가 없습니다. Homebrew로 설치를 시도합니다..."
  if command -v brew >/dev/null 2>&1; then
    brew install node
  else
    echo "https://nodejs.org 에서 Node.js LTS를 먼저 설치해 주세요."
    exit 1
  fi
fi

# 2. uv check (for Python CLI tools: edge-tts, yt-dlp, agent-reach, mlx-whisper)
if ! command -v uv >/dev/null 2>&1; then
  echo "[*] uv 설치 중..."
  curl -LsSf https://astral.sh/uv/install.sh | sh
  export PATH="$HOME/.local/bin:$PATH"
fi

# 3. ffmpeg check
if ! command -v ffmpeg >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    echo "[*] ffmpeg 설치 중..."
    brew install ffmpeg
  else
    echo "[!] ffmpeg가 없습니다. 'brew install ffmpeg'로 설치하면 MP4 렌더링이 활성화됩니다."
  fi
fi

# 4. Install core free creator CLI tools via uv
echo "[*] 핵심 CLI 도구 확인 및 설치 (yt-dlp, edge-tts, agent-reach)..."
command -v yt-dlp >/dev/null 2>&1 || uv tool install yt-dlp
command -v edge-tts >/dev/null 2>&1 || uv tool install edge-tts
command -v agent-reach >/dev/null 2>&1 || uv tool install agent-reach

# Apple Silicon optional mlx-whisper
if [ "$(uname -m)" = "arm64" ]; then
  if ! command -v mlx_whisper >/dev/null 2>&1; then
    echo "[*] Apple Silicon 감지됨 — mlx-whisper 설치 중 (선택 실패 시 무시)..."
    uv tool install mlx-whisper || true
  fi
fi

# 5. npm install & build frontend
echo "[*] 웹 대시보드 패키지 설치 및 빌드 중..."
npm install
npm run build

echo ""
echo "✅ 모든 준비가 완료되었습니다!"
echo "   로컬 접속: http://127.0.0.1:3847"
echo "   외부 접속: 대시보드 > [AI·원격 연결] 탭에서 Cloudflare Tunnel 버튼 클릭!"
echo ""
npm start
