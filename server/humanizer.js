/**
 * Korean AI-ism detector & humanizer inspired by epoko77-ai/im-not-ai.
 * Preserves factual content while flagging/softening robotic translationese and rigid listings.
 */

const AI_PATTERNS = [
  {
    id: 'intro-cliche',
    label: 'AI 전형적 도입부',
    regex: /(에 대해 알아보겠습니다|살펴보도록 하겠습니다|소개해 드리겠습니다|알아보는 시간을 가져보겠습니다)/g,
    replace: (m) => {
      if (m.includes('소개')) return '바로 정리해 볼게요';
      return '하나씩 짚어볼게요';
    },
    tip: '강의/보고서 말투 대신 바로 본론으로 들어가는 구어체로 바꾸세요.',
  },
  {
    id: 'important-cliche',
    label: '번역투 강조 (~하는 것이 중요합니다)',
    regex: /하는 것이 (매우 |정말 )?중요합니다/g,
    replace: () => '하는 게 핵심이에요',
    tip: '"It is important to..." 직역투입니다. 핵심을 직접 말하세요.',
  },
  {
    id: 'conclusion-cliche',
    label: '기계적 결론 접속어',
    regex: /(결론적으로,|종합해 보면,|요약하자면,|이러한 이유로,)/g,
    replace: (m) => (m.startsWith('이러한') ? '그래서' : '정리하면,'),
    tip: '딱딱한 논문 접속어를 짧은 구어체 연결어로 줄이세요.',
  },
  {
    id: 'not-only-but-also',
    label: '번역투 (~뿐만 아니라)',
    regex: /뿐만 아니라/g,
    replace: () => '에 더해',
    tip: '"Not only ... but also" 번역투가 잦으면 AI 티가 확 납니다.',
  },
  {
    id: 'buzzwords',
    label: '과장된 AI 형용사',
    regex: /(혁신적인|획기적인|놀라운|압도적인|다양한 측면에서)/g,
    replace: (m) => (m === '다양한 측면에서' ? '여러모로' : '확실한'),
    tip: '근거 없는 형용사 대신 구체적 수치나 체감 변화를 쓰세요.',
  },
  {
    id: 'enable-cliche',
    label: '영어 직역 (~을 가능하게 합니다)',
    regex: /(을|를) 가능하게 합니다/g,
    replace: (_, josa) => `${josa} 할 수 있게 해줘요`,
    tip: '"enables X" 직역투입니다. "~할 수 있어요"가 훨씬 자연스럽습니다.',
  },
  {
    id: 'provide-cliche',
    label: '기계적 서술 (~을 제공합니다)',
    regex: /(을|를) 제공합니다/g,
    replace: (_, josa) => `${josa} 지원해요`,
    tip: '기능 나열식 "~을 제공합니다" 반복을 피하세요.',
  },
  {
    id: 'ordered-list',
    label: '딱딱한 번호 나열 (첫째/둘째/셋째)',
    regex: /(첫째,|둘째,|셋째,|넷째,)/g,
    replace: (m) => {
      if (m.startsWith('첫째')) return '먼저,';
      if (m.startsWith('둘째')) return '다음으로,';
      return '마지막으로,';
    },
    tip: '교과서식 나열은 영상 내레이션에서 지루하게 들립니다.',
  },
];

export function analyzeKoreanScript(text) {
  const source = String(text || '');
  const lines = source.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const findings = [];

  for (const rule of AI_PATTERNS) {
    const matches = [...source.matchAll(rule.regex)];
    if (matches.length > 0) {
      findings.push({
        id: rule.id,
        label: rule.label,
        count: matches.length,
        examples: [...new Set(matches.map((m) => m[0]))].slice(0, 4),
        tip: rule.tip,
      });
    }
  }

  // Check long breath sentences (> 75 chars)
  const longLines = lines
    .map((line, i) => ({ lineNumber: i + 1, length: line.length, preview: line.slice(0, 40) }))
    .filter((x) => x.length > 75);

  if (longLines.length > 0) {
    findings.push({
      id: 'long-sentences',
      label: '호흡이 너무 긴 문장 (75자 초과)',
      count: longLines.length,
      examples: longLines.slice(0, 3).map((l) => `${l.lineNumber}번 줄 (${l.length}자)`),
      tip: 'TTS/내레이션은 한 문장 35~60자 내외로 끊어야 자연스럽고 호흡이 삽니다.',
    });
  }

  // Check repetitive formal endings (~합니다 / ~입니다 3+ in a row)
  let streak = 0;
  let maxStreak = 0;
  for (const line of lines) {
    if (/(합니다|입니다)\.?$/.test(line)) {
      streak += 1;
      maxStreak = Math.max(maxStreak, streak);
    } else {
      streak = 0;
    }
  }
  if (maxStreak >= 3) {
    findings.push({
      id: 'ending-repetition',
      label: `동일 어미 연속 반복 (~합니다/입니다 ${maxStreak}회)`,
      count: maxStreak,
      examples: ['~해요 / ~죠 / ~거든요 / 체언 종결 섞어 쓰기'],
      tip: '어미 리듬을 섞어야 기계 TTS 느낌이 줄어듭니다.',
    });
  }

  const penalty = findings.reduce((acc, f) => acc + Math.min(18, f.count * 5), 0);
  const naturalScore = Math.max(15, 100 - penalty);

  return {
    naturalScore,
    lineCount: lines.length,
    charCount: source.length,
    estimatedMinutes: Math.round((source.replace(/\s+/g, '').length / 330) * 10) / 10,
    findings,
  };
}

export function quickHumanizeKorean(text) {
  let out = String(text || '');
  for (const rule of AI_PATTERNS) {
    out = out.replace(rule.regex, rule.replace);
  }
  // Soften repetitive formal endings gently on alternating lines while keeping facts untouched
  const lines = out.split('\n');
  let formalCount = 0;
  const softened = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;
    if (/습니다\.?$/.test(trimmed)) {
      formalCount += 1;
      if (formalCount % 2 === 0) {
        return trimmed
          .replace(/있습니다\.?$/, '있어요.')
          .replace(/없습니다\.?$/, '없어요.')
          .replace(/됩니다\.?$/, '돼요.')
          .replace(/합니다\.?$/, '해요.')
          .replace(/입니다\.?$/, '이에요.');
      }
    }
    return line;
  });
  return softened.join('\n');
}

export function buildScriptPrompt({
  topic,
  researchItems = [],
  strictResearchOnly = true,
  cavemanMode = false,
  mode = 'draft',
  currentScript = '',
}) {
  const researchBlock =
    researchItems.length > 0
      ? researchItems
          .map(
            (item, idx) =>
              `[자료 ${idx + 1}] (${item.source || 'web'}) ${item.title || ''}\nURL: ${item.url || '-'}\n내용: ${item.snippet || ''}`
          )
          .join('\n\n')
      : '(아직 저장된 조사 자료가 없습니다. 1단계 소재·트렌드에서 Agent-Reach로 자료를 추가하세요.)';

  const cavemanRule = cavemanMode
    ? '\n[CAVEMAN MODE ON] 군더더기 인사·서론·설명 생략. 핵심 결과만 최소 토큰으로 출력.'
    : '';

  if (mode === 'humanize') {
    return `[역할] 한국인 유튜브 크리에이터 대본 윤문가 (im-not-ai 스타일)
[규칙]
1. 원문의 사실·수치·정보는 절대 변경하거나 추가하지 말 것.
2. AI 번역투("~하는 것이 중요합니다", "결론적으로", "혁신적인", 교과서식 첫째/둘째 나열)를 전부 제거할 것.
3. 실제로 카메라 앞에서 말하듯 짧은 호흡(문장당 35~55자)과 자연스러운 어미 변화(~해요, ~죠, ~거든요, ~함)로 다듬을 것.
4. 한 줄 = TTS 1문장 단위로 줄바꿈해서 출력할 것.${cavemanRule}

[원본 대본]
${currentScript}`;
  }

  return `[역할] 유튜브 영상 대본 작가
[주제] ${topic || '(주제 입력)'}
[필수 제약]
${strictResearchOnly ? '1. 반드시 아래 [조사한 내용]에 실제로 존재하는 사실만 사용해 대본을 작성하라. 자료에 없는 추측·과장·지어낸 사례는 절대 금지.' : '1. 아래 [조사한 내용]을 중심으로 대본을 작성하라.'}
2. 각 문장은 TTS(Voicebox / edge-tts)로 바로 읽을 수 있도록 한 줄에 한 문장씩 작성하라.
3. AI 번역투를 피하고 한국인이 실제 말하는 구어체로 써라.
4. 도입 훅(2~3문장) → 핵심 전개 → 체감 팁/마무리 구조로 구성하라.${cavemanRule}

[조사한 내용 (Agent-Reach 수집)]
${researchBlock}`;
}
