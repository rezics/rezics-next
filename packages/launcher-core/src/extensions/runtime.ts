import type { ExtensionManifest, ExtensionScript } from '@rezics/launcher-contract';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  failures,
  ProviderError,
  providerFlag,
  requestLimit,
  valueLimit,
  type ProviderRequest,
} from './provider-protocol.ts';

declare const REZICS_PACKAGED_LAUNCHER_HOST: boolean;
type ProviderCommand = { executable: string; args: string[]; node?: boolean };
let active = 0;

function providerCommand(): ProviderCommand {
  const executable = process.execPath;
  if (typeof REZICS_PACKAGED_LAUNCHER_HOST !== 'undefined' && REZICS_PACKAGED_LAUNCHER_HOST)
    return { executable, args: [providerFlag] };
  if (process.versions.electron) {
    if (!(process as NodeJS.Process & { defaultApp?: boolean }).defaultApp)
      return { executable: join(dirname(executable), 'rezics-launcher-host.exe'), args: [providerFlag] };
    return { executable, args: [fileURLToPath(new URL('./provider-child.cjs', import.meta.url))], node: true };
  }
  const script = fileURLToPath(new URL('./provider-child.ts', import.meta.url));
  const args = process.versions.bun ? ['--no-env-file', '--no-install', script] : [script];
  return { executable, args };
}

// Keep guest input off the command line. Neither a damaged helper nor a guest error may supply host diagnostics.
function exchangeProvider(
  request: string,
  { executable, args, node = false }: ProviderCommand,
  timeout: number,
  signal?: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const deadline = performance.now() + timeout;
    const child = spawn(executable, args, {
      cwd: dirname(executable),
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
      env: {
        ...(process.platform === 'win32' && { SystemRoot: process.env.SystemRoot, WINDIR: process.env.WINDIR }),
        ...(node && { ELECTRON_RUN_AS_NODE: '1' }),
      },
    });
    const chunks: Buffer[] = [];
    let length = 0;
    let settled = false;
    const timer = setTimeout(() => stop('timeout'), Math.max(0, deadline - performance.now()));
    const interrupt = () => stop('interrupted');
    signal?.addEventListener('abort', interrupt, { once: true });
    function stop(code: 'timeout' | 'unavailable' | 'size' | 'interrupted') {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', interrupt);
      reject(new ProviderError(code));
      child.stdin.destroy();
      child.stdout.destroy();
      if (child.pid && child.exitCode == null && child.signalCode == null) {
        try {
          child.kill('SIGKILL');
        } catch {
          // A process that exited during cancellation must not take down its host.
          child.unref();
        }
      }
    }
    const unavailable = () => stop('unavailable');
    child.on('error', unavailable);
    child.stdin.on('error', unavailable);
    child.stdout.on('error', unavailable);
    child.stdout.on('data', (chunk: Buffer) => {
      length += chunk.length;
      if (length > valueLimit + 3) return stop('size');
      chunks.push(chunk);
    });
    child.once('close', (code) => {
      if (settled) return;
      if (performance.now() >= deadline) return stop('timeout');
      if (code !== 0) return unavailable();
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', interrupt);
      try {
        resolve(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
      } catch {
        reject(new ProviderError('unavailable'));
      }
    });
    child.stdin.end(request);
  });
}

export async function runProvider(
  request: ProviderRequest,
  options: { command?: ProviderCommand; timeout?: number; signal?: AbortSignal | undefined } = {},
): Promise<unknown> {
  if (options.signal?.aborted) throw new ProviderError('interrupted');
  if (active >= 4) throw new ProviderError('busy');
  active++;
  try {
    const body = JSON.stringify(request);
    if (Buffer.byteLength(body) > requestLimit) throw new ProviderError('size');
    const response = await exchangeProvider(
      body,
      options.command ?? providerCommand(),
      options.timeout ?? 2000,
      options.signal,
    );
    if (Object.hasOwn(failures, response)) throw new ProviderError(response as keyof typeof failures);
    if (request.compileOnly && response === 'ok\n') return;
    if (!request.compileOnly && response.startsWith('ok\n')) return JSON.parse(response.slice(3));
    throw new ProviderError('unavailable');
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError('unavailable');
  } finally {
    active--;
  }
}

export async function evaluateProvider(
  script: ExtensionScript,
  input: unknown,
  compileOnly = false,
  signal?: AbortSignal,
): Promise<unknown> {
  const data = JSON.stringify(input);
  if (Buffer.byteLength(data) > valueLimit) throw new Error('This extension input is too large.');
  return runProvider({ scripts: [script], data, compileOnly }, { signal });
}

export async function checkScripts({ contributes }: ExtensionManifest) {
  const scripts = [...(contributes.commands ?? []), ...(contributes.loaders ?? [])].flatMap((entry) =>
    'script' in entry ? [entry.script] : [],
  );
  if (scripts.length) await runProvider({ scripts, data: 'null', compileOnly: true });
}
