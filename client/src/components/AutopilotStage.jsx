import React, { useEffect, useState } from 'react';
import {
  Rocket,
  Sparkles,
  Download,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Sliders,
  Film,
  Bot,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { api } from '../api.js';
import { EDGE_VOICES } from '../data/toolCatalog.js';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export default function AutopilotStage({
  project,
  onProjectChange,
  settings,
  toolsStatus,
  onNavigate,
  onOpenConsole,
}) {
  const [topic, setTopic] = useState(project.topic || '');
  const [aspect, setAspect] = useState('16:9');
  const [style, setStyle] = useState('info');
  const [sentenceTarget, setSentenceTarget] = useState(6);
  const [researchChannel, setResearchChannel] = useState('youtube');
  const [voiceEngine, setVoiceEngine] = useState(
    toolsStatus?.tools?.voicebox?.status === 'ready' ? 'voicebox' : 'edge-tts'
  );
  const [voiceId, setVoiceId] = useState(settings?.defaultEdgeVoiceKo || 'ko-KR-SunHiNeural');
  const [customVoices, setCustomVoices] = useState([]);
  const [customVoiceId, setCustomVoiceId] = useState('');
  const [bgMediaFilename, setBgMediaFilename] = useState('');

  useEffect(() => {
    api.listCustomVoices().then((list) => {
      setCustomVoices(list);
      if (list.length > 0) {
        setCustomVoiceId((prev) => prev || list[0].id);
        setVoiceEngine('custom');
      }
    }).catch(() => {});
  }, []);

  const [runResearch, setRunResearch] = useState(true);
  const [runAiScript, setRunAiScript] = useState(true);
  const [runHumanize, setRunHumanize] = useState(true);
  const [runVoice, setRunVoice] = useState(true);
  const [runRender, setRunRender] = useState(true);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState([]);

  const provider = settings?.aiProvider || 'gemini';
  const hasAiReady =
    provider === 'ollama' || Boolean(settings?.aiApiKeys?.[provider]);
  const edgeReady = toolsStatus?.tools?.['edge-tts']?.status === 'ready';
  const videoMedia = (project.mediaItems || []).filter((m) => m.type === 'video');
  const exportsList = project.exports || [];
  const latestExport = exportsList[0] || null;

  async function handleRunAutopilot(e) {
    e.preventDefault();
    setRunning(true);
    setError('');
    setReport([]);
    onOpenConsole();
    try {
      const res = await api.runAutopilot(project.id, {
        topic: topic.trim() || project.title,
        aspect,
        style,
        sentenceTarget: Number(sentenceTarget) || 6,
        researchChannel,
        runResearch,
        runAiScript,
        runHumanize,
        runVoice,
        voiceEngine,
        voiceId,
        customVoiceId,
        runRender,
        bgMediaFilename: bgMediaFilename || null,
      });
      if (res.project) onProjectChange(res.project);
      setReport(res.stepsReport || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Hero Prompt Box */}
      <form
        onSubmit={handleRunAutopilot}
        className="relative overflow-hidden rounded-3xl border border-sky-500/30 bg-gradient-to-br from-[#0f172a] via-[#0c1324] to-[#080d18] p-6 shadow-2xl shadow-sky-950/30 space-y-5"
      >
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-sky-500/15 blur-3xl" />

        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/15 px-3 py-1 text-[11px] font-bold text-sky-300">
              <Rocket className="h-3.5 w-3.5" />
              ONE-CLICK AUTOPILOT STUDIO
            </div>
            <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white">
              주제만 넣으면 영상 완성본(MP4)까지 한 번에
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Agent-Reach 조사 → 무료 AI 대본 → 휴먼라이즈 윤문 → 음성 합성 → 자막·MP4 자동 렌더링
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('connect')}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold cursor-pointer self-start shrink-0 ${
              hasAiReady
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
            }`}
          >
            <Bot className="h-4 w-4" />
            {hasAiReady
              ? `AI 연결됨: ${provider.toUpperCase()}`
              : '무료 AI API 연결하기 (Gemini 30초 세팅)'}
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Main Topic Input */}
        <div className="relative space-y-2">
          <label className="block text-xs font-semibold text-slate-300">
            만들고 싶은 영상 주제 또는 키워드
          </label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="예: 요즘 해외에서 난리 난 무료 AI 영상 제작 오픈소스 툴 5가지"
              className="flex-1 rounded-2xl border border-slate-700 bg-slate-950/90 px-4 py-3.5 text-sm text-white placeholder-slate-500 focus:border-sky-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={running}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-400 to-indigo-500 px-6 py-3.5 text-sm font-extrabold text-slate-950 shadow-lg shadow-sky-500/25 hover:from-sky-300 hover:to-indigo-400 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {running ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  자동 제작 실행 중...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  영상 자동 생성
                </>
              )}
            </button>
          </div>
        </div>

        {/* Production Options Row */}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">화면 비율 (포맷)</label>
            <select
              value={aspect}
              onChange={(e) => setAspect(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value="16:9">16:9 유튜브 (1920×1080)</option>
              <option value="9:16">9:16 쇼츠·릴스 (1080×1920)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">대본 스타일</label>
            <select
              value={style}
              onChange={(e) => setStyle(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value="info">핵심 정보 요약 유튜버</option>
              <option value="trend">커뮤니티·트렌드 반응 리뷰</option>
              <option value="story">몰입감 있는 스토리·썰</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">목표 길이 (문장 수)</label>
            <select
              value={sentenceTarget}
              onChange={(e) => setSentenceTarget(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value={5}>초간단 테스트 (~20초 · 5문장)</option>
              <option value={8}>쇼츠/요약 (~35초 · 8문장)</option>
              <option value={14}>미니 롱폼 (~1분 · 14문장)</option>
              <option value={24}>본편 (~2분 · 24문장)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">목소리 엔진</label>
            <select
              value={voiceEngine}
              onChange={(e) => setVoiceEngine(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              {customVoices.length > 0 && (
                <option value="custom">⭐ 나만의 목소리 ({customVoices.length})</option>
              )}
              <option value="edge-tts">edge-tts (무료 자동)</option>
              <option value="voicebox">Voicebox (Qwen3 내 목소리)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-slate-400 mb-1">배경 영상 (B-roll)</label>
            <select
              value={bgMediaFilename}
              onChange={(e) => setBgMediaFilename(e.target.value)}
              className="w-full rounded-xl border border-slate-700/80 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value="">스튜디오 다크 모션 배경</option>
              {videoMedia.map((m) => (
                <option key={m.id} value={m.filename}>
                  클립 배경: {m.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Pipeline Step Toggles */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-800/80 pt-3 text-xs text-slate-300">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400">
            <Sliders className="h-3.5 w-3.5" /> 실행 단계:
          </span>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={runResearch} onChange={(e) => setRunResearch(e.target.checked)} className="accent-sky-500" />
            1. Agent-Reach 조사
            {runResearch && (
              <select
                value={researchChannel}
                onChange={(e) => setResearchChannel(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-sky-300"
              >
                <option value="youtube">YouTube</option>
                <option value="reddit">Reddit</option>
                <option value="github">GitHub</option>
                <option value="web">Web</option>
              </select>
            )}
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={runAiScript} onChange={(e) => setRunAiScript(e.target.checked)} className="accent-sky-500" />
            2. AI 대본 작성
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={runHumanize} onChange={(e) => setRunHumanize(e.target.checked)} className="accent-sky-500" />
            3. 한국어 윤문
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={runVoice} onChange={(e) => setRunVoice(e.target.checked)} className="accent-sky-500" />
            4. 음성 합성
            {runVoice && voiceEngine === 'custom' && customVoices.length > 0 && (
              <select
                value={customVoiceId}
                onChange={(e) => setCustomVoiceId(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                className="ml-1 rounded bg-sky-500/20 px-1.5 py-0.5 text-[11px] text-sky-200 max-w-[160px]"
              >
                {customVoices.map((v) => (
                  <option key={v.id} value={v.id}>⭐ {v.name}</option>
                ))}
              </select>
            )}
            {runVoice && voiceEngine === 'edge-tts' && (
              <select
                value={voiceId}
                onChange={(e) => setVoiceId(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-sky-300 max-w-[140px]"
              >
                {EDGE_VOICES.map((v) => (
                  <option key={v.id} value={v.id}>{v.label}</option>
                ))}
              </select>
            )}
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={runRender} onChange={(e) => setRunRender(e.target.checked)} className="accent-sky-500" />
            5. MP4 영상 렌더링
          </label>
        </div>

        {!edgeReady && voiceEngine === 'edge-tts' && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200 flex items-center justify-between gap-2">
            <span>
              음성 자동 생성을 위해 <strong>edge-tts</strong>가 필요합니다. (도구 허브에서 3초 만에 1클릭 설치)
            </span>
            <button
              type="button"
              onClick={() => onNavigate('tools')}
              className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-300 cursor-pointer shrink-0"
            >
              edge-tts 설치하러 가기
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {report.length > 0 && (
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5 pt-1">
            {report.map((r) => (
              <div
                key={r.step}
                className={`rounded-xl border px-3 py-2 text-xs ${
                  r.status === 'done'
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                    : r.status === 'warning'
                      ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                      : 'border-slate-700 bg-slate-900/70 text-slate-300'
                }`}
              >
                <div className="font-bold uppercase text-[10px] flex items-center gap-1">
                  {r.status === 'done' ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                  {r.step}
                </div>
                <div className="mt-0.5 text-[11px] line-clamp-2">{r.detail}</div>
              </div>
            ))}
          </div>
        )}
      </form>

      {/* Rendered Video Output Showcase */}
      <div className="grid gap-6 xl:grid-cols-12">
        <div className="xl:col-span-7 rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Film className="h-4 w-4 text-sky-400" />
              <h2 className="text-sm font-bold text-white">최신 완성 영상 결과물 (MP4)</h2>
            </div>
            {latestExport && (
              <div className="flex items-center gap-2">
                <a
                  href={latestExport.srtUrl || api.resolveAssetUrl(`/projects/${project.id}/exports/${latestExport.srtFilename}`)}
                  download={latestExport.srtFilename}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 hover:border-sky-500"
                >
                  <FileText className="h-3.5 w-3.5" /> SRT 자막
                </a>
                <a
                  href={latestExport.videoUrl || api.resolveAssetUrl(`/projects/${project.id}/exports/${latestExport.filename}`)}
                  download={latestExport.filename}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  <Download className="h-3.5 w-3.5" /> 영상 다운로드
                </a>
              </div>
            )}
          </div>

          {latestExport ? (
            <div className="space-y-3">
              <div className="overflow-hidden rounded-2xl border border-slate-700 bg-black flex items-center justify-center max-h-[440px]">
                <video
                  key={latestExport.filename}
                  controls
                  src={latestExport.videoUrl || api.resolveAssetUrl(`/projects/${project.id}/exports/${latestExport.filename}`)}
                  className="max-h-[440px] w-full object-contain"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 font-mono">
                <span>
                  {latestExport.filename} · {latestExport.aspect} ({latestExport.width}×{latestExport.height})
                </span>
                <span>
                  {latestExport.durationSec}초 · {formatBytes(latestExport.sizeBytes)}
                </span>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-800 py-16 text-center space-y-2">
              <Film className="h-8 w-8 text-slate-600 mx-auto" />
              <div className="text-sm font-semibold text-slate-300">아직 렌더링된 MP4 영상이 없습니다</div>
              <p className="text-xs text-slate-500">
                위 입력창에 주제를 넣고 &ldquo;영상 자동 생성&rdquo;을 누르면 여기서 바로 재생·다운로드할 수 있습니다.
              </p>
            </div>
          )}
        </div>

        {/* Right: Quick Script & Export History */}
        <div className="xl:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">현재 적용된 대본 ({project.script?.segments?.length || 0}문장)</h3>
              <button
                onClick={() => onNavigate('script')}
                className="text-xs text-sky-400 hover:underline cursor-pointer"
              >
                직접 수정하기 →
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
              {(project.script?.segments || []).map((seg) => (
                <div
                  key={seg.id}
                  className="rounded-lg border border-slate-800/80 bg-slate-900/60 px-3 py-2 text-xs text-slate-200 flex gap-2"
                >
                  <span className="font-mono text-sky-400 shrink-0">
                    {String(seg.index).padStart(2, '0')}
                  </span>
                  <span className="leading-relaxed">{seg.text}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-3">
            <h3 className="text-sm font-bold text-white">렌더링 히스토리 ({exportsList.length}건)</h3>
            {exportsList.length === 0 ? (
              <div className="text-xs text-slate-500">생성된 영상 파일이 여기에 쌓입니다.</div>
            ) : (
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {exportsList.map((exp) => (
                  <div
                    key={exp.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-slate-200 truncate">{exp.filename}</div>
                      <div className="text-[11px] text-slate-500">
                        {exp.aspect} · {exp.durationSec}s · {formatBytes(exp.sizeBytes)}
                      </div>
                    </div>
                    <a
                      href={exp.videoUrl || api.resolveAssetUrl(`/projects/${project.id}/exports/${exp.filename}`)}
                      download={exp.filename}
                      className="rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] text-sky-300 hover:bg-slate-700 shrink-0"
                    >
                      다운로드
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
