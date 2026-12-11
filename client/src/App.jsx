import React, { useEffect, useState, useCallback } from 'react';
import {
  Plus,
  Terminal,
  Zap,
  Wrench,
  Trash2,
  FolderKanban,
  Loader2,
  Clapperboard,
  Lock,
} from 'lucide-react';
import { api, setClientPin, getClientPin, subscribeClientLogs } from './api.js';
import { STAGES, TOOL_CATALOG } from './data/toolCatalog.js';
import AutopilotStage from './components/AutopilotStage.jsx';
import OverviewStage from './components/OverviewStage.jsx';
import ResearchStage from './components/ResearchStage.jsx';
import ScriptStage from './components/ScriptStage.jsx';
import VoiceStage from './components/VoiceStage.jsx';
import MediaStage from './components/MediaStage.jsx';
import EditStage from './components/EditStage.jsx';
import QaStage from './components/QaStage.jsx';
import ToolsHubStage from './components/ToolsHubStage.jsx';
import ConnectStage from './components/ConnectStage.jsx';
import ConsoleDrawer from './components/ConsoleDrawer.jsx';

export default function App() {
  const [pinLocked, setPinLocked] = useState(false);
  const [pinEntry, setPinEntry] = useState('');
  const [pinError, setPinError] = useState('');

  const [projects, setProjects] = useState([]);
  const [activeProjectId, setActiveProjectId] = useState(null);
  const [activeStage, setActiveStage] = useState('autopilot');
  const [settings, setSettings] = useState(null);
  const [toolsStatus, setToolsStatus] = useState(null);
  const [runtime, setRuntime] = useState({ mode: 'local-mac', isCloud: false, workerBaseUrl: '' });
  const [loading, setLoading] = useState(true);

  const [newProjectModal, setNewProjectModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newTopic, setNewTopic] = useState('');

  const [consoleOpen, setConsoleOpen] = useState(false);
  const [logs, setLogs] = useState([]);
  const [highlightSegmentId, setHighlightSegmentId] = useState(null);

  const refreshTools = useCallback(async () => {
    try {
      const status = await api.getToolsStatus();
      setToolsStatus(status);
    } catch {
      // ignore
    }
  }, []);

  const bootstrap = useCallback(async () => {
    setLoading(true);
    try {
      const rt = await api.detectRuntime();
      setRuntime(rt);
      const auth = await api.getAuthStatus();
      if (auth.required && !auth.unlocked) {
        setPinLocked(true);
        return;
      }
      setPinLocked(false);
      const [projList, cfg, tStatus] = await Promise.all([
        api.listProjects(),
        api.getSettings(),
        api.getToolsStatus(),
      ]);
      setProjects(projList);
      if (projList.length > 0) setActiveProjectId((prev) => prev || projList[0].id);
      setSettings(cfg);
      setToolsStatus(tStatus);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  // Subscribe to SSE live backend console logs & client cloud logs
  useEffect(() => {
    const unsubClient = subscribeClientLogs((entry) => {
      setLogs((prev) => [...prev.slice(-249), entry]);
    });
    if (pinLocked || loading || runtime.isCloud) {
      return unsubClient;
    }
    const pin = getClientPin();
    const base = runtime.workerBaseUrl || '';
    const url = pin ? `${base}/api/logs/stream?pin=${encodeURIComponent(pin)}` : `${base}/api/logs/stream`;
    const es = new EventSource(url);
    es.onmessage = (evt) => {
      try {
        const entry = JSON.parse(evt.data);
        setLogs((prev) => {
          if (prev.some((l) => l.id === entry.id)) return prev;
          return [...prev.slice(-249), entry];
        });
      } catch {
        // ignore
      }
    };
    return () => {
      es.close();
      unsubClient();
    };
  }, [pinLocked, loading, runtime.isCloud, runtime.workerBaseUrl]);

  async function handleUnlockPin(e) {
    e.preventDefault();
    setPinError('');
    try {
      await api.verifyPin(pinEntry.trim());
      setClientPin(pinEntry.trim());
      setPinEntry('');
      await bootstrap();
    } catch (err) {
      setPinError(err.message);
    }
  }

  const activeProject = projects.find((p) => p.id === activeProjectId) || projects[0] || null;

  function handleProjectReplaced(updated) {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  }

  async function handleUpdateProject(patch) {
    if (!activeProject) return;
    const updated = await api.updateProject(activeProject.id, patch);
    handleProjectReplaced(updated);
  }

  async function handleUpdateSettings(patch) {
    const next = await api.updateSettings(patch);
    setSettings(next);
    refreshTools();
  }

  async function handleCreateProject(e) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const created = await api.createProject({ title: newTitle.trim(), topic: newTopic.trim() });
    setProjects((prev) => [created, ...prev]);
    setActiveProjectId(created.id);
    setActiveStage('autopilot');
    setNewTitle('');
    setNewTopic('');
    setNewProjectModal(false);
  }

  async function handleDeleteCurrentProject() {
    if (!activeProject || projects.length <= 1) return;
    if (!window.confirm(`"${activeProject.title}" 프로젝트를 삭제할까요?`)) return;
    await api.deleteProject(activeProject.id);
    const remaining = projects.filter((p) => p.id !== activeProject.id);
    setProjects(remaining);
    setActiveProjectId(remaining[0]?.id || null);
  }

  function handleJumpToVoiceSegment(segmentId) {
    setHighlightSegmentId(segmentId);
    setActiveStage('voice');
    setTimeout(() => setHighlightSegmentId(null), 5000);
  }

  const readyCount = Object.values(toolsStatus?.tools || {}).filter((t) => t.status === 'ready').length;

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#080b11] text-slate-300 gap-2.5 text-sm">
        <Loader2 className="h-5 w-5 animate-spin text-sky-400" />
        Creator OS 스튜디오 불러오는 중...
      </div>
    );
  }

  if (pinLocked) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#080b11] p-4">
        <form
          onSubmit={handleUnlockPin}
          className="w-full max-w-sm rounded-3xl border border-slate-800 bg-[#0d121c] p-7 space-y-5 shadow-2xl"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-400">
              <Lock className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white">Creator OS 잠금 해제</h1>
              <p className="text-xs text-slate-400">설정한 PIN 비밀번호를 입력하세요.</p>
            </div>
          </div>
          <input
            autoFocus
            type="password"
            value={pinEntry}
            onChange={(e) => setPinEntry(e.target.value)}
            placeholder="PIN 입력"
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-sky-500 focus:outline-none"
          />
          {pinError && <div className="text-xs text-rose-400">{pinError}</div>}
          <button
            type="submit"
            className="w-full rounded-xl bg-sky-500 py-2.5 text-sm font-bold text-slate-950 hover:bg-sky-400 cursor-pointer"
          >
            입장하기
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#080b11] text-slate-100">
      {/* Top Studio Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#080b11]/90 backdrop-blur-md">
        <div className="flex h-14 items-center justify-between gap-3 px-4">
          {/* Left: Brand & Project Selector */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setActiveStage('autopilot')}
              className="flex items-center gap-2 shrink-0 cursor-pointer"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 text-slate-950 shadow-lg shadow-sky-500/20">
                <Clapperboard className="h-4.5 w-4.5" />
              </div>
              <div className="hidden sm:block text-left leading-tight">
                <div className="text-sm font-extrabold tracking-tight text-white">Creator OS</div>
                <div className="text-[10px] text-slate-500 font-mono">AI VIDEO STUDIO</div>
              </div>
            </button>

            <div className="h-5 w-px bg-slate-800 hidden sm:block" />

            <div className="flex items-center gap-1.5 min-w-0">
              <FolderKanban className="h-4 w-4 text-slate-500 shrink-0 hidden md:block" />
              <select
                value={activeProject?.id || ''}
                onChange={(e) => setActiveProjectId(e.target.value)}
                className="max-w-[180px] sm:max-w-[260px] truncate rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white focus:border-sky-500 focus:outline-none"
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <button
                onClick={() => setNewProjectModal(true)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-sky-300 hover:bg-slate-700 cursor-pointer shrink-0"
                title="새 영상 프로젝트"
              >
                <Plus className="h-3.5 w-3.5" />
                <span className="hidden md:inline">새 프로젝트</span>
              </button>
              {projects.length > 1 && (
                <button
                  onClick={handleDeleteCurrentProject}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-rose-400 cursor-pointer"
                  title="현재 프로젝트 삭제"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right: Runtime badge, Caveman Toggle, Tool Health, Live Console */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setActiveStage('connect')}
              className={`hidden lg:inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold border cursor-pointer ${
                runtime.mode === 'vercel-cloud'
                  ? 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                  : runtime.mode === 'remote-worker'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                    : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
              title="클릭하여 AI API 또는 집 맥 워커 연결 설정"
            >
              {runtime.mode === 'vercel-cloud'
                ? '☁️ Vercel 클라우드'
                : runtime.mode === 'remote-worker'
                  ? '🔗 집 맥 워커 연결됨'
                  : '🖥️ 로컬 맥 스튜디오'}
            </button>
            <button
              onClick={() => handleUpdateSettings({ cavemanMode: !settings?.cavemanMode })}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                settings?.cavemanMode
                  ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
              title="AI 답변을 핵심만 짧게 압축해 토큰 절약 (caveman 스킬 모드)"
            >
              <Zap className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Caveman</span>
              <span className="font-mono text-[10px]">{settings?.cavemanMode ? 'ON' : 'OFF'}</span>
            </button>

            <button
              onClick={() => setActiveStage('tools')}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-500/60 cursor-pointer"
            >
              <Wrench className="h-3.5 w-3.5 text-emerald-400" />
              <span className="font-mono">
                {readyCount}/{TOOL_CATALOG.length}
              </span>
              <span className="hidden md:inline text-slate-400">도구</span>
            </button>

            <button
              onClick={() => setConsoleOpen((o) => !o)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                consoleOpen
                  ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                  : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">콘솔</span>
              {logs.length > 0 && (
                <span className="rounded bg-slate-800 px-1.5 py-0.2 font-mono text-[10px] text-slate-400">
                  {logs.length}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Shell */}
      <div className="flex flex-1 min-h-0">
        {/* Left Navigation Rail */}
        <aside className="w-16 md:w-56 shrink-0 border-r border-slate-800/90 bg-[#0a0e16] p-2.5 flex flex-col justify-between">
          <nav className="space-y-1">
            {STAGES.map((stage) => {
              const active = activeStage === stage.id;
              return (
                <button
                  key={stage.id}
                  onClick={() => setActiveStage(stage.id)}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-2 text-left transition cursor-pointer ${
                    active
                      ? 'bg-sky-500/15 text-sky-300 border border-sky-500/35 shadow-sm'
                      : 'text-slate-400 border border-transparent hover:bg-slate-800/50 hover:text-slate-200'
                  }`}
                >
                  <span className="text-base shrink-0">{stage.emoji}</span>
                  <div className="hidden md:block min-w-0">
                    <div className="text-xs font-semibold truncate">{stage.label}</div>
                    <div className="text-[10px] font-mono text-slate-500">
                      {stage.id === 'autopilot'
                        ? 'AUTOPILOT'
                        : stage.id === 'connect'
                          ? 'AI & REMOTE'
                          : stage.num === '0'
                            ? 'PIPELINE'
                            : `STEP 0${stage.num}`}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>

          <div className="hidden md:block rounded-xl border border-slate-800/80 bg-slate-900/50 p-3 text-[11px] text-slate-500 space-y-1">
            <div className="font-semibold text-slate-300">로컬 저장 경로</div>
            <div className="font-mono text-[10px] break-all text-slate-500">
              data/projects/{activeProject?.id}
            </div>
          </div>
        </aside>

        {/* Active Stage Workspace */}
        <main className={`flex-1 overflow-y-auto p-5 lg:p-7 ${consoleOpen ? 'pb-64' : 'pb-12'}`}>
          <div className="mx-auto max-w-7xl">
            {activeProject && activeStage === 'autopilot' && (
              <AutopilotStage
                project={activeProject}
                onProjectChange={handleProjectReplaced}
                settings={settings}
                toolsStatus={toolsStatus}
                onNavigate={setActiveStage}
                onOpenConsole={() => setConsoleOpen(true)}
              />
            )}
            {activeProject && activeStage === 'overview' && (
              <OverviewStage
                project={activeProject}
                toolsStatus={toolsStatus}
                settings={settings}
                onNavigate={setActiveStage}
                onUpdateProject={handleUpdateProject}
              />
            )}
            {activeProject && activeStage === 'research' && (
              <ResearchStage
                project={activeProject}
                onProjectChange={handleProjectReplaced}
                settings={settings}
              />
            )}
            {activeProject && activeStage === 'script' && (
              <ScriptStage
                project={activeProject}
                onProjectChange={handleProjectReplaced}
                settings={settings}
                onNavigate={setActiveStage}
              />
            )}
            {activeProject && activeStage === 'voice' && (
              <VoiceStage
                project={activeProject}
                onProjectChange={handleProjectReplaced}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                toolsStatus={toolsStatus}
                onNavigate={setActiveStage}
                highlightSegmentId={highlightSegmentId}
              />
            )}
            {activeProject && activeStage === 'media' && (
              <MediaStage
                project={activeProject}
                onProjectChange={handleProjectReplaced}
              />
            )}
            {activeProject && activeStage === 'edit' && (
              <EditStage
                project={activeProject}
                onProjectChange={handleProjectReplaced}
                settings={settings}
              />
            )}
            {activeProject && activeStage === 'qa' && (
              <QaStage
                project={activeProject}
                onProjectChange={handleProjectReplaced}
                toolsStatus={toolsStatus}
                settings={settings}
                onJumpToVoiceSegment={handleJumpToVoiceSegment}
                onNavigate={setActiveStage}
              />
            )}
            {activeStage === 'tools' && (
              <ToolsHubStage
                toolsStatus={toolsStatus}
                onRefreshTools={refreshTools}
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                onOpenConsole={() => setConsoleOpen(true)}
              />
            )}
            {activeStage === 'connect' && (
              <ConnectStage
                settings={settings}
                onUpdateSettings={handleUpdateSettings}
                runtime={runtime}
                onRuntimeChanged={bootstrap}
              />
            )}
          </div>
        </main>
      </div>

      {/* Live Console Drawer */}
      <ConsoleDrawer
        open={consoleOpen}
        onClose={() => setConsoleOpen(false)}
        logs={logs}
        onClear={() => setLogs([])}
      />

      {/* New Project Modal */}
      {newProjectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <form
            onSubmit={handleCreateProject}
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#0e1420] p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-white">새 영상 프로젝트 만들기</h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">프로젝트 제목</label>
                <input
                  autoFocus
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="예: 2026 오픈소스 AI 보이스 총정리"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">핵심 주제 / 검색 키워드</label>
                <input
                  value={newTopic}
                  onChange={(e) => setNewTopic(e.target.value)}
                  placeholder="예: Qwen3-TTS, Voicebox, Remotion"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewProjectModal(false)}
                className="rounded-lg px-3.5 py-2 text-xs text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                className="rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
              >
                프로젝트 생성
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
