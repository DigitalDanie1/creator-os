import React, { useState } from 'react';
import {
  Download,
  Scissors,
  Trash2,
  Film,
  Music,
  Code2,
  ExternalLink,
  Loader2,
  Copy,
  Check,
  Upload,
} from 'lucide-react';
import { api } from '../api.js';

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

export default function MediaStage({ project, onProjectChange }) {
  const [url, setUrl] = useState('');
  const [start, setStart] = useState('00:00:05');
  const [end, setEnd] = useState('00:00:15');
  const [quality, setQuality] = useState('1080');
  const [audioOnly, setAudioOnly] = useState(false);
  const [clipName, setClipName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState('');

  async function handleDownload(e) {
    e.preventDefault();
    if (!url.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.downloadClip(project.id, {
        url: url.trim(),
        start: start.trim(),
        end: end.trim(),
        quality,
        audioOnly,
        clipName: clipName.trim(),
      });
      onProjectChange(res.project);
      setClipName('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleLocalUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    try {
      const res = await api.uploadLocalMedia(project.id, file);
      if (res.project) onProjectChange(res.project);
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDelete(mediaId) {
    const updated = await api.deleteMedia(project.id, mediaId);
    onProjectChange(updated);
  }

  function copyPath(id, filename) {
    navigator.clipboard.writeText(`/projects/${project.id}/media/${filename}`);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 1500);
  }

  const items = project.mediaItems || [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">🖼️ 4단계. 영상 소스·이미지 (yt-dlp 구간 추출)</h2>
        <p className="text-xs text-slate-400 mt-1">
          공식 트레일러·영상에서 필요한 몇 초 구간만 정밀하게 잘라 프로젝트 미디어 보관함에 저장합니다.
        </p>
      </div>

      {/* yt-dlp Range Downloader */}
      <form
        onSubmit={handleDownload}
        className="rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-rose-500/15 px-2 py-0.5 text-xs font-bold text-rose-300 inline-flex items-center gap-1">
              <Scissors className="h-3.5 w-3.5" /> ⭐ yt-dlp 구간 클립 다운로더
            </span>
            <span className="text-xs text-slate-400">--download-sections + ffmpeg 자동 병합</span>
          </div>
          <a
            href="https://github.com/yt-dlp/yt-dlp"
            target="_blank"
            rel="noreferrer"
            className="text-xs text-slate-400 hover:text-sky-300 inline-flex items-center gap-1"
          >
            GitHub <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <div className="grid gap-3 md:grid-cols-12">
          <div className="md:col-span-6">
            <label className="block text-[11px] text-slate-400 mb-1">영상 URL (YouTube, X, Vimeo 등)</label>
            <input
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">시작 시간 (비우면 처음)</label>
            <input
              value={start}
              onChange={(e) => setStart(e.target.value)}
              placeholder="00:00:05"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">종료 시간 (비우면 끝)</label>
            <input
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              placeholder="00:00:15"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-mono text-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">최대 해상도</label>
            <select
              value={quality}
              onChange={(e) => setQuality(e.target.value)}
              disabled={audioOnly}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-40"
            >
              <option value="2160">4K (2160p)</option>
              <option value="1080">FHD (1080p)</option>
              <option value="720">HD (720p)</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <input
              value={clipName}
              onChange={(e) => setClipName(e.target.value)}
              placeholder="클립 이름 (예: 공식트레일러_오프닝)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white placeholder-slate-500 w-56"
            />
            <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={audioOnly}
                onChange={(e) => setAudioOnly(e.target.checked)}
                className="accent-sky-500"
              />
              오디오만 추출 (MP3 / BGM·효과음용)
            </label>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 cursor-pointer"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            {loading ? '구간 추출 중...' : '구간 클립 다운로드'}
          </button>
        </div>

        <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-400">
            또는 내 컴퓨터/폰에 있는 영상·오디오 파일(MP4/MOV/MP3)을 바로 B-roll 배경으로 올릴 수 있습니다 (Vercel 클라우드 지원):
          </span>
          <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-sky-300 hover:border-sky-500 cursor-pointer">
            <Upload className="h-3.5 w-3.5" />
            로컬 영상/오디오 파일 올리기
            <input type="file" accept="video/*,audio/*" onChange={handleLocalUpload} className="hidden" />
          </label>
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}
      </form>

      {/* Media Library */}
      <div>
        <h3 className="text-sm font-bold text-white mb-3">
          보관된 프로젝트 미디어 소스 ({items.length}개)
        </h3>
        {items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-800 py-14 text-center text-xs text-slate-500">
            아직 추출된 영상 클립이 없습니다. 위에서 URL과 시작~종료 시간만 입력해 몇 초만 따오세요.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((item) => {
              const mediaUrl = item.mediaUrl || api.resolveAssetUrl(`/projects/${project.id}/media/${item.filename}`);
              return (
                <div
                  key={item.id}
                  className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0d121c] flex flex-col"
                >
                  <div className="aspect-video bg-black flex items-center justify-center relative">
                    {item.type === 'video' ? (
                      <video controls src={mediaUrl} className="h-full w-full object-contain" />
                    ) : item.type === 'motion' ? (
                      <iframe
                        src={mediaUrl}
                        title={item.name}
                        sandbox="allow-scripts"
                        className="h-full w-full border-0 pointer-events-none"
                      />
                    ) : (
                      <div className="p-4 w-full flex flex-col items-center gap-3">
                        <Music className="h-8 w-8 text-sky-400" />
                        <audio controls src={mediaUrl} className="w-full" />
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 space-y-2 flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                          {item.type === 'motion' ? (
                            <Code2 className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                          ) : (
                            <Film className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                          )}
                          <span className="truncate">{item.name}</span>
                        </div>
                        <button
                          onClick={() => handleDelete(item.id)}
                          className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-2 text-[11px] font-mono text-slate-400">
                        <span>{item.range}</span>
                        <span>· {formatBytes(item.sizeBytes)}</span>
                        {item.durationSec && <span>· {item.durationSec}s</span>}
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                      <span className="text-[10px] font-mono text-slate-500 truncate max-w-[170px]">
                        {item.filename}
                      </span>
                      <button
                        onClick={() => copyPath(item.id, item.filename)}
                        className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700 cursor-pointer"
                      >
                        {copiedId === item.id ? (
                          <Check className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        경로 복사
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
