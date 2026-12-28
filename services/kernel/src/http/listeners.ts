import { MessageChannel, Worker, type MessagePort } from 'node:worker_threads';
import { KERNEL_POOL_MAX, readHttpPoolPolicy } from '../database/pool-settings.ts';
import { ConfigError } from '../commerce/config.ts';
import { Admission } from './admission.ts';
import { ADMISSION_LIMITS, ADMISSION_RETURN_LIMIT } from './admission-limits.ts';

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
  /** Outstanding transfers per entry and destination, including incomplete bodies. */
  subjectTransfers?: number;
  placement?: 'entry' | 'search' | 'create';
  ports?: MessagePort[];
  /** Startup declarations from the first complete entry, separate from untrusted request bytes. */
  declarations?: MessagePort[];
};

const dedicated = (listener: Pick<HttpListener, 'placement'>) =>
  listener.placement === 'search' || listener.placement === 'create';

function checkPlacement(env: NodeJS.ProcessEnv) {
  if (env.KERNEL_HTTP_PLACEMENT === undefined || env.KERNEL_HTTP_PLACEMENT === 'shared') {
    if (env.KERNEL_HTTP_SUBJECT_WRITERS !== undefined) throw new ConfigError('KERNEL_HTTP_SUBJECT_WRITERS');
    if (env.KERNEL_HTTP_SUBJECT_QUEUES !== undefined) throw new ConfigError('KERNEL_HTTP_SUBJECT_QUEUES');
    return false;
  }
  if (env.KERNEL_HTTP_PLACEMENT !== 'subjects') throw new ConfigError('KERNEL_HTTP_PLACEMENT');
  if (env.KERNEL_HTTP_WORKERS !== '4') throw new ConfigError('KERNEL_HTTP_WORKERS');
  if (env.KERNEL_HTTP_SEARCH_PERMITS !== undefined) throw new ConfigError('KERNEL_HTTP_SEARCH_PERMITS');
  if ((env.KERNEL_HTTP_POOL_POLICY ?? 'shared') !== 'shared') throw new ConfigError('KERNEL_HTTP_POOL_POLICY');
  return true;
}

// Both public entries have the same capacity. Size the three independent
// waits from burst demand, and the active writers from measured hold time.
// Verification runs on a separate grant before an original joins the writers.
// Fund one overlapping checkout in their shared pool when sizing this path.
function subjectBudgets(env: NodeJS.ProcessEnv, permits: number, connections: number) {
  const writers =
    env.KERNEL_HTTP_SUBJECT_WRITERS === undefined
      ? undefined
      : readHttpLimit(
          env.KERNEL_HTTP_SUBJECT_WRITERS,
          'KERNEL_HTTP_SUBJECT_WRITERS',
          1,
          Math.min(permits - 3, connections - 4),
        );
  const setting = env.KERNEL_HTTP_SUBJECT_QUEUES;
  if (setting === undefined) return { writers };
  const match = /^(\d{1,3}),(\d{1,3}),(\d{1,3})$/.exec(setting);
  if (!match || env.KERNEL_NORMAL_QUEUE_LIMIT !== undefined) throw new ConfigError('KERNEL_HTTP_SUBJECT_QUEUES');
  const entry = Number(match[1]);
  const search = Number(match[2]);
  const create = Number(match[3]);
  if (2 * entry + search + create > 512) throw new ConfigError('KERNEL_HTTP_SUBJECT_QUEUES');
  return { writers, queues: [entry, entry, search, create] };
}

export function readHttpLimit(value: string | number | undefined, name: string, fallback: number, max: number): number {
  if (value === undefined) return fallback;
  if (typeof value === 'string' && !/^\d+$/.test(value)) throw new ConfigError(name);
  const size = Number(value);
  if (!Number.isSafeInteger(size) || size < 1 || size > max) throw new ConfigError(name);
  return size;
}

export function readHttpBudgets(env: NodeJS.ProcessEnv) {
  const subjects = checkPlacement(env);
  const httpPermits = readHttpLimit(env.KERNEL_HTTP_PERMITS, 'KERNEL_HTTP_PERMITS', ADMISSION_LIMITS.permits, 128);
  const httpPoolSize = readHttpLimit(env.KERNEL_HTTP_POOL_SIZE, 'KERNEL_HTTP_POOL_SIZE', KERNEL_POOL_MAX, 100);
  if (subjects) subjectBudgets(env, httpPermits, httpPoolSize);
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
export function createListenerAdmission(
  { searchPermits, ...limits }: Omit<ListenerLimits, 'connections'>,
  dedicatedSearch = false,
) {
  if (searchPermits === undefined) return new Admission(limits, undefined, dedicatedSearch);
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
  const subjects = checkPlacement(env);
  if (subjects && limits.searchPermits !== undefined) throw new ConfigError('KERNEL_HTTP_SEARCH_PERMITS');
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
  const share = (amount: number, index: number, owners = count) =>
    Math.floor(amount / owners) + Number(index < amount % owners);
  const ingressBody = {
    permits: limits.permits,
    queue: ADMISSION_LIMITS.queue,
    shared: new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT),
  };
  // Advisory only. Never transfer a permit, a queue position or a job.
  const writerHomes = new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT * limits.permits);
  const plan = Array.from({ length: count }, (_, index): Omit<HttpListener, 'port'> => ({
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
  if (subjects) {
    // Two direct listeners own ordinary requests. Keep one executor for
    // each independent Subject queue. Divide the existing limits once.
    const divide = (total: number, ranking: number, writing: number) => {
      const reads = total - ranking - writing;
      return [Math.ceil(reads / 2), Math.floor(reads / 2), ranking, writing];
    };
    const waits = (n: number) => {
      const ranking = Math.ceil((n * 7) / 16);
      return divide(n, ranking, Math.floor(((n - ranking) * 5) / 9));
    };
    const { writers, queues } = subjectBudgets(env, limits.permits, limits.connections);
    if (queues && limits.normalQueue !== undefined) throw new ConfigError('KERNEL_HTTP_SUBJECT_QUEUES');
    const writing = writers ?? Math.max(1, Math.floor(limits.permits / 8));
    const writeSessions = writers === undefined ? undefined : writers + 1;
    const permits = divide(
      limits.permits,
      Math.min(limits.permits - writing - 2, Math.floor(limits.permits / 2)),
      writing,
    );
    const slots = queues ?? waits(ADMISSION_LIMITS.queue);
    // Repartition waiting places without buying extra bytes. A single
    // shared budget still covers both the entry and receiver copies.
    if (queues) ingressBody.permits = Math.min(ingressBody.permits, ADMISSION_LIMITS.queue);
    const roles = ['entry', 'entry', 'search', 'create'] as const;
    for (const [i, item] of plan.entries()) {
      item.placement = roles[i]!;
      item.limits.permits = permits[i]!;
      item.limits.queue = slots[i]!;
      if (writeSessions !== undefined)
        item.limits.connections = i === 3 ? writeSessions : share(limits.connections - writeSessions, i, 3);
      if (queues && item.placement === 'entry')
        item.subjectTransfers = Math.max(ADMISSION_LIMITS.queue, Math.ceil((slots[2]! + slots[3]!) / 2));
      if (limits.normalQueue !== undefined)
        item.limits.normalQueue = Math.min(item.limits.queue, waits(limits.normalQueue)[i]!);
      item.limits.returning = item.placement === 'search' ? ADMISSION_RETURN_LIMIT : 0;
    }
  }
  return plan;
}

export function listenerPorts(listener: HttpListener) {
  return [...(listener.ports ?? []), ...(listener.declarations ?? [])];
}

function connectListeners(plan: readonly Omit<HttpListener, 'port'>[]) {
  const wired = plan.map((l) => ({ ...l, ports: [] as MessagePort[], declarations: [] as MessagePort[] }));
  for (const source of wired.filter((l) => l.placement === 'entry')) {
    for (const destination of wired.filter(dedicated)) {
      const pair = new MessageChannel();
      source.ports.push(pair.port1);
      destination.ports.push(pair.port2);
      if (source === wired[0]) {
        const setup = new MessageChannel();
        source.declarations.push(setup.port1);
        destination.declarations.push(setup.port2);
      }
    }
  }
  return wired;
}

/** Drain the entire group when a listener exits so its shared accounting cannot outlive it. */
export async function runHttpListeners(
  port: number,
  plan: readonly Omit<HttpListener, 'port'>[],
  signal: AbortSignal,
  announce: (url: string) => void,
  createWorker: (listener: HttpListener, ordinal: number) => Worker = (workerData) =>
    new Worker(new URL('./listener-worker.ts', import.meta.url), {
      workerData,
      transferList: listenerPorts(workerData),
    }),
): Promise<void> {
  if (signal.aborted) return;
  const [first, ...rest] = connectListeners(plan);
  if (!first) throw new Error('Kernel HTTP listener plan is empty');
  const listeners: { worker: Worker; exited: Promise<number>; receiver: boolean }[] = [];
  const closed = Promise.withResolvers<void>();
  let stopping = false;
  let failure: Error | undefined;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    const direct = listeners.filter((s) => !s.receiver);
    for (const { worker } of direct) worker.postMessage('stop');
    // An active public request may still need to cross the port. Keep
    // the workers that never accept a socket alive through its response.
    void Promise.all(direct.map((s) => s.exited)).then(() => {
      for (const { worker, receiver } of listeners) if (receiver) worker.postMessage('stop');
    });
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
    listeners.push({ worker, exited, receiver: dedicated(listener) });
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
