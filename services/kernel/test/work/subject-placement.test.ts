import { expect, test } from 'bun:test';
import { MessageChannel } from 'node:worker_threads';
import { receiveSubjectCommands, subjectSupervisor } from '../../src/search/subject-placement.ts';

test('replacement drains the old catalogue wake and starts a paused or expired successor without a scan', async () => {
  const { port1, port2 } = new MessageChannel();
  const events: string[] = [];
  const reached = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const fail = () => events.push('lost');
  const parent = subjectSupervisor(port1, fail);
  const child = receiveSubjectCommands(
    port2,
    (generations, wake) => {
      const key = generations.join(',');
      events.push('prepare ' + key);
      return (paused) => {
        events.push((paused ? 'paused ' : 'active ') + key);
        return {
          async pause() {
            events.push('pause ' + key);
          },
          resume() {
            events.push('resume ' + key);
          },
          async stop() {
            events.push('stop ' + key);
            if (wake) await wake(generations[0]!);
            events.push('drained ' + key);
          },
        };
      };
    },
    fail,
  );
  port1.on('message', parent.accept);
  port2.on('message', child.accept);
  try {
    const deadline = Date.now() + 30_000;
    const first = await parent.prepare([1], async (generation) => {
      events.push('wake ' + generation);
      reached.resolve();
      await release.promise;
    });
    const old = first(false, deadline);
    await old.ready;
    await Promise.all([old.pause(), old.pause()]);
    old.resume();
    const replace = await parent.prepare([1, 2]);
    const drain = old.stop();
    expect(old.stop()).toBe(drain);
    await reached.promise;
    expect(events).toEqual(['prepare 1', 'active 1', 'pause 1', 'resume 1', 'prepare 1,2', 'stop 1', 'wake 1']);
    release.resolve();
    await drain;
    const next = replace(true, deadline);
    await next.ready;
    next.resume();
    await next.stop();
    // A turn may be abandoned between preparation and activation.
    const abandoned = await parent.prepare([3]);
    const final = await parent.prepare([4]);
    expect(() => abandoned(false, deadline)).toThrow('superseded');
    const late = final(false, 1);
    await late.ready;
    await late.stop();
    await child.finish();
    expect(events.slice(7)).toEqual([
      'drained 1',
      'paused 1,2',
      'resume 1,2',
      'stop 1,2',
      'drained 1,2',
      'prepare 3',
      'prepare 4',
      'paused 4',
      'stop 4',
      'drained 4',
    ]);
  } finally {
    release.resolve();
    parent.close();
    child.abort();
    port1.close();
    port2.close();
  }
});

test('a lost channel or unknown confirmation closes outstanding and future controls', async () => {
  for (const fault of ['close', 'ack', 'sequence', 'send']) {
    let failures = 0;
    const parent = subjectSupervisor(
      {
        postMessage() {
          if (fault === 'send') throw new Error('Unavailable channel');
        },
      },
      () => failures++,
    );
    const pending = parent.prepare([1]);
    if (fault === 'close') parent.close();
    if (fault === 'ack') parent.accept({ subject: 'done', n: 2 });
    if (fault === 'sequence') parent.accept({ subject: 'call', n: 2, body: { op: 'catalogue', generation: 1 } });
    await expect(pending).rejects.toThrow('control lost');
    await expect(parent.prepare([2])).rejects.toThrow('control closed');
    expect(failures).toBe(fault === 'close' ? 0 : 1);
  }
});

test('a thread shutdown cannot report an active Subject owner as already drained', async () => {
  let drained = 0;
  const child = receiveSubjectCommands(
    { postMessage() {} },
    () => () => ({
      async pause() {},
      resume() {},
      async stop() {
        drained++;
      },
    }),
    () => {
      throw new Error('Unexpected protocol loss');
    },
  );
  child.accept({ subject: 'call', n: 1, body: { op: 'prepare', generations: [1], wake: false } });
  child.accept({ subject: 'call', n: 2, body: { op: 'start', paused: false, deadline: Date.now() + 30_000 } });
  await expect(child.finish()).rejects.toThrow('did not drain');
  expect(drained).toBe(1);
});
