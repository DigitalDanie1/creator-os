/**
 * Client-side Studio Audio DSP + Canvas/MediaRecorder Video Renderer for Vercel Standalone Mode!
 * Enables real custom voice EQ/compressor/breath-trim AND real playable/downloadable video rendering
 * directly inside the user's browser with ZERO server-side ffmpeg required.
 */

function encodeWav(audioBuffer) {
  const numChannels = 1;
  const sampleRate = audioBuffer.sampleRate;
  const channelData = audioBuffer.getChannelData(0);
  const buffer = new ArrayBuffer(44 + channelData.length * 2);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + channelData.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * 2, true);
  view.setUint16(32, numChannels * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, channelData.length * 2, true);

  let offset = 44;
  for (let i = 0; i < channelData.length; i++) {
    const s = Math.max(-1, Math.min(1, channelData[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export async function processAudioWithBrowserDsp(audioDataUrl, customVoice = {}) {
  const res = await fetch(audioDataUrl);
  const arrBuf = await res.arrayBuffer();

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const tmpCtx = new AudioCtx();
  const decoded = await tmpCtx.decodeAudioData(arrBuf.slice(0));
  await tmpCtx.close();

  // Trim leading silence/breath if requested
  let startSample = 0;
  if (customVoice.trimBreath !== false) {
    const data = decoded.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      if (Math.abs(data[i]) > 0.012) {
        startSample = Math.max(0, i - Math.floor(decoded.sampleRate * 0.015));
        break;
      }
    }
  }

  const formant = Math.max(0.86, Math.min(1.15, Number(customVoice.formantShift) || 1.0));
  const remainingSamples = Math.max(1024, decoded.length - startSample);
  const outLength = Math.max(1024, Math.ceil(remainingSamples / formant));

  const offline = new OfflineAudioContext(1, outLength, decoded.sampleRate);
  const src = offline.createBufferSource();

  // Slice buffer from startSample
  const trimmed = offline.createBuffer(1, remainingSamples, decoded.sampleRate);
  trimmed.getChannelData(0).set(decoded.getChannelData(0).subarray(startSample));
  src.buffer = trimmed;
  src.playbackRate.value = formant;

  let node = src;

  const hp = offline.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 70;
  node.connect(hp);
  node = hp;

  const bassDb = Number(customVoice.bassDb) || 0;
  if (bassDb !== 0) {
    const bass = offline.createBiquadFilter();
    bass.type = 'lowshelf';
    bass.frequency.value = 150;
    bass.gain.value = bassDb;
    node.connect(bass);
    node = bass;
  }

  const trebleDb = Number(customVoice.trebleDb) || 0;
  if (trebleDb !== 0) {
    const treble = offline.createBiquadFilter();
    treble.type = 'highshelf';
    treble.frequency.value = 3200;
    treble.gain.value = trebleDb;
    node.connect(treble);
    node = treble;
  }

  if (customVoice.compressor !== false) {
    const comp = offline.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 3.2;
    comp.attack.value = 0.012;
    comp.release.value = 0.14;
    node.connect(comp);
    node = comp;
  }

  node.connect(offline.destination);
  src.start(0);

  const rendered = await offline.startRendering();
  const wavBlob = encodeWav(rendered);
  const url = URL.createObjectURL(wavBlob);

  return {
    url,
    blob: wavBlob,
    durationSec: Math.round(rendered.duration * 100) / 100,
  };
}

function toSrtTime(sec) {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const ms = Math.min(999, Math.round((rem - whole) * 1000));
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

function wrapTextCanvas(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export async function renderVideoInBrowser({
  project,
  aspect = '16:9',
  bgVideoUrl = null,
  onProgress,
}) {
  const segments = (project.script?.segments || []).filter((s) => s.text?.trim());
  if (segments.length === 0) throw new Error('렌더링할 대본 문장이 없습니다.');

  const isShorts = aspect === '9:16';
  const width = isShorts ? 720 : 1280;
  const height = isShorts ? 1280 : 720;

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const audioCtx = new AudioCtx();
  const dest = audioCtx.createMediaStreamDestination();

  // Decode all segment audios
  const gapSec = 0.25;
  const timeline = [];
  let cursor = 0;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    let buffer = null;
    let dur = seg.durationSec || Math.max(2.2, Math.round((seg.text.length / 6.2) * 10) / 10);

    if (seg.audioUrl) {
      try {
        const resp = await fetch(seg.audioUrl);
        const ab = await resp.arrayBuffer();
        buffer = await audioCtx.decodeAudioData(ab);
        dur = buffer.duration;
      } catch {
        // fallback to silent timing
      }
    }

    timeline.push({
      index: i + 1,
      text: seg.text,
      buffer,
      start: cursor,
      end: cursor + dur,
    });
    cursor += dur + gapSec;
  }

  const totalDuration = Math.max(2, cursor);

  // Build SRT file blob
  const srtText = timeline
    .map((t, idx) => `${idx + 1}\n${toSrtTime(t.start)} --> ${toSrtTime(t.end)}\n${t.text}\n`)
    .join('\n');
  const srtUrl = URL.createObjectURL(new Blob([srtText], { type: 'text/plain;charset=utf-8' }));

  // Optional background B-roll video element
  let bgVideo = null;
  if (bgVideoUrl) {
    bgVideo = document.createElement('video');
    bgVideo.src = bgVideoUrl;
    bgVideo.muted = true;
    bgVideo.loop = true;
    bgVideo.playsInline = true;
    bgVideo.crossOrigin = 'anonymous';
    await new Promise((resolve) => {
      bgVideo.onloadeddata = resolve;
      bgVideo.onerror = resolve;
      setTimeout(resolve, 3000);
    });
    bgVideo.play().catch(() => {});
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const canvasStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const mimeCandidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';
  const ext = chosenMime.includes('mp4') ? 'mp4' : 'webm';

  const recorder = new MediaRecorder(combinedStream, {
    mimeType: chosenMime,
    videoBitsPerSecond: 3_500_000,
  });
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  // Schedule all audio buffers
  const audioStart = audioCtx.currentTime + 0.08;
  for (const item of timeline) {
    if (item.buffer) {
      const s = audioCtx.createBufferSource();
      s.buffer = item.buffer;
      s.connect(dest);
      s.start(audioStart + item.start);
    }
  }

  recorder.start(200);
  const wallStart = performance.now();

  await new Promise((resolve) => {
    function drawFrame() {
      const elapsed = (performance.now() - wallStart) / 1000;
      const pct = Math.min(1, elapsed / totalDuration);
      if (onProgress) onProgress(Math.round(pct * 100));

      // Background
      if (bgVideo && bgVideo.readyState >= 2) {
        const vw = bgVideo.videoWidth || width;
        const vh = bgVideo.videoHeight || height;
        const scale = Math.max(width / vw, height / vh);
        const dw = vw * scale;
        const dh = vh * scale;
        ctx.drawImage(bgVideo, (width - dw) / 2, (height - dh) / 2, dw, dh);
        ctx.fillStyle = 'rgba(6, 10, 20, 0.36)';
        ctx.fillRect(0, 0, width, height);
      } else {
        const grad = ctx.createLinearGradient(0, 0, width, height);
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(0.6, '#090e1c');
        grad.addColorStop(1, '#04070e');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, width, height);
      }

      // Top accent & bottom progress bar
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, 0, width, 6);
      ctx.fillRect(0, height - 8, width * pct, 8);

      // Episode Title Header Pill
      ctx.font = `800 ${isShorts ? 28 : 30}px -apple-system, "Apple SD Gothic Neo", "Pretendard", sans-serif`;
      ctx.textAlign = 'center';
      const titleText = project.title || 'Creator OS';
      const titleY = isShorts ? 110 : 62;
      ctx.fillStyle = 'rgba(10, 15, 28, 0.72)';
      const titleW = Math.min(width - 60, ctx.measureText(titleText).width + 48);
      ctx.beginPath();
      ctx.roundRect((width - titleW) / 2, titleY - 34, titleW, 50, 14);
      ctx.fill();
      ctx.fillStyle = '#7dd3fc';
      ctx.fillText(titleText, width / 2, titleY);

      // Active Subtitle
      const active = timeline.find((t) => elapsed >= t.start && elapsed <= t.end + 0.15);
      if (active) {
        ctx.font = `800 ${isShorts ? 38 : 38}px -apple-system, "Apple SD Gothic Neo", "Pretendard", sans-serif`;
        const lines = wrapTextCanvas(ctx, active.text, width - (isShorts ? 96 : 160));
        const lineHeight = isShorts ? 50 : 48;
        const boxH = lines.length * lineHeight + 36;
        const boxY = height - (isShorts ? 260 : 120) - boxH;
        const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
        const boxW = Math.min(width - 56, maxLineW + 64);

        ctx.fillStyle = 'rgba(8, 12, 22, 0.84)';
        ctx.beginPath();
        ctx.roundRect((width - boxW) / 2, boxY, boxW, boxH, 18);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        lines.forEach((line, idx) => {
          ctx.fillText(line, width / 2, boxY + 46 + idx * lineHeight);
        });

        // Counter badge
        ctx.font = '600 18px ui-monospace, monospace';
        ctx.fillStyle = '#94a3b8';
        ctx.textAlign = 'right';
        ctx.fillText(
          `${String(active.index).padStart(2, '0')} / ${String(timeline.length).padStart(2, '0')}`,
          width - 32,
          isShorts ? 58 : 42
        );
      }

      if (elapsed < totalDuration) {
        requestAnimationFrame(drawFrame);
      } else {
        recorder.stop();
        resolve();
      }
    }
    requestAnimationFrame(drawFrame);
  });

  await new Promise((resolve) => {
    if (recorder.state === 'inactive') return resolve();
    recorder.onstop = resolve;
  });

  if (bgVideo) bgVideo.pause();
  await audioCtx.close();

  const videoBlob = new Blob(chunks, { type: chosenMime });
  const videoUrl = URL.createObjectURL(videoBlob);
  const stamp = Date.now().toString(36);

  return {
    id: `exp_${stamp}`,
    filename: `creator_os_${stamp}.${ext}`,
    srtFilename: `creator_os_${stamp}.srt`,
    videoUrl,
    srtUrl,
    aspect,
    width,
    height,
    durationSec: Math.round(totalDuration * 10) / 10,
    sizeBytes: videoBlob.size,
    usedBroll: Boolean(bgVideoUrl),
    renderedInBrowser: true,
    createdAt: new Date().toISOString(),
  };
}
