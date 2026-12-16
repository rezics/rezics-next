import { expect, test } from 'bun:test';
import { MessageChannel } from 'node:worker_threads';
import { planHttpListeners, readHttpBudgets } from '../../src/http/listeners.ts';
import { receiveSubjects, subjectDispatch } from '../../src/http/subject-dispatch.ts';
import { bindDispatchDeadline, httpRequestDeadline } from '../../src/request/deadline.ts';
import { DEFAULT_BODY_LIMIT } from '../../src/http/body.ts';

const env = { KERNEL_HTTP_WORKERS: '4', KERNEL_HTTP_PLACEMENT: 'subjects' };
const limits = { permits: 32, connections: 16, reserved: 4, bearer: 4, normalQueue: 32 };

function fixture(plan = planHttpListeners(env, limits)) {
  const [entry] = plan;
  const query = new MessageChannel();
  const create = new MessageChannel();
  const dispatch = subjectDispatch({ ...entry!, port: 0, ports: [query.port1, create.port1] });
  const bytes = new Int32Array(entry!.ingressBody.shared);
  return {
    dispatch,
    query: query.port2,
    create: create.port2,
    bytes,
    close() {
      for (const channel of [query, create]) {
        channel.port1.close();
        channel.port2.close();
      }
    },
  };
}
function post(path: string, signal?: AbortSignal) {
  return new Request('http://kernel.test/v1/subjects' + path, {
    method: 'POST',
    ...(signal && { signal }),
    headers: { 'content-type': 'application/json', 'if-match': '"draft"' },
    body: '{ "語" : 1 }',
  });
}
test.skipIf(process.platform !== 'linux')(
  'Subject placement partitions admission once and rejects two competing splits',
  () => {
    for (const total of [4, 5, 13, 16, 32, 99, 128]) {
      for (const queue of [0, 1, 2, 11, 31, 32]) {
        const plan = planHttpListeners(env, { ...limits, permits: total, normalQueue: queue });
        expect(plan.map((p) => p.placement)).toEqual(['entry', 'entry', 'search', 'create']);
        for (const [key, expected] of Object.entries({
          ...limits,
          permits: total,
          normalQueue: queue,
          returning: 2,
          queue: 32,
        })) {
          expect(plan.reduce((n, { limits }) => n + Number(limits[key as keyof typeof limits]), 0)).toBe(expected);
        }
        for (const { limits } of plan) {
          expect(limits.permits).toBeGreaterThan(0);
          expect(limits.normalQueue!).toBeLessThanOrEqual(limits.queue);
        }
      }
    }
    for (const options of [
      { KERNEL_HTTP_WORKERS: '2' },
      { KERNEL_HTTP_POOL_POLICY: 'separate' },
      { KERNEL_HTTP_PLACEMENT: 'typo' },
      { KERNEL_HTTP_SEARCH_PERMITS: '4' },
    ])
      expect(() => planHttpListeners({ ...env, ...options }, limits)).toThrow(/KERNEL_HTTP_/);
  },
);

test.skipIf(process.platform !== 'linux')(
  'Subject verification can overlap all writers within the paid session and ingress budgets',
  () => {
    const settings = {
      ...env,
      KERNEL_HTTP_SUBJECT_QUEUES: '32,112,80',
      KERNEL_HTTP_SUBJECT_WRITERS: '6',
    };
    const budget = { permits: 48, connections: 19, reserved: 4, bearer: 4 };
    const plan = planHttpListeners(settings, budget);
    expect(plan.map(({ limits }) => [limits.permits, limits.connections, limits.queue])).toEqual([
      [9, 4, 32],
      [9, 4, 32],
      [24, 4, 112],
      [6, 7, 80],
    ]);
    for (const listener of plan) {
      expect(listener.ingressBody.shared).toBe(plan[0]!.ingressBody.shared);
      expect(listener.ingressBody.permits + listener.ingressBody.queue).toBe(64);
      expect(listener.subjectTransfers).toBe(listener.placement === 'entry' ? 96 : undefined);
    }
    for (const total of [10, 11, 12, 19, 40]) {
      const sized = planHttpListeners(settings, { ...budget, connections: total, permits: total });
      for (const key of ['permits', 'connections'] as const) {
        expect(sized[3]!.limits[key]).toBe(key === 'permits' ? 6 : 7);
        expect(sized.every((listener) => listener.limits[key] > 0)).toBe(true);
        expect(sized.reduce((sum, listener) => sum + listener.limits[key], 0)).toBe(total);
      }
    }
    for (const options of [
      { KERNEL_HTTP_PLACEMENT: 'shared' },
      { KERNEL_HTTP_SUBJECT_WRITERS: '16' },
      { KERNEL_HTTP_SUBJECT_WRITERS: '0' },
      { KERNEL_HTTP_SUBJECT_QUEUES: '128,128,129' },
      { KERNEL_HTTP_SUBJECT_QUEUES: '30,10' },
      { KERNEL_HTTP_SUBJECT_QUEUES: '-1,2,3' },
      { KERNEL_NORMAL_QUEUE_LIMIT: '4' },
    ])
      expect(() => planHttpListeners({ ...settings, ...options }, budget)).toThrow(/KERNEL_HTTP_SUBJECT_/);
    expect(() => planHttpListeners(settings, { ...budget, permits: 8 })).toThrow('KERNEL_HTTP_SUBJECT_WRITERS');
    expect(planHttpListeners(settings, { ...budget, permits: 9, connections: 10 })[3]!.limits).toMatchObject({
      permits: 6,
      connections: 7,
    });
    expect(() => planHttpListeners(settings, { ...budget, connections: 9 })).toThrow('KERNEL_HTTP_SUBJECT_WRITERS');
    expect(() => readHttpBudgets({ ...settings, KERNEL_HTTP_POOL_SIZE: '9', KERNEL_HTTP_PERMITS: '48' })).toThrow(
      'KERNEL_HTTP_SUBJECT_WRITERS',
    );
  },
);

test.skipIf(process.platform !== 'linux')(
  'An expanded Subject transfer limit holds only the funded originals until each executor replies',
  async () => {
    const f = fixture(
      planHttpListeners(
        { ...env, KERNEL_HTTP_SUBJECT_QUEUES: '32,112,80' },
        { permits: 48, connections: 18, reserved: 4, bearer: 4 },
      ),
    );
    const pending: Promise<Response>[] = [];
    const start = () => {
      const request = post('');
      request.headers.set('content-length', String(new TextEncoder().encode('{ "語" : 1 }').byteLength));
      return f.dispatch(request)!;
    };
    try {
      for (let i = 0; i < 96; i++) pending.push(start());
      const overflow = await start();
      expect(overflow.status).toBe(503);
      expect(await overflow.json()).toMatchObject({ code: 'overloaded', effect_status: 'not_applied' });
      receiveSubjects([f.create], async () => new Response(null, { status: 201 }));
      expect((await Promise.all(pending)).every((reply) => reply.status === 201)).toBe(true);
      expect((await start()).status).toBe(201);
      expect(Atomics.load(f.bytes, 0)).toBe(0);
    } finally {
      f.close();
      await Promise.allSettled(pending);
    }
  },
);

test.skipIf(process.platform !== 'linux')(
  'A private executor receives the original wire bytes, peer and deadline exactly once',
  async () => {
    const f = fixture();
    try {
      const deadline = Date.now() + 1500;
      const observed: unknown[] = [];
      receiveSubjects([f.query], async (request, peer) => {
        observed.push([
          request.url,
          peer,
          httpRequestDeadline(request, 60000),
          request.headers.get('if-match'),
          await request.text(),
        ]);
        return new Response('ok', { status: 202, headers: { 'x-from': 'query' } });
      });
      expect(f.dispatch(post('/other'))).toBeUndefined();
      expect(f.dispatch(new Request('http://kernel.test/v1/subjects'))).toBeUndefined();
      for (const path of [':search?k=1', ':facets']) {
        const req = bindDispatchDeadline(post(path), deadline);
        const result = await f.dispatch(req, '127.0.0.7')!;
        expect([result.status, await result.text(), result.headers.get('x-from')]).toEqual([202, 'ok', 'query']);
        expect(observed.splice(0)).toEqual([[req.url, '127.0.0.7', deadline, '"draft"', '{ "語" : 1 }']]);
        expect(Atomics.load(f.bytes, 0)).toBe(0);
      }
    } finally {
      f.close();
    }
  },
);

test.skipIf(process.platform !== 'linux')(
  'A cancelled caller and a lost command answer never trigger a second submission',
  async () => {
    const f = fixture();
    const entered = Promise.withResolvers<void>();
    let attempts = 0,
      cancelled = false;
    try {
      receiveSubjects([f.create], async (request) => {
        attempts++;
        entered.resolve();
        await new Promise<void>((resolve) =>
          request.signal.addEventListener(
            'abort',
            () => {
              cancelled = true;
              resolve();
            },
            { once: true },
          ),
        );
        throw new Error('lost after dispatch');
      });
      const overdue = await f.dispatch(bindDispatchDeadline(post(''), Date.now() - 1))!;
      expect(await overdue.json()).toMatchObject({ code: 'deadline_exceeded', effect_status: 'not_applied' });
      const oversized = post('');
      oversized.headers.set('content-length', String(DEFAULT_BODY_LIMIT + 1));
      expect((await f.dispatch(oversized)!).status).toBe(413);
      const caller = new AbortController();
      const pending = f.dispatch(post('', caller.signal))!;
      await entered.promise;
      expect(Atomics.load(f.bytes, 0)).toBeGreaterThan(0);
      caller.abort();
      const result = await pending;
      expect(await result.json()).toMatchObject({ code: 'internal_error', retryable: false, effect_status: 'unknown' });
      expect([attempts, cancelled, Atomics.load(f.bytes, 0)]).toEqual([1, true, 0]);
    } finally {
      f.close();
    }
  },
);

test.skipIf(process.platform !== 'linux')(
  'Timing out the caller leaves the unacknowledged transfer charged until its one late reply',
  async () => {
    const f = fixture();
    try {
      const received = Promise.withResolvers<number>();
      f.create.once('message', ({ id }) => received.resolve(id));
      const pending = f.dispatch(bindDispatchDeadline(post(''), Date.now() + 150))!;
      const id = await received.promise;
      const response = await pending;
      expect(await response.json()).toMatchObject({ effect_status: 'unknown', retryable: false });
      expect(Atomics.load(f.bytes, 0)).toBeGreaterThan(0);
      f.create.postMessage({ lost: id });
      f.create.postMessage({ lost: id });
      const until = Date.now() + 500;
      while (Atomics.load(f.bytes, 0) && Date.now() < until) await Bun.sleep(1);
      expect(Atomics.load(f.bytes, 0)).toBe(0);
    } finally {
      f.close();
    }
  },
);
