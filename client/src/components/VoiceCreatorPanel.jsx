import React, { useRef, useState } from 'react';
import {
  Sparkles,
  Mic,
  Square,
  Upload,
  Volume2,
  Save,
  Trash2,
  Loader2,
  CheckCircle2,
  Wand2,
  Sliders,
} from 'lucide-react';
import { api } from '../api.js';
import { EDGE_VOICES } from '../data/toolCatalog.js';

const RECIPES = [
  {
    label: '🎙️ 중저음 지식 유튜버',
    name: '중저음 지식 유튜버',
    baseVoice: 'ko-KR-InJoonNeural',
    formantShift: 0.94,
    pitchHz: -4,
    ratePct: 5,
    bassDb: 4,
    trebleDb: 2,
    compressor: true,
    trimBreath: true,
  },
  {
    label: '⚡ 쇼츠·스포츠 해설',
    name: '텐션 쇼츠 해설자',
    baseVoice: 'ko-KR-InJoonNeural',
    formantShift: 1.02,
    pitchHz: 3,
    ratePct: 12,
    bassDb: 2,
    trebleDb: 4,
    compressor: true,
    trimBreath: true,
  },
  {
    label: '🌙 심야 라디오 차분함',
    name: '심야 라디오 보이스',
    baseVoice: 'ko-KR-HyunsuMultilingualNeural',
    formantShift: 0.92,
    pitchHz: -6,
    ratePct: -4,
    bassDb: 6,
    trebleDb: -1,
    compressor: true,
    trimBreath: true,
  },
  {
    label: '📺 또렷한 다큐 여성',
    name: '또렷한 다큐 아나운서',
    baseVoice: 'ko-KR-SunHiNeural',
    formantShift: 0.96,
    pitchHz: -2,
    ratePct: 3,
    bassDb: 2,
    trebleDb: 3,
    compressor: true,
    trimBreath: true,
  },
  {
    label: '✨ 경쾌한 리뷰어',
    name: '경쾌한 리뷰 보이스',
    baseVoice: 'ko-KR-SunHiNeural',
    formantShift: 1.05,
    pitchHz: 4,
    ratePct: 10,
    bassDb: 0,
    trebleDb: 4,
    compressor: true,
    trimBreath: true,
  },
];

const SAMPLE_READ_TEXT =
  '안녕하세요. 지금 제가 직접 녹음한 목소리로 나만의 AI 채널 보이스를 만들고 있습니다. 숨소리 없이 첫 음절부터 또렷하게, 평소 영상에서 말하는 톤 그대로 읽어보겠습니다.';

export default function VoiceCreatorPanel({
  customVoices,
  onVoicesUpdated,
  onApplyVoiceToAll,
  vbConnected,
}) {
  const [creatorTab, setCreatorTab] = useState('design');

  // Design studio controls
  const [voiceName, setVoiceName] = useState('내 채널 시그니처 보이스');
  const [baseVoice, setBaseVoice] = useState('ko-KR-InJoonNeural');
  const [formantShift, setFormantShift] = useState(0.94);
  const [pitchHz, setPitchHz] = useState(-4);
  const [ratePct, setRatePct] = useState(6);
  const [bassDb, setBassDb] = useState(4);
  const [trebleDb, setTrebleDb] = useState(2);
  const [compressor, setCompressor] = useState(true);
  const [trimBreath, setTrimBreath] = useState(true);
  const [designPrompt, setDesignPrompt] = useState('숨소리 없이 첫 음절부터 바로');
  const [testText, setTestText] = useState(
    '이 종목에서는 상대 다리를 단 한 번도 잡을 수 없습니다. 나만의 채널 목소리 어떤가요?'
  );

  const [previewUrl, setPreviewUrl] = useState('');
  const [previewBusy, setPreviewBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  // Mic Recording & Upload state
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [recordedBlobUrl, setRecordedBlobUrl] = useState('');
  const [sampleBase64, setSampleBase64] = useState('');
  const [sampleExt, setSampleExt] = useState('webm');
  const [sampleTranscript, setSampleTranscript] = useState(SAMPLE_READ_TEXT);

  const mediaRecorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);

  function applyRecipe(r) {
    setVoiceName(r.name);
    setBaseVoice(r.baseVoice);
    setFormantShift(r.formantShift);
    setPitchHz(r.pitchHz);
    setRatePct(r.ratePct);
    setBassDb(r.bassDb);
    setTrebleDb(r.trebleDb);
    setCompressor(r.compressor);
    setTrimBreath(r.trimBreath);
    setNotice(`"${r.name}" 프리셋 적용됨 — 미리듣기를 눌러 들어보세요!`);
  }

  async function handlePreview() {
    setPreviewBusy(true);
    setError('');
    try {
      const res = await api.previewCustomVoice({
        text: testText,
        customVoice: {
          mode: 'custom-studio',
          baseVoice,
          formantShift,
          pitchHz,
          ratePct,
          bassDb,
          trebleDb,
          compressor,
          trimBreath,
        },
      });
      setPreviewUrl(res.url);
    } catch (err) {
      setError(err.message);
    } finally {
      setPreviewBusy(false);
    }
  }

  async function startRecording() {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedBlobUrl(url);
        setSampleExt((mr.mimeType || '').includes('mp4') ? 'm4a' : 'webm');
        const reader = new FileReader();
        reader.onloadend = () => {
          setSampleBase64(String(reader.result || ''));
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
      setRecSeconds(0);
      timerRef.current = setInterval(() => setRecSeconds((s) => s + 1), 1000);
    } catch (err) {
      setError(`마이크 접근 실패: ${err.message} (브라우저 마이크 권한을 허용하거나 아래 파일 업로드를 이용하세요)`);
    }
  }

  function stopRecording() {
    if (timerRef.current) clearInterval(timerRef.current);
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
  }

  function handleFileUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    const ext = file.name.split('.').pop()?.toLowerCase() || 'wav';
    setSampleExt(ext);
    setRecordedBlobUrl(URL.createObjectURL(file));
    const reader = new FileReader();
    reader.onloadend = () => setSampleBase64(String(reader.result || ''));
    reader.readAsDataURL(file);
  }

  async function handleSaveVoice(e) {
    e.preventDefault();
    if (!voiceName.trim()) {
      setError('목소리 이름을 입력하세요.');
      return;
    }
    if (creatorTab === 'clone' && !sampleBase64) {
      setError('먼저 마이크로 목소리를 녹음하거나 음성 파일을 올려주세요.');
      return;
    }
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await api.createCustomVoice({
        name: voiceName.trim(),
        mode: creatorTab === 'clone' ? 'cloned-sample' : 'custom-studio',
        baseVoice,
        formantShift,
        pitchHz,
        ratePct,
        bassDb,
        trebleDb,
        compressor,
        trimBreath,
        designPrompt,
        sampleTranscript: creatorTab === 'clone' ? sampleTranscript : '',
        sampleAudioBase64: creatorTab === 'clone' ? sampleBase64 : '',
        sampleExt,
        previewText: testText,
      });
      onVoicesUpdated(res.voices);
      setNotice(
        res.voice.voiceboxSynced
          ? `"${res.voice.name}" 저장 & Voicebox 클로닝 프로필 자동 등록 완료!`
          : `"${res.voice.name}" 저장 완료! 아래에서 바로 영상 전체에 적용할 수 있어요.`
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteVoice(id) {
    const res = await api.deleteCustomVoice(id);
    onVoicesUpdated(res.voices);
  }

  return (
    <div className="rounded-2xl border border-sky-500/35 bg-gradient-to-br from-[#0e1628] via-[#0c1220] to-[#090d16] p-5 space-y-5">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/15 border border-sky-500/30 px-2.5 py-0.5 text-[11px] font-bold text-sky-300">
            <Sparkles className="h-3 w-3" /> VOICE CREATOR LAB
          </div>
          <h3 className="mt-1 text-base font-extrabold text-white">
            나만의 목소리 직접 생성하기 (디자인 &amp; 내 목소리 녹음)
          </h3>
          <p className="text-xs text-slate-400">
            음색·굵기·방송국 EQ를 조합해 나만의 채널 보이스를 지금 바로 만들거나, 마이크로 내 목소리를 녹음해 저장하세요.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-slate-700/80 bg-slate-900 p-1 self-start">
          <button
            type="button"
            onClick={() => setCreatorTab('design')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              creatorTab === 'design' ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            시그니처 보이스 디자인
          </button>
          <button
            type="button"
            onClick={() => setCreatorTab('clone')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              creatorTab === 'clone' ? 'bg-sky-500 text-slate-950' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Mic className="h-3.5 w-3.5" />
            내 목소리 직접 녹음·업로드
          </button>
        </div>
      </div>

      <form onSubmit={handleSaveVoice} className="space-y-4">
        {creatorTab === 'design' ? (
          <>
            {/* Quick Recipes */}
            <div className="flex flex-wrap gap-2">
              {RECIPES.map((r) => (
                <button
                  key={r.label}
                  type="button"
                  onClick={() => applyRecipe(r)}
                  className="rounded-lg border border-slate-700/80 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-200 hover:border-sky-400 hover:text-sky-200 cursor-pointer"
                >
                  {r.label}
                </button>
              ))}
            </div>

            {/* Sliders Grid */}
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">베이스 화자</label>
                <select
                  value={baseVoice}
                  onChange={(e) => setBaseVoice(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white"
                >
                  {EDGE_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400">음색 굵기 (성대 포먼트)</span>
                  <span className="font-mono text-sky-300">
                    {formantShift < 0.98 ? '중저음/묵직' : formantShift > 1.02 ? '밝음/젊음' : '표준'} ({formantShift}x)
                  </span>
                </div>
                <input
                  type="range"
                  min="0.86"
                  max="1.14"
                  step="0.01"
                  value={formantShift}
                  onChange={(e) => setFormantShift(Number(e.target.value))}
                  className="w-full accent-sky-400"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400">음높이 (Pitch)</span>
                  <span className="font-mono text-sky-300">{pitchHz >= 0 ? `+${pitchHz}` : pitchHz} Hz</span>
                </div>
                <input
                  type="range"
                  min="-12"
                  max="12"
                  step="1"
                  value={pitchHz}
                  onChange={(e) => setPitchHz(Number(e.target.value))}
                  className="w-full accent-sky-400"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400">말하기 속도 (Tempo)</span>
                  <span className="font-mono text-sky-300">{ratePct >= 0 ? `+${ratePct}` : ratePct}%</span>
                </div>
                <input
                  type="range"
                  min="-20"
                  max="25"
                  step="1"
                  value={ratePct}
                  onChange={(e) => setRatePct(Number(e.target.value))}
                  className="w-full accent-sky-400"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400">라디오 저음 부스트 (Bass)</span>
                  <span className="font-mono text-sky-300">{bassDb >= 0 ? `+${bassDb}` : bassDb} dB</span>
                </div>
                <input
                  type="range"
                  min="-4"
                  max="9"
                  step="1"
                  value={bassDb}
                  onChange={(e) => setBassDb(Number(e.target.value))}
                  className="w-full accent-sky-400"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-slate-400">발음 명료도 (Treble)</span>
                  <span className="font-mono text-sky-300">{trebleDb >= 0 ? `+${trebleDb}` : trebleDb} dB</span>
                </div>
                <input
                  type="range"
                  min="-4"
                  max="8"
                  step="1"
                  value={trebleDb}
                  onChange={(e) => setTrebleDb(Number(e.target.value))}
                  className="w-full accent-sky-400"
                />
              </div>

              <div className="md:col-span-2 lg:col-span-3 flex flex-wrap items-center gap-5 pt-1 text-xs text-slate-300">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={compressor}
                    onChange={(e) => setCompressor(e.target.checked)}
                    className="accent-sky-500"
                  />
                  방송국 보컬 컴프레서 (일정한 음압·마이크 울림감)
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={trimBreath}
                    onChange={(e) => setTrimBreath(e.target.checked)}
                    className="accent-sky-500"
                  />
                  첫 음절 숨소리/무음 자동 컷
                </label>
              </div>
            </div>

            {/* Instant Audition Row */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-2.5">
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  value={testText}
                  onChange={(e) => setTestText(e.target.value)}
                  placeholder="미리 들어볼 문장을 입력하세요"
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={handlePreview}
                  disabled={previewBusy}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-500 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-400 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {previewBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Volume2 className="h-3.5 w-3.5" />}
                  지금 목소리 미리듣기
                </button>
              </div>
              {previewUrl && (
                <audio key={previewUrl} controls autoPlay src={previewUrl} className="w-full h-9" />
              )}
            </div>
          </>
        ) : (
          /* TAB 2: Browser Mic Recording / Upload Voice Cloning */
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4 space-y-4">
            <div className="rounded-lg border border-sky-500/25 bg-sky-500/5 p-3 text-xs text-slate-300 space-y-1">
              <div className="font-bold text-sky-300">📖 녹음할 때 아래 문장을 10~15초 동안 평소 말투로 읽어주세요</div>
              <textarea
                rows={2}
                value={sampleTranscript}
                onChange={(e) => setSampleTranscript(e.target.value)}
                className="w-full mt-1 rounded border border-slate-700 bg-slate-900 p-2 text-xs text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {!recording ? (
                <button
                  type="button"
                  onClick={startRecording}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-400 cursor-pointer"
                >
                  <Mic className="h-4 w-4" />
                  마이크로 내 목소리 녹음 시작
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopRecording}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white animate-pulse cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  녹음 중지 ({recSeconds}초)
                </button>
              )}

              <label className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:border-sky-500 cursor-pointer">
                <Upload className="h-4 w-4 text-sky-400" />
                이미 녹음한 파일 업로드 (MP3/WAV/M4A)
                <input type="file" accept="audio/*" onChange={handleFileUpload} className="hidden" />
              </label>

              <span className="text-[11px] text-slate-400">
                {vbConnected
                  ? '✓ Voicebox 연결됨 — 저장 시 클로닝 프로필로 자동 등록됩니다!'
                  : 'Voicebox 미실행 시에도 녹음 파일이 안전하게 저장됩니다.'}
              </span>
            </div>

            {recordedBlobUrl && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-emerald-400">✓ 녹음/업로드 완료 — 재생해서 확인하세요</div>
                <audio controls src={recordedBlobUrl} className="w-full h-9" />
              </div>
            )}

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">톤 지시문 (Voicebox/Qwen3-TTS용)</label>
              <input
                value={designPrompt}
                onChange={(e) => setDesignPrompt(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
              />
            </div>
          </div>
        )}

        {/* Save Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <input
            value={voiceName}
            onChange={(e) => setVoiceName(e.target.value)}
            placeholder="저장할 나만의 목소리 이름 (예: 내 채널 메인 목소리)"
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-semibold text-white focus:border-sky-400 focus:outline-none"
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-sky-400 to-emerald-400 px-5 py-2.5 text-xs font-extrabold text-slate-950 hover:from-sky-300 hover:to-emerald-300 disabled:opacity-50 cursor-pointer shrink-0"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            나만의 목소리로 저장
          </button>
        </div>

        {notice && (
          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}
      </form>

      {/* Saved Custom Voices Gallery */}
      {customVoices.length > 0 && (
        <div className="pt-3 border-t border-slate-800 space-y-2.5">
          <div className="text-xs font-bold text-slate-300">
            ⭐ 저장된 나만의 목소리 ({customVoices.length}개)
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {customVoices.map((v) => (
              <div
                key={v.id}
                className="rounded-xl border border-slate-800 bg-slate-900/75 p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-white flex items-center gap-1.5">
                      <span>{v.name}</span>
                      <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                        {v.mode === 'cloned-sample'
                          ? v.voiceboxSynced
                            ? 'Voicebox 클로닝'
                            : '녹음 프로필'
                          : `포먼트 ${v.formantShift}x · ${v.pitchHz >= 0 ? '+' : ''}${v.pitchHz}Hz`}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onApplyVoiceToAll(v)}
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-500/20 border border-sky-500/40 px-2.5 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/30 cursor-pointer"
                    >
                      <Wand2 className="h-3 w-3" /> 전체 문장 적용
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteVoice(v.id)}
                      className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {(v.previewUrl || v.sampleUrl || v.previewFile || v.sampleFile) && (
                  <audio
                    controls
                    src={
                      v.previewUrl ||
                      v.sampleUrl ||
                      api.resolveAssetUrl(`/voices/${v.previewFile || v.sampleFile}`)
                    }
                    className="w-full h-8"
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
