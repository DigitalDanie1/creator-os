import os from 'node:os';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { EXTENDED_PATH } from './tools.js';
import { emitLog } from './runners.js';

const execFileAsync = promisify(execFile);

let tunnelProc = null;
let tunnelUrl = null;
let tunnelStatus = 'stopped';
let tunnelError = '';

export function getLanUrls(port = 3847) {
  const nets = os.networkInterfaces();
  const urls = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

export async function hasCloudflared() {
  try {
    const { stdout } = await execFileAsync('which', ['cloudflared'], {
      env: { ...process.env, PATH: EXTENDED_PATH },
      timeout: 2000,
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export async function getTunnelState(port = 3847) {
  const bin = await hasCloudflared();
  return {
    cloudflaredInstalled: Boolean(bin),
    cloudflaredPath: bin,
    status: tunnelStatus,
    publicUrl: tunnelUrl,
    error: tunnelError,
    lanUrls: getLanUrls(port),
    hostname: os.hostname(),
  };
}

export async function startCloudflareTunnel(port = 3847) {
  const bin = await hasCloudflared();
  if (!bin) {
    throw new Error('cloudflared가 설치되어 있지 않습니다. 터미널에서 `brew install cloudflared`로 설치하세요.');
  }

  if (tunnelProc && tunnelUrl) {
    return getTunnelState(port);
  }

  stopCloudflareTunnel();
  tunnelStatus = 'starting';
  tunnelError = '';
  tunnelUrl = null;

  emitLog('tunnel', `Cloudflare Quick Tunnel 시작: http://127.0.0.1:${port}`, 'cmd');

  return new Promise((resolve, reject) => {
    const child = spawn(bin, ['tunnel', '--url', `http://127.0.0.1:${port}`, '--no-autoupdate'], {
      env: { ...process.env, PATH: EXTENDED_PATH },
    });
    tunnelProc = child;

    let resolved = false;
    const timeout = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        tunnelError = '터널 URL 생성 시간 초과';
        tunnelStatus = 'error';
        reject(new Error(tunnelError));
      }
    }, 20000);

    const onOutput = (chunk) => {
      const text = chunk.toString('utf-8');
      const match = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
      if (match && !resolved) {
        resolved = true;
        clearTimeout(timeout);
        tunnelUrl = match[0];
        tunnelStatus = 'running';
        emitLog('tunnel', `외부 접속 URL 생성됨: ${tunnelUrl}`, 'success');
        resolve(getTunnelState(port));
      }
    };

    child.stdout.on('data', onOutput);
    child.stderr.on('data', onOutput);

    child.on('error', (err) => {
      clearTimeout(timeout);
      tunnelStatus = 'error';
      tunnelError = err.message;
      tunnelProc = null;
      if (!resolved) {
        resolved = true;
        reject(err);
      }
    });

    child.on('close', () => {
      clearTimeout(timeout);
      tunnelProc = null;
      tunnelUrl = null;
      tunnelStatus = 'stopped';
      emitLog('tunnel', 'Cloudflare Tunnel 종료됨', 'info');
    });
  });
}

export function stopCloudflareTunnel() {
  if (tunnelProc) {
    try {
      tunnelProc.kill('SIGTERM');
    } catch {
      // ignore
    }
    tunnelProc = null;
  }
  tunnelUrl = null;
  tunnelStatus = 'stopped';
  tunnelError = '';
}
