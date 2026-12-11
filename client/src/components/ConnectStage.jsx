import React, { useEffect, useState } from 'react';
import {
  Bot,
  Globe,
  Laptop,
  Lock,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  Copy,
  Check,
  Power,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { api, setClientPin } from '../api.js';

export default function ConnectStage({ settings, onUpdateSettings, runtime, onRuntimeChanged }) {
  const [workerUrlInput, setWorkerUrlInput] = useState(runtime?.workerBaseUrl || '');
  const [workerMsg, setWorkerMsg] = useState('');
  const [providersData, setProvidersData] = useState(null);
  const [selectedProvider, setSelectedProvider] = useState(settings?.aiProvider || 'gemini');
  const [apiKeyInput, setApiKeyInput] = useState(settings?.aiApiKeys?.[settings?.aiProvider || 'gemini'] || '');
  const [modelInput, setModelInput] = useState(settings?.aiModels?.[settings?.aiProvider || 'gemini'] || '');
  const [ollamaUrl, setOllamaUrl] = useState(settings?.ollamaUrl || 'http://127.0.0.1:11434');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [savedAi, setSavedAi] = useState(false);

  // Tunnel & Home Mac state
  const [tunnel, setTunnel] = useState(null);
  const [tunnelBusy, setTunnelBusy] = useState(false);
  const [tunnelErr, setTunnelErr] = useState('');
  const [pinInput, setPinInput] = useState(settings?.accessPin || '');
  const [pinSaved, setPinSaved] = useState(false);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    api.getAiProviders().then(setProvidersData).catch(() => {});
    api.getTunnelStatus().then(setTunnel).catch(() => {});
  }, []);

  function handleSelectProvider(id) {
    setSelectedProvider(id);
    setApiKeyInput(settings?.aiApiKeys?.[id] || '');
    const spec = providersData?.providers?.find((p) => p.id === id);
    setModelInput(settings?.aiModels?.[id] || spec?.defaultModel || '');
    setTestResult(null);
  }

  async function handleSaveAi(e) {
    e.preventDefault();
    await onUpdateSettings({
      aiProvider: selectedProvider,
      aiApiKeys: { [selectedProvider]: apiKeyInput.trim() },
      aiModels: { [selectedProvider]: modelInput.trim() },
      ollamaUrl: ollamaUrl.trim(),
    });
    setSavedAi(true);
    setTimeout(() => setSavedAi(false), 1800);
  }

  async function handleTestAi() {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testAiConnection({
        provider: selectedProvider,
        apiKey: apiKeyInput.trim(),
        model: modelInput.trim(),
        ollamaUrl: ollamaUrl.trim(),
      });
      setTestResult({ ok: true, text: res.reply });
    } catch (err) {
      setTestResult({ ok: false, text: err.message });
    } finally {
      setTesting(false);
    }
  }

  async function handleConnectWorker(e) {
    e.preventDefault();
    setWorkerMsg('');
    const info = await api.setMacWorkerUrl(workerUrlInput);
    if (info.mode === 'remote-worker') {
      setWorkerMsg(`✓ 집 맥 워커 연결 성공: ${info.workerBaseUrl}`);
    } else if (!workerUrlInput.trim()) {
      setWorkerMsg('집 맥 워커 연결 해제 — Vercel 클라우드 단독 모드로 전환됨');
    } else {
      setWorkerMsg('워커 URL에 연결할 수 없어 클라우드 모드를 유지합니다. 집 맥 서버와 터널이 켜져 있는지 확인하세요.');
    }
    if (onRuntimeChanged) onRuntimeChanged();
  }

  async function handleSavePin(e) {
    e.preventDefault();
    const cleaned = pinInput.trim();
    await onUpdateSettings({ accessPin: cleaned });
    setClientPin(cleaned);
    setPinSaved(true);
    setTimeout(() => setPinSaved(false), 1800);
  }

  async function handleStartTunnel() {
    setTunnelBusy(true);
    setTunnelErr('');
    try {
      const res = await api.startTunnel();
      setTunnel(res);
    } catch (err) {
      setTunnelErr(err.message);
    } finally {
      setTunnelBusy(false);
    }
  }

  async function handleStopTunnel() {
    setTunnelBusy(true);
    try {
      const res = await api.stopTunnel();
      setTunnel(res);
    } finally {
      setTunnelBusy(false);
    }
  }

  function copyVal(key, text) {
    navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(''), 1500);
  }

  const providers = providersData?.providers || [];
  const activeSpec = providers.find((p) => p.id === selectedProvider);
  const ollamaModels = providersData?.ollama?.models || [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-white">🌐 AI 브레인(무료 API) &amp; Vercel · 집 맥 하이브리드 연결</h2>
        <p className="text-xs text-slate-400 mt-1">
          Vercel 웹사이트 단독으로 무료 AI·TTS·브라우저 렌더링을 바로 쓰고, 필요할 때 집 맥 워커 URL을 붙여 Voicebox·yt-dlp·mlx-whisper·Remotion까지 확장하세요.
        </p>
      </div>

      {/* Hybrid Mac Worker Connector (useful on Vercel!) */}
      <form
        onSubmit={handleConnectWorker}
        className="rounded-2xl border border-sky-500/35 bg-sky-500/5 p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">
              🔗 실행 모드 &amp; 집 맥 워커 연결 (현재:{' '}
              <span className="text-sky-300">
                {runtime?.mode === 'vercel-cloud'
                  ? 'Vercel 클라우드 단독 모드'
                  : runtime?.mode === 'remote-worker'
                    ? '집 맥 워커 원격 연결됨'
                    : '로컬 맥 서버 모드'}
              </span>
              )
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Vercel 주소로 접속한 상태에서 집 맥의 Cloudflare 터널 URL(예: <code className="text-sky-300">https://xxxx.trycloudflare.com</code>)을 넣으면 집 맥의 Voicebox·yt-dlp·mlx-whisper를 원격으로 바로 씁니다.
            </p>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={workerUrlInput}
            onChange={(e) => setWorkerUrlInput(e.target.value)}
            placeholder="비워두면 Vercel 클라우드 단독 모드 · 집 맥 터널 URL 입력 시 원격 워커 연결"
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-xs font-mono text-white"
          />
          <button
            type="submit"
            className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 cursor-pointer shrink-0"
          >
            워커 연결 / 전환
          </button>
        </div>
        {workerMsg && <div className="text-xs text-emerald-300">{workerMsg}</div>}
      </form>

      {/* SECTION 1: Free AI APIs & Ollama */}
      <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bot className="h-5 w-5 text-sky-400" />
            <div>
              <h3 className="text-base font-bold text-white">1. 무료 AI 브레인 연결 (대본·윤문 자동 생성용)</h3>
              <p className="text-xs text-slate-400">
                참고: ChatGPT Plus / Claude Pro 웹 구독은 API 크레딧이 별도입니다. 아래 <strong className="text-emerald-300">무료 API 티어</strong>나 <strong className="text-emerald-300">로컬 Ollama</strong>를 쓰면 0원으로 자동화할 수 있어요!
              </p>
            </div>
          </div>
        </div>

        {/* Provider Selector Cards */}
        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {providers.map((p) => {
            const selected = selectedProvider === p.id;
            const configured = p.id === 'ollama' ? providersData?.ollama?.reachable : Boolean(settings?.aiApiKeys?.[p.id]);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectProvider(p.id)}
                className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  selected
                    ? 'border-sky-400 bg-sky-500/10'
                    : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-white">{p.name}</span>
                  {p.freeTier ? (
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 shrink-0">
                      무료 지원
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400 shrink-0">
                      유료 API
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400 leading-relaxed">{p.note}</p>
                <div className="mt-2 flex items-center justify-between text-[10px]">
                  <span className={configured ? 'text-emerald-400 font-semibold' : 'text-slate-500'}>
                    {configured ? '✓ 설정/연결됨' : '미설정'}
                  </span>
                  {settings?.aiProvider === p.id && (
                    <span className="text-sky-400 font-bold">현재 기본 AI</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Provider Config Form */}
        {activeSpec && (
          <form onSubmit={handleSaveAi} className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold text-sky-300">{activeSpec.name} 설정</div>
              <a
                href={activeSpec.signupUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-sky-500/15 border border-sky-500/30 px-3 py-1 text-xs font-semibold text-sky-300 hover:bg-sky-500/25"
              >
                {activeSpec.id === 'ollama' ? 'Ollama Mac 다운로드' : '무료 API 키 발급 페이지 열기'}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <div className="grid gap-3 md:grid-cols-12">
              {selectedProvider === 'ollama' ? (
                <div className="md:col-span-6">
                  <label className="block text-[11px] text-slate-400 mb-1">Ollama 로컬 서버 주소</label>
                  <input
                    value={ollamaUrl}
                    onChange={(e) => setOllamaUrl(e.target.value)}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
              ) : (
                <div className="md:col-span-6">
                  <label className="block text-[11px] text-slate-400 mb-1">API 키 (내 맥 data/settings.json에만 안전하게 저장)</label>
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="발급받은 API 키를 붙여넣으세요"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-white"
                  />
                </div>
              )}

              <div className="md:col-span-6">
                <label className="block text-[11px] text-slate-400 mb-1">사용할 모델</label>
                <div className="flex gap-2">
                  <input
                    value={modelInput}
                    onChange={(e) => setModelInput(e.target.value)}
                    list="model-suggestions"
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-mono text-white"
                  />
                  <datalist id="model-suggestions">
                    {(selectedProvider === 'ollama' && ollamaModels.length > 0
                      ? ollamaModels
                      : activeSpec.models || []
                    ).map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-sky-400 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {savedAi ? '기본 AI로 저장됨 ✓' : '저장하고 기본 AI로 활성화'}
              </button>
              <button
                type="button"
                onClick={handleTestAi}
                disabled={testing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-sky-500 cursor-pointer"
              >
                {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                연결 테스트
              </button>
            </div>

            {testResult && (
              <div
                className={`rounded-lg border p-3 text-xs flex items-start gap-2 ${
                  testResult.ok
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-500/10 text-rose-200'
                }`}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                )}
                <span>{testResult.text}</span>
              </div>
            )}
          </form>
        )}
      </div>

      {/* SECTION 2: Home Mac Migration & Remote Website Access */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Remote Access / Cloudflare Tunnel / PIN */}
        <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-indigo-400" />
            <div>
              <h3 className="text-base font-bold text-white">2. 어디서나 웹사이트로 원격 접속 (터널 + PIN 잠금)</h3>
              <p className="text-xs text-slate-400">
                집 맥에서 이 서버를 켜 두고 Cloudflare 터널을 열면 밖에서 다른 맥·폰으로도 바로 접속해 영상을 뽑을 수 있어요.
              </p>
            </div>
          </div>

          {/* LAN URLs */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-1.5">
            <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Wifi className="h-3.5 w-3.5 text-sky-400" /> 같은 와이파이(집 내부) 접속 주소 ({tunnel?.hostname || 'Mac'})
            </div>
            {(tunnel?.lanUrls || []).length > 0 ? (
              tunnel.lanUrls.map((u) => (
                <div key={u} className="flex items-center justify-between gap-2 rounded bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-sky-300">
                  <span>{u}</span>
                  <button onClick={() => copyVal(u, u)} className="text-slate-400 hover:text-white cursor-pointer">
                    {copied === u ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
              ))
            ) : (
              <div className="text-xs font-mono text-slate-400">http://127.0.0.1:3847</div>
            )}
          </div>

          {/* Security PIN */}
          <form onSubmit={handleSavePin} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2">
            <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
              <Lock className="h-3.5 w-3.5 text-amber-400" /> 외부 접속 보호용 PIN 비밀번호 (선택)
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="비워두면 잠금 없음 · 설정 시 접속할 때 PIN 입력"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
              />
              <button
                type="submit"
                className="rounded-lg bg-amber-400/20 border border-amber-400/40 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-400/30 cursor-pointer"
              >
                {pinSaved ? '적용됨 ✓' : 'PIN 저장'}
              </button>
            </div>
          </form>

          {/* Cloudflare Quick Tunnel */}
          <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="text-xs font-bold text-indigo-200">외부 HTTPS 웹사이트 주소 발급 (Cloudflare Tunnel)</div>
              <span className="text-[11px] font-mono text-slate-400">
                {tunnel?.cloudflaredInstalled ? 'cloudflared 설치됨 ✓' : 'brew install cloudflared 필요'}
              </span>
            </div>

            {tunnel?.publicUrl ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-950 border border-emerald-500/40 px-3 py-2">
                  <a
                    href={tunnel.publicUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs font-mono text-emerald-300 hover:underline truncate"
                  >
                    {tunnel.publicUrl}
                  </a>
                  <button onClick={() => copyVal('tunnel', tunnel.publicUrl)} className="text-slate-400 hover:text-white cursor-pointer shrink-0">
                    {copied === 'tunnel' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <button
                  onClick={handleStopTunnel}
                  disabled={tunnelBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-500/20 border border-rose-500/35 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                >
                  <Power className="h-3.5 w-3.5" /> 외부 접속 터널 닫기
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  onClick={handleStartTunnel}
                  disabled={tunnelBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3.5 py-2 text-xs font-bold text-white hover:bg-indigo-400 disabled:opacity-50 cursor-pointer"
                >
                  {tunnelBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Globe className="h-3.5 w-3.5" />}
                  원클릭 외부 접속 URL 열기
                </button>
                {!tunnel?.cloudflaredInstalled && (
                  <div className="text-[11px] font-mono text-slate-400">
                    최초 1회 설치: <code className="text-sky-300">brew install cloudflared</code>
                  </div>
                )}
              </div>
            )}

            {tunnelErr && <div className="text-xs text-rose-300">{tunnelErr}</div>}
          </div>
        </div>

        {/* Home Mac Portability Guide */}
        <div className="rounded-2xl border border-slate-800 bg-[#0d121c] p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Laptop className="h-5 w-5 text-emerald-400" />
            <div>
              <h3 className="text-base font-bold text-white">3. 집에 있는 맥에서도 똑같이 돌리기 (이식 가이드)</h3>
              <p className="text-xs text-slate-400">
                모든 경로가 자동 감지되도록 만들어 두어서, 폴더만 집 맥으로 옮기면 명령 한 줄로 끝납니다.
              </p>
            </div>
          </div>

          <ol className="space-y-3 text-xs text-slate-300">
            <li className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-1.5">
              <div className="font-bold text-white">STEP 1. creator-os 폴더를 집 맥으로 복사 (AirDrop / iCloud / GitHub)</div>
              <p className="text-[11px] text-slate-400">
                <code className="text-sky-300">node_modules</code> 빼고 복사하거나, 비공개 GitHub 저장소에 올려 집 맥에서 clone 하세요.
              </p>
            </li>

            <li className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-1.5">
              <div className="font-bold text-white">STEP 2. 집 맥에서 최초 1회 자동 세팅 실행</div>
              <div className="flex items-center justify-between gap-2 rounded bg-slate-950 px-2.5 py-2 font-mono text-[11px] text-emerald-300">
                <span>cd creator-os &amp;&amp; ./setup-mac.sh</span>
                <button
                  onClick={() => copyVal('setup', 'cd creator-os && ./setup-mac.sh')}
                  className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                >
                  {copied === 'setup' ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Node, uv, ffmpeg, yt-dlp, edge-tts, agent-reach, mlx-whisper(Apple Silicon)까지 한 번에 자동 설치하고 바로 서버를 켭니다.
              </p>
            </li>

            <li className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-1.5">
              <div className="font-bold text-white">STEP 3. 다음부터는 더블클릭 한 번으로 실행!</div>
              <p className="text-[11px] text-slate-400">
                폴더 안의 <code className="text-sky-300">start-creator-os.command</code> 파일을 더블클릭하면 서버와 브라우저가 자동으로 열립니다.
              </p>
            </li>
          </ol>
        </div>
      </div>
    </div>
  );
}
