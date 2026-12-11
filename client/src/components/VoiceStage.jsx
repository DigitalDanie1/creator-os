import React, { useEffect, useState } from 'react';
import {
  Mic,
  Volume2,
  RefreshCw,
  Play,
  Loader2,
  ExternalLink,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import { api } from '../api.js';
import { EDGE_VOICES } from '../data/toolCatalog.js';
import VoiceCreatorPanel from './VoiceCreatorPanel.jsx';

export default function VoiceStage({
  project,
  onProjectChange,
  settings,
  onUpdateSettings,
  toolsStatus,
  onNavigate,
  highlightSegmentId,
}) {
  const [vbProfiles, setVbProfiles] = useState([]);
  const [vbConnected, setVbConnected] = useState(false);
  const [customVoices, setCustomVoices] = useState([]);
  const [voiceboxUrl, setVoiceboxUrl] = useState(settings?.voiceboxUrl || 'http://127.0.0.1:17493');
  const [defaultSeed, setDefaultSeed] = useState(settings?.defaultSeed ?? 42);
  const [defaultInstruction, setDefaultInstruction] = useState(
    settings?.voiceStyleInstruction || '숨소리 없이 첫 음절부터 바로'
  );
  const [busySegId, setBusySegId] = useState(null);
  const [batchRunning, setBatchRunning] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [draftEdits, setDraftEdits] = useState({});

  const segments = project.script?.segments || [];
  const edgeReady = toolsStatus?.tools?.['edge-tts']?.status === 'ready';

  async function refreshVoicebox() {
    try {
      const res = await api.getVoiceboxProfiles();
      setVbConnected(Boolean(res.ok));
      setVbProfiles(res.profiles || []);
    } catch {
      setVbConnected(false);
    }
  }

  useEffect(() => {
    refreshVoicebox();
    api.listCustomVoices().then(setCustomVoices).catch(() => {});
  }, [settings?.voiceboxUrl]);

  function handleApplyCustomVoiceToAll(cv) {
    const nextDrafts = {};
    for (const seg of segments) {
      nextDrafts[seg.id] = {
        ...(draftEdits[seg.id] || {}),
        engine: 'custom',
        customVoiceId: cv.id,
      };
    }
    setDraftEdits(nextDrafts);
  }

  async function saveVoiceDefaults(e) {
    e.preventDefault();
    await onUpdateSettings({
      voiceboxUrl,
      defaultSeed: Number(defaultSeed) || 42,
      voiceStyleInstruction: defaultInstruction,
    });
    setTimeout(refreshVoicebox, 200);
  }

  function getSegField(seg, key) {
    return draftEdits[seg.id]?.[key] ?? seg[key];
  }

  function patchSegDraft(segId, patch) {
    setDraftEdits((prev) => ({
      ...prev,
      [segId]: { ...(prev[segId] || {}), ...patch },
    }));
  }

  async function handleGenerateOne(seg) {
    setBusySegId(seg.id);
    setErrorMsg('');
    try {
      const res = await api.generateVoice(project.id, {
        segmentId: seg.id,
        engine: getSegField(seg, 'engine') || 'edge-tts',
        voice: getSegField(seg, 'voice') || settings?.defaultEdgeVoiceKo,
        customVoiceId: getSegField(seg, 'customVoiceId') || customVoices[0]?.id || '',
        profileId: getSegField(seg, 'profileId') || vbProfiles[0]?.id || '',
        seed: Number(getSegField(seg, 'seed') ?? defaultSeed),
        instruction: getSegField(seg, 'instruction') ?? defaultInstruction,
        textOverride: getSegField(seg, 'text') ?? seg.text,
      });
      onProjectChange(res.project);
    } catch (err) {
      setErrorMsg(`${seg.index}번 문장 생성 실패: ${err.message}`);
    } finally {
      setBusySegId(null);
    }
  }

  async function handleBatchGenerate(regenerateAll = false) {
    setBatchRunning(true);
    setErrorMsg('');
    for (const seg of segments) {
      if (!regenerateAll && seg.audioFile) continue;
      setBusySegId(seg.id);
      try {
        const res = await api.generateVoice(project.id, {
          segmentId: seg.id,
          engine: getSegField(seg, 'engine') || 'edge-tts',
          voice: getSegField(seg, 'voice') || settings?.defaultEdgeVoiceKo,
          customVoiceId: getSegField(seg, 'customVoiceId') || customVoices[0]?.id || '',
          profileId: getSegField(seg, 'profileId') || vbProfiles[0]?.id || '',
          seed: Number(getSegField(seg, 'seed') ?? defaultSeed),
          instruction: getSegField(seg, 'instruction') ?? defaultInstruction,
          textOverride: getSegField(seg, 'text') ?? seg.text,
        });
        onProjectChange(res.project);
      } catch (err) {
        setErrorMsg(`${seg.index}번 문장에서 중단됨: ${err.message}`);
        break;
      }
    }
    setBusySegId(null);
    setBatchRunning(false);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">🎙️ 3단계. 목소리 스튜디오 (Voicebox · Qwen3-TTS · edge-tts)</h2>
          <p className="text-xs text-slate-400 mt-1">
            시드 고정과 톤 지시문으로 일정한 보이스 클로닝을 뽑고, 영어 원문·댓글은 edge-tts로 구분합니다.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleBatchGenerate(true)}
            disabled={batchRunning || segments.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-sky-500 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            전체 다시 뽑기
          </button>
          <button
            onClick={() => handleBatchGenerate(false)}
            disabled={batchRunning || segments.length === 0}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
          >
            {batchRunning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            미생성 문장 일괄 뽑기
          </button>
        </div>
      </div>

      {/* Custom Voice Creator Lab */}
      <VoiceCreatorPanel
        customVoices={customVoices}
        onVoicesUpdated={setCustomVoices}
        onApplyVoiceToAll={handleApplyCustomVoiceToAll}
        vbConnected={vbConnected}
      />

      {/* Engine Status & Preset Bar */}
      <form
        onSubmit={saveVoiceDefaults}
        className="rounded-2xl border border-slate-800 bg-[#0d121c] p-4 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                vbConnected
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-slate-800 text-slate-400 border border-slate-700'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${vbConnected ? 'bg-emerald-400' : 'bg-slate-500'}`} />
              Voicebox (Qwen3-TTS): {vbConnected ? `연결됨 (${vbProfiles.length} 프로필)` : '미연결'}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${
                edgeReady
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${edgeReady ? 'bg-emerald-400' : 'bg-amber-400'}`} />
              edge-tts: {edgeReady ? '준비됨' : '미설치'}
            </span>

            {!edgeReady && (
              <button
                type="button"
                onClick={() => onNavigate('tools')}
                className="text-xs text-sky-400 hover:underline cursor-pointer"
              >
                → 도구 허브에서 edge-tts 1클릭 설치
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <a href="https://github.com/jamiepine/voicebox" target="_blank" rel="noreferrer" className="hover:text-sky-300 inline-flex items-center gap-1">
              Voicebox <ExternalLink className="h-3 w-3" />
            </a>
            <a href="https://github.com/QwenLM/Qwen3-TTS" target="_blank" rel="noreferrer" className="hover:text-sky-300 inline-flex items-center gap-1">
              Qwen3-TTS <ExternalLink className="h-3 w-3" />
            </a>
            <a href="https://github.com/rany2/edge-tts" target="_blank" rel="noreferrer" className="hover:text-sky-300 inline-flex items-center gap-1">
              edge-tts <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <div className="grid gap-3 md:grid-cols-12">
          <div className="md:col-span-4">
            <label className="block text-[11px] text-slate-400 mb-1">Voicebox 로컬 API 주소</label>
            <input
              value={voiceboxUrl}
              onChange={(e) => setVoiceboxUrl(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">고정 시드 (Seed)</label>
            <input
              type="number"
              value={defaultSeed}
              onChange={(e) => setDefaultSeed(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white"
            />
          </div>
          <div className="md:col-span-4">
            <label className="block text-[11px] text-slate-400 mb-1">
              톤 고정 지시문 (Pro Tip)
            </label>
            <input
              value={defaultInstruction}
              onChange={(e) => setDefaultInstruction(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="md:col-span-2 flex items-end gap-2">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700 cursor-pointer"
            >
              <Sliders className="h-3.5 w-3.5" /> 적용·재연결
            </button>
          </div>
        </div>
      </form>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Sentence-by-Sentence Voice Cards */}
      <div className="space-y-3">
        {segments.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 py-14 text-center text-sm text-slate-500">
            분할된 대본 문장이 없습니다. 2단계 대본·윤문에서 &ldquo;저장 &amp; TTS 문장 분할&rdquo;을 눌러주세요.
          </div>
        ) : (
          segments.map((seg) => {
            const engine = getSegField(seg, 'engine') || 'edge-tts';
            const isBusy = busySegId === seg.id;
            const isHighlighted = highlightSegmentId === seg.id;

            return (
              <div
                key={seg.id}
                className={`rounded-2xl border p-4 transition ${
                  isHighlighted
                    ? 'border-amber-400 bg-amber-500/10'
                    : 'border-slate-800 bg-[#0d121c] hover:border-slate-700'
                }`}
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
                  {/* Index & Text */}
                  <div className="flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-xs font-bold text-sky-300">
                        #{String(seg.index).padStart(2, '0')}
                      </span>
                      {seg.audioFile ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          생성됨 {seg.durationSec ? `(${seg.durationSec}s)` : ''}
                        </span>
                      ) : (
                        <span className="text-[11px] text-slate-500">미생성</span>
                      )}
                      {typeof seg.qaScore === 'number' && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-mono font-bold ${
                            seg.qaScore >= 85
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          Whisper 일치율 {seg.qaScore}%
                        </span>
                      )}
                    </div>

                    <textarea
                      rows={2}
                      value={getSegField(seg, 'text')}
                      onChange={(e) => patchSegDraft(seg.id, { text: e.target.value })}
                      className="w-full rounded-xl border border-slate-800 bg-slate-950/90 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                    />

                    {/* Audio Player if exists */}
                    {(seg.audioUrl || seg.audioFile) && (
                      <div className="flex items-center gap-3 pt-1">
                        <Volume2 className="h-4 w-4 text-sky-400 shrink-0" />
                        <audio
                          key={seg.audioUrl || seg.audioFile}
                          controls
                          src={seg.audioUrl || api.resolveAssetUrl(`/projects/${project.id}/audio/${seg.audioFile}`)}
                          className="h-8 w-full max-w-md"
                        />
                      </div>
                    )}
                  </div>

                  {/* Per-sentence Engine Controls */}
                  <div className="flex flex-col gap-2 lg:w-80 shrink-0 rounded-xl border border-slate-800/80 bg-slate-900/60 p-3">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-slate-400 mb-1">엔진 선택</label>
                        <select
                          value={engine}
                          onChange={(e) => patchSegDraft(seg.id, { engine: e.target.value })}
                          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                        >
                          <option value="custom">⭐ 나만의 목소리</option>
                          <option value="voicebox">Voicebox (Qwen3)</option>
                          <option value="edge-tts">edge-tts (기본)</option>
                        </select>
                      </div>

                      {engine === 'custom' ? (
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">저장된 내 목소리</label>
                          <select
                            value={getSegField(seg, 'customVoiceId') || customVoices[0]?.id || ''}
                            onChange={(e) => patchSegDraft(seg.id, { customVoiceId: e.target.value })}
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                          >
                            {customVoices.length === 0 && <option value="">위에서 먼저 생성하세요</option>}
                            {customVoices.map((cv) => (
                              <option key={cv.id} value={cv.id}>
                                {cv.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : engine === 'edge-tts' ? (
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">화자 (한/영 구분)</label>
                          <select
                            value={getSegField(seg, 'voice') || settings?.defaultEdgeVoiceKo}
                            onChange={(e) => patchSegDraft(seg.id, { voice: e.target.value })}
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                          >
                            {EDGE_VOICES.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div>
                          <label className="block text-[10px] text-slate-400 mb-1">시드 / 프로필</label>
                          <div className="flex gap-1">
                            <input
                              type="number"
                              value={getSegField(seg, 'seed') ?? defaultSeed}
                              onChange={(e) => patchSegDraft(seg.id, { seed: Number(e.target.value) })}
                              className="w-16 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs font-mono text-white"
                              title="시드 고정"
                            />
                            <select
                              value={getSegField(seg, 'profileId') || ''}
                              onChange={(e) => patchSegDraft(seg.id, { profileId: e.target.value })}
                              className="flex-1 min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-1.5 py-1.5 text-xs text-white"
                            >
                              <option value="">기본 프로필</option>
                              {vbProfiles.map((p) => (
                                <option key={p.id || p.name} value={p.id || p.name}>
                                  {p.name || p.id}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                    </div>

                    {engine === 'voicebox' && (
                      <div className="flex items-center gap-1.5">
                        <Sparkles className="h-3 w-3 text-sky-400 shrink-0" />
                        <input
                          value={getSegField(seg, 'instruction') ?? defaultInstruction}
                          onChange={(e) => patchSegDraft(seg.id, { instruction: e.target.value })}
                          placeholder="톤 지시문"
                          className="w-full rounded border border-slate-700/80 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
                        />
                      </div>
                    )}

                    <button
                      onClick={() => handleGenerateOne(seg)}
                      disabled={isBusy || batchRunning}
                      className="mt-1 w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-sky-500/20 border border-sky-500/40 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/30 disabled:opacity-50 cursor-pointer"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : seg.audioFile ? (
                        <RefreshCw className="h-3.5 w-3.5" />
                      ) : (
                        <Mic className="h-3.5 w-3.5" />
                      )}
                      {isBusy ? '생성 중...' : seg.audioFile ? '이 문장 다시 뽑기' : '음성 생성'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
