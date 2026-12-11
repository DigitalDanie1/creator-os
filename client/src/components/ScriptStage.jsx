import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Copy,
  Check,
  ShieldCheck,
  ArrowRight,
  Wand2,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Bot,
  Loader2,
} from 'lucide-react';
import { api } from '../api.js';

export default function ScriptStage({ project, onProjectChange, settings, onNavigate }) {
  const [rawScript, setRawScript] = useState(project.script?.raw || '');
  const [humanizedScript, setHumanizedScript] = useState(project.script?.humanized || '');
  const [strictOnly, setStrictOnly] = useState(project.script?.strictResearchOnly ?? true);
  const [analysis, setAnalysis] = useState(null);
  const [promptPreview, setPromptPreview] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncedNotice, setSyncedNotice] = useState(false);
  const [aiBusy, setAiBusy] = useState('');
  const [aiError, setAiError] = useState('');

  useEffect(() => {
    setRawScript(project.script?.raw || '');
    setHumanizedScript(project.script?.humanized || '');
    setStrictOnly(project.script?.strictResearchOnly ?? true);
  }, [project.id]);

  useEffect(() => {
    const timer = setTimeout(() => {
      api.analyzeScript(humanizedScript || rawScript).then(setAnalysis).catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [humanizedScript, rawScript]);

  async function handleAutoHumanize() {
    const res = await api.humanizeScript(rawScript);
    setHumanizedScript(res.humanized);
    setAnalysis(res.after);
  }

  async function handleAiWrite() {
    setAiBusy('write');
    setAiError('');
    try {
      await api.updateProject(project.id, {
        script: { raw: rawScript, humanized: humanizedScript, strictResearchOnly: strictOnly },
      });
      const res = await api.aiWriteScript(project.id, { sentenceTarget: 8, style: 'info' });
      setRawScript(res.raw);
      setHumanizedScript(res.humanized);
      onProjectChange(res.project);
    } catch (err) {
      setAiError(err.message);
    } finally {
      setAiBusy('');
    }
  }

  async function handleAiHumanize() {
    setAiBusy('humanize');
    setAiError('');
    try {
      const res = await api.aiHumanizeScript(project.id, { text: rawScript || humanizedScript });
      setHumanizedScript(res.humanized);
      setAnalysis(res.analysis);
      onProjectChange(res.project);
    } catch (err) {
      setAiError(err.message);
    } finally {
      setAiBusy('');
    }
  }

  async function handleBuildPrompt(mode) {
    // Save latest strictOnly flag first
    await api.updateProject(project.id, {
      script: { raw: rawScript, humanized: humanizedScript, strictResearchOnly: strictOnly },
    });
    const res = await api.buildScriptPrompt(project.id, mode);
    setPromptPreview(res.prompt);
  }

  async function handleSyncToVoice(goVoice = false) {
    setSyncing(true);
    try {
      const updated = await api.syncScriptSegments(project.id, {
        raw: rawScript,
        humanized: humanizedScript,
        strictResearchOnly: strictOnly,
      });
      onProjectChange(updated);
      setSyncedNotice(true);
      setTimeout(() => setSyncedNotice(false), 2000);
      if (goVoice) onNavigate('voice');
    } finally {
      setSyncing(false);
    }
  }

  function copyPrompt() {
    navigator.clipboard.writeText(promptPreview);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 1500);
  }

  const score = analysis?.naturalScore ?? 100;
  const scoreColor =
    score >= 85 ? 'text-emerald-400' : score >= 65 ? 'text-amber-400' : 'text-rose-400';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">✍️ 2단계. 대본 작성 & 휴먼라이즈 코리안</h2>
          <p className="text-xs text-slate-400 mt-1">
            조사 자료에 없는 헛소리를 막고, AI 번역투·딱딱한 나열을 걷어내 한국인 구어체로 다듬습니다.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleSyncToVoice(false)}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-100 hover:border-sky-500 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncedNotice ? '문장 동기화 완료 ✓' : '저장 & TTS 문장 분할'}
          </button>
          <button
            onClick={() => handleSyncToVoice(true)}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
          >
            목소리 단계로 이동 <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Fact-Grounded Prompt Builder Strip */}
      <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={strictOnly}
              onChange={(e) => setStrictOnly(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-sky-500"
            />
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              &ldquo;조사한 내용(Agent-Reach 수집)에 있는 것만 써&rdquo; 환각 차단 강제
            </span>
            <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-400">
              연결된 자료 {project.researchItems?.length || 0}건
            </span>
          </label>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleAiWrite}
              disabled={Boolean(aiBusy)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
            >
              {aiBusy === 'write' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bot className="h-3.5 w-3.5" />}
              AI로 대본 바로 작성
            </button>
            <button
              onClick={handleAiHumanize}
              disabled={Boolean(aiBusy)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50 cursor-pointer"
            >
              {aiBusy === 'humanize' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />}
              AI 한국어 윤문 실행
            </button>
            <button
              onClick={() => handleBuildPrompt('draft')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-700 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              프롬프트 복사
            </button>
          </div>
        </div>

        {aiError && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-center justify-between gap-2">
            <span>{aiError}</span>
            <button
              onClick={() => onNavigate('connect')}
              className="rounded bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-amber-300 cursor-pointer shrink-0"
            >
              무료 AI 키 설정 →
            </button>
          </div>
        )}

        {promptPreview && (
          <div className="rounded-xl border border-slate-700/80 bg-slate-950 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono text-slate-400">
                생성된 프롬프트 {settings?.cavemanMode ? '· CAVEMAN 압축 모드 적용됨' : ''}
              </span>
              <button
                onClick={copyPrompt}
                className="inline-flex items-center gap-1 rounded bg-sky-500/20 px-2.5 py-1 text-xs text-sky-300 hover:bg-sky-500/30 cursor-pointer"
              >
                {copiedPrompt ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedPrompt ? '복사됨' : '복사해서 AI에 붙여넣기'}
              </button>
            </div>
            <pre className="max-h-48 overflow-auto text-xs text-slate-300 whitespace-pre-wrap font-mono leading-relaxed">
              {promptPreview}
            </pre>
          </div>
        )}
      </div>

      {/* Dual Pane: Raw Script vs Humanized Korean */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-4 flex flex-col space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white">원본 대본 (초안)</h3>
              <p className="text-[11px] text-slate-400">줄바꿈 1줄 = TTS 오디오 1문장 단위로 자동 분할됩니다.</p>
            </div>
            <button
              onClick={handleAutoHumanize}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
            >
              <Wand2 className="h-3.5 w-3.5" />
              1차 한국어 윤문 적용 →
            </button>
          </div>
          <textarea
            rows={14}
            value={rawScript}
            onChange={(e) => setRawScript(e.target.value)}
            placeholder="AI가 작성한 초안 대본을 붙여넣으세요..."
            className="w-full flex-1 rounded-xl border border-slate-800 bg-slate-950 p-3.5 text-sm leading-relaxed text-slate-200 focus:border-sky-500 focus:outline-none resize-y"
          />
        </div>

        <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-4 flex flex-col space-y-2.5">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white">휴먼라이즈 최종본 (최종 디테일 직접 수정)</h3>
                <a
                  href="https://github.com/epoko77-ai/im-not-ai"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-slate-400 hover:text-sky-300 inline-flex items-center gap-0.5"
                >
                  im-not-ai <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </div>
              <p className="text-[11px] text-slate-400">
                자동 윤문에만 의존하지 말고 어미·호흡·강조 단어를 여기서 직접 다듬으세요.
              </p>
            </div>
            <div className="text-right">
              <div className={`text-lg font-extrabold font-mono ${scoreColor}`}>{score}점</div>
              <div className="text-[10px] text-slate-500">
                {analysis?.lineCount || 0}문장 · 약 {analysis?.estimatedMinutes || 0}분
              </div>
            </div>
          </div>
          <textarea
            rows={14}
            value={humanizedScript}
            onChange={(e) => setHumanizedScript(e.target.value)}
            placeholder="최종 내레이션 대본..."
            className="w-full flex-1 rounded-xl border border-emerald-500/30 bg-slate-950 p-3.5 text-sm leading-relaxed text-white focus:border-emerald-400 focus:outline-none resize-y"
          />
        </div>
      </div>

      {/* Korean AI-ism Diagnostics */}
      <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            AI 번역투 · 호흡 진단 리포트 (휴먼라이즈 코리안 체크)
          </h3>
          {analysis?.findings?.length === 0 && (
            <span className="text-xs font-medium text-emerald-400">
              AI 특유 번역투가 감지되지 않았습니다! 자연스러운 한국어 대본입니다.
            </span>
          )}
        </div>
        {analysis?.findings?.length > 0 && (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {analysis.findings.map((f) => (
              <div
                key={f.id}
                className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 space-y-1"
              >
                <div className="flex items-center justify-between text-xs font-semibold text-amber-300">
                  <span className="inline-flex items-center gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5" />
                    {f.label}
                  </span>
                  <span className="font-mono">{f.count}건</span>
                </div>
                <div className="text-[11px] text-slate-300">
                  감지: <span className="font-mono text-amber-200">{f.examples.join(', ')}</span>
                </div>
                <div className="text-[11px] text-slate-400">{f.tip}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
