import { expect, test } from 'bun:test';
import { MessageChannel } from 'node:worker_threads';
import { planHttpListeners } from '../../src/http/listeners.ts';
import { paceSubjectTransfers, receiveSubjects, subjectDispatch } from '../../src/http/subject-dispatch.ts';
import { bindDispatchDeadline, httpRequestDeadline } from '../../src/request/deadline.ts';
import { DEFAULT_BODY_LIMIT } from '../../src/http/body.ts';

const env = { KERNEL_HTTP_WORKERS: '4', KERNEL_HTTP_PLACEMENT: 'subjects' };
const limits = { permits: 32, connections: 16, reserved: 4, bearer: 4, normalQueue: 32 };
const paired = { ...env, KERNEL_HTTP_WORKERS: '5' };
const pairedLimits = { ...limits, reserved: 5, bearer: 5 };

function fixture() {
  const [entry] = planHttpListeners(env, limits);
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
  'Two writers share the transfer limit and the same outstanding counts',
  async () => {
    const plan = planHttpListeners(paired, pairedLimits);
    expect(plan.map((p) => p.placement)).toEqual(['entry', 'entry', 'search', 'create', 'create']);
    expect(plan.map((p) => p.limits.connections)).toEqual([4, 4, 4, 2, 2]);
    expect(plan.map((p) => p.limits.permits)).toEqual([6, 6, 16, 2, 2]);
    expect(plan.map((p) => p.limits.queue)).toEqual([4, 4, 14, 5, 5]);
    const hints = plan[0]!.commandLoad!;
    expect(plan[1]!.commandLoad?.shared).toBe(hints.shared);
    const load = new Int32Array(hints.shared);
    const channels = Array.from({ length: 6 }, () => new MessageChannel());
    const listeners = plan
      .slice(0, 2)
      .map((p, i) => subjectDispatch({ ...p, port: 0, ports: channels.slice(3 * i, 3 * i + 3).map((c) => c.port1) }));
    const received: { port: MessageChannel['port2']; id: number }[] = [];
    try {
      for (const { port2 } of channels) port2.on('message', ({ id }) => received.push({ port: port2, id }));
      const pending = [listeners[0]!(post(''))!, listeners[1]!(post(''))!];
      expect([...load]).toEqual([1, 1]);
      for (let i = 1; i < 32; i++) pending.push(listeners[0]!(post(''))!);
      expect(load[0]! + load[1]!).toBe(33);
      expect((await listeners[0]!(post(''))!).status).toBe(503);
      const deadline = Date.now() + 1000;
      while (received.length < 33 && Date.now() < deadline) await Bun.sleep(1);
      expect(received).toHaveLength(33);
      for (const { port, id } of received) {
        port.postMessage({ lost: id });
        port.postMessage({ lost: id });
      }
      const replies = await Promise.all(pending);
      for (const response of replies) expect(await response.json()).toMatchObject({ effect_status: 'unknown' });
      expect([...load]).toEqual([0, 0]);
      expect(new Int32Array(plan[0]!.ingressBody.shared)[0]).toBe(0);
      const bad = post('');
      bad.headers.set('content-length', String(DEFAULT_BODY_LIMIT + 1));
      expect((await listeners[1]!(bad)!).status).toBe(413);
      expect([...load]).toEqual([0, 0]);
    } finally {
      for (const { port1, port2 } of channels) {
        port1.close();
        port2.close();
      }
    }
  },
);

test.skipIf(process.platform !== 'linux')('A fifth executor cannot increase any declared admission budget', () => {
  expect(() => planHttpListeners(paired, limits)).toThrow();
  for (const total of [5, 6, 7, 8, 15, 17, 24, 32, 99]) {
    for (let normalQueue = 0; normalQueue <= 32; normalQueue++) {
      const requested = { ...pairedLimits, normalQueue, permits: total, connections: total };
      const plan = planHttpListeners(paired, requested);
      for (const key of Object.keys(requested) as (keyof typeof requested)[]) {
        expect(plan.reduce((sum, p) => sum + p.limits[key]!, 0)).toBe(requested[key]);
      }
      expect(
        plan.every((p) => p.limits.connections && p.limits.permits && p.limits.normalQueue! <= p.limits.queue),
      ).toBe(true);
    }
  }
});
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

test('A writer pulls live transfers in order and releases its place even after a lost reply', async () => {
  const hold = Promise.withResolvers<void>();
  const seen: string[] = [];
  const serve = paceSubjectTransfers(1, async (request, peer) => {
    seen.push(peer!);
    if (peer === 'running') {
      await hold.promise;
      throw new Error('lost after dispatch');
    }
    return new Response(await request.text());
  });
  const first = serve(post(''), 'running');
  const next = serve(post(''), 'next');
  const cancel = new AbortController();
  const cancelled = serve(post('', cancel.signal), 'cancelled');
  const late = serve(bindDispatchDeadline(post(''), Date.now() + 50), 'late');
  const last = serve(post(''), 'last');
  cancel.abort();
  for (const response of await Promise.all([cancelled, late])) {
    expect(await response.json()).toMatchObject({ code: 'deadline_exceeded', effect_status: 'not_applied' });
  }
  expect(seen).toEqual(['running']);
  hold.resolve();
  await expect(first).rejects.toThrow('lost after dispatch');
  expect(await (await next).text()).toBe('{ "語" : 1 }');
  expect(await (await last).text()).toBe('{ "語" : 1 }');
  expect((await serve(post(''), 'return')).status).toBe(200);
  expect(seen).toEqual(['running', 'next', 'last', 'return']);
});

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
