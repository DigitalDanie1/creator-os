import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  Sparkles,
  Wrench,
  FileText,
  Mic,
  Film,
  ShieldCheck,
  Search,
  Layers,
} from 'lucide-react';
import { TOOL_CATALOG } from '../data/toolCatalog.js';

export default function OverviewStage({
  project,
  toolsStatus,
  settings,
  onNavigate,
  onUpdateProject,
}) {
  const [title, setTitle] = useState(project.title || '');
  const [topic, setTopic] = useState(project.topic || '');
  const [savedToast, setSavedToast] = useState(false);

  const segments = project.script?.segments || [];
  const audioDoneCount = segments.filter((s) => s.audioFile).length;
  const qaDoneCount = segments.filter((s) => typeof s.qaScore === 'number').length;
  const qaLowCount = segments.filter((s) => typeof s.qaScore === 'number' && s.qaScore < 85).length;

  const toolEntries = Object.values(toolsStatus?.tools || {});
  const readyToolsCount = toolEntries.filter((t) => t.status === 'ready').length;

  const pipelineCards = [
    {
      id: 'research',
      step: '01',
      title: '소재·트렌드 찾기',
      tools: ['Agent-Reach', 'agbrowse'],
      icon: Search,
      metric: `조사 노트 ${project.researchItems?.length || 0}건`,
      status: (project.researchItems?.length || 0) > 0 ? 'done' : project.stageStatus?.research,
      desc: '레딧·유튜브·X·봇차단 사이트에서 검증된 팩트와 반응 수집',
    },
    {
      id: 'script',
      step: '02',
      title: '대본·윤문',
      tools: ['휴먼라이즈 코리안', 'im-not-ai'],
      icon: FileText,
      metric: `대본 ${segments.length}문장`,
      status: segments.length > 0 ? 'done' : 'idle',
      desc: '조사 자료 기반 작성 + AI 번역투 제거 & 구어체 다듬기',
    },
    {
      id: 'voice',
      step: '03',
      title: '목소리 생성',
      tools: ['Voicebox', 'Qwen3-TTS', 'edge-tts'],
      icon: Mic,
      metric: `오디오 ${audioDoneCount}/${segments.length}`,
      status:
        segments.length > 0 && audioDoneCount === segments.length
          ? 'done'
          : audioDoneCount > 0
            ? 'in_progress'
            : 'idle',
      desc: '시드 고정 클로닝 + 영어/댓글 edge-tts 문장별 자동 합성',
    },
    {
      id: 'media',
      step: '04',
      title: '영상 소스·클립',
      tools: ['yt-dlp'],
      icon: Film,
      metric: `소스 ${project.mediaItems?.length || 0}개`,
      status: (project.mediaItems?.length || 0) > 0 ? 'done' : 'idle',
      desc: '공식 트레일러·클립에서 원하는 초 단위 구간만 정밀 추출',
    },
    {
      id: 'edit',
      step: '05',
      title: '편집·렌더',
      tools: ['Remotion', 'HyperFrames', 'video-use'],
      icon: Layers,
      metric: project.remotion?.projectPath ? 'Remotion 연결됨' : '매니페스트 동기화됨',
      status: project.stageStatus?.edit || 'idle',
      desc: 'Remotion 템플릿 렌더, HTML 모션그래픽, 빠른 자연어 컷편집',
    },
    {
      id: 'qa',
      step: '06',
      title: '자동 검수',
      tools: ['mlx-whisper', 'watch'],
      icon: ShieldCheck,
      metric:
        qaLowCount > 0
          ? `주의 ${qaLowCount}문장`
          : `검수 ${qaDoneCount}/${audioDoneCount || segments.length}`,
      status:
        audioDoneCount > 0 && qaDoneCount === audioDoneCount && qaLowCount === 0
          ? 'done'
          : qaDoneCount > 0 || (project.qaFrames?.length || 0) > 0
            ? 'in_progress'
            : 'idle',
      desc: '음성 받아쓰기 대조(발음 체크) + 키프레임 시각 검수',
    },
  ];

  async function handleSaveMeta(e) {
    e.preventDefault();
    await onUpdateProject({ title: title.trim() || project.title, topic: topic.trim() });
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  }

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-br from-[#0f172a] via-[#0c1220] to-[#090d16] p-6">
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-sky-500/10 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-sky-500/30 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-300">
              <Sparkles className="h-3.5 w-3.5" />
              OpenMontage 스타일 7단계 1인 크리에이터 워크플로우
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              {project.title}
            </h1>
            <p className="text-sm text-slate-400">
              소재 수집부터 윤문, 클로닝 TTS, 클립 추출, Remotion 렌더, Whisper 발음 검수까지 한 프로젝트 폴더에 자동 연결됩니다.
            </p>
          </div>

          <form onSubmit={handleSaveMeta} className="flex flex-col sm:flex-row gap-2 w-full lg:w-auto">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="영상 프로젝트 제목"
              className="rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none sm:w-56"
            />
            <input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="핵심 주제 / 키워드"
              className="rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none sm:w-48"
            />
            <button
              type="submit"
              className="rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 transition cursor-pointer shrink-0"
            >
              {savedToast ? '저장됨 ✓' : '정보 저장'}
            </button>
          </form>
        </div>

        {/* Quick Telemetry Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-800/80 pt-4 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-900/60 px-3.5 py-2.5 border border-slate-800/70">
            <div className="text-[11px] text-slate-400">연동 도구 상태</div>
            <div className="mt-0.5 text-lg font-bold text-white">
              {readyToolsCount}
              <span className="text-xs font-normal text-slate-400"> / {TOOL_CATALOG.length} 준비됨</span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/60 px-3.5 py-2.5 border border-slate-800/70">
            <div className="text-[11px] text-slate-400">음성 생성률</div>
            <div className="mt-0.5 text-lg font-bold text-emerald-400">
              {segments.length ? Math.round((audioDoneCount / segments.length) * 100) : 0}%
              <span className="text-xs font-normal text-slate-400"> ({audioDoneCount}/{segments.length})</span>
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/60 px-3.5 py-2.5 border border-slate-800/70">
            <div className="text-[11px] text-slate-400">대본 환각 방지</div>
            <div className="mt-0.5 text-sm font-semibold text-sky-300">
              {project.script?.strictResearchOnly ? '조사 자료 한정 ON' : '자유 작성'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-900/60 px-3.5 py-2.5 border border-slate-800/70">
            <div className="text-[11px] text-slate-400">Caveman 토큰 절약</div>
            <div className="mt-0.5 text-sm font-semibold text-amber-300">
              {settings?.cavemanMode ? '활성화됨 (핵심 압축)' : '표준 모드'}
            </div>
          </div>
        </div>
      </div>

      {/* 6-Stage Interactive Pipeline Grid */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
            제작 파이프라인 단계별 진입
          </h2>
          <button
            onClick={() => onNavigate('tools')}
            className="inline-flex items-center gap-1.5 text-xs text-sky-400 hover:text-sky-300 cursor-pointer"
          >
            <Wrench className="h-3.5 w-3.5" />
            14개 전체 도구 상태 · 원클릭 설치 보기
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {pipelineCards.map((card) => {
            const Icon = card.icon;
            const statusIcon =
              card.status === 'done' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : card.status === 'in_progress' ? (
                <Clock className="h-4 w-4 text-amber-400" />
              ) : (
                <Circle className="h-4 w-4 text-slate-600" />
              );

            return (
              <button
                key={card.id}
                onClick={() => onNavigate(card.id)}
                className="group flex flex-col justify-between rounded-2xl border border-slate-800/90 bg-[#0d121c] p-5 text-left transition hover:border-sky-500/50 hover:bg-[#111827] cursor-pointer"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-800/90 text-sky-400 group-hover:bg-sky-500/15">
                        <Icon className="h-4.5 w-4.5" />
                      </span>
                      <div>
                        <div className="text-[11px] font-mono text-slate-500">STAGE {card.step}</div>
                        <div className="text-base font-bold text-white">{card.title}</div>
                      </div>
                    </div>
                    {statusIcon}
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-slate-400">{card.desc}</p>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-800/70 flex items-center justify-between">
                  <div className="flex flex-wrap gap-1.5">
                    {card.tools.map((t) => (
                      <span
                        key={t}
                        className="rounded-md bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-300"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 shrink-0 ml-2">
                    {card.metric}
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Environment Tip Strip */}
      {toolsStatus?.platform && (
        <div className="rounded-xl border border-slate-800/80 bg-[#0c111b] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <div>
            실행 환경:{' '}
            <span className="font-mono text-slate-200">
              {toolsStatus.platform.os} ({toolsStatus.platform.arch})
            </span>
            {toolsStatus.platform.appleSilicon && (
              <span className="ml-2 rounded bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                Apple Silicon — mlx-whisper 가속 지원
              </span>
            )}
          </div>
          <div className="text-slate-500">
            ffmpeg: {toolsStatus.platform.ffmpeg ? '설치됨 ✓' : '미설치'}
          </div>
        </div>
      )}
    </div>
  );
}
