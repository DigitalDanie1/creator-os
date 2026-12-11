import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { EXTENDED_PATH } from './tools.js';
import { emitLog, probeDurationSec } from './runners.js';

function runFfmpeg(args, source = 'renderer') {
  return new Promise((resolve, reject) => {
    emitLog(source, `$ ffmpeg ${args.slice(0, 12).join(' ')} ...`, 'cmd');
    const child = spawn('ffmpeg', args, {
      env: { ...process.env, PATH: EXTENDED_PATH },
    });
    let stderr = '';
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf-8');
      stderr += text;
      const lines = text.split('\n').filter((l) => l.includes('time=') || l.includes('Error'));
      for (const l of lines.slice(-2)) {
        emitLog(source, l.trim().slice(0, 200), 'stdout');
      }
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        emitLog(source, '렌더링 단계 완료', 'success');
        resolve();
      } else {
        const msg = stderr.trim().split('\n').slice(-4).join(' | ');
        emitLog(source, `ffmpeg 오류: ${msg}`, 'error');
        reject(new Error(msg || `ffmpeg exited with code ${code}`));
      }
    });
  });
}

function toAssTime(sec) {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const whole = Math.floor(rem);
  const cs = Math.min(99, Math.round((rem - whole) * 100));
  return `${h}:${String(m).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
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

function escapeAss(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}')
    .replace(/\n/g, '\\N');
}

function wrapKoreanSubtitle(text, maxCharsPerLine = 22) {
  const words = String(text || '').trim().split(/\s+/);
  const lines = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if ((current + ' ' + w).length <= maxCharsPerLine) {
      current += ' ' + w;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.join('\\N');
}

function buildAssContent({ title, timeline, width, height, aspect }) {
  const isShorts = aspect === '9:16';
  const titleFontSize = isShorts ? 46 : 44;
  const subFontSize = isShorts ? 58 : 54;
  const subMarginV = isShorts ? 320 : 120;
  const subMarginH = isShorts ? 70 : 120;
  const maxChars = isShorts ? 16 : 26;

  const totalDur = timeline.length ? timeline[timeline.length - 1].end : 5;
  const safeTitle = escapeAss(title || 'Creator OS Video');

  const events = [
    // Persistent subtle top badge/title
    `Dialogue: 0,${toAssTime(0)},${toAssTime(totalDur)},Header,,0,0,0,,{\\fad(400,400)}${safeTitle}`,
  ];

  for (const item of timeline) {
    const wrapped = wrapKoreanSubtitle(escapeAss(item.text), maxChars);
    const stepBadge = `${String(item.index).padStart(2, '0')} / ${String(timeline.length).padStart(2, '0')}`;
    events.push(
      `Dialogue: 1,${toAssTime(item.start)},${toAssTime(item.end)},Sub,,0,0,0,,{\\fad(120,120)}${wrapped}`
    );
    events.push(
      `Dialogue: 0,${toAssTime(item.start)},${toAssTime(item.end)},Counter,,0,0,0,,${stepBadge}`
    );
  }

  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Header,Apple SD Gothic Neo,${titleFontSize},&H00F8D77E,&H000000FF,&H00120D08,&H64000000,-1,0,0,0,100,100,0,0,3,14,0,8,${subMarginH},${subMarginH},${isShorts ? 140 : 65},1
Style: Sub,Apple SD Gothic Neo,${subFontSize},&H00FFFFFF,&H000000FF,&H00140E0A,&H96000000,-1,0,0,0,100,100,0,0,3,18,0,2,${subMarginH},${subMarginH},${subMarginV},1
Style: Counter,Apple SD Gothic Neo,28,&H00B8A394,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,1,0,1,2,0,9,60,60,${isShorts ? 85 : 55},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join('\n')}
`;
}

function buildSrtContent(timeline) {
  return timeline
    .map(
      (item, i) =>
        `${i + 1}\n${toSrtTime(item.start)} --> ${toSrtTime(item.end)}\n${item.text}\n`
    )
    .join('\n');
}

export async function renderProjectMp4({
  project,
  projectDir,
  aspect = '16:9',
  bgMediaFilename = null,
}) {
  const segments = (project.script?.segments || []).filter((s) => s.text?.trim());
  if (segments.length === 0) {
    throw new Error('렌더링할 대본 문장이 없습니다.');
  }

  const isShorts = aspect === '9:16';
  const width = isShorts ? 1080 : 1920;
  const height = isShorts ? 1920 : 1080;

  const exportsDir = path.join(projectDir, 'exports');
  const audioDir = path.join(projectDir, 'audio');
  const mediaDir = path.join(projectDir, 'media');
  fs.mkdirSync(exportsDir, { recursive: true });

  const stamp = Date.now().toString(36);
  const workDir = path.join(exportsDir, `_work_${stamp}`);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    // 1. Normalize each segment's audio (or generate silence matching estimated reading time if missing)
    const gapSec = 0.25;
    const timeline = [];
    const normalizedClips = [];
    let cursor = 0;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const normPath = path.join(workDir, `seg_${String(i).padStart(3, '0')}.wav`);
      const srcAudio = seg.audioFile ? path.join(audioDir, seg.audioFile) : null;
      let dur = seg.durationSec || Math.max(2.2, Math.round((seg.text.length / 6.2) * 10) / 10);

      if (srcAudio && fs.existsSync(srcAudio)) {
        const realDur = await probeDurationSec(srcAudio);
        if (realDur) dur = realDur;
        // Convert to uniform 44.1kHz stereo wav + append subtle 0.25s tail pad
        await runFfmpeg(
          [
            '-y',
            '-i',
            srcAudio,
            '-af',
            `aresample=44100,apad=pad_dur=${gapSec}`,
            '-ac',
            '2',
            '-ar',
            '44100',
            normPath,
          ],
          'render-audio'
        );
      } else {
        await runFfmpeg(
          [
            '-y',
            '-f',
            'lavfi',
            '-i',
            'anullsrc=channel_layout=stereo:sample_rate=44100',
            '-t',
            String(dur + gapSec),
            normPath,
          ],
          'render-audio'
        );
      }

      const clipDur = dur + gapSec;
      timeline.push({
        index: i + 1,
        text: seg.text,
        start: cursor,
        end: cursor + dur,
      });
      cursor += clipDur;
      normalizedClips.push(normPath);
    }

    // 2. Concatenate audio track
    const concatListPath = path.join(workDir, 'audio_list.txt');
    fs.writeFileSync(
      concatListPath,
      normalizedClips.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
      'utf-8'
    );
    const masterAudioPath = path.join(workDir, 'master_audio.wav');
    await runFfmpeg(
      ['-y', '-f', 'concat', '-safe', '0', '-i', concatListPath, '-c', 'copy', masterAudioPath],
      'render-audio'
    );

    const totalDuration = (await probeDurationSec(masterAudioPath)) || Math.max(3, cursor);

    // 3. Write ASS & SRT subtitle files
    const assFilename = `video_${stamp}.ass`;
    const srtFilename = `video_${stamp}.srt`;
    const mp4Filename = `video_${stamp}.mp4`;

    const assPath = path.join(exportsDir, assFilename);
    const srtPath = path.join(exportsDir, srtFilename);
    const mp4Path = path.join(exportsDir, mp4Filename);

    fs.writeFileSync(
      assPath,
      buildAssContent({ title: project.title, timeline, width, height, aspect }),
      'utf-8'
    );
    fs.writeFileSync(srtPath, buildSrtContent(timeline), 'utf-8');

    // Escape path for ffmpeg ass filter
    const assEscaped = assPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");

    // 4. Render Video (B-roll clip OR animated dark studio backdrop + ASS Korean subtitles)
    const bgVideoPath = bgMediaFilename ? path.join(mediaDir, bgMediaFilename) : null;
    const hasBgVideo = bgVideoPath && fs.existsSync(bgVideoPath);

    let ffmpegArgs;
    if (hasBgVideo) {
      ffmpegArgs = [
        '-y',
        '-stream_loop',
        '-1',
        '-i',
        bgVideoPath,
        '-i',
        masterAudioPath,
        '-t',
        String(totalDuration),
        '-vf',
        `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height},eq=brightness=-0.18:contrast=1.06,ass='${assEscaped}'`,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '21',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        mp4Path,
      ];
    } else {
      // Smooth animated dark studio canvas with subtle moving accent glow + crisp ASS subtitles
      const vf = [
        `format=yuv420p`,
        `drawbox=x=0:y=0:w=iw:h=8:color=0x38bdf8@0.85:t=fill`,
        `drawbox=x=0:y=ih-10:w=iw*t/${Math.max(1, totalDuration).toFixed(2)}:h=10:color=0x38bdf8@0.9:t=fill`,
        `ass='${assEscaped}'`,
      ].join(',');

      ffmpegArgs = [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `color=c=0x0b1020:s=${width}x${height}:r=30:d=${totalDuration.toFixed(2)}`,
        '-i',
        masterAudioPath,
        '-vf',
        vf,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-shortest',
        '-movflags',
        '+faststart',
        mp4Path,
      ];
    }

    await runFfmpeg(ffmpegArgs, 'render-mp4');

    const stat = fs.statSync(mp4Path);
    return {
      id: `exp_${stamp}`,
      filename: mp4Filename,
      srtFilename,
      assFilename,
      aspect,
      width,
      height,
      durationSec: Math.round(totalDuration * 10) / 10,
      sizeBytes: stat.size,
      usedBroll: Boolean(hasBgVideo),
      createdAt: new Date().toISOString(),
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}
