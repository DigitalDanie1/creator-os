import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import {
  ROOT_DIR,
  PROJECTS_DIR,
  VOICES_DIR,
  ensureDataDirs,
  getSettings,
  updateSettings,
  listProjects,
  getProject,
  createProject,
  saveProject,
  deleteProject,
  getProjectDir,
  ensureProjectSubdirs,
  splitScriptToSegments,
  syncRemotionManifest,
  listCustomVoices,
  getCustomVoice,
  upsertCustomVoice,
  deleteCustomVoice,
} from './store.js';
import { probeAllTools, INSTALL_COMMANDS } from './tools.js';
import { analyzeKoreanScript, quickHumanizeKorean, buildScriptPrompt } from './humanizer.js';
import {
  subscribeLogs,
  getRecentLogs,
  emitLog,
  runAgentReach,
  runAgentReachDoctor,
  runEdgeTts,
  runCustomVoiceTts,
  convertUploadedSampleToWav,
  tryRegisterVoiceboxProfile,
  getVoiceboxProfiles,
  runVoiceboxTts,
  runYtDlpClip,
  runMlxWhisper,
  computeTranscriptDiff,
  extractVideoKeyframes,
  runQuickFfmpegEdit,
  runAllowedInstall,
  runRemotionCommand,
} from './runners.js';
import { AI_PROVIDERS, listOllamaModels, callAiCompletion, cleanScriptOutput } from './ai.js';
import { renderProjectMp4 } from './renderer.js';
import { getTunnelState, startCloudflareTunnel, stopCloudflareTunnel } from './tunnel.js';

ensureDataDirs();

const app = express();
const PORT = Number(process.env.PORT) || 3847;

app.use(cors());
app.use(express.json({ limit: '25mb' }));

// Runtime identity for hybrid Vercel <-> Local Mac Worker detection
app.get('/api/health', (req, res) => {
  res.json({ ok: true, mode: 'local-mac', runtime: 'express-mac' });
});

// Optional PIN guard when user exposes dashboard via Cloudflare Tunnel / LAN
app.get('/api/auth/status', (req, res) => {
  const settings = getSettings();
  const required = Boolean(settings.accessPin);
  const supplied = req.headers['x-creator-pin'] || '';
  res.json({ required, unlocked: !required || supplied === settings.accessPin });
});

app.post('/api/auth/verify', (req, res) => {
  const settings = getSettings();
  const { pin = '' } = req.body || {};
  if (!settings.accessPin || pin === settings.accessPin) {
    return res.json({ ok: true });
  }
  return res.status(401).json({ ok: false, error: 'PIN 번호가 일치하지 않습니다.' });
});

app.use('/api', (req, res, next) => {
  if (req.path.startsWith('/auth')) return next();
  const settings = getSettings();
  if (!settings.accessPin) return next();
  const supplied = req.headers['x-creator-pin'] || req.query.pin || '';
  if (supplied === settings.accessPin) return next();
  return res.status(401).json({ error: 'PIN 인증이 필요합니다.', pinRequired: true });
});

// Serve generated audio, downloaded media, rendered MP4 exports, custom voices, and QA frames
app.use('/projects', express.static(PROJECTS_DIR));
app.use('/voices', express.static(VOICES_DIR));

// Live SSE console stream
app.get('/api/logs/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  for (const entry of getRecentLogs().slice(-40)) {
    res.write(`data: ${JSON.stringify(entry)}\n\n`);
  }
  const unsubscribe = subscribeLogs(res);
  req.on('close', unsubscribe);
});

// Health & 14-tool probe
app.get('/api/tools/status', async (req, res) => {
  try {
    const status = await probeAllTools();
    res.json({
      ...status,
      installCommands: Object.fromEntries(
        Object.entries(INSTALL_COMMANDS).map(([k, v]) => [k, v.display])
      ),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/tools/install', async (req, res) => {
  const { toolId } = req.body || {};
  try {
    await runAllowedInstall(toolId);
    const status = await probeAllTools();
    res.json({ ok: true, status });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// Settings (mask API keys softly? Keep full on localhost/authenticated owner session so inputs stay editable)
app.get('/api/settings', (req, res) => {
  res.json(getSettings());
});

app.patch('/api/settings', (req, res) => {
  const next = updateSettings(req.body || {});
  res.json(next);
});

// AI Brain Providers & Connection Test
app.get('/api/ai/providers', async (req, res) => {
  const settings = getSettings();
  const ollama = await listOllamaModels(settings.ollamaUrl);
  res.json({
    providers: Object.values(AI_PROVIDERS),
    ollama,
    activeProvider: settings.aiProvider || 'gemini',
  });
});

app.post('/api/ai/test', async (req, res) => {
  const settings = getSettings();
  const provider = req.body?.provider || settings.aiProvider || 'gemini';
  const apiKey = req.body?.apiKey ?? settings.aiApiKeys?.[provider] ?? '';
  const model = req.body?.model || settings.aiModels?.[provider] || AI_PROVIDERS[provider]?.defaultModel;
  const baseUrl = provider === 'ollama' ? req.body?.ollamaUrl || settings.ollamaUrl : undefined;

  try {
    const reply = await callAiCompletion({
      provider,
      apiKey,
      model,
      baseUrl,
      systemPrompt: '한 줄 한국어로 짧게 인사만 답하세요.',
      userPrompt: 'Creator OS 연결 테스트입니다. 한 줄로 연결 성공이라고 답해줘.',
      temperature: 0.2,
    });
    res.json({ ok: true, reply });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// Remote / Home Mac Tunnel Controls
app.get('/api/tunnel/status', async (req, res) => {
  res.json(await getTunnelState(PORT));
});

app.post('/api/tunnel/start', async (req, res) => {
  try {
    const state = await startCloudflareTunnel(PORT);
    res.json({ ok: true, ...state });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/tunnel/stop', async (req, res) => {
  stopCloudflareTunnel();
  res.json({ ok: true, ...(await getTunnelState(PORT)) });
});

// Projects CRUD
app.get('/api/projects', (req, res) => {
  res.json(listProjects());
});

app.post('/api/projects', (req, res) => {
  const project = createProject(req.body || {});
  emitLog('studio', `새 프로젝트 생성: ${project.title}`, 'success');
  res.status(201).json(project);
});

app.get('/api/projects/:id', (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  res.json(project);
});

app.patch('/api/projects/:id', (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const patch = req.body || {};
  const merged = {
    ...project,
    ...patch,
    stageStatus: { ...project.stageStatus, ...(patch.stageStatus || {}) },
    script: patch.script ? { ...project.script, ...patch.script } : project.script,
    hyperframes: patch.hyperframes ? { ...project.hyperframes, ...patch.hyperframes } : project.hyperframes,
    remotion: patch.remotion ? { ...project.remotion, ...patch.remotion } : project.remotion,
  };
  saveProject(merged);
  res.json(merged);
});

app.delete('/api/projects/:id', (req, res) => {
  deleteProject(req.params.id);
  res.json({ ok: true });
});

// Stage 1: Research (Agent-Reach)
app.post('/api/research/agent-reach', async (req, res) => {
  const settings = getSettings();
  const { channel, action, query, url, limit, bypassCooldown } = req.body || {};
  try {
    const result = await runAgentReach({
      channel,
      action,
      query,
      url,
      limit,
      cooldownSec: settings.agentReachCooldownSec,
      bypassCooldown: Boolean(bypassCooldown),
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.get('/api/research/doctor', async (req, res) => {
  const result = await runAgentReachDoctor();
  res.json(result);
});

app.post('/api/projects/:id/research', (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const { source, title, url, author, snippet } = req.body || {};
  const item = {
    id: `res_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    source: source || 'manual',
    title: title || '조사 메모',
    url: url || '',
    author: author || '',
    snippet: snippet || '',
    savedAt: new Date().toISOString(),
  };
  project.researchItems = [item, ...(project.researchItems || [])];
  project.stageStatus.research = 'in_progress';
  saveProject(project);
  res.json(project);
});

app.delete('/api/projects/:id/research/:itemId', (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  project.researchItems = (project.researchItems || []).filter((i) => i.id !== req.params.itemId);
  saveProject(project);
  res.json(project);
});

// Stage 2: Script & Korean Humanizer (Rule-based + Live AI Brain)
app.post('/api/script/analyze', (req, res) => {
  const { text } = req.body || {};
  res.json(analyzeKoreanScript(text));
});

app.post('/api/script/humanize', (req, res) => {
  const { text } = req.body || {};
  const humanized = quickHumanizeKorean(text);
  const before = analyzeKoreanScript(text);
  const after = analyzeKoreanScript(humanized);
  res.json({ humanized, before, after });
});

app.post('/api/script/prompt', (req, res) => {
  const settings = getSettings();
  const { projectId, mode = 'draft' } = req.body || {};
  const project = projectId ? getProject(projectId) : null;
  const prompt = buildScriptPrompt({
    topic: project?.topic || project?.title || '',
    researchItems: project?.researchItems || [],
    strictResearchOnly: project?.script?.strictResearchOnly ?? settings.strictResearchOnly,
    cavemanMode: settings.cavemanMode,
    mode,
    currentScript: project?.script?.humanized || project?.script?.raw || '',
  });
  res.json({ prompt });
});

async function generateScriptWithAi({ project, settings, topicOverride, sentenceTarget = 8, style = 'info' }) {
  const provider = settings.aiProvider || 'gemini';
  const apiKey = settings.aiApiKeys?.[provider] || '';
  const model = settings.aiModels?.[provider] || AI_PROVIDERS[provider]?.defaultModel;
  const baseUrl = provider === 'ollama' ? settings.ollamaUrl : undefined;

  const topic = topicOverride || project.topic || project.title;
  const styleDesc =
    style === 'trend'
      ? '트렌드 분석·반응 요약 (시청자 댓글·커뮤니티 반응 중심)'
      : style === 'story'
        ? '몰입감 있는 스토리텔링·썰 풀이 톤'
        : '핵심만 콕 집어주는 깔끔한 정보 전달 유튜버 톤';

  const researchItems = project.researchItems || [];
  const strict = project.script?.strictResearchOnly && researchItems.length > 0;

  const researchBlock = researchItems.length
    ? researchItems
        .map((r, i) => `[자료${i + 1}] (${r.source}) ${r.title}\n${r.snippet}`)
        .join('\n\n')
    : '(저장된 외부 조사 자료 없음 — 검증된 일반 사실 위주로 간결하게 작성)';

  const systemPrompt = `너는 한국인 유튜브 크리에이터 대본 작가다.
반드시 아래 형식을 지켜라:
- 인사말, 번호, 불릿, 마크다운, [장면] 태그 없이 오직 내레이션 문장만 줄바꿈으로 출력한다.
- 한 줄에 한 문장(30~55자 내외), 총 ${sentenceTarget}줄 내외로 작성한다.
- AI 번역투("~하는 것이 중요합니다", "결론적으로", "혁신적인", "제공합니다")를 절대 쓰지 말고 자연스러운 한국어 구어체(~해요, ~죠, ~거든요)로 쓴다.
${settings.cavemanMode ? '- CAVEMAN MODE: 군더더기 제거, 핵심 팩트만 초압축.' : ''}`;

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
    baseUrl,
    systemPrompt,
    userPrompt,
    temperature: 0.65,
  });

  return cleanScriptOutput(rawReply);
}

async function humanizeScriptWithAi({ text, settings }) {
  const provider = settings.aiProvider || 'gemini';
  const apiKey = settings.aiApiKeys?.[provider] || '';
  const model = settings.aiModels?.[provider] || AI_PROVIDERS[provider]?.defaultModel;
  const baseUrl = provider === 'ollama' ? settings.ollamaUrl : undefined;

  const systemPrompt = `너는 한국어 대본 윤문 전문가(im-not-ai 스타일)다.
규칙:
1. 원문의 사실·정보·숫자는 절대 바꾸거나 추가하지 마라.
2. AI 번역투와 기계적 나열을 한국인이 카메라 앞에서 자연스럽게 말하는 말투로만 바꾼다.
3. 설명이나 머리말 없이 윤문된 대본만 한 줄에 한 문장씩 출력한다.`;

  const rawReply = await callAiCompletion({
    provider,
    apiKey,
    model,
    baseUrl,
    systemPrompt,
    userPrompt: `다음 대본을 자연스러운 한국인 말투로 윤문해 줘:\n\n${text}`,
    temperature: 0.5,
  });

  return quickHumanizeKorean(cleanScriptOutput(rawReply));
}

app.post('/api/projects/:id/ai/write-script', async (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const settings = getSettings();
  const { topic, sentenceTarget = 8, style = 'info', autoHumanize = true } = req.body || {};

  try {
    const raw = await generateScriptWithAi({
      project,
      settings,
      topicOverride: topic,
      sentenceTarget,
      style,
    });
    const humanized = autoHumanize ? quickHumanizeKorean(raw) : raw;
    project.script.raw = raw;
    project.script.humanized = humanized;
    project.script.segments = splitScriptToSegments(humanized, project.script.segments || [], settings);
    project.stageStatus.script = 'done';
    saveProject(project);
    res.json({ ok: true, project, raw, humanized });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/projects/:id/ai/humanize-script', async (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const settings = getSettings();
  const text = req.body?.text || project.script?.raw || '';

  try {
    const humanized = await humanizeScriptWithAi({ text, settings });
    project.script.humanized = humanized;
    project.script.segments = splitScriptToSegments(humanized, project.script.segments || [], settings);
    project.stageStatus.script = 'done';
    saveProject(project);
    res.json({ ok: true, project, humanized, analysis: analyzeKoreanScript(humanized) });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/projects/:id/script/sync-segments', (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const { raw, humanized, strictResearchOnly } = req.body || {};
  if (typeof raw === 'string') project.script.raw = raw;
  if (typeof humanized === 'string') project.script.humanized = humanized;
  if (typeof strictResearchOnly === 'boolean') project.script.strictResearchOnly = strictResearchOnly;

  const activeText = project.script.humanized || project.script.raw;
  project.script.segments = splitScriptToSegments(activeText, project.script.segments || [], getSettings());
  project.stageStatus.script = activeText.trim() ? 'done' : 'idle';
  saveProject(project);
  res.json(project);
});

// Custom Voice Creator Lab (Design + Browser Mic Recording / Upload)
app.get('/api/voices', (req, res) => {
  res.json(listCustomVoices());
});

app.post('/api/voices/preview', async (req, res) => {
  const settings = getSettings();
  const {
    text = '안녕하세요, 방금 만든 나만의 채널 목소리 테스트입니다. 첫 음절부터 또렷하게 들리시나요?',
    customVoice = {},
  } = req.body || {};

  const stamp = Date.now().toString(36);
  const filename = `preview_${stamp}.mp3`;
  const outputPath = path.join(VOICES_DIR, filename);

  // Clean old temporary previews (> 10 files)
  try {
    const previews = fs
      .readdirSync(VOICES_DIR)
      .filter((f) => f.startsWith('preview_') && f.endsWith('.mp3'))
      .sort();
    for (const old of previews.slice(0, Math.max(0, previews.length - 8))) {
      fs.unlinkSync(path.join(VOICES_DIR, old));
    }
  } catch {
    // ignore
  }

  try {
    const out = await runCustomVoiceTts({
      customVoice,
      text: text.trim() || '테스트 음성입니다.',
      outputPath,
      voiceboxUrl: settings.voiceboxUrl,
    });
    res.json({
      ok: true,
      url: `/voices/${filename}`,
      filename,
      durationSec: out.durationSec,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/voices', async (req, res) => {
  const settings = getSettings();
  const {
    name,
    mode = 'custom-studio',
    baseVoice = 'ko-KR-InJoonNeural',
    pitchHz = 0,
    ratePct = 4,
    formantShift = 0.96,
    bassDb = 3,
    trebleDb = 2,
    compressor = true,
    trimBreath = true,
    designPrompt = '숨소리 없이 첫 음절부터 바로',
    seed = 42,
    sampleTranscript = '',
    sampleAudioBase64 = '',
    sampleExt = 'webm',
    previewText = '',
  } = req.body || {};

  if (!name?.trim()) {
    return res.status(400).json({ ok: false, error: '목소리 이름을 입력하세요.' });
  }

  const id = `voice_${Date.now().toString(36)}`;
  let sampleFile = null;
  let sampleDurationSec = null;
  let voiceboxProfileId = '';
  let voiceboxSynced = false;

  try {
    if (sampleAudioBase64) {
      const cleanBase64 = sampleAudioBase64.includes(',')
        ? sampleAudioBase64.split(',')[1]
        : sampleAudioBase64;
      const safeExt = String(sampleExt || 'webm').replace(/[^a-z0-9]/gi, '') || 'webm';
      const tempRaw = path.join(VOICES_DIR, `${id}_raw.${safeExt}`);
      const wavName = `${id}_sample.wav`;
      const wavPath = path.join(VOICES_DIR, wavName);

      fs.writeFileSync(tempRaw, Buffer.from(cleanBase64, 'base64'));
      try {
        const conv = await convertUploadedSampleToWav(tempRaw, wavPath);
        sampleFile = wavName;
        sampleDurationSec = conv.durationSec;
      } finally {
        if (fs.existsSync(tempRaw)) fs.unlinkSync(tempRaw);
      }

      // Attempt automatic registration into local Voicebox if running
      const vbRes = await tryRegisterVoiceboxProfile({
        baseUrl: settings.voiceboxUrl,
        name: name.trim(),
        wavPath,
        referenceText: sampleTranscript,
      });
      if (vbRes.synced) {
        voiceboxSynced = true;
        voiceboxProfileId = vbRes.profileId;
      }
    }

    const voiceObj = {
      id,
      name: name.trim(),
      mode,
      baseVoice,
      pitchHz: Number(pitchHz) || 0,
      ratePct: Number(ratePct) || 0,
      formantShift: Number(formantShift) || 1.0,
      bassDb: Number(bassDb) || 0,
      trebleDb: Number(trebleDb) || 0,
      compressor: Boolean(compressor),
      trimBreath: Boolean(trimBreath),
      designPrompt,
      seed: Number(seed) || 42,
      sampleFile,
      sampleDurationSec,
      sampleTranscript,
      voiceboxProfileId,
      voiceboxSynced,
      previewFile: null,
      createdAt: new Date().toISOString(),
    };

    // Generate a permanent preview audio for this saved custom voice
    const previewFile = `${id}_preview.mp3`;
    try {
      await runCustomVoiceTts({
        customVoice: voiceObj,
        text:
          previewText.trim() ||
          `안녕하세요, ${voiceObj.name} 보이스입니다. 이제 모든 영상에 이 목소리를 바로 쓸 수 있어요.`,
        outputPath: path.join(VOICES_DIR, previewFile),
        voiceboxUrl: settings.voiceboxUrl,
      });
      voiceObj.previewFile = previewFile;
    } catch {
      // keep saved even if preview fails
    }

    upsertCustomVoice(voiceObj);
    emitLog('voice-lab', `나만의 목소리 저장됨: ${voiceObj.name}`, 'success');
    res.status(201).json({ ok: true, voice: voiceObj, voices: listCustomVoices() });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete('/api/voices/:voiceId', (req, res) => {
  deleteCustomVoice(req.params.voiceId);
  res.json({ ok: true, voices: listCustomVoices() });
});

// Stage 3: Voice Studio (Voicebox / Qwen3-TTS + edge-tts + Custom Voice Lab)
app.get('/api/voice/voicebox/profiles', async (req, res) => {
  const settings = getSettings();
  const result = await getVoiceboxProfiles(settings.voiceboxUrl);
  res.json(result);
});

app.post('/api/projects/:id/voice/generate', async (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const settings = getSettings();
  const {
    segmentId,
    engine,
    voice,
    customVoiceId,
    profileId,
    seed,
    instruction,
    rate,
    pitch,
    textOverride,
  } = req.body || {};

  const seg = (project.script?.segments || []).find((s) => s.id === segmentId);
  if (!seg) return res.status(404).json({ error: 'Segment not found' });

  const dir = ensureProjectSubdirs(project.id);
  const chosenEngine = engine || seg.engine || 'edge-tts';
  const textToSpeak = textOverride ?? seg.text;
  const ext = chosenEngine === 'voicebox' ? 'wav' : 'mp3';
  const filename = `${seg.id}_${Date.now().toString(36)}.${ext}`;
  const outputPath = path.join(dir, 'audio', filename);

  try {
    let result;
    if (chosenEngine === 'custom') {
      const cv = getCustomVoice(customVoiceId || seg.customVoiceId);
      if (!cv) throw new Error('저장된 나만의 목소리를 먼저 선택하세요.');
      result = await runCustomVoiceTts({
        customVoice: cv,
        text: textToSpeak,
        outputPath,
        voiceboxUrl: settings.voiceboxUrl,
      });
      seg.customVoiceId = cv.id;
    } else if (chosenEngine === 'voicebox') {
      result = await runVoiceboxTts({
        baseUrl: settings.voiceboxUrl,
        profileId: profileId || seg.profileId,
        text: textToSpeak,
        seed: seed ?? seg.seed ?? settings.defaultSeed,
        instruction: instruction ?? seg.instruction ?? settings.voiceStyleInstruction,
        outputPath,
      });
    } else {
      result = await runEdgeTts({
        text: textToSpeak,
        voice: voice || seg.voice || settings.defaultEdgeVoiceKo,
        rate: rate || '+0%',
        pitch: pitch || '+0Hz',
        outputPath,
      });
    }

    seg.text = textToSpeak;
    seg.engine = chosenEngine;
    seg.voice = voice || seg.voice;
    seg.profileId = profileId ?? seg.profileId;
    seg.seed = seed ?? seg.seed;
    seg.instruction = instruction ?? seg.instruction;
    seg.audioFile = filename;
    seg.durationSec = result.durationSec;
    seg.status = 'ready';
    seg.qaTranscript = null;
    seg.qaScore = null;
    seg.qaDiff = null;

    project.stageStatus.voice = project.script.segments.every((s) => s.audioFile) ? 'done' : 'in_progress';
    saveProject(project);
    res.json({ ok: true, project, segment: seg });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Stage 4: Media & Clips (yt-dlp)
app.post('/api/projects/:id/media/yt-dlp', async (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const { url, start, end, quality, audioOnly, clipName } = req.body || {};
  if (!url) return res.status(400).json({ error: '영상 URL을 입력하세요.' });

  const dir = ensureProjectSubdirs(project.id);
  const mediaDir = path.join(dir, 'media');
  try {
    const dl = await runYtDlpClip({
      url,
      start,
      end,
      quality,
      audioOnly: Boolean(audioOnly),
      outputDir: mediaDir,
      clipName,
    });
    const item = {
      id: `med_${Date.now().toString(36)}`,
      type: audioOnly ? 'audio' : 'video',
      name: clipName || dl.filename,
      filename: dl.filename,
      sourceUrl: url,
      range: start || end ? `${start || '0:00'} ~ ${end || '끝'}` : '전체',
      sizeBytes: dl.sizeBytes,
      durationSec: dl.durationSec,
      createdAt: new Date().toISOString(),
    };
    project.mediaItems = [item, ...(project.mediaItems || [])];
    project.stageStatus.media = 'in_progress';
    saveProject(project);
    res.json({ ok: true, project, item });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.delete('/api/projects/:id/media/:mediaId', (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const target = (project.mediaItems || []).find((m) => m.id === req.params.mediaId);
  if (target) {
    const filePath = path.join(getProjectDir(project.id), 'media', target.filename);
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  }
  project.mediaItems = (project.mediaItems || []).filter((m) => m.id !== req.params.mediaId);
  saveProject(project);
  res.json(project);
});

// Stage 5: Edit & Render (Native MP4 Renderer + Remotion + HyperFrames + video-use)
app.post('/api/projects/:id/render-mp4', async (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const { aspect = '16:9', bgMediaFilename = null } = req.body || {};

  try {
    const dir = ensureProjectSubdirs(project.id);
    const exportItem = await renderProjectMp4({
      project,
      projectDir: dir,
      aspect,
      bgMediaFilename,
    });
    project.exports = [exportItem, ...(project.exports || [])];
    project.stageStatus.edit = 'done';
    saveProject(project);
    res.json({ ok: true, project, exportItem });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// ONE-CLICK AUTOPILOT: Topic -> Research -> AI Script -> Humanize -> Voice -> MP4 Export!
app.post('/api/projects/:id/autopilot', async (req, res) => {
  let project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const settings = getSettings();

  const {
    topic = '',
    aspect = '16:9',
    style = 'info',
    sentenceTarget = 6,
    runResearch = true,
    researchChannel = 'youtube',
    runAiScript = true,
    runHumanize = true,
    runVoice = true,
    voiceEngine = 'edge-tts',
    voiceId = '',
    customVoiceId = '',
    runRender = true,
    bgMediaFilename = null,
  } = req.body || {};

  const stepsReport = [];
  const activeTopic = topic.trim() || project.topic || project.title;
  if (topic.trim()) {
    project.title = topic.trim().slice(0, 60);
    project.topic = topic.trim();
    saveProject(project);
  }

  emitLog('autopilot', `🚀 원클릭 자동 제작 시작: "${activeTopic}" (${aspect})`, 'cmd');

  // 1. Research via Agent-Reach
  if (runResearch) {
    try {
      emitLog('autopilot', `[1/5] Agent-Reach(${researchChannel})로 소재 수집 중...`, 'info');
      const r = await runAgentReach({
        channel: researchChannel,
        action: 'search',
        query: activeTopic,
        limit: 4,
        cooldownSec: settings.agentReachCooldownSec,
        bypassCooldown: false,
      });
      if (r?.ok && Array.isArray(r.items) && r.items.length > 0) {
        const added = r.items.slice(0, 4).map((item, idx) => ({
          id: `res_${Date.now().toString(36)}_${idx}`,
          source: `agent-reach:${researchChannel}`,
          title: item.title || item.url || `수집 자료 ${idx + 1}`,
          url: item.url || '',
          author: item.author || '',
          snippet: (item.text || item.summary || item.title || '').slice(0, 800),
          savedAt: new Date().toISOString(),
        }));
        project.researchItems = [...added, ...(project.researchItems || [])];
        project.stageStatus.research = 'done';
        saveProject(project);
        stepsReport.push({ step: 'research', status: 'done', detail: `${added.length}건 수집 완료` });
      } else {
        stepsReport.push({
          step: 'research',
          status: 'skipped',
          detail: r?.rateGuard ? '쿨다운으로 생략(기존 자료 사용)' : '검색 결과 없음(다음 단계 진행)',
        });
      }
    } catch (err) {
      stepsReport.push({ step: 'research', status: 'warning', detail: err.message });
    }
  }

  // 2. AI Script Generation
  if (runAiScript) {
    try {
      emitLog('autopilot', `[2/5] AI 브레인(${settings.aiProvider})으로 대본 작성 중...`, 'info');
      const raw = await generateScriptWithAi({
        project,
        settings,
        topicOverride: activeTopic,
        sentenceTarget: Number(sentenceTarget) || 6,
        style,
      });
      project.script.raw = raw;
      project.script.humanized = raw;
      project.stageStatus.script = 'in_progress';
      saveProject(project);
      stepsReport.push({ step: 'script', status: 'done', detail: `${raw.split('\n').length}문장 작성됨` });
    } catch (err) {
      emitLog('autopilot', `AI 대본 작성 건너뜀: ${err.message}`, 'stderr');
      stepsReport.push({
        step: 'script',
        status: 'warning',
        detail: `AI 미연결(${err.message}) — 현재 대본으로 계속 진행`,
      });
    }
  }

  // 3. Humanize Korean
  if (runHumanize) {
    emitLog('autopilot', `[3/5] 휴먼라이즈 코리안 윤문 및 문장 분할 중...`, 'info');
    const sourceText = project.script.raw || project.script.humanized || activeTopic;
    let polished = quickHumanizeKorean(sourceText);
    // If AI key/ollama is available and script was generated by AI, also run quick AI polish if desired? Rule pass keeps speed fast & token-free!
    project.script.humanized = polished;
    project.script.segments = splitScriptToSegments(polished, project.script.segments || [], settings);
    project.stageStatus.script = 'done';
    saveProject(project);
    stepsReport.push({
      step: 'humanize',
      status: 'done',
      detail: `${project.script.segments.length}문장 윤문 완료`,
    });
  } else {
    const activeText = project.script.humanized || project.script.raw;
    project.script.segments = splitScriptToSegments(activeText, project.script.segments || [], settings);
    saveProject(project);
  }

  // 4. Voice Synthesis
  if (runVoice) {
    emitLog('autopilot', `[4/5] 목소리 합성 중 (${voiceEngine})...`, 'info');
    const dir = ensureProjectSubdirs(project.id);
    let generated = 0;
    let voiceErr = '';
    for (const seg of project.script.segments) {
      const ext = voiceEngine === 'voicebox' ? 'wav' : 'mp3';
      const filename = `${seg.id}_${Date.now().toString(36)}.${ext}`;
      const outputPath = path.join(dir, 'audio', filename);
      try {
        let out;
        if (voiceEngine === 'custom' && customVoiceId) {
          const cv = getCustomVoice(customVoiceId);
          if (!cv) throw new Error('선택한 나만의 목소리를 찾을 수 없습니다.');
          out = await runCustomVoiceTts({
            customVoice: cv,
            text: seg.text,
            outputPath,
            voiceboxUrl: settings.voiceboxUrl,
          });
          seg.customVoiceId = cv.id;
        } else if (voiceEngine === 'voicebox') {
          out = await runVoiceboxTts({
            baseUrl: settings.voiceboxUrl,
            profileId: seg.profileId || '',
            text: seg.text,
            seed: seg.seed ?? settings.defaultSeed,
            instruction: seg.instruction ?? settings.voiceStyleInstruction,
            outputPath,
          });
        } else {
          out = await runEdgeTts({
            text: seg.text,
            voice: voiceId || seg.voice || settings.defaultEdgeVoiceKo,
            outputPath,
          });
        }
        seg.engine = voiceEngine;
        seg.audioFile = filename;
        seg.durationSec = out.durationSec;
        seg.status = 'ready';
        generated += 1;
      } catch (err) {
        voiceErr = err.message;
        emitLog('autopilot', `음성 생성 중단: ${err.message}`, 'error');
        break;
      }
    }
    project.stageStatus.voice =
      generated === project.script.segments.length && generated > 0 ? 'done' : 'in_progress';
    saveProject(project);
    stepsReport.push({
      step: 'voice',
      status: voiceErr ? 'warning' : 'done',
      detail: voiceErr
        ? `${generated}/${project.script.segments.length} 생성 (${voiceErr})`
        : `${generated}문장 음성 합성 완료`,
    });
  }

  // 5. Render Final MP4 Video
  let exportItem = null;
  if (runRender) {
    try {
      emitLog('autopilot', `[5/5] 최종 MP4 영상 렌더링 중 (${aspect})...`, 'info');
      const dir = ensureProjectSubdirs(project.id);
      exportItem = await renderProjectMp4({
        project,
        projectDir: dir,
        aspect,
        bgMediaFilename,
      });
      project.exports = [exportItem, ...(project.exports || [])];
      project.stageStatus.edit = 'done';
      saveProject(project);
      stepsReport.push({
        step: 'render',
        status: 'done',
        detail: `${exportItem.filename} (${exportItem.durationSec}초)`,
      });
    } catch (err) {
      stepsReport.push({ step: 'render', status: 'error', detail: err.message });
      return res.status(500).json({ ok: false, error: err.message, project, stepsReport });
    }
  }

  emitLog('autopilot', `✅ 원클릭 자동 제작 완료!`, 'success');
  res.json({ ok: true, project, exportItem, stepsReport });
});

app.post('/api/projects/:id/edit/hyperframes/export', (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const { html, title } = req.body || {};
  const dir = ensureProjectSubdirs(project.id);
  const safeName = `motion_${Date.now().toString(36)}.html`;
  fs.writeFileSync(path.join(dir, 'media', safeName), html || project.hyperframes.html, 'utf-8');
  project.hyperframes = {
    ...project.hyperframes,
    title: title || project.hyperframes.title,
    html: html || project.hyperframes.html,
  };
  const item = {
    id: `med_${Date.now().toString(36)}`,
    type: 'motion',
    name: title || 'HyperFrames 모션 카드',
    filename: safeName,
    sourceUrl: 'hyperframes-studio',
    range: 'HTML Motion',
    sizeBytes: Buffer.byteLength(project.hyperframes.html, 'utf-8'),
    createdAt: new Date().toISOString(),
  };
  project.mediaItems = [item, ...(project.mediaItems || [])];
  project.stageStatus.edit = 'in_progress';
  saveProject(project);
  res.json({ ok: true, project, item });
});

app.get('/api/projects/:id/manifest', (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const manifest = syncRemotionManifest(project);
  res.json({
    manifestPath: path.join(getProjectDir(project.id), 'manifest.json'),
    manifest,
  });
});

app.post('/api/projects/:id/edit/remotion', async (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const { mode = 'studio', projectPath, compositionId, outputFile } = req.body || {};
  if (projectPath !== undefined) project.remotion.projectPath = projectPath;
  if (compositionId !== undefined) project.remotion.compositionId = compositionId;
  if (outputFile !== undefined) project.remotion.outputFile = outputFile;
  saveProject(project);

  try {
    const result = await runRemotionCommand({
      projectPath: project.remotion.projectPath,
      mode,
      compositionId: project.remotion.compositionId,
      outputFile: project.remotion.outputFile,
    });
    res.json({ ok: true, result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

app.post('/api/projects/:id/edit/quick-ffmpeg', async (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const { mediaId, trimStart, trimEnd, speed } = req.body || {};
  const media = (project.mediaItems || []).find((m) => m.id === mediaId);
  if (!media) return res.status(404).json({ error: '편집할 영상을 선택하세요.' });

  const dir = ensureProjectSubdirs(project.id);
  const inputPath = path.join(dir, 'media', media.filename);
  const outName = `edited_${Date.now().toString(36)}.mp4`;
  const outputPath = path.join(dir, 'media', outName);

  try {
    const out = await runQuickFfmpegEdit({ inputPath, outputPath, trimStart, trimEnd, speed });
    const item = {
      id: `med_${Date.now().toString(36)}`,
      type: 'video',
      name: `[편집본] ${media.name}`,
      filename: outName,
      sourceUrl: `edited from ${media.filename}`,
      range: `${trimStart || '0:00'} ~ ${trimEnd || '끝'}${Number(speed) !== 1 ? ` (${speed}x)` : ''}`,
      sizeBytes: out.sizeBytes,
      durationSec: out.durationSec,
      createdAt: new Date().toISOString(),
    };
    project.mediaItems = [item, ...(project.mediaItems || [])];
    project.stageStatus.edit = 'in_progress';
    saveProject(project);
    res.json({ ok: true, project, item });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Stage 6: QA (mlx-whisper + watch/claude-video keyframe inspector)
app.post('/api/projects/:id/qa/whisper', async (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const settings = getSettings();
  const { segmentId, language = 'ko' } = req.body || {};
  const seg = (project.script?.segments || []).find((s) => s.id === segmentId);
  if (!seg || !seg.audioFile) {
    return res.status(400).json({ error: '먼저 해당 문장의 오디오를 생성하세요.' });
  }

  const dir = ensureProjectSubdirs(project.id);
  const audioPath = path.join(dir, 'audio', seg.audioFile);
  const outDir = path.join(dir, 'exports');

  try {
    const { transcript } = await runMlxWhisper({
      audioPath,
      outputDir: outDir,
      language,
      model: settings.mlxWhisperModel,
    });
    const diff = computeTranscriptDiff(seg.text, transcript);
    seg.qaTranscript = transcript;
    seg.qaScore = diff.score;
    seg.qaDiff = diff.mismatchedTokens;
    project.stageStatus.qa = 'in_progress';
    saveProject(project);
    res.json({ ok: true, project, segment: seg });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

app.post('/api/projects/:id/qa/extract-frames', async (req, res) => {
  const project = getProject(req.params.id);
  if (!project) return res.status(404).json({ error: 'Project not found' });
  const { mediaId, intervalSec = 2, maxFrames = 12 } = req.body || {};
  const media = (project.mediaItems || []).find((m) => m.id === mediaId);
  if (!media) return res.status(404).json({ error: '검수할 영상을 선택하세요.' });

  const dir = ensureProjectSubdirs(project.id);
  const videoPath = path.join(dir, 'media', media.filename);
  const framesDir = path.join(dir, 'frames');

  try {
    const frames = await extractVideoKeyframes({
      videoPath,
      outputDir: framesDir,
      intervalSec,
      maxFrames,
    });
    project.qaFrames = frames;
    project.stageStatus.qa = 'in_progress';
    saveProject(project);
    res.json({ ok: true, project, frames });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// Serve built client in production mode if dist exists
const distDir = path.join(ROOT_DIR, 'client', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/projects')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, '0.0.0.0', () => {
  emitLog('studio', `Creator OS 웹 스튜디오 실행됨: http://127.0.0.1:${PORT}`, 'success');
  console.log(`Creator OS API running at http://127.0.0.1:${PORT} (LAN enabled)`);
});
