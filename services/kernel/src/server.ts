import { parentPort, workerData } from 'node:worker_threads';
import { ConfigError } from './commerce/config.ts';
import {
  planHttpListeners,
  readHttpAddress,
  readHttpBudgets,
  runHttpListeners,
  type HttpListener,
} from './http/listeners.ts';
import { startKernelTelemetry } from './telemetry.ts';

export { ConfigError };
export type { KernelRuntimeDefaults, KernelRuntimeOverrides, ServerConfig } from './server-host.ts';

const httpListener =
  parentPort && workerData?.kind === 'kernel-http-listener' ? (workerData as HttpListener) : undefined;

// Only the multi-listener CLI supervises without serving. Module imports and
// listener isolates resolve the real synchronous API before exposing it.
const supervisor = import.meta.main && !httpListener && (process.env.KERNEL_HTTP_WORKERS ?? '1') !== '1';
type Host = typeof import('./server-host.ts');
const host = supervisor ? undefined : await import('./server-host.ts');
function supervisorOnly(): never {
  throw new Error('The HTTP supervisor cannot serve requests');
}
export const readConfig: Host['readConfig'] = host?.readConfig ?? supervisorOnly;
export const startServer: Host['startServer'] = host?.startServer ?? supervisorOnly;
export const createKernelCreditSearchSource: Host['createKernelCreditSearchSource'] =
  host?.createKernelCreditSearchSource ?? supervisorOnly;
export const createKernelRuntimeDefaults: Host['createKernelRuntimeDefaults'] =
  host?.createKernelRuntimeDefaults ?? supervisorOnly;

async function runServerProcess() {
  const shutdown = new AbortController();
  const stop = () => shutdown.abort();
  if (httpListener) parentPort!.once('message', stop);
  else {
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  }
  let stopTelemetry: Awaited<ReturnType<typeof startKernelTelemetry>>;
  try {
    if (supervisor) {
      const budgets = readHttpBudgets(process.env);
      const { port, normalQueueLimit } = readHttpAddress(process.env);
      const plan = planHttpListeners(process.env, {
        permits: budgets.httpPermits,
        ...(budgets.httpSearchPermits === undefined ? {} : { searchPermits: budgets.httpSearchPermits }),
        connections: budgets.httpPoolSize,
        reserved: budgets.httpHealthPermits,
        bearer: budgets.httpBearerPermits,
        ...(normalQueueLimit === undefined ? {} : { normalQueue: normalQueueLimit }),
      });
      await runHttpListeners(port, plan, shutdown.signal, (url) => console.info(url));
    } else {
      const config = readConfig(process.env);
      stopTelemetry = await startKernelTelemetry();
      if (!shutdown.signal.aborted) {
        const server = startServer(config, httpListener);
        try {
          await server;
          if (!shutdown.signal.aborted) {
            if (httpListener) parentPort!.postMessage(server.url.href);
            else console.info(server.url.href);
            await new Promise<void>((resolve) =>
              shutdown.signal.addEventListener('abort', () => resolve(), { once: true }),
            );
          }
        } finally {
          await server.stop();
        }
      }
    }
  } catch (error) {
    if (error instanceof ConfigError) console.error(error.message);
    else console.error(error);
    process.exitCode = 1;
  } finally {
    try {
      await stopTelemetry?.();
    } finally {
      if (httpListener) parentPort!.close();
      else {
        process.off('SIGINT', stop);
        process.off('SIGTERM', stop);
      }
    }
  }
}

/** The listener isolate calls this after installing its SQL loader. Importing the server never starts it. */
export async function runHttpListenerWorker() {
  if (httpListener) await runServerProcess();
}

if (import.meta.main) await runServerProcess();
