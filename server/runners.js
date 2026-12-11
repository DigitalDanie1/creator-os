import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { EXTENDED_PATH, INSTALL_COMMANDS } from './tools.js';

const execFileAsync = promisify(execFile);

const logSubscribers = new Set();
const recentLogs = [];
const MAX_LOGS = 250;

// Track per-channel last call time to prevent Agent-Reach IP bans
const lastChannelCallAt = new Map();

export function emitLog(source, message, level = 'info') {
  const entry = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    ts: new Date().toISOString(),
    source,
    level,
    message: String(message),
  };
  recentLogs.push(entry);
  if (recentLogs.length > MAX_LOGS) recentLogs.shift();
  for (const res of logSubscribers) {
    try {
      res.write(`data: ${JSON.stringify(entry)}\n\n`);
    } catch {
      logSubscribers.delete(res);
    }
  }
}

export function subscribeLogs(res) {
  logSubscribers.add(res);
  return () => logSubscribers.delete(res);
}

export function getRecentLogs() {
  return recentLogs;
}

function runProcess(cmd, args, { cwd, source = cmd, timeoutMs = 180000 } = {}) {
  return new Promise((resolve, reject) => {
    emitLog(source, `$ ${cmd} ${args.join(' ')}`, 'cmd');
    const child = spawn(cmd, args, {
      cwd,
      env: { ...process.env, PATH: EXTENDED_PATH, PYTHONIOENCODING: 'utf-8' },
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      const text = chunk.toString('utf-8');
      stdout += text;
      const lines = text.split('\n').filter(Boolean);
      for (const l of lines.slice(-6)) {
        emitLog(source, l.slice(0, 400), 'stdout');
      }
    });

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf-8');
      stderr += text;
      const lines = text.split('\n').filter(Boolean);
      for (const l of lines.slice(-6)) {
        emitLog(source, l.slice(0, 400), 'stderr');
      }
    });

    child.on('error', (err) => {
      clearTimeout(timer);
      emitLog(source, `실행 오류: ${err.message}`, 'error');
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        const err = new Error(`시간 초과 (${Math.round(timeoutMs / 1000)}초)`);
        emitLog(source, err.message, 'error');
        return reject(err);
      }
      if (code === 0) {
        emitLog(source, `완료 (exit 0)`, 'success');
        resolve({ stdout, stderr, code });
      } else {
        const err = new Error(stderr.trim() || stdout.trim() || `Process exited with code ${code}`);
        err.stdout = stdout;
        err.stderr = stderr;
        err.code = code;
        emitLog(source, `실패 (exit ${code}): ${err.message.slice(0, 240)}`, 'error');
        reject(err);
      }
    });
  });
}

export async function probeDurationSec(filePath) {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        filePath,
      ],
      { env: { ...process.env, PATH: EXTENDED_PATH }, timeout: 5000 }
    );
    const val = parseFloat(stdout.trim());
    if (Number.isFinite(val)) return Math.round(val * 100) / 100;
  } catch {
    // fallback to parsing ffmpeg -i stderr when ffprobe is not installed
  }

  try {
    await execFileAsync('ffmpeg', ['-i', filePath], {
      env: { ...process.env, PATH: EXTENDED_PATH },
      timeout: 5000,
    });
  } catch (err) {
    const text = `${err.stderr || ''}\n${err.stdout || ''}`;
    const match = text.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
    if (match) {
      const secs = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
      if (Number.isFinite(secs)) return Math.round(secs * 100) / 100;
    }
  }
  return null;
}

export async function runAgentReach({
  channel = 'youtube',
  action = 'search',
  query = '',
  url = '',
  limit = 5,
  cooldownSec = 12,
  bypassCooldown = false,
}) {
  const now = Date.now();
  const key = action === 'read' ? 'read' : channel;
  const last = lastChannelCallAt.get(key) || 0;
  const elapsedSec = (now - last) / 1000;

  if (!bypassCooldown && elapsedSec < cooldownSec) {
    const waitSec = Math.ceil(cooldownSec - elapsedSec);
    return {
      ok: false,
      rateGuard: true,
      waitSec,
      error: `IP 밴 방지 쿨다운 중입니다. ${waitSec}초 후 다시 시도하세요 (동일 채널 연속 크롤링 제한).`,
    };
  }

  lastChannelCallAt.set(key, now);

  const safeLimit = Math.max(1, Math.min(15, Number(limit) || 5));
  let args = [];
  if (action === 'read' && url) {
    args = ['read', url];
  } else if (action === 'hot') {
    args = [channel, 'hot', '--limit', String(safeLimit)];
  } else if (action === 'subtitle' && (url || query)) {
    args = [channel, 'subtitle', url || query];
  } else {
    args = [channel, action, query || url, '--limit', String(safeLimit)];
  }

  try {
    const { stdout } = await runProcess('agent-reach', args, {
      source: 'agent-reach',
      timeoutMs: 90000,
    });
    const lines = stdout.trim().split('\n').filter(Boolean);
    const lastLine = lines[lines.length - 1] || '{}';
    try {
      const parsed = JSON.parse(lastLine);
      return parsed;
    } catch {
      return { ok: true, items: [], rawText: stdout.trim() };
    }
  } catch (err) {
    const raw = (err.stdout || '').trim();
    if (raw) {
      const lines = raw.split('\n').filter(Boolean);
      try {
        return JSON.parse(lines[lines.length - 1]);
      } catch {
        // fall through
      }
    }
    return {
      ok: false,
      error: { code: 'EXEC_ERROR', message: err.message },
    };
  }
}

export async function runAgentReachDoctor() {
  try {
    const { stdout } = await runProcess('agent-reach', ['doctor', '--text'], {
      source: 'agent-reach',
      timeoutMs: 30000,
    });
    return { ok: true, output: stdout };
  } catch (err) {
    return { ok: false, output: err.stdout || err.message };
  }
}

export async function runEdgeTts({ text, voice = 'ko-KR-SunHiNeural', rate = '+0%', pitch = '+0Hz', outputPath }) {
  const args = [
    '--voice',
    voice,
    '--rate',
    rate,
    '--pitch',
    pitch,
    '--text',
    text,
    '--write-media',
    outputPath,
  ];
  await runProcess('edge-tts', args, { source: 'edge-tts', timeoutMs: 60000 });
  const durationSec = await probeDurationSec(outputPath);
  return { outputPath, durationSec };
}

/**
 * Custom Signature Voice Synthesizer:
 * Uses edge-tts base + real studio ffmpeg vocal DSP chain (formant/timbre shift, EQ, compressor, breath trim)
 * OR routes to local Voicebox cloning when configured and reachable.
 */
export async function runCustomVoiceTts({ customVoice, text, outputPath, voiceboxUrl }) {
  // If user chose Voicebox cloned profile and Voicebox is reachable, use it directly
  if (customVoice.mode === 'cloned-sample' && customVoice.voiceboxProfileId && voiceboxUrl) {
    try {
      return await runVoiceboxTts({
        baseUrl: voiceboxUrl,
        profileId: customVoice.voiceboxProfileId,
        text,
        seed: customVoice.seed ?? 42,
        instruction: customVoice.designPrompt || '숨소리 없이 첫 음절부터 바로',
        outputPath,
      });
    } catch (err) {
      emitLog('voice-lab', `Voicebox 미응답으로 스튜디오 커스텀 엔진으로 대체: ${err.message}`, 'stderr');
    }
  }

  const rawPath = `${outputPath}.raw.mp3`;
  const rateNum = Math.max(-35, Math.min(45, Number(customVoice.ratePct) || 0));
  const pitchNum = Math.max(-20, Math.min(20, Number(customVoice.pitchHz) || 0));
  const rateStr = `${rateNum >= 0 ? '+' : ''}${rateNum}%`;
  const pitchStr = `${pitchNum >= 0 ? '+' : ''}${pitchNum}Hz`;

  try {
    await runEdgeTts({
      text,
      voice: customVoice.baseVoice || 'ko-KR-InJoonNeural',
      rate: rateStr,
      pitch: pitchStr,
      outputPath: rawPath,
    });

    const filters = [];

    // 1. Trim leading breath / dead air so first syllable hits immediately
    if (customVoice.trimBreath !== false) {
      filters.push('silenceremove=start_periods=1:start_duration=0.02:start_threshold=-42dB');
    }

    // 2. Vocal tract / formant timbre shaping (keeps speaking tempo intact!)
    const formant = Math.max(0.84, Math.min(1.18, Number(customVoice.formantShift) || 1.0));
    if (Math.abs(formant - 1.0) > 0.005) {
      const targetRate = Math.round(44100 * formant);
      const tempoFix = (1 / formant).toFixed(4);
      filters.push(`aresample=44100,asetrate=${targetRate},aresample=44100,atempo=${tempoFix}`);
    } else {
      filters.push('aresample=44100');
    }

    // 3. Broadcast studio EQ (warmth / crispness / rumble removal)
    filters.push('highpass=f=70');
    const bassDb = Math.max(-8, Math.min(12, Number(customVoice.bassDb) || 0));
    const trebleDb = Math.max(-8, Math.min(12, Number(customVoice.trebleDb) || 0));
    if (bassDb !== 0) filters.push(`bass=g=${bassDb}:f=140`);
    if (trebleDb !== 0) filters.push(`treble=g=${trebleDb}:f=3200`);

    // 4. Broadcast vocal compressor for punchy, consistent YouTube narration
    if (customVoice.compressor !== false) {
      filters.push('acompressor=threshold=-18dB:ratio=3.2:attack=12:release=140:makeup=3');
    }

    await runProcess(
      'ffmpeg',
      ['-y', '-i', rawPath, '-af', filters.join(','), '-ar', '44100', '-b:a', '192k', outputPath],
      { source: 'voice-lab', timeoutMs: 60000 }
    );

    const durationSec = await probeDurationSec(outputPath);
    return { outputPath, durationSec };
  } finally {
    if (fs.existsSync(rawPath)) fs.unlinkSync(rawPath);
  }
}

export async function convertUploadedSampleToWav(inputPath, outputWavPath) {
  await runProcess(
    'ffmpeg',
    ['-y', '-i', inputPath, '-ac', '1', '-ar', '24000', '-af', 'highpass=f=70', outputWavPath],
    { source: 'voice-lab', timeoutMs: 60000 }
  );
  const durationSec = await probeDurationSec(outputWavPath);
  return { outputWavPath, durationSec };
}

export async function tryRegisterVoiceboxProfile({ baseUrl, name, wavPath, referenceText }) {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${cleanBase}/profiles`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, language: 'ko', description: referenceText || '' }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return { synced: false, reason: `HTTP ${res.status}` };
    const created = await res.json();
    const profileId = created.id || created.profile_id;
    if (!profileId) return { synced: false, reason: 'No profile id returned' };

    // Upload sample audio to profile if supported
    if (wavPath && fs.existsSync(wavPath)) {
      const form = new FormData();
      const blob = new Blob([fs.readFileSync(wavPath)], { type: 'audio/wav' });
      form.append('file', blob, 'sample.wav');
      if (referenceText) form.append('reference_text', referenceText);
      await fetch(`${cleanBase}/profiles/${profileId}/samples`, { method: 'POST', body: form }).catch(() => {});
    }
    return { synced: true, profileId };
  } catch (err) {
    return { synced: false, reason: err.message };
  }
}

export async function getVoiceboxProfiles(baseUrl) {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const candidates = ['/profiles', '/api/profiles', '/v1/profiles'];
  for (const endpoint of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const res = await fetch(`${cleanBase}${endpoint}`, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const profiles = Array.isArray(data) ? data : data.profiles || data.items || [];
        return { ok: true, endpoint, profiles };
      }
    } catch {
      // try next
    }
  }
  return { ok: false, profiles: [], error: `Voicebox API(${cleanBase})에 연결할 수 없습니다.` };
}

export async function runVoiceboxTts({
  baseUrl,
  profileId,
  text,
  seed = 42,
  instruction = '숨소리 없이 첫 음절부터 바로',
  language = 'ko',
  outputPath,
}) {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  emitLog('voicebox', `POST ${cleanBase}/generate (seed=${seed}, profile=${profileId || 'default'})`, 'cmd');

  const payload = {
    profile_id: profileId || undefined,
    text,
    language,
    seed: Number(seed) || 42,
    instruct: instruction || undefined,
    instruction: instruction || undefined,
  };

  const res = await fetch(`${cleanBase}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Voicebox 응답 오류 (${res.status}): ${errText.slice(0, 200)}`);
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('audio/') || contentType.includes('octet-stream')) {
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(outputPath, buf);
  } else {
    const data = await res.json();
    const audioUrl = data.audio_url || data.url || (data.id ? `/audio/${data.id}` : null);
    if (!audioUrl) {
      throw new Error(`Voicebox 응답에서 오디오 경로를 찾을 수 없습니다: ${JSON.stringify(data).slice(0, 200)}`);
    }
    const fullUrl = audioUrl.startsWith('http') ? audioUrl : `${cleanBase}${audioUrl.startsWith('/') ? '' : '/'}${audioUrl}`;
    const audioRes = await fetch(fullUrl);
    if (!audioRes.ok) throw new Error(`Voicebox 오디오 다운로드 실패 (${audioRes.status})`);
    const buf = Buffer.from(await audioRes.arrayBuffer());
    fs.writeFileSync(outputPath, buf);
  }

  const durationSec = await probeDurationSec(outputPath);
  emitLog('voicebox', `오디오 저장 완료 (${durationSec ?? '?'}s)`, 'success');
  return { outputPath, durationSec };
}

export async function runYtDlpClip({
  url,
  start = '',
  end = '',
  quality = '1080',
  audioOnly = false,
  outputDir,
  clipName = '',
}) {
  const stamp = Date.now().toString(36);
  const safeName = (clipName || `clip_${stamp}`).replace(/[^a-zA-Z0-9가-힣_-]/g, '_').slice(0, 48);
  const ext = audioOnly ? 'mp3' : 'mp4';
  const outTemplate = path.join(outputDir, `${safeName}.%(ext)s`);

  const args = ['--no-playlist', '--newline', '-o', outTemplate];

  if (start || end) {
    const section = `*${start || '0:00'}-${end || 'inf'}`;
    args.push('--download-sections', section, '--force-keyframes-at-cuts');
  }

  if (audioOnly) {
    args.push('-x', '--audio-format', 'mp3');
  } else {
    const h = Number(quality) || 1080;
    args.push(
      '-f',
      `bestvideo[height<=${h}][ext=mp4]+bestaudio[ext=m4a]/best[height<=${h}][ext=mp4]/best`,
      '--merge-output-format',
      'mp4'
    );
  }

  args.push(url);
  await runProcess('yt-dlp', args, { source: 'yt-dlp', timeoutMs: 240000 });

  // Find resulting file
  const files = fs.readdirSync(outputDir).filter((f) => f.startsWith(`${safeName}.`));
  const filename = files.find((f) => f.endsWith(`.${ext}`)) || files[0];
  if (!filename) {
    throw new Error('다운로드된 파일을 찾을 수 없습니다.');
  }
  const fullPath = path.join(outputDir, filename);
  const stat = fs.statSync(fullPath);
  const durationSec = await probeDurationSec(fullPath);

  return {
    filename,
    sizeBytes: stat.size,
    durationSec,
  };
}

function normalizeForCompare(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '')
    .trim();
}

export function computeTranscriptDiff(expected, actual) {
  const a = normalizeForCompare(expected);
  const b = normalizeForCompare(actual);
  if (!a && !b) return { score: 100, mismatchedTokens: [] };
  if (!a || !b) return { score: 0, mismatchedTokens: [expected] };

  // Levenshtein distance on normalized chars
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  const dist = dp[m][n];
  const score = Math.max(0, Math.round((1 - dist / Math.max(m, n)) * 100));

  const expWords = String(expected).split(/\s+/).filter(Boolean);
  const actNorm = b;
  const mismatchedTokens = expWords.filter((w) => {
    const nw = normalizeForCompare(w);
    return nw.length >= 2 && !actNorm.includes(nw);
  });

  return { score, mismatchedTokens };
}

export async function runMlxWhisper({ audioPath, outputDir, language = 'ko', model = 'mlx-community/whisper-large-v3-turbo' }) {
  const args = [
    audioPath,
    '--model',
    model,
    '--language',
    language,
    '--output-format',
    'txt',
    '--output-dir',
    outputDir,
  ];
  await runProcess('mlx_whisper', args, { source: 'mlx-whisper', timeoutMs: 240000 });
  const baseName = path.basename(audioPath, path.extname(audioPath));
  const txtPath = path.join(outputDir, `${baseName}.txt`);
  if (!fs.existsSync(txtPath)) {
    throw new Error('mlx-whisper 결과 텍스트 파일을 찾을 수 없습니다.');
  }
  const transcript = fs.readFileSync(txtPath, 'utf-8').trim();
  return { transcript };
}

export async function extractVideoKeyframes({ videoPath, outputDir, intervalSec = 2, maxFrames = 12 }) {
  // Clean old frames
  for (const f of fs.readdirSync(outputDir)) {
    if (f.startsWith('frame_') && f.endsWith('.jpg')) {
      fs.unlinkSync(path.join(outputDir, f));
    }
  }

  const fpsExpr = `fps=1/${Math.max(0.5, Number(intervalSec) || 2)}`;
  const args = [
    '-y',
    '-i',
    videoPath,
    '-vf',
    `${fpsExpr},scale=640:-1`,
    '-frames:v',
    String(Math.min(24, Math.max(1, Number(maxFrames) || 12))),
    '-q:v',
    '3',
    path.join(outputDir, 'frame_%03d.jpg'),
  ];
  await runProcess('ffmpeg', args, { source: 'watch-frames', timeoutMs: 120000 });
  const files = fs
    .readdirSync(outputDir)
    .filter((f) => f.startsWith('frame_') && f.endsWith('.jpg'))
    .sort();
  return files.map((filename, idx) => ({
    filename,
    timestampSec: Math.round(idx * (Number(intervalSec) || 2) * 10) / 10,
  }));
}

export async function runQuickFfmpegEdit({ inputPath, outputPath, trimStart = '', trimEnd = '', speed = 1 }) {
  const args = ['-y'];
  if (trimStart) args.push('-ss', String(trimStart));
  args.push('-i', inputPath);
  if (trimEnd) args.push('-to', String(trimEnd));

  const spd = Number(speed) || 1;
  if (spd !== 1 && spd >= 0.5 && spd <= 2.0) {
    args.push('-filter:v', `setpts=${(1 / spd).toFixed(3)}*PTS`, '-filter:a', `atempo=${spd.toFixed(2)}`);
  } else {
    args.push('-c:v', 'libx264', '-preset', 'fast', '-c:a', 'aac');
  }
  args.push(outputPath);

  await runProcess('ffmpeg', args, { source: 'video-use', timeoutMs: 180000 });
  const stat = fs.statSync(outputPath);
  const durationSec = await probeDurationSec(outputPath);
  return { sizeBytes: stat.size, durationSec };
}

export async function runAllowedInstall(toolId) {
  const spec = INSTALL_COMMANDS[toolId];
  if (!spec) {
    throw new Error(`자동 설치가 지원되지 않는 도구입니다: ${toolId}`);
  }
  return runProcess(spec.cmd, spec.args, { source: `install:${toolId}`, timeoutMs: 300000 });
}

export async function runRemotionCommand({ projectPath, mode = 'render', compositionId = 'MainVideo', outputFile = 'out/video.mp4' }) {
  if (!projectPath || !fs.existsSync(projectPath)) {
    throw new Error('유효한 Remotion 프로젝트 경로를 설정하세요.');
  }
  if (mode === 'studio') {
    emitLog('remotion', `Remotion Studio 실행 요청: ${projectPath}`, 'cmd');
    const child = spawn('npx', ['remotion', 'studio'], {
      cwd: projectPath,
      env: { ...process.env, PATH: EXTENDED_PATH },
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
    emitLog('remotion', 'Remotion Studio가 백그라운드에서 실행되었습니다 (보통 http://localhost:3000)', 'success');
    return { ok: true, message: 'Remotion Studio 실행됨' };
  }
  return runProcess('npx', ['remotion', 'render', compositionId, outputFile], {
    cwd: projectPath,
    source: 'remotion',
    timeoutMs: 600000,
  });
}
