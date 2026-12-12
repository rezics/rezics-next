import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { cleanupAll, ownNodeProcess, type ProcessCustody } from '../../web/tests/support/server-custody.ts';

const app = join(import.meta.dir, '..');
type Listener = { stop(force: boolean): unknown };
export type AuthIssuer = Listener & { url: URL };

export function loopbackPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      probe.close((error) => {
        if (error) reject(error);
        else if (address && typeof address !== 'string') resolve(address.port);
        else reject(new Error('Auth port probe returned no loopback address'));
      });
    });
  });
}

/** One Auth app per issuer. The privacy tests restart Vite with new bindings while retaining the same issuer. */
export function authDevSite(
  issuer: AuthIssuer,
  {
    readyPath = '/login',
    env = {},
    request,
    requestTimeout = 60_000,
  }: {
    readyPath?: string;
    env?: NodeJS.ProcessEnv;
    request?: typeof fetch;
    requestTimeout?: number;
  } = {},
) {
  let running: Promise<string> | undefined;
  let server: ProcessCustody | undefined;
  let controller: AbortController | undefined;

  async function start(signal: AbortSignal, bindings: NodeJS.ProcessEnv) {
    const environment: NodeJS.ProcessEnv = { ...process.env, AUTH_ORIGIN: issuer.url.origin, ...env, ...bindings };
    for (const key of Object.keys(bindings)) if (bindings[key] === undefined) delete environment[key];
    for (let attempt = 0; ; attempt++) {
      const port = await loopbackPort();
      signal.throwIfAborted();
      const origin = `http://127.0.0.1:${port}`;
      const child = spawn('bun', ['run', 'dev', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
        cwd: app,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: environment,
      });
      server = ownNodeProcess(child, { label: 'Auth dev server' });
      let startError: Error | undefined;
      child.once('error', (error) => {
        startError = error;
      });
      const deadline = Date.now() + 150_000;
      while (child.exitCode === null && child.signalCode === null) {
        signal.throwIfAborted();
        if (startError) throw startError;
        const remaining = deadline - Date.now();
        if (remaining <= 0)
          throw new Error(`Auth dev server did not serve ${readyPath} in time:\n${server.diagnostics()}`);
        try {
          const response = await (request ?? fetch)(origin + readyPath, {
            redirect: 'manual',
            signal: AbortSignal.any([signal, AbortSignal.timeout(Math.min(remaining, requestTimeout))]),
          });
          await response.text();
          if (response.status === 200 && child.exitCode === null && child.signalCode === null) return origin;
        } catch {
          signal.throwIfAborted();
        }
        await Bun.sleep(500);
      }
      // The port can be claimed between closing the probe and Vite binding. Drain this attempt before retrying.
      await server.close();
      const output = server.diagnostics();
      if (attempt >= 3 || !output.includes('Port ') || !output.includes('already in use'))
        throw new Error(`Auth dev server exited with ${child.signalCode ?? child.exitCode}:\n${output}`);
    }
  }

  function site(bindings: NodeJS.ProcessEnv = {}): Promise<string> {
    if (!running) {
      controller = new AbortController();
      running = start(controller.signal, bindings).catch(async (error) => {
        try {
          await server?.close();
        } catch (cleanup) {
          throw new AggregateError([error, cleanup], 'Auth server startup and cleanup failed', { cause: error });
        }
        throw error;
      });
    }
    return running;
  }

  async function stop() {
    controller?.abort();
    // Join startup before releasing the child. The caller awaiting site() owns the startup error.
    await running?.catch(() => {});
    await server?.close();
    server = undefined;
    running = undefined;
  }

  function close(browser?: Browser, ...extra: Array<Listener | undefined>) {
    return cleanupAll([
      { label: 'Auth browser', run: () => browser?.close() },
      { label: 'Auth dev server', run: stop },
      { label: 'Auth issuer', run: () => issuer.stop(true) },
      ...extra.map((listener) => ({ label: 'Auth fixture listener', run: () => listener?.stop(true) })),
    ]);
  }

  return { site, stop, close, diagnostics: () => server?.diagnostics() };
}
