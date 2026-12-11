import React, { useEffect, useState } from 'react';
import {
  Clapperboard,
  Play,
  Code2,
  Wand2,
  ExternalLink,
  Copy,
  Check,
  RotateCcw,
  Save,
  Loader2,
  FileJson,
  Scissors,
  Sparkles,
  Download,
  FileText,
} from 'lucide-react';
import { api } from '../api.js';

const MOTION_TEMPLATES = [
  {
    name: '네온 에피소드 인트로',
    html: `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><style>*{box-sizing:border-box;margin:0;padding:0}body{width:100vw;height:100vh;display:flex;align-items:center;justify-content:center;background:radial-gradient(circle at 20% 20%,#1e293b,#060911 72%);font-family:-apple-system,Pretendard,sans-serif;color:#fff;overflow:hidden}.box{padding:42px 54px;border-radius:24px;border:1px solid rgba(56,189,248,.4);background:rgba(15,23,42,.75);animation:in .7s cubic-bezier(.16,1,.3,1) both}.tag{color:#38bdf8;font-size:13px;font-weight:700;letter-spacing:.14em;margin-bottom:12px}h1{font-size:44px;font-weight:800;line-height:1.2}p{margin-top:12px;color:#94a3b8;font-size:18px}@keyframes in{from{opacity:0;transform:translateY(24px) scale(.95)}to{opacity:1;transform:none}}</style></head><body><div class="box"><div class="tag">CHAPTER 01</div><h1>AI 영상 제작 워크플로우</h1><p>오픈소스 도구로 완성하는 1인 스튜디오</p></div></body></html>`,
  },
  {
    name: '하단 자막 바 (Lower Third)',
    html: `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><style>*{box-sizing:border-box;margin:0;padding:0}body{width:100vw;height:100vh;background:#0a0f1a;font-family:-apple-system,Pretendard,sans-serif;overflow:hidden;position:relative}.lt{position:absolute;left:56px;bottom:56px;display:flex;align-items:stretch;animation:slide .65s cubic-bezier(.16,1,.3,1) both}.bar{width:6px;background:linear-gradient(180deg,#38bdf8,#818cf8);border-radius:6px}.body{margin-left:14px;padding:14px 24px;border-radius:14px;background:rgba(15,23,42,.88);border:1px solid rgba(148,163,184,.25);backdrop-filter:blur(8px)}.name{font-size:26px;font-weight:800;color:#fff}.role{font-size:14px;color:#38bdf8;margin-top:4px;font-weight:600}@keyframes slide{from{opacity:0;transform:translateX(-36px)}to{opacity:1;transform:none}}</style></head><body><div class="lt"><div class="bar"></div><div class="body"><div class="name">Remotion + Voicebox</div><div class="role">코드 기반 자동 영상 렌더링 파이프라인</div></div></div></body></html>`,
  },
  {
    name: '핵심 비교 스탯 카드',
    html: `<!doctype html><html lang="ko"><head><meta charset="utf-8"/><style>*{box-sizing:border-box;margin:0;padding:0}body{width:100vw;height:100vh;display:flex;align-items:center;justify-content:center;gap:24px;background:#090d16;font-family:-apple-system,Pretendard,sans-serif;color:#fff}.c{width:280px;padding:28px;border-radius:20px;background:#111827;border:1px solid #1f2937;animation:pop .6s ease both}.c:nth-child(2){animation-delay:.18s;border-color:rgba(52,211,153,.45)}.lbl{font-size:13px;color:#94a3b8}.val{font-size:44px;font-weight:900;margin:10px 0}.a{color:#f43f5e}.b{color:#34d399}@keyframes pop{from{opacity:0;transform:translateY(20px)}to{opacity:1;transform:none}}</style></head><body><div class="c"><div class="lbl">기존 수작업 편집</div><div class="val a">6시간</div><div class="lbl">자막·컷·더빙 반복</div></div><div class="c"><div class="lbl">자동화 파이프라인</div><div class="val b">25분</div><div class="lbl">템플릿 데이터 교체 렌더</div></div></body></html>`,
  },
];

export default function EditStage({ project, onProjectChange, settings }) {
  const [subTab, setSubTab] = useState('native-mp4');
  const [mp4Aspect, setMp4Aspect] = useState('16:9');
  const [mp4Bg, setMp4Bg] = useState('');
  const [mp4Busy, setMp4Busy] = useState(false);
  const [mp4Err, setMp4Err] = useState('');
  const [remotionPath, setRemotionPath] = useState(
    project.remotion?.projectPath || settings?.remotionProjectDir || ''
  );
  const [compositionId, setCompositionId] = useState(project.remotion?.compositionId || 'MainVideo');
  const [outputFile, setOutputFile] = useState(project.remotion?.outputFile || 'out/video.mp4');
  const [manifestData, setManifestData] = useState(null);
  const [remotionMsg, setRemotionMsg] = useState('');
  const [remotionBusy, setRemotionBusy] = useState(false);

  // HyperFrames state
  const [motionTitle, setMotionTitle] = useState(project.hyperframes?.title || '인트로 타이틀 카드');
  const [motionHtml, setMotionHtml] = useState(project.hyperframes?.html || MOTION_TEMPLATES[0].html);
  const [iframeKey, setIframeKey] = useState(0);
  const [motionSaved, setMotionSaved] = useState(false);

  // video-use / quick ffmpeg edit state
  const videoMedia = (project.mediaItems || []).filter((m) => m.type === 'video');
  const [selectedMediaId, setSelectedMediaId] = useState(videoMedia[0]?.id || '');
  const [nlEditPrompt, setNlEditPrompt] = useState('앞부분 2초 자르고, 1.15배속으로 템포 올려서 내보내 줘');
  const [trimStart, setTrimStart] = useState('00:00:02');
  const [trimEnd, setTrimEnd] = useState('');
  const [speed, setSpeed] = useState('1.0');
  const [quickBusy, setQuickBusy] = useState(false);
  const [quickMsg, setQuickMsg] = useState('');
  const [copied, setCopied] = useState('');

  useEffect(() => {
    api.getManifest(project.id).then(setManifestData).catch(() => {});
  }, [project.id, project.updatedAt]);

  async function handleRenderNativeMp4() {
    setMp4Busy(true);
    setMp4Err('');
    try {
      const res = await api.renderMp4(project.id, {
        aspect: mp4Aspect,
        bgMediaFilename: mp4Bg || null,
      });
      onProjectChange(res.project);
    } catch (err) {
      setMp4Err(err.message);
    } finally {
      setMp4Busy(false);
    }
  }

  async function handleRemotion(mode) {
    setRemotionBusy(true);
    setRemotionMsg('');
    try {
      const res = await api.runRemotion(project.id, {
        mode,
        projectPath: remotionPath.trim(),
        compositionId: compositionId.trim(),
        outputFile: outputFile.trim(),
      });
      setRemotionMsg(res.result?.message || 'Remotion 실행 완료! 아래 콘솔을 확인하세요.');
    } catch (err) {
      setRemotionMsg(`오류: ${err.message}`);
    } finally {
      setRemotionBusy(false);
    }
  }

  async function handleSaveHyperframe() {
    const res = await api.exportHyperframe(project.id, {
      title: motionTitle,
      html: motionHtml,
    });
    onProjectChange(res.project);
    setMotionSaved(true);
    setTimeout(() => setMotionSaved(false), 1800);
  }

  async function handleQuickEdit(e) {
    e.preventDefault();
    if (!selectedMediaId) return;
    setQuickBusy(true);
    setQuickMsg('');
    try {
      const res = await api.runQuickEdit(project.id, {
        mediaId: selectedMediaId,
        trimStart: trimStart.trim(),
        trimEnd: trimEnd.trim(),
        speed: Number(speed) || 1,
      });
      onProjectChange(res.project);
      setQuickMsg(`편집본 저장 완료: ${res.item.filename}`);
    } catch (err) {
      setQuickMsg(`편집 오류: ${err.message}`);
    } finally {
      setQuickBusy(false);
    }
  }

  function copyVal(key, text) {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(''), 1500);
  }

  const selectedVideo = videoMedia.find((v) => v.id === selectedMediaId);
  const videoUsePrompt = `${settings?.cavemanMode ? '[핵심 실행만] ' : ''}video-use 스킬로 다음 영상을 편집해 줘.\n파일: ${selectedVideo ? `${project.id}/media/${selectedVideo.filename}` : '(영상 선택)'}\n요청: ${nlEditPrompt}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">🎬 5단계. 편집·렌더 스튜디오</h2>
          <p className="text-xs text-slate-400 mt-1">
            Remotion 코드 렌더링, HyperFrames HTML 모션그래픽, video-use 자연어 컷편집을 한곳에서 다룹니다.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-xl border border-slate-800 bg-slate-900 p-1 self-start">
          {[
            { id: 'native-mp4', label: '⚡ 내장 MP4 렌더', icon: Sparkles },
            { id: 'remotion', label: '⭐ Remotion', icon: Clapperboard },
            { id: 'hyperframes', label: '➕ HyperFrames', icon: Code2 },
            { id: 'video-use', label: '➕ video-use', icon: Wand2 },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setSubTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  subTab === tab.id
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 0: Native Instant MP4 Renderer */}
      {subTab === 'native-mp4' && (
        <div className="grid gap-6 xl:grid-cols-12">
          <div className="xl:col-span-5 rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-white">⚡ 내장 MP4 즉시 렌더러 (자막+음성+배경 자동 합성)</h3>
              <p className="text-xs text-slate-400 mt-1">
                외부 Remotion 프로젝트가 없어도 현재 대본·음성·클립을 묶어 한국어 자막이 입혀진 MP4 + SRT를 바로 출력합니다.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">화면 비율</label>
                <select
                  value={mp4Aspect}
                  onChange={(e) => setMp4Aspect(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="16:9">16:9 유튜브 가로형 (1920×1080)</option>
                  <option value="9:16">9:16 쇼츠·릴스 세로형 (1080×1920)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">배경 소스 (선택)</label>
                <select
                  value={mp4Bg}
                  onChange={(e) => setMp4Bg(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                >
                  <option value="">스튜디오 다크 모션 배경 (기본)</option>
                  {videoMedia.map((v) => (
                    <option key={v.id} value={v.filename}>
                      B-roll 클립: {v.name}
                    </option>
                  ))}
                </select>
              </div>

              <button
                onClick={handleRenderNativeMp4}
                disabled={mp4Busy}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-indigo-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 hover:from-sky-300 hover:to-indigo-400 disabled:opacity-50 cursor-pointer"
              >
                {mp4Busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {mp4Busy ? 'MP4 렌더링 중...' : '지금 바로 MP4 완성본 렌더'}
              </button>

              {mp4Err && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
                  {mp4Err}
                </div>
              )}
            </div>
          </div>

          <div className="xl:col-span-7 rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">렌더링 결과 미리보기</h3>
              {project.exports?.[0] && (
                <div className="flex gap-2">
                  <a
                    href={project.exports[0].srtUrl || api.resolveAssetUrl(`/projects/${project.id}/exports/${project.exports[0].srtFilename}`)}
                    download={project.exports[0].srtFilename}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                  >
                    <FileText className="h-3.5 w-3.5" /> SRT
                  </a>
                  <a
                    href={project.exports[0].videoUrl || api.resolveAssetUrl(`/projects/${project.id}/exports/${project.exports[0].filename}`)}
                    download={project.exports[0].filename}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                  >
                    <Download className="h-3.5 w-3.5" /> 영상 다운로드
                  </a>
                </div>
              )}
            </div>
            {project.exports?.[0] ? (
              <video
                key={project.exports[0].filename}
                controls
                src={project.exports[0].videoUrl || api.resolveAssetUrl(`/projects/${project.id}/exports/${project.exports[0].filename}`)}
                className="w-full max-h-[380px] rounded-xl border border-slate-700 bg-black object-contain"
              />
            ) : (
              <div className="rounded-xl border border-dashed border-slate-800 py-14 text-center text-xs text-slate-500">
                왼쪽 버튼을 누르면 현재 대본과 음성으로 MP4 영상을 바로 생성합니다.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 1: Remotion */}
      {subTab === 'remotion' && (
        <div className="grid gap-6 xl:grid-cols-12">
          <div className="xl:col-span-6 rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Remotion 템플릿 실행 & 렌더</h3>
              <div className="flex items-center gap-3 text-xs text-slate-400">
                <a href="https://github.com/remotion-dev/remotion" target="_blank" rel="noreferrer" className="hover:text-sky-300 inline-flex items-center gap-1">
                  Remotion <ExternalLink className="h-3 w-3" />
                </a>
                <a href="https://github.com/remotion-dev/skills" target="_blank" rel="noreferrer" className="text-sky-400 hover:text-sky-300 inline-flex items-center gap-1">
                  공식 AI 스킬 <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  로컬 Remotion 프로젝트 폴더 경로 (예: /Users/daniel/my-channel-remotion)
                </label>
                <input
                  value={remotionPath}
                  onChange={(e) => setRemotionPath(e.target.value)}
                  placeholder="/path/to/remotion-project"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">Composition ID</label>
                  <input
                    value={compositionId}
                    onChange={(e) => setCompositionId(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">출력 파일 경로</label>
                  <input
                    value={outputFile}
                    onChange={(e) => setOutputFile(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  onClick={() => handleRemotion('studio')}
                  disabled={remotionBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 text-sky-400" />
                  Remotion Studio 열기
                </button>
                <button
                  onClick={() => handleRemotion('render')}
                  disabled={remotionBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 cursor-pointer"
                >
                  {remotionBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clapperboard className="h-3.5 w-3.5" />}
                  MP4 최종 렌더 실행
                </button>
              </div>

              {remotionMsg && (
                <div className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-xs text-slate-200">
                  {remotionMsg}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-3.5 text-xs text-slate-300 space-y-1.5">
              <div className="font-semibold text-sky-300">💡 템플릿 재사용 팁</div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                오른쪽의 <code className="text-sky-200">manifest.json</code>에는 현재 프로젝트의 자막 문장, 생성된 음성 파일 경로/길이, yt-dlp 클립 경로가 자동 동기화됩니다.
                Remotion 템플릿의 <code className="text-sky-200">inputProps</code>로 이 JSON만 넘기면 매번 대본·목소리·클립만 갈아 끼워 바로 렌더할 수 있어요.
              </p>
            </div>
          </div>

          <div className="xl:col-span-6 rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-white">
                <FileJson className="h-4 w-4 text-emerald-400" />
                자동 동기화된 manifest.json
              </div>
              {manifestData?.manifestPath && (
                <button
                  onClick={() => copyVal('manifest', manifestData.manifestPath)}
                  className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  {copied === 'manifest' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                  경로 복사
                </button>
              )}
            </div>
            {manifestData?.manifestPath && (
              <div className="text-[11px] font-mono text-slate-400 break-all bg-slate-950 rounded-lg px-2.5 py-1.5 border border-slate-800">
                {manifestData.manifestPath}
              </div>
            )}
            <pre className="max-h-80 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3 text-[11px] font-mono text-emerald-200/90">
              {JSON.stringify(manifestData?.manifest || {}, null, 2)}
            </pre>
          </div>
        </div>
      )}

      {/* TAB 2: HyperFrames HTML Motion Studio */}
      {subTab === 'hyperframes' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {MOTION_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.name}
                  onClick={() => {
                    setMotionTitle(tpl.name);
                    setMotionHtml(tpl.html);
                    setIframeKey((k) => k + 1);
                  }}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-sky-500 cursor-pointer"
                >
                  프리셋: {tpl.name}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIframeKey((k) => k + 1)}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" /> 애니메이션 다시 재생
              </button>
              <button
                onClick={handleSaveHyperframe}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                {motionSaved ? '미디어에 저장됨 ✓' : '프로젝트 미디어로 저장'}
              </button>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-4 flex flex-col space-y-2">
              <div className="flex items-center justify-between">
                <input
                  value={motionTitle}
                  onChange={(e) => setMotionTitle(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs font-semibold text-white"
                />
                <a
                  href="https://github.com/heygen-com/hyperframes"
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-slate-400 hover:text-sky-300 inline-flex items-center gap-1"
                >
                  HyperFrames GitHub <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <textarea
                rows={16}
                value={motionHtml}
                onChange={(e) => setMotionHtml(e.target.value)}
                className="w-full flex-1 rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-sky-200 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-4 flex flex-col space-y-2">
              <div className="text-xs font-semibold text-slate-400">실시간 16:9 모션 프리뷰</div>
              <div className="aspect-video w-full overflow-hidden rounded-xl border border-slate-700 bg-black">
                <iframe
                  key={iframeKey}
                  srcDoc={motionHtml}
                  title="HyperFrames Live Preview"
                  sandbox="allow-scripts"
                  className="h-full w-full border-0"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: video-use + Quick ffmpeg */}
      {subTab === 'video-use' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">➕ video-use 자연어 편집 지시 생성</h3>
              <a
                href="https://github.com/browser-use/video-use"
                target="_blank"
                rel="noreferrer"
                className="text-xs text-slate-400 hover:text-sky-300 inline-flex items-center gap-1"
              >
                GitHub <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">편집 대상 영상 선택</label>
              <select
                value={selectedMediaId}
                onChange={(e) => setSelectedMediaId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                {videoMedia.length === 0 && <option value="">먼저 4단계에서 영상을 받으세요</option>}
                {videoMedia.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.filename})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">말로 시키는 편집 요청</label>
              <textarea
                rows={4}
                value={nlEditPrompt}
                onChange={(e) => setNlEditPrompt(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-white"
              />
            </div>
            <button
              onClick={() => copyVal('videouse', videoUsePrompt)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500/20 border border-indigo-500/40 px-3.5 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/30 cursor-pointer"
            >
              {copied === 'videouse' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              video-use 에이전트 지시문 복사
            </button>
          </div>

          <form
            onSubmit={handleQuickEdit}
            className="rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4"
          >
            <div className="flex items-center gap-2">
              <Scissors className="h-4 w-4 text-sky-400" />
              <h3 className="text-sm font-bold text-white">즉시 실행 빠른 컷/배속 편집 (내장 ffmpeg)</h3>
            </div>
            <p className="text-xs text-slate-400">
              간단한 앞뒤 자르기·배속 조절은 스킬 호출 없이 여기서 바로 처리해 새 클립으로 저장할 수 있습니다.
            </p>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">앞부분 자르기 (시작)</label>
                <input
                  value={trimStart}
                  onChange={(e) => setTrimStart(e.target.value)}
                  placeholder="00:00:02"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">끝 지점 (선택)</label>
                <input
                  value={trimEnd}
                  onChange={(e) => setTrimEnd(e.target.value)}
                  placeholder="00:00:10"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs font-mono text-white"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">재생 배속</label>
                <select
                  value={speed}
                  onChange={(e) => setSpeed(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
                >
                  <option value="0.8">0.8x (느리게)</option>
                  <option value="1.0">1.0x (원본)</option>
                  <option value="1.15">1.15x (약간 빠르게)</option>
                  <option value="1.25">1.25x (빠르게)</option>
                  <option value="1.5">1.5x</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={quickBusy || !selectedMediaId}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
            >
              {quickBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Scissors className="h-3.5 w-3.5" />}
              바로 컷/배속 렌더링
            </button>

            {quickMsg && (
              <div className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-xs text-emerald-300">
                {quickMsg}
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
