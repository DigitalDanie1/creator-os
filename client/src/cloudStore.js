/**
 * Browser-side persistence for Vercel standalone mode (when no Mac Worker is connected).
 * Keeps projects, settings, and custom voices saved in localStorage, while runtime media blobs
 * (generated TTS audio, uploaded B-roll videos, rendered videos) live in an in-memory object URL registry.
 */

const KEYS = {
  PROJECTS: 'creator_os_cloud_projects_v1',
  SETTINGS: 'creator_os_cloud_settings_v1',
  VOICES: 'creator_os_cloud_voices_v1',
  WORKER_URL: 'creator_os_mac_worker_url_v1',
};

export const DEFAULT_CLOUD_SETTINGS = {
  voiceboxUrl: 'http://127.0.0.1:17493',
  defaultSeed: 42,
  voiceStyleInstruction: '숨소리 없이 첫 음절부터 바로',
  cavemanMode: false,
  strictResearchOnly: true,
  agentReachCooldownSec: 12,
  defaultEdgeVoiceKo: 'ko-KR-SunHiNeural',
  defaultEdgeVoiceEn: 'en-US-AndrewNeural',
  remotionProjectDir: '',
  mlxWhisperModel: 'mlx-community/whisper-large-v3-turbo',
  aiProvider: 'gemini',
  aiApiKeys: {},
  aiModels: {
    gemini: 'gemini-2.5-flash',
    groq: 'llama-3.3-70b-versatile',
    openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
    ollama: 'qwen2.5:7b',
    openai: 'gpt-4o-mini',
    anthropic: 'claude-3-5-haiku-latest',
  },
  ollamaUrl: 'http://127.0.0.1:11434',
  accessPin: '',
};

// In-memory URL registry for generated blobs & uploaded clips in Vercel Cloud mode
const mediaRegistry = new Map();

export function registerMediaUrl(key, url) {
  mediaRegistry.set(key, url);
  return url;
}

export function resolveMediaUrl(key) {
  return mediaRegistry.get(key) || key;
}

export function getSavedWorkerUrl() {
  if (typeof window === 'undefined') return '';
  return localStorage.getItem(KEYS.WORKER_URL) || '';
}

export function setSavedWorkerUrl(url) {
  if (typeof window === 'undefined') return;
  const clean = String(url || '').trim().replace(/\/+$/, '');
  if (clean) localStorage.setItem(KEYS.WORKER_URL, clean);
  else localStorage.removeItem(KEYS.WORKER_URL);
}

export function loadCloudSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEYS.SETTINGS) || '{}');
    return {
      ...DEFAULT_CLOUD_SETTINGS,
      ...raw,
      aiApiKeys: { ...(DEFAULT_CLOUD_SETTINGS.aiApiKeys || {}), ...(raw.aiApiKeys || {}) },
      aiModels: { ...(DEFAULT_CLOUD_SETTINGS.aiModels || {}), ...(raw.aiModels || {}) },
    };
  } catch {
    return { ...DEFAULT_CLOUD_SETTINGS };
  }
}

export function saveCloudSettings(patch) {
  const cur = loadCloudSettings();
  const next = {
    ...cur,
    ...patch,
    aiApiKeys: { ...(cur.aiApiKeys || {}), ...(patch.aiApiKeys || {}) },
    aiModels: { ...(cur.aiModels || {}), ...(patch.aiModels || {}) },
  };
  localStorage.setItem(KEYS.SETTINGS, JSON.stringify(next));
  return next;
}

export function splitCloudSegments(scriptText, existingSegments = [], settings = loadCloudSettings()) {
  const lines = String(scriptText || '')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  return lines.map((text, idx) => {
    const prev = existingSegments[idx];
    const isMostlyEnglish = /^[A-Za-z0-9\s.,!?'"():;\-]+$/.test(text) && text.length > 8;
    const unchanged = prev && prev.text === text;
    return {
      id: prev?.id || `seg_${String(idx + 1).padStart(3, '0')}`,
      index: idx + 1,
      text,
      engine: prev?.engine || 'edge-tts',
      voice: prev?.voice || (isMostlyEnglish ? settings.defaultEdgeVoiceEn : settings.defaultEdgeVoiceKo),
      customVoiceId: prev?.customVoiceId || '',
      profileId: prev?.profileId || '',
      seed: prev?.seed ?? settings.defaultSeed,
      instruction: prev?.instruction ?? settings.voiceStyleInstruction,
      audioFile: unchanged ? prev.audioFile : null,
      audioUrl: unchanged ? prev.audioUrl : null,
      durationSec: unchanged ? prev.durationSec : null,
      status: unchanged ? prev.status : 'pending',
      qaTranscript: unchanged ? prev.qaTranscript : null,
      qaScore: unchanged ? prev.qaScore : null,
      qaDiff: unchanged ? prev.qaDiff : null,
    };
  });
}

function makeStarterProject() {
  const settings = loadCloudSettings();
  const starterScript = [
    '이 종목에서는 상대 다리를 단 한 번도 잡을 수 없습니다.',
    '오직 상체 힘과 허리 반동만으로 선수를 공중에 띄워버리죠.',
    '지금 보시는 게 바로 그레코로만 레슬링의 백미, 수플렉스입니다.',
    '체급이 같은 프로 선수를 종이장처럼 넘기는 코어 힘이 진짜 말도 안 돼요.',
    '올림픽에서 가장 짜릿한 한 방을 보고 싶다면, 이 장면 꼭 기억해 두세요.',
  ].join('\n');

  const now = new Date().toISOString();
  return {
    id: `proj_${Date.now().toString(36)}`,
    title: '그레코로만 레슬링 미친 던지기 쇼츠',
    topic: '그레코로만 레슬링 하이라이트',
    createdAt: now,
    updatedAt: now,
    stageStatus: { research: 'idle', script: 'done', voice: 'idle', media: 'idle', edit: 'idle', qa: 'idle' },
    researchItems: [],
    script: {
      raw: starterScript,
      humanized: starterScript,
      strictResearchOnly: true,
      segments: splitCloudSegments(starterScript, [], settings),
    },
    mediaItems: [],
    hyperframes: {
      title: '인트로 타이틀 카드',
      width: 1280,
      height: 720,
      html: `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><style>*{box-sizing:border-box;margin:0;padding:0}body{width:100vw;height:100vh;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 20% 20%,#1e293b,#060911 72%);font-family:-apple-system,Pretendard,sans-serif;color:#fff}.box{padding:42px 54px;border-radius:24px;border:1px solid rgba(56,189,248,.4);background:rgba(15,23,42,.75)}h1{font-size:44px;font-weight:800}p{margin-top:12px;color:#94a3b8;font-size:18px}</style></head><body><div class="box"><h1>Creator OS Cloud</h1><p>Vercel 기반 AI 영상 제작 스튜디오</p></div></body></html>`,
    },
    remotion: { projectPath: '', compositionId: 'MainVideo', outputFile: 'out/video.mp4' },
    qaFrames: [],
    qaNotes: [],
    exports: [],
  };
}

export function loadCloudProjects() {
  try {
    const list = JSON.parse(localStorage.getItem(KEYS.PROJECTS) || '[]');
    if (Array.isArray(list) && list.length > 0) return list;
  } catch {
    // ignore
  }
  const starter = [makeStarterProject()];
  saveCloudProjects(starter);
  return starter;
}

export function saveCloudProjects(list) {
  // Strip large blob URLs only if needed; data URLs for short TTS previews are fine if moderate
  try {
    localStorage.setItem(KEYS.PROJECTS, JSON.stringify(list));
  } catch {
    // If quota exceeded, strip inline audioDataUrls before saving
    const compact = list.map((p) => ({
      ...p,
      script: {
        ...p.script,
        segments: (p.script?.segments || []).map((s) => ({
          ...s,
          audioUrl: s.audioUrl?.startsWith('data:') ? null : s.audioUrl,
        })),
      },
    }));
    localStorage.setItem(KEYS.PROJECTS, JSON.stringify(compact));
  }
  return list;
}

export function createCloudProject({ title, topic = '' }) {
  const list = loadCloudProjects();
  const base = makeStarterProject();
  base.id = `proj_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  base.title = title?.trim() || '새 영상 프로젝트';
  base.topic = topic.trim();
  const next = [base, ...list];
  saveCloudProjects(next);
  return base;
}

export function updateCloudProject(id, updater) {
  const list = loadCloudProjects();
  let updated = null;
  const next = list.map((p) => {
    if (p.id !== id) return p;
    updated = typeof updater === 'function' ? updater(p) : { ...p, ...updater };
    updated.updatedAt = new Date().toISOString();
    return updated;
  });
  saveCloudProjects(next);
  return updated;
}

export function deleteCloudProject(id) {
  const list = loadCloudProjects().filter((p) => p.id !== id);
  saveCloudProjects(list);
}

export function loadCloudVoices() {
  try {
    const list = JSON.parse(localStorage.getItem(KEYS.VOICES) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveCloudVoices(list) {
  try {
    localStorage.setItem(KEYS.VOICES, JSON.stringify(list));
  } catch {
    const compact = list.map((v) => ({ ...v, previewUrl: undefined, sampleUrl: undefined }));
    localStorage.setItem(KEYS.VOICES, JSON.stringify(compact));
  }
  return list;
}
