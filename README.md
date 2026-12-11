# Creator OS — 원클릭 AI 영상 제작 웹사이트 (Mac 로컬 & 원격 지원)

주제를 입력하면 **Agent-Reach 조사 → 무료 AI 대본 작성 → 휴먼라이즈 코리안 윤문 → 목소리 합성 → 한국어 자막 MP4 렌더링**까지 웹사이트 안에서 한 번에 완료하는 개인 스튜디오입니다.

## 어떤 맥(집 맥 포함)에서든 1분 세팅

```bash
cd creator-os
./setup-mac.sh
```

최초 1회 세팅 후에는 폴더 안의 `start-creator-os.command` 를 **더블클릭**하면 서버와 브라우저(`http://127.0.0.1:3847`)가 자동으로 열립니다.

## 무료 AI API 추천 (유료 웹 구독과 별도)
- **Google Gemini API (무료 티어 — 가장 추천)**: https://aistudio.google.com/apikey (카드 등록 없이 무료 키 발급)
- **Groq API (무료 티어)**: https://console.groq.com/keys
- **OpenRouter (`:free` 모델)**: https://openrouter.ai/keys
- **Ollama (내 맥 로컬 완전 무료 무제한)**: https://ollama.com/download

대시보드 좌측 **[🌐 AI·집 맥 연결]** 탭에서 API 키 저장 및 연결 테스트, 접속 PIN 잠금, Cloudflare 원격 접속 URL 발급을 모두 할 수 있습니다.
