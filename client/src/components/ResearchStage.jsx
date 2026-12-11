import React, { useState } from 'react';
import {
  Search,
  AlertTriangle,
  Plus,
  Trash2,
  ExternalLink,
  Chrome,
  Copy,
  Check,
  Stethoscope,
  BookmarkPlus,
  Loader2,
} from 'lucide-react';
import { api } from '../api.js';

const CHANNELS = [
  { id: 'youtube', label: 'YouTube' },
  { id: 'reddit', label: 'Reddit' },
  { id: 'twitter', label: 'X (Twitter)' },
  { id: 'github', label: 'GitHub' },
  { id: 'web', label: 'Web' },
  { id: 'v2ex', label: 'V2EX' },
  { id: 'bilibili', label: 'Bilibili' },
  { id: 'xiaohongshu', label: '小红书' },
];

const ACTIONS = [
  { id: 'search', label: '검색 (search)' },
  { id: 'read', label: 'URL 읽기 (read)' },
  { id: 'subtitle', label: '유튜브 자막 (subtitle)' },
  { id: 'hot', label: '인기글 (hot)' },
];

export default function ResearchStage({ project, onProjectChange, settings }) {
  const [channel, setChannel] = useState('youtube');
  const [action, setAction] = useState('search');
  const [query, setQuery] = useState(project.topic || '');
  const [limit, setLimit] = useState(5);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [doctorText, setDoctorText] = useState('');

  // agbrowse helper state
  const [agUrl, setAgUrl] = useState('https://namu.wiki/w/');
  const [agTask, setAgTask] = useState('본문 핵심 내용과 여론 요약해 줘');
  const [copiedId, setCopiedId] = useState('');

  // Manual vault add
  const [manualTitle, setManualTitle] = useState('');
  const [manualUrl, setManualUrl] = useState('');
  const [manualSnippet, setManualSnippet] = useState('');

  async function handleRunAgentReach(e, bypassCooldown = false) {
    if (e) e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const payload = {
        channel,
        action,
        query: action === 'read' ? '' : query,
        url: action === 'read' || action === 'subtitle' ? query : '',
        limit,
        bypassCooldown,
      };
      const data = await api.runAgentReach(payload);
      setResult(data);
      if (!data.ok) {
        setError(
          typeof data.error === 'string'
            ? data.error
            : data.error?.message || data.error?.hint || JSON.stringify(data.error)
        );
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleDoctor() {
    setLoading(true);
    try {
      const res = await api.runAgentReachDoctor();
      setDoctorText(res.output || '');
    } catch (err) {
      setDoctorText(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleSaveToVault(item) {
    const updated = await api.addResearchItem(project.id, {
      source: `agent-reach:${channel}`,
      title: item.title || item.name || '수집 항목',
      url: item.url || '',
      author: item.author || '',
      snippet: (item.text || item.summary || item.description || JSON.stringify(item)).slice(0, 1200),
    });
    onProjectChange(updated);
  }

  async function handleManualAdd(e) {
    e.preventDefault();
    if (!manualSnippet.trim() && !manualTitle.trim()) return;
    const updated = await api.addResearchItem(project.id, {
      source: 'agbrowse/manual',
      title: manualTitle.trim() || '직접 수집 자료',
      url: manualUrl.trim(),
      snippet: manualSnippet.trim(),
    });
    onProjectChange(updated);
    setManualTitle('');
    setManualUrl('');
    setManualSnippet('');
  }

  async function handleDeleteVault(itemId) {
    const updated = await api.deleteResearchItem(project.id, itemId);
    onProjectChange(updated);
  }

  function copyText(id, text) {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(''), 1500);
  }

  const agbrowseCmdRead = `agbrowse open "${agUrl}" && agbrowse text`;
  const agbrowseChatGptPrompt = `${settings?.cavemanMode ? '[핵심만 짧게] ' : ''}로그인된 크롬의 웹 ChatGPT 탭으로 이동해서 아래 작업을 처리해 줘:\n${agTask}`;

  return (
    <div className="space-y-6">
      {/* Stage Header & IP Ban Guard Banner */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-white">🔍 1단계. 소재·트렌드 찾기</h2>
          <p className="text-xs text-slate-400 mt-1">
            Agent-Reach로 공개 트렌드를 수집하고, 봇 차단 사이트·웹 ChatGPT는 agbrowse로 보완해 조사 노트에 모읍니다.
          </p>
        </div>
        <button
          onClick={handleDoctor}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-200 hover:border-sky-500/60 cursor-pointer self-start"
        >
          <Stethoscope className="h-3.5 w-3.5 text-sky-400" />
          agent-reach 채널 상태 점검
        </button>
      </div>

      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 flex items-start gap-3 text-xs text-amber-200">
        <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-semibold">IP 밴 방지 가드 활성화:</span> 한 번에 과도하게 긁으면 IP가 1시간 이상 차단될 수 있습니다.
          대시보드가 채널당 <span className="font-mono font-bold">{settings?.agentReachCooldownSec ?? 12}초 쿨다운</span>과 최대 15건 제한을 자동 적용합니다.
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-12">
        {/* Left: Agent-Reach + agbrowse */}
        <div className="space-y-6 xl:col-span-7">
          {/* Agent-Reach Runner */}
          <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-xs font-bold text-sky-300">
                  ⭐ Agent-Reach
                </span>
                <span className="text-xs text-slate-400">실시간 CLI 수집기</span>
              </div>
              <a
                href="https://github.com/Panniantong/Agent-Reach"
                target="_blank"
                rel="noreferrer"
                className="text-xs text-slate-400 hover:text-sky-300 inline-flex items-center gap-1"
              >
                GitHub <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <form onSubmit={(e) => handleRunAgentReach(e, false)} className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">플랫폼 채널</label>
                  <select
                    value={channel}
                    onChange={(e) => setChannel(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                  >
                    {CHANNELS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-400 mb-1">동작</label>
                  <select
                    value={action}
                    onChange={(e) => setAction(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                  >
                    {ACTIONS.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] text-slate-400 mb-1">수집 개수 (권장 ≤ 5)</label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={limit}
                    onChange={(e) => setLimit(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-sky-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={
                    action === 'read' || action === 'subtitle'
                      ? '읽어올 게시글/유튜브 URL 붙여넣기'
                      : '트렌드 검색어 입력 (예: AI video workflow, Remotion)'
                  }
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                  수집 실행
                </button>
              </div>
            </form>

            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 flex items-center justify-between gap-3">
                <span>{error}</span>
                {result?.rateGuard && (
                  <button
                    onClick={() => handleRunAgentReach(null, true)}
                    className="rounded bg-rose-500/20 px-2.5 py-1 text-[11px] font-semibold text-rose-100 hover:bg-rose-500/30 cursor-pointer shrink-0"
                  >
                    쿨다운 무시하고 실행
                  </button>
                )}
              </div>
            )}

            {doctorText && (
              <pre className="max-h-44 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 text-[11px] text-slate-300 font-mono whitespace-pre-wrap">
                {doctorText}
              </pre>
            )}

            {/* Agent-Reach Results */}
            {result?.items && result.items.length > 0 && (
              <div className="space-y-2.5 pt-2">
                <div className="text-xs font-semibold text-slate-300">
                  수집 결과 ({result.items.length}건) — 필요한 자료만 조사 노트에 저장하세요
                </div>
                <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                  {result.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 hover:border-slate-700"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-sm text-white truncate">
                            {item.title || item.url || `항목 #${idx + 1}`}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                            {item.author && <span>by {item.author}</span>}
                            {item.published_at && <span>· {item.published_at}</span>}
                            {item.url && (
                              <a
                                href={item.url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-sky-400 hover:underline inline-flex items-center gap-0.5"
                              >
                                원문 <ExternalLink className="h-2.5 w-2.5" />
                              </a>
                            )}
                          </div>
                        </div>
                        <button
                          onClick={() => handleSaveToVault(item)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 cursor-pointer shrink-0"
                        >
                          <BookmarkPlus className="h-3.5 w-3.5" />
                          노트 저장
                        </button>
                      </div>
                      {item.text && (
                        <p className="mt-2 text-xs text-slate-300 line-clamp-3 leading-relaxed">
                          {item.text}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {result?.rawText && (
              <pre className="max-h-56 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs text-slate-300 font-mono whitespace-pre-wrap">
                {result.rawText}
              </pre>
            )}
          </div>

          {/* agbrowse Chrome Automation Panel */}
          <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-xs font-bold text-indigo-300 inline-flex items-center gap-1">
                  <Chrome className="h-3.5 w-3.5" /> ⭐ agbrowse
                </span>
                <span className="text-xs text-slate-400">봇 차단 사이트 · 웹 ChatGPT 토큰 절감</span>
              </div>
              <a
                href="https://github.com/lidge-jun/agbrowse"
                target="_blank"
                rel="noreferrer"
                className="text-xs text-slate-400 hover:text-indigo-300 inline-flex items-center gap-1"
              >
                GitHub <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2">
                <div className="text-xs font-semibold text-slate-200">① 봇 차단 사이트 글 읽기 (디시/아카/나무위키)</div>
                <input
                  value={agUrl}
                  onChange={(e) => setAgUrl(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200 font-mono"
                />
                <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-950 px-2.5 py-2 border border-slate-800">
                  <code className="text-[11px] text-sky-300 truncate">{agbrowseCmdRead}</code>
                  <button
                    onClick={() => copyText('ag-read', agbrowseCmdRead)}
                    className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                  >
                    {copiedId === 'ag-read' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2">
                <div className="text-xs font-semibold text-slate-200">② 로그인 크롬 웹 ChatGPT (이미지·코드 다듬기)</div>
                <input
                  value={agTask}
                  onChange={(e) => setAgTask(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
                />
                <button
                  onClick={() => copyText('ag-gpt', agbrowseChatGptPrompt)}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-500/20 border border-indigo-500/35 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-500/30 cursor-pointer"
                >
                  {copiedId === 'ag-gpt' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  agbrowse 지시문 복사
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Research Vault */}
        <div className="xl:col-span-5 space-y-4">
          <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">
                  📚 프로젝트 조사 노트 ({project.researchItems?.length || 0}건)
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  여기에 모은 내용만 2단계 대본 작성 프롬프트의 근거 자료로 들어갑니다.
                </p>
              </div>
            </div>

            {/* Quick Manual Paste Form */}
            <form onSubmit={handleManualAdd} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2">
              <div className="text-[11px] font-semibold text-slate-300">agbrowse / 직접 조사 내용 붙여넣기</div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="출처 제목 (예: 나무위키 요약)"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder-slate-500"
                />
                <input
                  value={manualUrl}
                  onChange={(e) => setManualUrl(e.target.value)}
                  placeholder="URL (선택)"
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white placeholder-slate-500"
                />
              </div>
              <textarea
                rows={3}
                value={manualSnippet}
                onChange={(e) => setManualSnippet(e.target.value)}
                placeholder="확인된 팩트, 댓글 반응, 핵심 인용문을 붙여넣으세요..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-700 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                조사 노트에 추가
              </button>
            </form>

            {/* Saved Items */}
            <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
              {(project.researchItems || []).length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-800 py-10 text-center text-xs text-slate-500">
                  아직 저장된 조사 자료가 없습니다.<br />
                  왼쪽에서 Agent-Reach로 수집하거나 직접 붙여넣어 보세요.
                </div>
              ) : (
                project.researchItems.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span className="inline-block rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-mono text-sky-300 mb-1">
                          {item.source}
                        </span>
                        <div className="text-xs font-semibold text-white">{item.title}</div>
                      </div>
                      <button
                        onClick={() => handleDeleteVault(item.id)}
                        className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
                        title="삭제"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-300 whitespace-pre-wrap leading-relaxed">
                      {item.snippet}
                    </p>
                    {item.url && (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:underline break-all"
                      >
                        {item.url} <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
