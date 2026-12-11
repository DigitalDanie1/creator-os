import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');
export const DATA_DIR = path.join(ROOT_DIR, 'data');
export const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
export const VOICES_DIR = path.join(DATA_DIR, 'voices');
const SETTINGS_PATH = path.join(DATA_DIR, 'settings.json');
const VOICES_PATH = path.join(DATA_DIR, 'voices.json');

export const DEFAULT_SETTINGS = {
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

const DEFAULT_HYPERFRAME_HTML = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: 100vw; height: 100vh; overflow: hidden;
    display: flex; align-items: center; justify-content: center;
    background: radial-gradient(circle at 20% 20%, #1e293b 0%, #090d16 70%);
    font-family: -apple-system, BlinkMacSystemFont, "Pretendard", "Apple SD Gothic Neo", sans-serif;
    color: #f8fafc;
  }
  .card {
    position: relative; padding: 44px 56px; border-radius: 24px;
    background: rgba(15, 23, 42, 0.72);
    border: 1px solid rgba(56, 189, 248, 0.35);
    box-shadow: 0 25px 70px rgba(0,0,0,0.55), 0 0 40px rgba(56,189,248,0.12);
    animation: popIn 0.8s cubic-bezier(0.16, 1, 0.3, 1) both;
  }
  .badge {
    display: inline-flex; align-items: center; gap: 8px;
    font-size: 13px; font-weight: 700; letter-spacing: 0.12em;
    color: #38bdf8; text-transform: uppercase; margin-bottom: 14px;
  }
  .dot {
    width: 8px; height: 8px; border-radius: 50%; background: #38bdf8;
    box-shadow: 0 0 12px #38bdf8; animation: pulse 1.6s infinite;
  }
  h1 {
    font-size: 46px; font-weight: 800; line-height: 1.18;
    background: linear-gradient(90deg, #ffffff 0%, #bae6fd 100%);
    -webkit-background-clip: text; -webkit-text-fill-color: transparent;
  }
  p {
    margin-top: 14px; font-size: 19px; color: #94a3b8;
    animation: fadeUp 0.8s 0.25s ease both;
  }
  .bar {
    margin-top: 24px; height: 4px; width: 100%; border-radius: 99px;
    background: rgba(148,163,184,0.18); overflow: hidden;
  }
  .bar-fill {
    height: 100%; width: 100%;
    background: linear-gradient(90deg, #38bdf8, #818cf8, #f472b6);
    transform-origin: left; animation: grow 1.8s 0.3s cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  @keyframes popIn { from { opacity: 0; transform: translateY(22px) scale(0.96); } to { opacity: 1; transform: none; } }
  @keyframes fadeUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: none; } }
  @keyframes grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  @keyframes pulse { 0%,100% { opacity: 1; } 50% { opacity: 0.35; } }
</style>
</head>
<body>
  <div class="card">
    <div class="badge"><span class="dot"></span>EPISODE TITLE</div>
    <h1>AI 1인 크리에이터<br/>자동화 파이프라인</h1>
    <p>조사 → 윤문 → 보이스 클로닝 → Remotion 렌더까지</p>
    <div class="bar"><div class="bar-fill"></div></div>
  </div>
</body>
</html>`;

export function ensureDataDirs() {
  fs.mkdirSync(PROJECTS_DIR, { recursive: true });
  fs.mkdirSync(VOICES_DIR, { recursive: true });
  if (!fs.existsSync(SETTINGS_PATH)) {
    fs.writeFileSync(SETTINGS_PATH, JSON.stringify(DEFAULT_SETTINGS, null, 2));
  }
  if (!fs.existsSync(VOICES_PATH)) {
    fs.writeFileSync(VOICES_PATH, JSON.stringify([], null, 2));
  }
}

export function listCustomVoices() {
  ensureDataDirs();
  try {
    return JSON.parse(fs.readFileSync(VOICES_PATH, 'utf-8'));
  } catch {
    return [];
  }
}

export function saveCustomVoices(voices) {
  ensureDataDirs();
  fs.writeFileSync(VOICES_PATH, JSON.stringify(voices, null, 2));
  return voices;
}

export function getCustomVoice(voiceId) {
  return listCustomVoices().find((v) => v.id === voiceId) || null;
}

export function upsertCustomVoice(voice) {
  const list = listCustomVoices();
  const idx = list.findIndex((v) => v.id === voice.id);
  if (idx >= 0) list[idx] = voice;
  else list.unshift(voice);
  saveCustomVoices(list);
  return voice;
}

export function deleteCustomVoice(voiceId) {
  const list = listCustomVoices();
  const target = list.find((v) => v.id === voiceId);
  if (target?.sampleFile) {
    const samplePath = path.join(VOICES_DIR, target.sampleFile);
    if (fs.existsSync(samplePath)) fs.unlinkSync(samplePath);
  }
  if (target?.previewFile) {
    const prevPath = path.join(VOICES_DIR, target.previewFile);
    if (fs.existsSync(prevPath)) fs.unlinkSync(prevPath);
  }
  saveCustomVoices(list.filter((v) => v.id !== voiceId));
}

export function getSettings() {
  ensureDataDirs();
  try {
    const raw = JSON.parse(fs.readFileSync(SETTINGS_PATH, 'utf-8'));
    return { ...DEFAULT_SETTINGS, ...raw };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function updateSettings(patch) {
  const current = getSettings();
  const next = {
    ...current,
    ...patch,
    aiApiKeys: { ...(current.aiApiKeys || {}), ...(patch.aiApiKeys || {}) },
    aiModels: { ...(current.aiModels || {}), ...(patch.aiModels || {}) },
  };
  fs.writeFileSync(SETTINGS_PATH, JSON.stringify(next, null, 2));
  return next;
}

export function getProjectDir(projectId) {
  const safeId = String(projectId).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeId) throw new Error('Invalid project id');
  return path.join(PROJECTS_DIR, safeId);
}

export function ensureProjectSubdirs(projectId) {
  const dir = getProjectDir(projectId);
  fs.mkdirSync(path.join(dir, 'audio'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'frames'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'exports'), { recursive: true });
  return dir;
}

export function splitScriptToSegments(scriptText, existingSegments = [], settings = getSettings()) {
  const lines = String(scriptText || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  return lines.map((text, idx) => {
    const prev = existingSegments[idx];
    const isMostlyEnglish = /^[A-Za-z0-9\s.,!?'"():;\-]+$/.test(text) && text.length > 8;
    const unchanged = prev && prev.text === text;
    return {
      id: prev?.id || `seg_${String(idx + 1).padStart(3, '0')}`,
      index: idx + 1,
      text,
      engine: prev?.engine || (isMostlyEnglish ? 'edge-tts' : 'edge-tts'),
      voice: prev?.voice || (isMostlyEnglish ? settings.defaultEdgeVoiceEn : settings.defaultEdgeVoiceKo),
      profileId: prev?.profileId || '',
      seed: prev?.seed ?? settings.defaultSeed,
      instruction: prev?.instruction ?? settings.voiceStyleInstruction,
      audioFile: unchanged ? prev.audioFile : null,
      durationSec: unchanged ? prev.durationSec : null,
      status: unchanged ? prev.status : 'pending',
      qaTranscript: unchanged ? prev.qaTranscript : null,
      qaScore: unchanged ? prev.qaScore : null,
      qaDiff: unchanged ? prev.qaDiff : null,
    };
  });
}

export function syncRemotionManifest(project) {
  const dir = ensureProjectSubdirs(project.id);
  const manifest = {
    projectId: project.id,
    title: project.title,
    topic: project.topic,
    updatedAt: new Date().toISOString(),
    fps: 30,
    width: 1920,
    height: 1080,
    segments: (project.script?.segments || []).map((seg) => ({
      id: seg.id,
      index: seg.index,
      text: seg.text,
      audioPath: seg.audioFile ? path.join(dir, 'audio', seg.audioFile) : null,
      audioUrl: seg.audioFile ? `/projects/${project.id}/audio/${seg.audioFile}` : null,
      durationSec: seg.durationSec || Math.max(2, Math.round((seg.text.length / 6.5) * 10) / 10),
    })),
    media: (project.mediaItems || []).map((m) => ({
      id: m.id,
      type: m.type,
      name: m.name,
      filePath: path.join(dir, 'media', m.filename),
      url: `/projects/${project.id}/media/${m.filename}`,
      range: m.range || null,
    })),
  };
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

export function createProject({ title, topic = '' }) {
  ensureDataDirs();
  const id = `proj_${Date.now().toString(36)}_${crypto.randomBytes(2).toString('hex')}`;
  ensureProjectSubdirs(id);
  const now = new Date().toISOString();
  const settings = getSettings();

  const starterScript = [
    '요즘 유튜브 영상 제작, 혼자서도 스튜디오급으로 뽑는 사람들이 늘고 있습니다.',
    '핵심은 거창한 유료 툴이 아니라 오픈소스 도구들을 파이프라인으로 묶는 거예요.',
    '먼저 Agent-Reach로 레딧과 유튜브 반응을 긁어오고, 확인된 사실만으로 대본을 씁니다.',
    '그다음 Voicebox와 edge-tts로 문장별 음성을 만들고, mlx-whisper로 발음 이상을 자동 검수하죠.',
    '마지막으로 Remotion 템플릿에 대본과 음성, 클립만 갈아 끼우면 영상이 완성됩니다.',
  ].join('\n');

  const project = {
    id,
    title: title?.trim() || '새 영상 프로젝트',
    topic: topic.trim(),
    createdAt: now,
    updatedAt: now,
    stageStatus: {
      research: 'idle',
      script: 'idle',
      voice: 'idle',
      media: 'idle',
      edit: 'idle',
      qa: 'idle',
    },
    researchItems: [],
    script: {
      raw: starterScript,
      humanized: starterScript,
      strictResearchOnly: settings.strictResearchOnly,
      segments: splitScriptToSegments(starterScript, [], settings),
    },
    mediaItems: [],
    hyperframes: {
      title: '인트로 타이틀 카드',
      width: 1280,
      height: 720,
      html: DEFAULT_HYPERFRAME_HTML,
    },
    remotion: {
      projectPath: settings.remotionProjectDir || '',
      compositionId: 'MainVideo',
      outputFile: 'out/video.mp4',
    },
    qaFrames: [],
    qaNotes: [],
    exports: [],
  };

  saveProject(project);
  return project;
}

export function listProjects() {
  ensureDataDirs();
  const entries = fs.readdirSync(PROJECTS_DIR, { withFileTypes: true });
  const projects = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const pFile = path.join(PROJECTS_DIR, entry.name, 'project.json');
    if (fs.existsSync(pFile)) {
      try {
        projects.push(JSON.parse(fs.readFileSync(pFile, 'utf-8')));
      } catch {
        // skip corrupted
      }
    }
  }
  if (projects.length === 0) {
    const starter = createProject({
      title: 'AI 오픈소스 영상 제작 파이프라인',
      topic: '1인 크리에이터 자동화 툴킷',
    });
    return [starter];
  }
  return projects.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
}

export function getProject(projectId) {
  const dir = getProjectDir(projectId);
  const pFile = path.join(dir, 'project.json');
  if (!fs.existsSync(pFile)) return null;
  return JSON.parse(fs.readFileSync(pFile, 'utf-8'));
}

export function saveProject(project) {
  const dir = ensureProjectSubdirs(project.id);
  project.updatedAt = new Date().toISOString();
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(project, null, 2));
  syncRemotionManifest(project);
  return project;
}

export function deleteProject(projectId) {
  const dir = getProjectDir(projectId);
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
