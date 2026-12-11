# Creator OS — 원클릭 AI 영상 제작 웹사이트 (Vercel + Mac 하이브리드)

주제를 입력하면 **소재 수집 → 무료 AI 대본 작성 → 휴먼라이즈 코리안 윤문 → 나만의 목소리 합성 → 한국어 자막 영상 렌더링**까지 웹사이트 안에서 한 번에 완료하는 1인 크리에이터 스튜디오입니다.

- **라이브 웹사이트 (Vercel)**: https://creator-os-tau-beige.vercel.app
- **GitHub 저장소**: https://github.com/DigitalDanie1/creator-os

---

## 집 맥 / 새 맥 1줄 자동 설치 & 실행 (Bash)

새 맥(집 맥 포함) 터미널에 아래 **한 줄**을 복사해 실행하면 저장소 복제부터 도구 설치(`node`, `uv`, `ffmpeg`, `yt-dlp`, `edge-tts`, `agent-reach`, Apple Silicon용 `mlx-whisper`), 빌드, 로컬 서버 실행까지 한 번에 완료됩니다.

```bash
git clone https://github.com/DigitalDanie1/creator-os.git && cd creator-os && ./setup-mac.sh
```

이미 설치한 뒤 다음부터는 폴더 안의 `start-creator-os.command` 파일을 **더블클릭**하면 서버와 브라우저(`http://127.0.0.1:3847`)가 자동으로 열립니다.

---

## 무료 AI API 추천 (유료 웹 구독과 별도)
- **Google Gemini API (무료 티어 — 가장 추천)**: https://aistudio.google.com/apikey (카드 등록 없이 무료 키 발급)
- **Groq API (무료 티어)**: https://console.groq.com/keys
- **OpenRouter (`:free` 모델)**: https://openrouter.ai/keys
- **Ollama (내 맥 로컬 완전 무료 무제한)**: https://ollama.com/download

웹사이트 좌측 **[🌐 AI·집 맥 연결]** 탭에서 API 키 저장 및 연결 테스트, 접속 PIN 잠금, Cloudflare 원격 접속 URL 발급, 집 맥 워커 URL 연결을 모두 설정할 수 있습니다.
