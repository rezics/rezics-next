import { spawn, spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { Product } from '../../packages/updater/src/index.ts';

// Only fixed stage names reach the operator. Native command lines and raw output can contain private paths.
export async function nativeBuild(product: Product, seconds?: string) {
  if (seconds !== undefined && (!/^[1-9]\d*$/.test(seconds) || Number(seconds) > 2_147_483))
    throw Error('Expected --timeout-seconds between 1 and 2147483, or omit for no time limit.');
  const browser = product === 'browser';
  const windows = process.platform === 'win32';
  const started = performance.now();
  const elapsed = () => Math.floor((performance.now() - started) / 1000);
  let step = 'preparing build';
  let last = 'none';
  function progress() {
    console.error(`${product} · ${elapsed()}s · ${step} · last completed output: ${last}`);
  }
  progress();
  const child = spawn(
    browser ? 'python3' : 'bun',
    browser ? ['-u', 'browser/tools/browser.py', 'build', '--archive'] : ['run', '--cwd', 'apps/vault', 'tauri', 'build'],
    { stdio: ['ignore', 'pipe', 'pipe'], detached: !windows, windowsHide: true },
  );
  function observe(line: string) {
    if (browser) {
      switch (line) {
        case 'patches': step = 'applying patches'; break;
        case 'components': step = 'building components'; break;
        case 'generation': last = 'components'; step = 'generating build files'; break;
        case 'compilation': last = 'build files'; step = 'compiling Chromium'; break;
        case 'hosts': last = 'Chromium'; step = 'building native helpers'; break;
        case 'archive': last = 'native browser'; step = 'packaging archive'; break;
        default: return;
      }
    } else if (/\bBundling\b/.test(line)) {
      last = 'native Vault';
      step = 'packaging installer';
    } else if (step === 'preparing build') step = 'building Vault';
    else return;
    progress();
  }
  for (const input of [child.stdout, child.stderr]) createInterface({ input }).on('line', observe);

  let stopped: string | undefined;
  function stop(reason: string) {
    if (stopped || !child.pid) return;
    stopped = reason;
    if (windows) {
      spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
      if (child.exitCode === null) child.kill();
    } else {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch {
        // The process group may already have exited.
        if (child.exitCode === null) child.kill();
      }
    }
  }
  const cancel = () => stop('cancelled');
  const timeout = seconds && setTimeout(() => stop('timed out'), Number(seconds) * 1000);
  const tick = setInterval(progress, 60_000);
  process.on('SIGINT', cancel);
  process.on('SIGTERM', cancel);
  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once('error', () => reject(Error(`${product} build could not start. Check the native toolchain.`)));
      child.once('close', resolve);
    });
    if (stopped || code !== 0) {
      progress();
      throw Error(`${product} · ${step} · ${stopped ?? (code === null ? 'interrupted' : 'exit ' + code)} after ${elapsed()}s`);
    }
    last = browser ? 'Browser archive and build.json' : 'Vault application bundle';
    step = 'build complete';
    progress();
  } finally {
    if (timeout) clearTimeout(timeout);
    clearInterval(tick);
    process.off('SIGINT', cancel);
    process.off('SIGTERM', cancel);
  }
}
