import {
  getSavedWorkerUrl,
  setSavedWorkerUrl,
  loadCloudSettings,
  saveCloudSettings,
  loadCloudProjects,
  createCloudProject,
  updateCloudProject,
  deleteCloudProject,
  splitCloudSegments,
  loadCloudVoices,
  saveCloudVoices,
  registerMediaUrl,
} from './cloudStore.js';
import { processAudioWithBrowserDsp, renderVideoInBrowser } from './browserMedia.js';

let currentPin = typeof window !== 'undefined' ? sessionStorage.getItem('creator_os_pin') || '' : '';
let runtimeMode = 'local-mac'; // 'local-mac' | 'vercel-cloud' | 'remote-worker'
let workerBaseUrl = '';

const clientLogListeners = new Set();

export function subscribeClientLogs(fn) {
  clientLogListeners.add(fn);
  return () => clientLogListeners.delete(fn);
}

export function emitClientLog(source, message, level = 'info') {
  const entry = {
    id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    ts: new Date().toISOString(),
    source,
    level,
    message: String(message),
  };
  for (const fn of clientLogListeners) fn(entry);
}

export function setClientPin(pin) {
  currentPin = pin || '';
  if (typeof window !== 'undefined') {
    if (currentPin) sessionStorage.setItem('creator_os_pin', currentPin);
    else sessionStorage.removeItem('creator_os_pin');
  }
}

export function getClientPin() {
  return currentPin;
}

export function getRuntimeInfo() {
  return {
    mode: runtimeMode,
    workerBaseUrl,
    isCloud: runtimeMode === 'vercel-cloud',
  };
}

export function resolveAssetUrl(pathOrUrl) {
  if (!pathOrUrl) return '';
  if (
    pathOrUrl.startsWith('http://') ||
    pathOrUrl.startsWith('https://') ||
    pathOrUrl.startsWith('blob:') ||
    pathOrUrl.startsWith('data:')
  ) {
    return pathOrUrl;
  }
  return workerBaseUrl ? `${workerBaseUrl}${pathOrUrl}` : pathOrUrl;
}

async function rawRequest(url, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(currentPin ? { 'X-Creator-Pin': currentPin } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `요청 실패 (${res.status})`);
    err.pinRequired = Boolean(data.pinRequired);
    throw err;
  }
  return data;
}

function backendRequest(path, options = {}) {
  const full = workerBaseUrl ? `${workerBaseUrl}${path}` : path;
  return rawRequest(full, options);
}

export async function detectRuntime() {
  const savedWorker = getSavedWorkerUrl();
  if (savedWorker) {
    try {
      const h = await rawRequest(`${savedWorker}/api/health`);
      if (h?.ok && h.mode === 'local-mac') {
        runtimeMode = 'remote-worker';
        workerBaseUrl = savedWorker;
        emitClientLog('runtime', `집 맥 워커 연결됨: ${savedWorker}`, 'success');
        return getRuntimeInfo();
      }
    } catch {
      emitClientLog('runtime', `저장된 집 맥 워커(${savedWorker}) 응답 없음 — Vercel 클라우드 모드로 전환`, 'stderr');
    }
  }

  workerBaseUrl = '';
  try {
    const h = await rawRequest('/api/health');
    if (h?.mode === 'vercel-cloud') {
      runtimeMode = 'vercel-cloud';
      emitClientLog('runtime', 'Vercel 클라우드 스튜디오 모드 활성화됨', 'success');
      return getRuntimeInfo();
    }
  } catch {
    // default to local-mac
  }
  runtimeMode = 'local-mac';
  return getRuntimeInfo();
}

export async function setMacWorkerUrl(url) {
  setSavedWorkerUrl(url);
  return detectRuntime();
}

async function cloudSynthesizeVoice({ text, engine, voice, customVoice }) {
  emitClientLog('vercel-tts', `음성 합성 중 (${engine === 'custom' ? customVoice?.name : voice})...`, 'cmd');
  const cv = engine === 'custom' ? customVoice || {} : {};
  const chosenVoice = engine === 'custom' ? cv.baseVoice || 'ko-KR-InJoonNeural' : voice || 'ko-KR-SunHiNeural';
  const rateNum = Number(cv.ratePct) || 0;
  const pitchNum = Number(cv.pitchHz) || 0;
  const rate = `${rateNum >= 0 ? '+' : ''}${rateNum}%`;
  const pitch = `${pitchNum >= 0 ? '+' : ''}${pitchNum}Hz`;

  const res = await rawRequest('/api/tts', {
    method: 'POST',
    body: JSON.stringify({ text, voice: chosenVoice, rate, pitch }),
  });

  if (engine === 'custom' || cv.compressor || cv.trimBreath) {
    const processed = await processAudioWithBrowserDsp(res.audioDataUrl, cv);
    emitClientLog('vercel-tts', `보컬 DSP 적용 완료 (${processed.durationSec}s)`, 'success');
    return { audioUrl: processed.url, durationSec: processed.durationSec };
  }

  // Decode duration cleanly in browser
  const processed = await processAudioWithBrowserDsp(res.audioDataUrl, {
    formantShift: 1,
    bassDb: 0,
    trebleDb: 0,
    compressor: false,
    trimBreath: true,
  });
  emitClientLog('vercel-tts', `음성 합성 완료 (${processed.durationSec}s)`, 'success');
  return { audioUrl: processed.url, durationSec: processed.durationSec };
}

export const api = {
  detectRuntime,
  setMacWorkerUrl,
  getRuntimeInfo,
  resolveAssetUrl,

  getAuthStatus: async () => {
    if (runtimeMode === 'vercel-cloud') return { required: false, unlocked: true };
    return backendRequest('/api/auth/status');
  },
  verifyPin: (pin) =>
    backendRequest('/api/auth/verify', { method: 'POST', body: JSON.stringify({ pin }) }),

  getToolsStatus: async () => {
    if (runtimeMode === 'vercel-cloud') {
      return {
        platform: { os: 'vercel', arch: 'serverless', appleSilicon: false, ffmpeg: false },
        tools: {
          'agent-reach': { status: 'ready', detail: 'Vercel 클라우드 수집기 (YouTube/Reddit/GitHub/Web)' },
          agbrowse: { status: 'setup', detail: '집 맥 워커 연결 시 로컬 크롬 조작 가능' },
          'im-not-ai': { status: 'ready', detail: 'Vercel 한국어 윤문 엔진 활성' },
          voicebox: { status: 'setup', detail: '집 맥 워커 연결 시 Qwen3 보이스 클로닝 사용' },
          'qwen3-tts': { status: 'optional', detail: '집 맥 Voicebox 연동 시 사용' },
          'edge-tts': { status: 'ready', detail: 'Vercel Serverless 순수 JS Edge TTS 활성' },
          'yt-dlp': { status: 'setup', detail: '클라우드에서는 로컬 파일 업로드 / 집 맥 연결 시 URL 구간 추출' },
          remotion: { status: 'ready', detail: 'manifest.json 동기화 + 브라우저 MP4/WebM 즉시 렌더 활성' },
          hyperframes: { status: 'ready', detail: '내장 HTML 모션그래픽 스튜디오 활성' },
          'video-use': { status: 'setup', detail: '집 맥 워커 연결 시 로컬 편집 실행' },
          'mlx-whisper': { status: 'setup', detail: '집 맥(Apple Silicon) 워커 연결 시 자동 활성화' },
          watch: { status: 'setup', detail: '집 맥 워커 연결 시 키프레임 추출 활성화' },
          openmontage: { status: 'ready', detail: '7단계 파이프라인 워크플로우 반영됨' },
          caveman: { status: 'ready', detail: '상단 Caveman 토큰 절약 모드 활성' },
        },
        installCommands: {},
      };
    }
    return backendRequest('/api/tools/status');
  },

  installTool: async (toolId) => {
    if (runtimeMode === 'vercel-cloud') {
      throw new Error('도구 자동 설치는 집 맥 워커가 연결된 상태에서만 가능합니다.');
    }
    return backendRequest('/api/tools/install', { method: 'POST', body: JSON.stringify({ toolId }) });
  },

  getSettings: async () => {
    if (runtimeMode === 'vercel-cloud') return loadCloudSettings();
    return backendRequest('/api/settings');
  },

  updateSettings: async (patch) => {
    if (runtimeMode === 'vercel-cloud') return saveCloudSettings(patch);
    return backendRequest('/api/settings', { method: 'PATCH', body: JSON.stringify(patch) });
  },

  // AI Brain
  getAiProviders: async () => {
    if (runtimeMode === 'vercel-cloud') return rawRequest('/api/ai');
    return backendRequest('/api/ai/providers');
  },

  testAiConnection: async (payload) => {
    if (runtimeMode === 'vercel-cloud') {
      const cfg = loadCloudSettings();
      const provider = payload?.provider || cfg.aiProvider || 'gemini';
      return rawRequest('/api/ai', {
        method: 'POST',
        body: JSON.stringify({
          action: 'test',
          provider,
          apiKey: payload?.apiKey ?? cfg.aiApiKeys?.[provider] ?? '',
          model: payload?.model || cfg.aiModels?.[provider] || '',
        }),
      });
    }
    return backendRequest('/api/ai/test', { method: 'POST', body: JSON.stringify(payload || {}) });
  },

  // Tunnel / Home Mac Remote
  getTunnelStatus: async () => {
    if (runtimeMode === 'vercel-cloud') {
      return {
        cloudflaredInstalled: false,
        status: 'cloud',
        publicUrl: typeof window !== 'undefined' ? window.location.origin : '',
        lanUrls: [],
        hostname: 'Vercel Cloud',
      };
    }
    return backendRequest('/api/tunnel/status');
  },

  startTunnel: () => backendRequest('/api/tunnel/start', { method: 'POST' }),
  stopTunnel: () => backendRequest('/api/tunnel/stop', { method: 'POST' }),

  // Projects CRUD
  listProjects: async () => {
    if (runtimeMode === 'vercel-cloud') return loadCloudProjects();
    return backendRequest('/api/projects');
  },

  createProject: async (payload) => {
    if (runtimeMode === 'vercel-cloud') return createCloudProject(payload || {});
    return backendRequest('/api/projects', { method: 'POST', body: JSON.stringify(payload) });
  },

  updateProject: async (id, patch) => {
    if (runtimeMode === 'vercel-cloud') {
      return updateCloudProject(id, (p) => ({
        ...p,
        ...patch,
        stageStatus: { ...p.stageStatus, ...(patch.stageStatus || {}) },
        script: patch.script ? { ...p.script, ...patch.script } : p.script,
        hyperframes: patch.hyperframes ? { ...p.hyperframes, ...patch.hyperframes } : p.hyperframes,
        remotion: patch.remotion ? { ...p.remotion, ...patch.remotion } : p.remotion,
      }));
    }
    return backendRequest(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
  },

  deleteProject: async (id) => {
    if (runtimeMode === 'vercel-cloud') {
      deleteCloudProject(id);
      return { ok: true };
    }
    return backendRequest(`/api/projects/${id}`, { method: 'DELETE' });
  },

  // Stage 1: Research
  runAgentReach: async (payload) => {
    if (runtimeMode === 'vercel-cloud') {
      emitClientLog('research', `Vercel 클라우드 수집: ${payload.channel} "${payload.query || payload.url}"`, 'cmd');
      const res = await rawRequest('/api/research', { method: 'POST', body: JSON.stringify(payload) });
      emitClientLog('research', `${res.items?.length || 0}건 수집 완료`, res.ok ? 'success' : 'error');
      return res;
    }
    return backendRequest('/api/research/agent-reach', { method: 'POST', body: JSON.stringify(payload) });
  },

  runAgentReachDoctor: async () => {
    if (runtimeMode === 'vercel-cloud') {
      return { ok: true, output: 'Vercel 클라우드 수집기 활성: YouTube / Reddit / GitHub / HackerNews / Web URL 읽기 지원\n(전체 14개 플랫폼은 [AI·집 맥 연결]에서 집 맥 워커를 연결하세요)' };
    }
    return backendRequest('/api/research/doctor');
  },

  addResearchItem: async (projectId, item) => {
    if (runtimeMode === 'vercel-cloud') {
      return updateCloudProject(projectId, (p) => ({
        ...p,
        researchItems: [
          {
            id: `res_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
            ...item,
            savedAt: new Date().toISOString(),
          },
          ...(p.researchItems || []),
        ],
        stageStatus: { ...p.stageStatus, research: 'in_progress' },
      }));
    }
    return backendRequest(`/api/projects/${projectId}/research`, { method: 'POST', body: JSON.stringify(item) });
  },

  deleteResearchItem: async (projectId, itemId) => {
    if (runtimeMode === 'vercel-cloud') {
      return updateCloudProject(projectId, (p) => ({
        ...p,
        researchItems: (p.researchItems || []).filter((i) => i.id !== itemId),
      }));
    }
    return backendRequest(`/api/projects/${projectId}/research/${itemId}`, { method: 'DELETE' });
  },

  // Stage 2: Script & Humanizer
  analyzeScript: async (text) => {
    if (runtimeMode === 'vercel-cloud') {
      return rawRequest('/api/humanize', { method: 'POST', body: JSON.stringify({ action: 'analyze', text }) });
    }
    return backendRequest('/api/script/analyze', { method: 'POST', body: JSON.stringify({ text }) });
  },

  humanizeScript: async (text) => {
    if (runtimeMode === 'vercel-cloud') {
      return rawRequest('/api/humanize', { method: 'POST', body: JSON.stringify({ action: 'humanize', text }) });
    }
    return backendRequest('/api/script/humanize', { method: 'POST', body: JSON.stringify({ text }) });
  },

  buildScriptPrompt: async (projectId, mode) => {
    if (runtimeMode === 'vercel-cloud') {
      const project = loadCloudProjects().find((p) => p.id === projectId);
      const cfg = loadCloudSettings();
      return rawRequest('/api/humanize', {
        method: 'POST',
        body: JSON.stringify({
          action: 'prompt',
          mode,
          topic: project?.topic || project?.title || '',
          researchItems: project?.researchItems || [],
          strictResearchOnly: project?.script?.strictResearchOnly ?? true,
          cavemanMode: cfg.cavemanMode,
          text: project?.script?.humanized || project?.script?.raw || '',
        }),
      });
    }
    return backendRequest('/api/script/prompt', { method: 'POST', body: JSON.stringify({ projectId, mode }) });
  },

  aiWriteScript: async (projectId, payload = {}) => {
    if (runtimeMode === 'vercel-cloud') {
      const project = loadCloudProjects().find((p) => p.id === projectId);
      const cfg = loadCloudSettings();
      const provider = cfg.aiProvider || 'gemini';
      emitClientLog('ai-brain', `Vercel AI 대본 작성 중 (${provider})...`, 'cmd');
      const res = await rawRequest('/api/ai', {
        method: 'POST',
        body: JSON.stringify({
          action: 'write-script',
          provider,
          apiKey: cfg.aiApiKeys?.[provider] || '',
          model: cfg.aiModels?.[provider] || '',
          topic: payload.topic || project?.topic || project?.title || '',
          researchItems: project?.researchItems || [],
          strictResearchOnly: project?.script?.strictResearchOnly ?? true,
          cavemanMode: cfg.cavemanMode,
          sentenceTarget: payload.sentenceTarget || 8,
          style: payload.style || 'info',
        }),
      });
      const updated = updateCloudProject(projectId, (p) => ({
        ...p,
        script: {
          ...p.script,
          raw: res.raw,
          humanized: res.humanized,
          segments: splitCloudSegments(res.humanized, p.script?.segments || [], cfg),
        },
        stageStatus: { ...p.stageStatus, script: 'done' },
      }));
      emitClientLog('ai-brain', 'AI 대본 작성 완료', 'success');
      return { ok: true, project: updated, raw: res.raw, humanized: res.humanized };
    }
    return backendRequest(`/api/projects/${projectId}/ai/write-script`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  aiHumanizeScript: async (projectId, payload = {}) => {
    if (runtimeMode === 'vercel-cloud') {
      const project = loadCloudProjects().find((p) => p.id === projectId);
      const cfg = loadCloudSettings();
      const provider = cfg.aiProvider || 'gemini';
      const res = await rawRequest('/api/ai', {
        method: 'POST',
        body: JSON.stringify({
          action: 'humanize-script',
          provider,
          apiKey: cfg.aiApiKeys?.[provider] || '',
          model: cfg.aiModels?.[provider] || '',
          text: payload.text || project?.script?.raw || '',
        }),
      });
      const updated = updateCloudProject(projectId, (p) => ({
        ...p,
        script: {
          ...p.script,
          humanized: res.humanized,
          segments: splitCloudSegments(res.humanized, p.script?.segments || [], cfg),
        },
        stageStatus: { ...p.stageStatus, script: 'done' },
      }));
      return { ok: true, project: updated, humanized: res.humanized, analysis: res.analysis };
    }
    return backendRequest(`/api/projects/${projectId}/ai/humanize-script`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  syncScriptSegments: async (projectId, payload) => {
    if (runtimeMode === 'vercel-cloud') {
      const cfg = loadCloudSettings();
      return updateCloudProject(projectId, (p) => {
        const raw = typeof payload.raw === 'string' ? payload.raw : p.script.raw;
        const humanized = typeof payload.humanized === 'string' ? payload.humanized : p.script.humanized;
        const strictResearchOnly =
          typeof payload.strictResearchOnly === 'boolean'
            ? payload.strictResearchOnly
            : p.script.strictResearchOnly;
        const active = humanized || raw;
        return {
          ...p,
          script: {
            raw,
            humanized,
            strictResearchOnly,
            segments: splitCloudSegments(active, p.script.segments || [], cfg),
          },
          stageStatus: { ...p.stageStatus, script: active.trim() ? 'done' : 'idle' },
        };
      });
    }
    return backendRequest(`/api/projects/${projectId}/script/sync-segments`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Stage 3: Voice & Custom Voice Creator Lab
  listCustomVoices: async () => {
    if (runtimeMode === 'vercel-cloud') return loadCloudVoices();
    return backendRequest('/api/voices');
  },

  previewCustomVoice: async (payload) => {
    if (runtimeMode === 'vercel-cloud') {
      const out = await cloudSynthesizeVoice({
        text: payload.text,
        engine: 'custom',
        customVoice: payload.customVoice,
      });
      return { ok: true, url: out.audioUrl, durationSec: out.durationSec };
    }
    return backendRequest('/api/voices/preview', { method: 'POST', body: JSON.stringify(payload) });
  },

  createCustomVoice: async (payload) => {
    if (runtimeMode === 'vercel-cloud') {
      const id = `voice_${Date.now().toString(36)}`;
      let previewUrl = '';
      try {
        const out = await cloudSynthesizeVoice({
          text: payload.previewText || `안녕하세요, ${payload.name} 보이스입니다.`,
          engine: 'custom',
          customVoice: payload,
        });
        previewUrl = out.audioUrl;
      } catch {
        // ok
      }
      const voiceObj = {
        id,
        name: payload.name,
        mode: payload.mode || 'custom-studio',
        baseVoice: payload.baseVoice || 'ko-KR-InJoonNeural',
        pitchHz: Number(payload.pitchHz) || 0,
        ratePct: Number(payload.ratePct) || 0,
        formantShift: Number(payload.formantShift) || 1.0,
        bassDb: Number(payload.bassDb) || 0,
        trebleDb: Number(payload.trebleDb) || 0,
        compressor: Boolean(payload.compressor),
        trimBreath: Boolean(payload.trimBreath),
        designPrompt: payload.designPrompt || '',
        sampleUrl: payload.sampleAudioBase64 || '',
        previewUrl,
        voiceboxSynced: false,
        createdAt: new Date().toISOString(),
      };
      const next = [voiceObj, ...loadCloudVoices()];
      saveCloudVoices(next);
      return { ok: true, voice: voiceObj, voices: next };
    }
    return backendRequest('/api/voices', { method: 'POST', body: JSON.stringify(payload) });
  },

  deleteCustomVoice: async (voiceId) => {
    if (runtimeMode === 'vercel-cloud') {
      const next = loadCloudVoices().filter((v) => v.id !== voiceId);
      saveCloudVoices(next);
      return { ok: true, voices: next };
    }
    return backendRequest(`/api/voices/${voiceId}`, { method: 'DELETE' });
  },

  getVoiceboxProfiles: async () => {
    if (runtimeMode === 'vercel-cloud') return { ok: false, profiles: [] };
    return backendRequest('/api/voice/voicebox/profiles');
  },

  generateVoice: async (projectId, payload) => {
    if (runtimeMode === 'vercel-cloud') {
      const project = loadCloudProjects().find((p) => p.id === projectId);
      const seg = project?.script?.segments?.find((s) => s.id === payload.segmentId);
      if (!seg) throw new Error('문장을 찾을 수 없습니다.');
      const cv = payload.engine === 'custom' ? loadCloudVoices().find((v) => v.id === payload.customVoiceId) : null;
      const out = await cloudSynthesizeVoice({
        text: payload.textOverride ?? seg.text,
        engine: payload.engine === 'voicebox' ? 'edge-tts' : payload.engine,
        voice: payload.voice || seg.voice,
        customVoice: cv,
      });
      const updated = updateCloudProject(projectId, (p) => {
        const nextSegs = p.script.segments.map((s) =>
          s.id === seg.id
            ? {
                ...s,
                text: payload.textOverride ?? s.text,
                engine: payload.engine || s.engine,
                voice: payload.voice || s.voice,
                customVoiceId: payload.customVoiceId || s.customVoiceId,
                audioFile: `${seg.id}.wav`,
                audioUrl: out.audioUrl,
                durationSec: out.durationSec,
                status: 'ready',
              }
            : s
        );
        return {
          ...p,
          script: { ...p.script, segments: nextSegs },
          stageStatus: {
            ...p.stageStatus,
            voice: nextSegs.every((x) => x.audioUrl || x.audioFile) ? 'done' : 'in_progress',
          },
        };
      });
      return { ok: true, project: updated };
    }
    return backendRequest(`/api/projects/${projectId}/voice/generate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Stage 4: Media & Local File Upload (works everywhere!)
  uploadLocalMedia: async (projectId, file) => {
    const objectUrl = URL.createObjectURL(file);
    registerMediaUrl(file.name, objectUrl);
    const isAudio = file.type.startsWith('audio/');
    const item = {
      id: `med_${Date.now().toString(36)}`,
      type: isAudio ? 'audio' : 'video',
      name: file.name.replace(/\.[^.]+$/, ''),
      filename: file.name,
      mediaUrl: objectUrl,
      sourceUrl: 'local-upload',
      range: '로컬 업로드',
      sizeBytes: file.size,
      createdAt: new Date().toISOString(),
    };
    if (runtimeMode === 'vercel-cloud') {
      const updated = updateCloudProject(projectId, (p) => ({
        ...p,
        mediaItems: [item, ...(p.mediaItems || [])],
        stageStatus: { ...p.stageStatus, media: 'in_progress' },
      }));
      return { ok: true, project: updated, item };
    }
    // In local-mac mode, also allow client preview or notify user
    return { ok: true, item };
  },

  downloadClip: async (projectId, payload) => {
    if (runtimeMode === 'vercel-cloud') {
      throw new Error(
        '유튜브 구간 추출(yt-dlp)은 [🌐 AI·집 맥 연결]에서 집 맥 워커를 연결하면 사용 가능합니다. 클라우드 단독 모드에서는 아래 "로컬 영상 파일 업로드"로 B-roll 영상을 바로 올릴 수 있어요!'
      );
    }
    return backendRequest(`/api/projects/${projectId}/media/yt-dlp`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteMedia: async (projectId, mediaId) => {
    if (runtimeMode === 'vercel-cloud') {
      return updateCloudProject(projectId, (p) => ({
        ...p,
        mediaItems: (p.mediaItems || []).filter((m) => m.id !== mediaId),
      }));
    }
    return backendRequest(`/api/projects/${projectId}/media/${mediaId}`, { method: 'DELETE' });
  },

  // Stage 5: Edit & Render + Autopilot
  renderMp4: async (projectId, payload = {}) => {
    if (runtimeMode === 'vercel-cloud') {
      const project = loadCloudProjects().find((p) => p.id === projectId);
      const bgMedia = (project?.mediaItems || []).find((m) => m.filename === payload.bgMediaFilename);
      emitClientLog('renderer', `브라우저 영상 렌더링 시작 (${payload.aspect || '16:9'})...`, 'cmd');
      const exp = await renderVideoInBrowser({
        project,
        aspect: payload.aspect || '16:9',
        bgVideoUrl: bgMedia?.mediaUrl || null,
      });
      const updated = updateCloudProject(projectId, (p) => ({
        ...p,
        exports: [exp, ...(p.exports || [])],
        stageStatus: { ...p.stageStatus, edit: 'done' },
      }));
      emitClientLog('renderer', `영상 렌더링 완료: ${exp.filename} (${exp.durationSec}초)`, 'success');
      return { ok: true, project: updated, exportItem: exp };
    }
    return backendRequest(`/api/projects/${projectId}/render-mp4`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  runAutopilot: async (projectId, payload) => {
    if (runtimeMode !== 'vercel-cloud') {
      return backendRequest(`/api/projects/${projectId}/autopilot`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    }

    // Full Vercel Standalone Autopilot!
    const stepsReport = [];
    let project = loadCloudProjects().find((p) => p.id === projectId);
    const cfg = loadCloudSettings();
    const activeTopic = payload.topic?.trim() || project.topic || project.title;

    if (payload.topic?.trim()) {
      project = updateCloudProject(projectId, (p) => ({
        ...p,
        title: activeTopic.slice(0, 60),
        topic: activeTopic,
      }));
    }

    // 1. Cloud Research
    if (payload.runResearch) {
      try {
        const r = await api.runAgentReach({
          channel: payload.researchChannel || 'youtube',
          action: 'search',
          query: activeTopic,
          limit: 4,
        });
        if (r?.ok && r.items?.length) {
          for (const it of r.items.slice(0, 4)) {
            project = await api.addResearchItem(projectId, {
              source: `cloud:${payload.researchChannel || 'youtube'}`,
              title: it.title || '수집 자료',
              url: it.url || '',
              author: it.author || '',
              snippet: it.text || it.title || '',
            });
          }
          stepsReport.push({ step: 'research', status: 'done', detail: `${r.items.length}건 클라우드 수집` });
        } else {
          stepsReport.push({ step: 'research', status: 'skipped', detail: '검색 결과 없음' });
        }
      } catch (e) {
        stepsReport.push({ step: 'research', status: 'warning', detail: e.message });
      }
    }

    // 2. Cloud AI Script
    if (payload.runAiScript) {
      try {
        const aiRes = await api.aiWriteScript(projectId, {
          topic: activeTopic,
          sentenceTarget: payload.sentenceTarget || 6,
          style: payload.style || 'info',
        });
        project = aiRes.project;
        stepsReport.push({ step: 'script', status: 'done', detail: `${project.script.segments.length}문장 작성` });
      } catch (e) {
        stepsReport.push({ step: 'script', status: 'warning', detail: `AI 건너뜀 (${e.message})` });
      }
    }

    // 3. Humanize
    if (payload.runHumanize) {
      const h = await api.humanizeScript(project.script.humanized || project.script.raw);
      project = await api.syncScriptSegments(projectId, {
        raw: project.script.raw,
        humanized: h.humanized,
      });
      stepsReport.push({ step: 'humanize', status: 'done', detail: `${project.script.segments.length}문장 윤문` });
    }

    // 4. Pure-JS Edge TTS + Browser DSP Voice
    if (payload.runVoice) {
      let okCount = 0;
      for (const seg of project.script.segments) {
        const vRes = await api.generateVoice(projectId, {
          segmentId: seg.id,
          engine: payload.voiceEngine === 'voicebox' ? 'edge-tts' : payload.voiceEngine || 'edge-tts',
          voice: payload.voiceId || cfg.defaultEdgeVoiceKo,
          customVoiceId: payload.customVoiceId || '',
        });
        project = vRes.project;
        okCount += 1;
      }
      stepsReport.push({ step: 'voice', status: 'done', detail: `${okCount}문장 음성 합성 완료` });
    }

    // 5. Browser Video Render
    let exportItem = null;
    if (payload.runRender) {
      const rRes = await api.renderMp4(projectId, {
        aspect: payload.aspect || '16:9',
        bgMediaFilename: payload.bgMediaFilename || null,
      });
      project = rRes.project;
      exportItem = rRes.exportItem;
      stepsReport.push({ step: 'render', status: 'done', detail: `${exportItem.filename} (${exportItem.durationSec}s)` });
    }

    return { ok: true, project, exportItem, stepsReport };
  },

  exportHyperframe: async (projectId, payload) => {
    if (runtimeMode === 'vercel-cloud') {
      const blob = new Blob([payload.html], { type: 'text/html' });
      const mediaUrl = URL.createObjectURL(blob);
      const item = {
        id: `med_${Date.now().toString(36)}`,
        type: 'motion',
        name: payload.title || 'HyperFrames 모션 카드',
        filename: `motion_${Date.now().toString(36)}.html`,
        mediaUrl,
        sourceUrl: 'hyperframes-studio',
        range: 'HTML Motion',
        sizeBytes: blob.size,
        createdAt: new Date().toISOString(),
      };
      const updated = updateCloudProject(projectId, (p) => ({
        ...p,
        hyperframes: { ...p.hyperframes, title: payload.title, html: payload.html },
        mediaItems: [item, ...(p.mediaItems || [])],
      }));
      return { ok: true, project: updated, item };
    }
    return backendRequest(`/api/projects/${projectId}/edit/hyperframes/export`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getManifest: async (projectId) => {
    if (runtimeMode === 'vercel-cloud') {
      const p = loadCloudProjects().find((x) => x.id === projectId);
      return {
        manifestPath: 'cloud://manifest.json',
        manifest: {
          projectId: p?.id,
          title: p?.title,
          fps: 30,
          segments: (p?.script?.segments || []).map((s) => ({
            id: s.id,
            text: s.text,
            durationSec: s.durationSec || 3,
          })),
        },
      };
    }
    return backendRequest(`/api/projects/${projectId}/manifest`);
  },

  runRemotion: (projectId, payload) =>
    backendRequest(`/api/projects/${projectId}/edit/remotion`, { method: 'POST', body: JSON.stringify(payload) }),

  runQuickEdit: (projectId, payload) =>
    backendRequest(`/api/projects/${projectId}/edit/quick-ffmpeg`, { method: 'POST', body: JSON.stringify(payload) }),

  // Stage 6: QA
  runWhisperQa: async (projectId, payload) => {
    if (runtimeMode === 'vercel-cloud') {
      throw new Error('mlx-whisper 검수는 [🌐 AI·집 맥 연결]에서 집 맥(Apple Silicon) 워커를 연결하면 실행할 수 있습니다.');
    }
    return backendRequest(`/api/projects/${projectId}/qa/whisper`, { method: 'POST', body: JSON.stringify(payload) });
  },

  extractQaFrames: async (projectId, payload) => {
    if (runtimeMode === 'vercel-cloud') {
      throw new Error('키프레임 추출은 집 맥 워커를 연결하면 사용할 수 있습니다.');
    }
    return backendRequest(`/api/projects/${projectId}/qa/extract-frames`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
