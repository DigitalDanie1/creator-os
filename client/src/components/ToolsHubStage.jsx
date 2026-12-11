import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Download,
  ExternalLink,
  RefreshCw,
  Copy,
  Check,
  Loader2,
  Zap,
  Wrench,
} from 'lucide-react';
import { TOOL_CATALOG } from '../data/toolCatalog.js';
import { api } from '../api.js';

export default function ToolsHubStage({
  toolsStatus,
  onRefreshTools,
  settings,
  onUpdateSettings,
  onOpenConsole,
}) {
  const [installingId, setInstallingId] = useState(null);
  const [copiedId, setCopiedId] = useState('');
  const [cooldownSec, setCooldownSec] = useState(settings?.agentReachCooldownSec ?? 12);
  const [whisperModel, setWhisperModel] = useState(
    settings?.mlxWhisperModel || 'mlx-community/whisper-large-v3-turbo'
  );
  const [savedCfg, setSavedCfg] = useState(false);

  async function handleInstall(toolId) {
    setInstallingId(toolId);
    onOpenConsole();
    try {
      await api.installTool(toolId);
      await onRefreshTools();
    } catch {
      // error is streamed to console
    } finally {
      setInstallingId(null);
    }
  }

  function copySetup(id, text) {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 1500);
  }

  async function saveGlobalConfig(e) {
    e.preventDefault();
    await onUpdateSettings({
      agentReachCooldownSec: Math.max(3, Number(cooldownSec) || 12),
      mlxWhisperModel: whisperModel.trim(),
    });
    setSavedCfg(true);
    setTimeout(() => setSavedCfg(false), 1500);
  }

  const statusBadge = (status) => {
    switch (status) {
      case 'ready':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
            <CheckCircle2 className="h-3 w-3" /> 준비됨
          </span>
        );
      case 'partial':
      case 'setup':
      case 'optional':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 border border-sky-500/30 px-2 py-0.5 text-[11px] font-semibold text-sky-300">
            <Wrench className="h-3 w-3" /> 설정/내장
          </span>
        );
      case 'stopped':
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
            <AlertCircle className="h-3 w-3" /> 앱 실행 필요
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 text-[11px] font-semibold text-rose-300">
            <AlertCircle className="h-3 w-3" /> 미설치
          </span>
        );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">🧰 7단계. 14개 도구 허브 · OpenMontage · Caveman</h2>
          <p className="text-xs text-slate-400 mt-1">
            맥에 설치된 모든 크리에이터 도구의 실시간 상태를 점검하고, 빠진 CLI 도구를 원클릭으로 설치합니다.
          </p>
        </div>
        <button
          onClick={onRefreshTools}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-sky-500 cursor-pointer self-start"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          전체 상태 다시 점검
        </button>
      </div>

      {/* Global Caveman & Guardrail Settings */}
      <form
        onSubmit={saveGlobalConfig}
        className="rounded-2xl border border-slate-800 bg-[#0d121c] p-4 grid gap-4 md:grid-cols-12 items-end"
      >
        <div className="md:col-span-4 flex items-center justify-between rounded-xl border border-amber-500/25 bg-amber-500/5 px-3.5 py-2.5">
          <div>
            <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5" /> caveman 토큰 절약 모드
            </div>
            <div className="text-[11px] text-slate-400">모든 AI 프롬프트에 초압축 답변 지시 추가</div>
          </div>
          <button
            type="button"
            onClick={() => onUpdateSettings({ cavemanMode: !settings?.cavemanMode })}
            className={`rounded-full px-3 py-1 text-xs font-bold transition cursor-pointer ${
              settings?.cavemanMode
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {settings?.cavemanMode ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="md:col-span-2">
          <label className="block text-[11px] text-slate-400 mb-1">Agent-Reach 쿨다운(초)</label>
          <input
            type="number"
            min={3}
            max={120}
            value={cooldownSec}
            onChange={(e) => setCooldownSec(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white"
          />
        </div>

        <div className="md:col-span-4">
          <label className="block text-[11px] text-slate-400 mb-1">mlx-whisper 모델</label>
          <input
            value={whisperModel}
            onChange={(e) => setWhisperModel(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white"
          />
        </div>

        <div className="md:col-span-2">
          <button
            type="submit"
            className="w-full rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
          >
            {savedCfg ? '저장됨 ✓' : '전역 설정 저장'}
          </button>
        </div>
      </form>

      {/* 14-Tool Health Matrix */}
      <div className="grid gap-4 md:grid-cols-2">
        {TOOL_CATALOG.map((tool) => {
          const probe = toolsStatus?.tools?.[tool.id] || { status: 'missing', detail: '확인 중...' };
          const canInstall = probe.canAutoInstall && probe.status === 'missing';
          const isInstalling = installingId === tool.id;

          return (
            <div
              key={tool.id}
              className="rounded-2xl border border-slate-800 bg-[#0d121c] p-4 flex flex-col justify-between space-y-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-mono uppercase text-slate-500">{tool.stageLabel}</div>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="text-sm font-bold text-white">
                        {tool.tier === 'core' ? '⭐️ ' : '➕ '}
                        {tool.name}
                      </span>
                    </div>
                  </div>
                  {statusBadge(probe.status)}
                </div>

                <p className="text-xs text-slate-300 leading-relaxed">{tool.summary}</p>

                <div className="rounded-lg bg-slate-900/70 border border-slate-800/80 px-3 py-2 text-[11px] text-slate-400">
                  <span className="text-amber-300 font-semibold">💡 TIP: </span>
                  {tool.tip}
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800/80 space-y-2">
                <div className="text-[11px] font-mono text-slate-500 truncate" title={probe.detail}>
                  상태: {probe.detail}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <a
                      href={tool.repo}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700"
                    >
                      GitHub <ExternalLink className="h-3 w-3" />
                    </a>
                    {tool.extraRepo && (
                      <a
                        href={tool.extraRepo}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2.5 py-1 text-[11px] text-sky-300 hover:bg-sky-500/25"
                      >
                        공식 Skills <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    <button
                      onClick={() => copySetup(tool.id, tool.manualSetup)}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-900 border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:border-slate-500 cursor-pointer"
                    >
                      {copiedId === tool.id ? (
                        <Check className="h-3 w-3 text-emerald-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      설치 명령 복사
                    </button>
                  </div>

                  {canInstall && (
                    <button
                      onClick={() => handleInstall(tool.id)}
                      disabled={Boolean(installingId)}
                      className="inline-flex items-center gap-1 rounded-md bg-sky-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
                    >
                      {isInstalling ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Download className="h-3 w-3" />
                      )}
                      {isInstalling ? '설치 중...' : '1클릭 자동 설치'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
