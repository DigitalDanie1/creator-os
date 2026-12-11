import React, { useState } from 'react';
import {
  ShieldCheck,
  Eye,
  Loader2,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  ExternalLink,
  Copy,
  Check,
  Play,
} from 'lucide-react';
import { api } from '../api.js';

const QA_CHECKLIST = [
  '첫 3초 훅(Hook) 자막과 오디오가 숨소리 없이 바로 시작하는가?',
  '영어 고유명사·숫자 발음이 mlx-whisper 대조에서 85% 이상 일치하는가?',
  '화면 전환이 4~6초 이상 정체되지 않는가?',
  '자막 안전 영역(유튜브 재생바·우측 UI)이 가려지지 않는가?',
  '조사한 팩트 외에 과장되거나 근거 없는 문장이 섞이지 않았는가?',
];

export default function QaStage({
  project,
  onProjectChange,
  toolsStatus,
  settings,
  onJumpToVoiceSegment,
  onNavigate,
}) {
  const [busySegId, setBusySegId] = useState(null);
  const [batchQa, setBatchQa] = useState(false);
  const [qaError, setQaError] = useState('');

  // watch / keyframes state
  const videoMedia = (project.mediaItems || []).filter((m) => m.type === 'video');
  const [selectedMediaId, setSelectedMediaId] = useState(videoMedia[0]?.id || '');
  const [intervalSec, setIntervalSec] = useState(2);
  const [extracting, setExtracting] = useState(false);
  const [checkedItems, setCheckedItems] = useState({});
  const [copiedWatch, setCopiedWatch] = useState(false);

  const segments = project.script?.segments || [];
  const audioSegments = segments.filter((s) => s.audioFile);
  const whisperReady = toolsStatus?.tools?.['mlx-whisper']?.status === 'ready';

  async function runOneWhisper(seg) {
    setBusySegId(seg.id);
    setQaError('');
    try {
      const res = await api.runWhisperQa(project.id, { segmentId: seg.id, language: 'ko' });
      onProjectChange(res.project);
    } catch (err) {
      setQaError(err.message);
    } finally {
      setBusySegId(null);
    }
  }

  async function runAllWhisper() {
    setBatchQa(true);
    setQaError('');
    for (const seg of audioSegments) {
      setBusySegId(seg.id);
      try {
        const res = await api.runWhisperQa(project.id, { segmentId: seg.id, language: 'ko' });
        onProjectChange(res.project);
      } catch (err) {
        setQaError(`${seg.index}번 문장 검수 중 중단: ${err.message}`);
        break;
      }
    }
    setBusySegId(null);
    setBatchQa(false);
  }

  async function handleExtractFrames() {
    if (!selectedMediaId) return;
    setExtracting(true);
    setQaError('');
    try {
      const res = await api.extractQaFrames(project.id, {
        mediaId: selectedMediaId,
        intervalSec: Number(intervalSec) || 2,
        maxFrames: 12,
      });
      onProjectChange(res.project);
    } catch (err) {
      setQaError(err.message);
    } finally {
      setExtracting(false);
    }
  }

  const selectedVideo = videoMedia.find((v) => v.id === selectedMediaId);
  const watchPrompt = `${settings?.cavemanMode ? '[핵심 지적만 짧게] ' : ''}watch(claude-video) 스킬로 이 완성본 영상을 직접 보고 검수해 줘.\n대상 파일: ${selectedVideo ? `${project.id}/media/${selectedVideo.filename}` : '(완성 영상 경로)'}\n체크 항목: 1) 첫 3초 훅 흡입력 2) 자막 오타·가독성 3) 화면 전환 템포 4) 개선할 타임스탬프 목록`;

  function copyWatchPrompt() {
    navigator.clipboard.writeText(watchPrompt);
    setCopiedWatch(true);
    setTimeout(() => setCopiedWatch(false), 1500);
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">✅ 6단계. 자동 검수 센터 (mlx-whisper · watch)</h2>
        <p className="text-xs text-slate-400 mt-1">
          일일이 다 들어보지 않고 mlx-whisper로 발음 이상 문장만 골라내고, 키프레임 스트립과 watch 스킬로 영상을 최종 검수합니다.
        </p>
      </div>

      {qaError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{qaError}</span>
        </div>
      )}

      {/* Section A: mlx-whisper Audio vs Script Verifier */}
      <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-bold text-emerald-300">
                ➕ mlx-whisper (Mac Apple Silicon)
              </span>
              <span className="text-xs text-slate-400">생성 음성 받아쓰기 ↔ 원본 대본 자동 대조</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!whisperReady && (
              <button
                onClick={() => onNavigate('tools')}
                className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/20 cursor-pointer"
              >
                mlx-whisper 미설치 → 1클릭 설치하기
              </button>
            )}
            <button
              onClick={runAllWhisper}
              disabled={batchQa || audioSegments.length === 0 || !whisperReady}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-40 cursor-pointer"
            >
              {batchQa ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              전체 오디오 자동 검수 ({audioSegments.length}건)
            </button>
          </div>
        </div>

        {audioSegments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-500">
            검수할 생성 오디오가 없습니다. 먼저 3단계 목소리 스튜디오에서 문장 오디오를 생성하세요.
          </div>
        ) : (
          <div className="space-y-2.5">
            {audioSegments.map((seg) => {
              const isBusy = busySegId === seg.id;
              const lowScore = typeof seg.qaScore === 'number' && seg.qaScore < 85;
              return (
                <div
                  key={seg.id}
                  className={`rounded-xl border p-3.5 ${
                    lowScore
                      ? 'border-rose-500/40 bg-rose-500/5'
                      : 'border-slate-800 bg-slate-900/60'
                  }`}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1.5 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-sky-300">
                          #{String(seg.index).padStart(2, '0')}
                        </span>
                        {typeof seg.qaScore === 'number' ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold font-mono ${
                              lowScore
                                ? 'bg-rose-500/20 text-rose-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {lowScore ? (
                              <AlertTriangle className="h-3 w-3" />
                            ) : (
                              <CheckCircle2 className="h-3 w-3" />
                            )}
                            일치율 {seg.qaScore}%
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-500">미검수</span>
                        )}
                      </div>

                      <div className="text-xs text-slate-200">
                        <span className="text-slate-500 mr-1.5">대본:</span>
                        {seg.text}
                      </div>

                      {seg.qaTranscript && (
                        <div className="text-xs text-sky-200">
                          <span className="text-slate-500 mr-1.5">받아쓰기:</span>
                          {seg.qaTranscript}
                        </div>
                      )}

                      {seg.qaDiff && seg.qaDiff.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="text-[11px] text-rose-300">발음 의심 단어:</span>
                          {seg.qaDiff.map((w, i) => (
                            <span
                              key={i}
                              className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[11px] font-mono text-rose-200"
                            >
                              {w}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => runOneWhisper(seg)}
                        disabled={isBusy || !whisperReady}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700 disabled:opacity-40 cursor-pointer"
                      >
                        {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />}
                        검수
                      </button>
                      <button
                        onClick={() => onJumpToVoiceSegment(seg.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 border border-amber-500/35 px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        다시 뽑기
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section B: watch (claude-video) Keyframe Inspector & Checklist */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="xl:col-span-8 rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-xs font-bold text-indigo-300 inline-flex items-center gap-1">
                <Eye className="h-3.5 w-3.5" /> ➕ watch (claude-video) 영상 시각 검수
              </span>
            </div>
            <a
              href="https://github.com/bradautomates/claude-video"
              target="_blank"
              rel="noreferrer"
              className="text-xs text-slate-400 hover:text-sky-300 inline-flex items-center gap-1"
            >
              GitHub <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-[11px] text-slate-400 mb-1">검수할 영상 클립 / 완성본</label>
              <select
                value={selectedMediaId}
                onChange={(e) => setSelectedMediaId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                {videoMedia.length === 0 && <option value="">프로젝트에 저장된 영상이 없습니다</option>}
                {videoMedia.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.filename})
                  </option>
                ))}
              </select>
            </div>
            <div className="w-28">
              <label className="block text-[11px] text-slate-400 mb-1">추출 간격 (초)</label>
              <input
                type="number"
                min={1}
                max={30}
                value={intervalSec}
                onChange={(e) => setIntervalSec(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white"
              />
            </div>
            <button
              onClick={handleExtractFrames}
              disabled={extracting || !selectedMediaId}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-400 disabled:opacity-40 cursor-pointer"
            >
              {extracting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
              키프레임 스트립 추출
            </button>
          </div>

          {(project.qaFrames || []).length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 pt-2">
              {project.qaFrames.map((f) => (
                <div key={f.filename} className="overflow-hidden rounded-lg border border-slate-800 bg-black">
                  <img
                    src={`/projects/${project.id}/frames/${f.filename}?t=${project.updatedAt}`}
                    alt={`Frame ${f.timestampSec}s`}
                    className="w-full aspect-video object-cover"
                  />
                  <div className="px-2 py-1 text-[10px] font-mono text-slate-400 bg-slate-950">
                    @{f.timestampSec}s
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-800 py-8 text-center text-xs text-slate-500">
              영상을 선택하고 &ldquo;키프레임 스트립 추출&rdquo;을 누르면 화면 전개와 자막 상태를 한눈에 볼 수 있습니다.
            </div>
          )}
        </div>

        {/* Final Checklist & watch Prompt */}
        <div className="xl:col-span-4 rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4">
          <h3 className="text-sm font-bold text-white">업로드 전 최종 체크리스트</h3>
          <div className="space-y-2.5">
            {QA_CHECKLIST.map((item, idx) => (
              <label key={idx} className="flex items-start gap-2.5 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(checkedItems[idx])}
                  onChange={() => setCheckedItems((p) => ({ ...p, [idx]: !p[idx] }))}
                  className="mt-0.5 accent-emerald-500"
                />
                <span className={checkedItems[idx] ? 'line-through text-slate-500' : ''}>{item}</span>
              </label>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-800 space-y-2">
            <div className="text-[11px] font-semibold text-slate-400">AI 영상 검수 (watch 스킬) 프롬프트</div>
            <button
              onClick={copyWatchPrompt}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-sky-300 hover:bg-slate-700 cursor-pointer"
            >
              {copiedWatch ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedWatch ? 'watch 검수 지시문 복사됨' : 'watch 검수 프롬프트 복사'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
