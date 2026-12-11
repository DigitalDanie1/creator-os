import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getSettings } from './store.js';

const execFileAsync = promisify(execFile);

export const EXTENDED_PATH = [
  path.join(os.homedir(), '.local', 'bin'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
  process.env.PATH || '',
].join(':');

async function commandExists(bin) {
  try {
    const { stdout } = await execFileAsync('which', [bin], {
      env: { ...process.env, PATH: EXTENDED_PATH },
      timeout: 2000,
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

async function pythonModuleExists(moduleName) {
  try {
    await execFileAsync('python3', ['-c', `import ${moduleName}`], {
      env: { ...process.env, PATH: EXTENDED_PATH },
      timeout: 3000,
    });
    return true;
  } catch {
    return false;
  }
}

function skillDirExists(names) {
  const roots = [
    path.join(os.homedir(), '.agents', 'skills'),
    path.join(os.homedir(), '.claude', 'skills'),
    path.join(os.homedir(), '.gemini', 'antigravity', 'skills'),
  ];
  for (const root of roots) {
    for (const name of names) {
      const target = path.join(root, name);
      if (fs.existsSync(target)) return target;
    }
  }
  return null;
}

async function pingUrl(url, timeoutMs = 900) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    return { reachable: true, status: res.status };
  } catch {
    return { reachable: false, status: null };
  } finally {
    clearTimeout(timer);
  }
}

export const INSTALL_COMMANDS = {
  'edge-tts': {
    cmd: 'uv',
    args: ['tool', 'install', 'edge-tts'],
    display: 'uv tool install edge-tts',
  },
  'mlx-whisper': {
    cmd: 'uv',
    args: ['tool', 'install', 'mlx-whisper'],
    display: 'uv tool install mlx-whisper',
  },
  'yt-dlp': {
    cmd: 'uv',
    args: ['tool', 'install', 'yt-dlp'],
    display: 'uv tool install yt-dlp',
  },
  'agent-reach': {
    cmd: 'uv',
    args: ['tool', 'install', 'agent-reach'],
    display: 'uv tool install agent-reach',
  },
};

export async function probeAllTools() {
  const settings = getSettings();

  const [
    agentReachBin,
    agbrowseBin,
    edgeTtsBin,
    ytDlpBin,
    ffmpegBin,
    mlxWhisperBin,
    mlxWhisperPy,
    hyperframesBin,
    videoUseBin,
    voiceboxPing,
    remotionPkg,
  ] = await Promise.all([
    commandExists('agent-reach'),
    commandExists('agbrowse'),
    commandExists('edge-tts'),
    commandExists('yt-dlp'),
    commandExists('ffmpeg'),
    commandExists('mlx_whisper'),
    pythonModuleExists('mlx_whisper'),
    commandExists('hyperframes'),
    commandExists('video-use'),
    pingUrl(settings.voiceboxUrl),
    Promise.resolve(
      settings.remotionProjectDir &&
        fs.existsSync(path.join(settings.remotionProjectDir, 'package.json'))
    ),
  ]);

  const voiceboxApp = fs.existsSync('/Applications/Voicebox.app');
  const agentReachSkill = skillDirExists(['agent-reach']);
  const imNotAiSkill = skillDirExists(['im-not-ai', 'humanize-korean']);
  const remotionSkill = skillDirExists(['remotion', 'remotion-best-practices']);
  const videoUseSkill = skillDirExists(['video-use']);
  const watchSkill = skillDirExists(['watch', 'claude-video']);
  const cavemanSkill = skillDirExists(['caveman']);

  return {
    platform: {
      os: process.platform,
      arch: process.arch,
      appleSilicon: process.platform === 'darwin' && process.arch === 'arm64',
      ffmpeg: Boolean(ffmpegBin),
      ffmpegPath: ffmpegBin,
    },
    tools: {
      'agent-reach': {
        status: agentReachBin ? 'ready' : 'missing',
        detail: agentReachBin || '미설치',
        skillPath: agentReachSkill,
        canAutoInstall: true,
      },
      agbrowse: {
        status: agbrowseBin ? 'ready' : 'missing',
        detail: agbrowseBin || '미설치 (Chrome CDP 도구)',
        canAutoInstall: false,
      },
      'im-not-ai': {
        status: 'ready',
        detail: imNotAiSkill ? `스킬 감지 + 내장 윤문 엔진 (${imNotAiSkill})` : '대시보드 내장 한국어 윤문 엔진 활성',
        skillPath: imNotAiSkill,
        canAutoInstall: false,
      },
      voicebox: {
        status: voiceboxPing.reachable ? 'ready' : voiceboxApp ? 'stopped' : 'missing',
        detail: voiceboxPing.reachable
          ? `API 연결됨 (${settings.voiceboxUrl})`
          : voiceboxApp
            ? '앱 설치됨 — Voicebox 실행 필요'
            : `API 응답 없음 (${settings.voiceboxUrl})`,
        canAutoInstall: false,
      },
      'qwen3-tts': {
        status: voiceboxPing.reachable ? 'ready' : 'optional',
        detail: voiceboxPing.reachable ? 'Voicebox 백엔드로 사용 가능' : 'Voicebox 내부 엔진으로 구동',
        canAutoInstall: false,
      },
      'edge-tts': {
        status: edgeTtsBin ? 'ready' : 'missing',
        detail: edgeTtsBin || '미설치 (1클릭 설치 가능)',
        canAutoInstall: true,
      },
      'yt-dlp': {
        status: ytDlpBin && ffmpegBin ? 'ready' : ytDlpBin ? 'partial' : 'missing',
        detail: ytDlpBin
          ? `${ytDlpBin}${ffmpegBin ? ' + ffmpeg OK' : ' (ffmpeg 필요)'}`
          : '미설치',
        canAutoInstall: true,
      },
      remotion: {
        status: remotionPkg ? 'ready' : 'setup',
        detail: remotionPkg
          ? `연결됨 (${settings.remotionProjectDir})`
          : 'Remotion 프로젝트 폴더 지정 시 바로 렌더 가능',
        skillPath: remotionSkill,
        canAutoInstall: false,
      },
      hyperframes: {
        status: 'ready',
        detail: hyperframesBin
          ? `CLI + 내장 HTML 모션 프리뷰 (${hyperframesBin})`
          : '대시보드 내장 HTML 모션그래픽 스튜디오 활성',
        canAutoInstall: false,
      },
      'video-use': {
        status: videoUseBin || videoUseSkill ? 'ready' : ffmpegBin ? 'partial' : 'missing',
        detail: videoUseBin || videoUseSkill
          ? `설치됨 (${videoUseBin || videoUseSkill})`
          : ffmpegBin
            ? 'ffmpeg 빠른 편집 내장 (video-use 스킬 선택 설치)'
            : '미설치',
        canAutoInstall: false,
      },
      'mlx-whisper': {
        status: mlxWhisperBin || mlxWhisperPy ? 'ready' : 'missing',
        detail: mlxWhisperBin || (mlxWhisperPy ? 'Python 모듈 감지' : '미설치 (Mac Apple Silicon 1클릭 설치)'),
        canAutoInstall: true,
      },
      watch: {
        status: watchSkill ? 'ready' : ffmpegBin ? 'partial' : 'missing',
        detail: watchSkill
          ? `스킬 감지 (${watchSkill})`
          : ffmpegBin
            ? '내장 키프레임 검수 활성 (claude-video 스킬 선택 설치)'
            : '미설치',
        canAutoInstall: false,
      },
      openmontage: {
        status: 'ready',
        detail: '7단계 파이프라인 워크플로우 구조 반영됨',
        canAutoInstall: false,
      },
      caveman: {
        status: 'ready',
        detail: cavemanSkill
          ? `스킬 감지 + 상단 Caveman 토글 활성`
          : '대시보드 상단 Caveman 절약 모드 토글 활성',
        skillPath: cavemanSkill,
        canAutoInstall: false,
      },
    },
  };
}
