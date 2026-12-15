import { Worker } from 'node:worker_threads';
import { KERNEL_POOL_MAX, readHttpPoolPolicy } from '../database/pool-settings.ts';
import { ConfigError } from '../commerce/config.ts';
import { Admission, ADMISSION_LIMITS, ADMISSION_RETURN_LIMIT } from './admission.ts';

type ListenerLimits = {
  permits: number;
  searchPermits?: number;
  connections: number;
  reserved: number;
  bearer: number;
  queue: number;
  returning: number;
  normalQueue?: number;
};

export type HttpListener = {
  kind: 'kernel-http-listener';
  port: number;
  limits: ListenerLimits;
  ingressBody: { permits: number; queue: number; shared: SharedArrayBuffer };
  writerHomes?: SharedArrayBuffer;
};

export function readHttpLimit(value: string | number | undefined, name: string, fallback: number, max: number): number {
  if (value === undefined) return fallback;
  if (typeof value === 'string' && !/^\d+$/.test(value)) throw new ConfigError(name);
  const size = Number(value);
  if (!Number.isSafeInteger(size) || size < 1 || size > max) throw new ConfigError(name);
  return size;
}

export function readHttpBudgets(env: NodeJS.ProcessEnv) {
  const httpPermits = readHttpLimit(env.KERNEL_HTTP_PERMITS, 'KERNEL_HTTP_PERMITS', ADMISSION_LIMITS.permits, 128);
  const httpPoolSize = readHttpLimit(env.KERNEL_HTTP_POOL_SIZE, 'KERNEL_HTTP_POOL_SIZE', KERNEL_POOL_MAX, 100);
  const httpHealthPermits = readHttpLimit(
    env.KERNEL_HTTP_HEALTH_PERMITS,
    'KERNEL_HTTP_HEALTH_PERMITS',
    ADMISSION_LIMITS.reserved,
    8,
  );
  const httpBearerPermits = readHttpLimit(
    env.KERNEL_HTTP_BEARER_PERMITS,
    'KERNEL_HTTP_BEARER_PERMITS',
    ADMISSION_LIMITS.bearer,
    32,
  );
  let httpSearchPermits: number | undefined;
  if (env.KERNEL_HTTP_SEARCH_PERMITS !== undefined) {
    httpSearchPermits = readHttpLimit(env.KERNEL_HTTP_SEARCH_PERMITS, 'KERNEL_HTTP_SEARCH_PERMITS', 1, 128);
    requireSearchBudget(httpPermits, httpBearerPermits, httpSearchPermits);
  }
  return {
    httpPermits,
    ...(httpSearchPermits === undefined ? {} : { httpSearchPermits }),
    httpPoolSize,
    httpPoolPolicy: readHttpPoolPolicy(env.KERNEL_HTTP_POOL_POLICY, httpPoolSize),
    httpHealthPermits,
    httpBearerPermits,
  };
}

export function readHttpAddress(env: NodeJS.ProcessEnv) {
  const hostname = env.KERNEL_HOSTNAME ?? '127.0.0.1';
  const portValue = env.KERNEL_PORT ?? '4100';
  if (!/^\d+$/.test(portValue)) throw new ConfigError('KERNEL_PORT');
  const port = Number(portValue);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new ConfigError('KERNEL_PORT');

  const queueValue = env.KERNEL_NORMAL_QUEUE_LIMIT;
  let normalQueueLimit: number | undefined;
  if (queueValue !== undefined) {
    normalQueueLimit = Number(queueValue);
    if (!/^\d+$/.test(queueValue) || normalQueueLimit > ADMISSION_LIMITS.queue)
      throw new ConfigError('KERNEL_NORMAL_QUEUE_LIMIT');
  }
  return { hostname, port, ...(normalQueueLimit === undefined ? {} : { normalQueueLimit }) };
}

export function requireSearchBudget(permits: number, bearer: number, search: number, listeners = 1) {
  if (!Number.isSafeInteger(search) || search < listeners || permits - search < listeners)
    throw new ConfigError('KERNEL_HTTP_SEARCH_PERMITS');
  if (bearer < 2 * listeners) throw new ConfigError('KERNEL_HTTP_BEARER_PERMITS');
}

/** Split once at startup. Every acquisition, follower and funded return stays on its own scheduler. */
export function createListenerAdmission({ searchPermits, ...limits }: Omit<ListenerLimits, 'connections'>) {
  if (searchPermits === undefined) return new Admission(limits);
  requireSearchBudget(limits.permits, limits.bearer, searchPermits);
  // A single waiting or return position stays with ordinary requests.
  const share = (total: number) => (total < 2 ? 0 : Math.max(1, Math.floor((total * searchPermits) / limits.permits)));
  const queue = share(limits.queue);
  const bearer = share(limits.bearer);
  const returning = share(limits.returning);
  const search = new Admission({
    permits: searchPermits,
    reserved: 0,
    bearer,
    queue,
    returning,
    ...(limits.normalQueue === undefined ? {} : { normalQueue: share(limits.normalQueue) }),
  });
  return new Admission(
    {
      permits: limits.permits - searchPermits,
      reserved: limits.reserved,
      bearer: limits.bearer - bearer,
      queue: limits.queue - queue,
      returning: limits.returning - returning,
      ...(limits.normalQueue === undefined ? {} : { normalQueue: limits.normalQueue - share(limits.normalQueue) }),
    },
    search,
  );
}

export function planHttpListeners(env: NodeJS.ProcessEnv, limits: Omit<ListenerLimits, 'queue' | 'returning'>) {
  const setting = env.KERNEL_HTTP_WORKERS ?? '1';
  if (!/^[1-8]$/.test(setting)) throw new ConfigError('KERNEL_HTTP_WORKERS');
  const count = Number(setting);
  readHttpPoolPolicy(env.KERNEL_HTTP_POOL_POLICY, limits.connections, count);
  if (limits.searchPermits !== undefined)
    requireSearchBudget(limits.permits, limits.bearer, limits.searchPermits, count);
  if (count === 1) return [];
  if (process.platform !== 'linux')
    throw new ConfigError('KERNEL_HTTP_WORKERS requires Linux for shared-port listeners');
  for (const [amount, setting] of [
    [limits.permits, 'KERNEL_HTTP_PERMITS'],
    [limits.connections, 'KERNEL_HTTP_POOL_SIZE'],
    [limits.reserved, 'KERNEL_HTTP_HEALTH_PERMITS'],
    [limits.bearer, 'KERNEL_HTTP_BEARER_PERMITS'],
  ] as const) {
    if (amount < count) throw new ConfigError(`${setting} must cover KERNEL_HTTP_WORKERS`);
  }
  const share = (amount: number, index: number) => Math.floor(amount / count) + Number(index < amount % count);
  const ingressBody = {
    permits: limits.permits,
    queue: ADMISSION_LIMITS.queue,
    shared: new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT),
  };
  // Advisory only. Never transfer a permit, a queue position or a job.
  const writerHomes = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT * limits.permits);
  return Array.from({ length: count }, (_, index): Omit<HttpListener, 'port'> => ({
    kind: 'kernel-http-listener',
    limits: {
      permits: share(limits.permits, index),
      ...(limits.searchPermits === undefined ? {} : { searchPermits: share(limits.searchPermits, index) }),
      connections: share(limits.connections, index),
      reserved: share(limits.reserved, index),
      bearer: share(limits.bearer, index),
      queue: share(ADMISSION_LIMITS.queue, index),
      returning: share(ADMISSION_RETURN_LIMIT, index),
      ...(limits.normalQueue === undefined ? {} : { normalQueue: share(limits.normalQueue, index) }),
    },
    ingressBody,
    writerHomes,
  }));
}

/** Drain the entire group when a listener exits so its shared accounting cannot outlive it. */
export async function runHttpListeners(
  port: number,
  plan: readonly Omit<HttpListener, 'port'>[],
  signal: AbortSignal,
  announce: (url: string) => void,
  createWorker: (listener: HttpListener, ordinal: number) => Worker = (workerData) =>
    new Worker(new URL('./listener-worker.ts', import.meta.url), { workerData }),
): Promise<void> {
  if (signal.aborted) return;
  const [first, ...rest] = plan;
  if (!first) throw new Error('Kernel HTTP listener plan is empty');
  const listeners: { worker: Worker; exited: Promise<number> }[] = [];
  const closed = Promise.withResolvers<void>();
  let stopping = false;
  let failure: Error | undefined;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    for (const { worker } of listeners) worker.postMessage('stop');
    closed.resolve();
  };
  function start(listener: Omit<HttpListener, 'port'>, port: number): Promise<URL> {
    const worker = createWorker({ ...listener, port }, listeners.length + 1);
    const ready = Promise.withResolvers<URL>();
    const exited = new Promise<number>((resolve) => {
      worker.once('exit', (code) => {
        const error = new Error(`Kernel HTTP listener exited with status ${code}`);
        if (!stopping || code !== 0) failure ??= error;
        ready.reject(error);
        resolve(code);
        stop();
      });
    });
    worker.once('error', (error) => {
      failure ??= error instanceof Error ? error : new Error('Kernel HTTP listener failed', { cause: error });
      ready.reject(error);
      stop();
    });
    worker.once('message', (url: string) => ready.resolve(new URL(url)));
    listeners.push({ worker, exited });
    return ready.promise;
  }

  signal.addEventListener('abort', stop, { once: true });
  try {
    let url: URL;
    if (port === 0) {
      url = await start(first, port);
      if (!stopping) await Promise.all(rest.map((listener) => start(listener, Number(url.port))));
    } else {
      [url] = await Promise.all([start(first, port), ...rest.map((listener) => start(listener, port))]);
    }
    if (!stopping) {
      announce(url.href);
      await closed.promise;
    }
  } catch (error) {
    if (!signal.aborted) throw failure ?? error;
  } finally {
    stop();
    await Promise.all(listeners.map(({ exited }) => exited));
    signal.removeEventListener('abort', stop);
  }
  if (failure) throw failure;
}
