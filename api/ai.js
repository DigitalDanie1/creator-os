import { AI_PROVIDERS, callAiCompletion, cleanScriptOutput } from '../server/ai.js';
import { quickHumanizeKorean, analyzeKoreanScript } from '../server/humanizer.js';

export default async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({
      providers: Object.values(AI_PROVIDERS),
      ollama: { reachable: false, models: [] },
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const {
    action = 'test',
    provider = 'gemini',
    apiKey = '',
    model = '',
    topic = '',
    researchItems = [],
    strictResearchOnly = true,
    cavemanMode = false,
    sentenceTarget = 6,
    style = 'info',
    text = '',
  } = req.body || {};

  try {
    if (provider === 'ollama') {
      return res.status(400).json({
        ok: false,
        error: 'Vercel 클라우드에서는 로컬 Ollama에 직접 접근할 수 없습니다. Gemini 무료 API / Groq 무료 API를 선택하거나, [AI·집 맥 연결]에서 집 맥 워커 URL을 연결하세요.',
      });
    }

    if (action === 'test') {
      const reply = await callAiCompletion({
        provider,
        apiKey,
        model,
        systemPrompt: '한 줄 한국어로 짧게 인사만 답하세요.',
        userPrompt: 'Creator OS Vercel 연결 테스트입니다. 한 줄로 연결 성공이라고 답해줘.',
        temperature: 0.2,
      });
      return res.status(200).json({ ok: true, reply });
    }

    if (action === 'humanize-script') {
      const rawReply = await callAiCompletion({
        provider,
        apiKey,
        model,
        systemPrompt: `너는 한국어 대본 윤문 전문가(im-not-ai 스타일)다.
규칙:
1. 원문의 사실·정보·숫자는 절대 바꾸거나 추가하지 마라.
2. AI 번역투와 기계적 나열을 한국인이 카메라 앞에서 자연스럽게 말하는 말투로만 바꾼다.
3. 설명이나 머리말 없이 윤문된 대본만 한 줄에 한 문장씩 출력한다.`,
        userPrompt: `다음 대본을 자연스러운 한국인 말투로 윤문해 줘:\n\n${text}`,
        temperature: 0.5,
      });
      const humanized = quickHumanizeKorean(cleanScriptOutput(rawReply));
      return res.status(200).json({
        ok: true,
        humanized,
        analysis: analyzeKoreanScript(humanized),
      });
    }

    // write-script
    const styleDesc =
      style === 'trend'
        ? '트렌드 분석·반응 요약 (시청자 댓글·커뮤니티 반응 중심)'
        : style === 'story'
          ? '몰입감 있는 스토리텔링·썰 풀이 톤'
          : '핵심만 콕 집어주는 깔끔한 정보 전달 유튜버 톤';

    const strict = strictResearchOnly && researchItems.length > 0;
    const researchBlock = researchItems.length
      ? researchItems.map((r, i) => `[자료${i + 1}] (${r.source}) ${r.title}\n${r.snippet}`).join('\n\n')
      : '(저장된 외부 조사 자료 없음 — 검증된 일반 사실 위주로 간결하게 작성)';

    const systemPrompt = `너는 한국인 유튜브 크리에이터 대본 작가다.
반드시 아래 형식을 지켜라:
- 인사말, 번호, 불릿, 마크다운, [장면] 태그 없이 오직 내레이션 문장만 줄바꿈으로 출력한다.
- 한 줄에 한 문장(30~55자 내외), 총 ${Number(sentenceTarget) || 6}줄 내외로 작성한다.
- AI 번역투("~하는 것이 중요합니다", "결론적으로", "혁신적인", "제공합니다")를 절대 쓰지 말고 자연스러운 한국어 구어체(~해요, ~죠, ~거든요)로 쓴다.
${cavemanMode ? '- CAVEMAN MODE: 군더더기 제거, 핵심 팩트만 초압축.' : ''}`;

    const userPrompt = `[주제] ${topic}
[스타일] ${styleDesc}
${strict ? '[중요 제약] 반드시 아래 [조사 자료]에 있는 내용만 사용해 작성하라. 자료에 없는 수치나 사실은 절대 지어내지 마라.' : ''}

[조사 자료]
${researchBlock}

위 조건대로 바로 녹음할 수 있는 한국어 대본을 한 줄에 한 문장씩만 출력해 줘.`;

    const rawReply = await callAiCompletion({
      provider,
      apiKey,
      model,
      systemPrompt,
      userPrompt,
      temperature: 0.65,
    });

    const raw = cleanScriptOutput(rawReply);
    const humanized = quickHumanizeKorean(raw);
    return res.status(200).json({ ok: true, raw, humanized });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message });
  }
}
