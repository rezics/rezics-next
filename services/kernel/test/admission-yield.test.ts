import { expect, spyOn, test } from 'bun:test';
import { Admission } from '../src/http/admission.ts';
import type { JobContext } from '../src/http/job.ts';
import { ReadArrivals } from '../src/semantic/book-detail-arrivals.ts';
import { runSubjectCreation, shareSubjectWriterHomes } from '../src/semantic/http/create-admission.ts';

const later = () => ({ deadline: Date.now() + 5000 });

test('completed Detail reads can still identify a burst on their own admission lane', () => {
  const entry = new ReadArrivals();
  const continuation = new ReadArrivals();
  expect(entry.observe(100, 0)).toBe(100);
  expect(entry.observe(110, 6)).toBe(116);
  // Neither earlier call has to be running. A separate lane remains cold.
  expect(entry.observe(120, 0)).toBe(140);
  expect(continuation.observe(120, 0)).toBe(120);
  expect(entry.observe(131, 0)).toBe(131);
  expect(entry.observe(200, 6)).toBe(206);
});

test('Book writers see other listeners without blocking a neighbor or letting it starve', async () => {
  const shared = new SharedArrayBuffer(2 * Int32Array.BYTES_PER_ELEMENT);
  const left = new Admission({ permits: 1, reserved: 1, queue: 14 });
  const right = new Admission({ permits: 1, reserved: 1, queue: 14 });
  for (const listener of [left, right]) shareSubjectWriterHomes(listener, shared);
  const hold = gate();
  const opening = gate();
  const started = gate();
  const order: number[] = [];
  const birth = (listener: Admission, home: number, work?: () => Promise<void>) =>
    runSubjectCreation(
      listener,
      later(),
      'schema:Book',
      1,
      async () => {
        order.push(home);
        if (order.length === 2) started.open();
        await work?.();
        return { replayed: false };
      },
      home,
    );
  const active = birth(left, 0, () => hold.opened);
  try {
    const first = birth(right, 12, () => opening.opened);
    const turns = [1, 2, 2048, 3072, 4095].map((home) => birth(right, home));
    await started.opened;
    expect(order).toEqual([0, 12]);
    expect(right.waitingNormal).toBe(5);
    opening.open();
    await Promise.all([first, ...turns]);
    // Both adjacent jobs have been passed twice, even the one that was
    // second in line. Neither waits for a matching remote home to leave.
    expect(order).toEqual([0, 12, 2048, 3072, 1, 2, 4095]);
    expect(right.waitingNormal).toBe(0);
    await expect(
      birth(right, 0, async () => {
        throw new Error('denied');
      }),
    ).rejects.toThrow('denied');
    expect([...new Int32Array(shared)].sort()).toEqual([0, 1]);
  } finally {
    opening.open();
    hold.open();
    await active;
  }
  expect([...new Int32Array(shared)]).toEqual([0, 0]);
});

test('a late Book promotion leaves the grant to a viable writer without changing either deadline', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 4 });
  const hold = gate();
  const started = gate();
  const clock = spyOn(Date, 'now').mockReturnValue(10_000);
  const order: string[] = [];
  const submit = (name: string, job: JobContext) =>
    runSubjectCreation(admission, job, 'schema:Book', 1, async () => {
      order.push(name);
      if (name === 'first') {
        started.open();
        await hold.opened;
      }
      return { replayed: false };
    });
  try {
    const first = submit('first', { deadline: 12_000 });
    await started.opened;
    const stale = { deadline: 12_000 };
    const refused = submit('stale', stale).catch((error: unknown) => error);
    clock.mockReturnValue(10_004);
    const viable = { deadline: 12_000 };
    const next = submit('next', viable);
    expect(admission.waitingNormal).toBe(2);
    // Simulate a late timer. Both original deadlines are still in the future.
    clock.mockReturnValue(11_500);
    hold.open();
    const [, error] = await Promise.all([first, refused, next]);
    expect(error).toMatchObject({ code: 'overloaded', admission: { reason: 'deadline' } });
    expect(order).toEqual(['first', 'next']);
    expect([stale.deadline, viable.deadline]).toEqual([12_000, 12_000]);
    expect([admission.waiting, admission.running.normal]).toEqual([0, 0]);
  } finally {
    hold.open();
    clock.mockRestore();
  }
});

test('a signed original spends one entry window across verification and writing, including delayed timers', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, bearer: 1, queue: 6 });
  const clock = spyOn(Date, 'now').mockReturnValue(10_000);
  const older = { deadline: 12_000, admitBy: 11_500 };
  const fresh = { deadline: 13_000, admitBy: 12_500 };
  const entered = gate();
  const hold = gate();
  const writing = gate();
  const calls: string[] = [];
  const verify = (job: JobContext, name: string) =>
    admission.verify(job, true, async () => {
      calls.push(name);
    });
  const create = (job: JobContext, name: string) =>
    runSubjectCreation(admission, job, 'schema:Book', 1, async (permit) => {
      calls.push(name);
      if (name === 'active') {
        entered.open();
        await writing.opened;
        // A contention retry belongs to the already admitted original.
        await permit(async () => {}, { reserveReturn: true });
        calls.push('returned');
      }
      return { replayed: false };
    });
  try {
    const bearer = admission.verify(older, true, () => hold.opened);
    const active = create(older, 'active');
    await entered.opened;
    const stale = verify(older, 'too late').catch((e: unknown) => e);
    const next = verify(fresh, 'verified');
    clock.mockReturnValue(11_400);
    const queued = create(older, 'late write').catch((e: unknown) => e);
    clock.mockReturnValue(11_500);
    hold.open();
    writing.open();
    const [, , rejected, , refused] = await Promise.all([bearer, active, stale, next, queued]);
    expect(rejected).toMatchObject({ admission: { lane: 'bearer', reason: 'deadline' } });
    expect(refused).toMatchObject({ admission: { lane: 'normal', reason: 'deadline' } });
    await expect(create(older, 'late direct')).rejects.toMatchObject({ admission: { reason: 'deadline' } });
    const stalled = verify({ deadline: 13_000, admitBy: 11_501 }, 'stalled');
    clock.mockReturnValue(11_501);
    await expect(stalled).rejects.toMatchObject({ admission: { lane: 'bearer', reason: 'deadline' } });
    await create(fresh, 'fresh');
    expect(calls.sort()).toEqual(['active', 'fresh', 'returned', 'verified']);
    expect([admission.waiting, admission.running.normal, admission.running.bearer]).toEqual([0, 0, 0]);
    expect(older.deadline).toBe(12_000);
  } finally {
    hold.open();
    writing.open();
    clock.mockRestore();
  }
});

test('conflicted Book writers wait before checkout, release aborted slots and grow again after clean commits', async () => {
  const admission = new Admission({ permits: 8, reserved: 1, queue: 12 });
  const birth = (work: (conflict: () => void) => Promise<void>, context: JobContext = later()) =>
    runSubjectCreation(admission, context, 'schema:Book', undefined, async (_, conflict) => {
      await work(conflict);
      return { replayed: false };
    });
  await birth(async (conflict) => {
    for (let i = 0; i < 8; i++) conflict();
  });
  const first = gate(),
    final = gate();
  const started: number[] = [];
  const hold = birth(async () => {
    started.push(0);
    await first.opened;
  });
  const abort = new AbortController();
  const cancelled = birth(
    async () => {
      throw new Error('cancelled job entered');
    },
    { ...later(), signal: abort.signal },
  );
  abort.abort();
  await expect(cancelled).rejects.toMatchObject({ name: 'AbortError' });
  const expired = birth(
    async () => {
      throw new Error('expired job entered');
    },
    { deadline: Date.now() + 20 },
  );
  await expect(expired).rejects.toMatchObject({ code: 'overloaded' });
  const waiting = Array.from({ length: 6 }, (_, i) =>
    birth(async () => {
      started.push(i + 1);
    }),
  );
  await expect(birth(async () => {})).rejects.toMatchObject({ code: 'overloaded' });
  expect(admission.waitingNormal).toBe(6);
  expect(admission.running.normal).toBe(1);
  await runSubjectCreation(admission, later(), 'schema:Person', undefined, async () => ({ replayed: false }));
  await admission.run('normal', later(), () => expect(started).toEqual([0]));
  first.open();
  await Promise.all([hold, ...waiting]);
  expect(started).toEqual([0, 1, 2, 3, 4, 5, 6]);
  await birth(async () => {});
  const peers = [birth(() => final.opened), birth(() => final.opened)];
  expect(admission.running.normal).toBe(2);
  final.open();
  await Promise.all(peers);
  expect(admission.waiting).toBe(0);
  expect(admission.running.normal).toBe(0);
});
test('clean Book commits never move a dedicated pool backlog into normal permits', async () => {
  const admission = new Admission({ permits: 8, reserved: 1, queue: 16 });
  const first = gate();
  const start = (wait: Promise<void>) =>
    runSubjectCreation(admission, later(), 'schema:Book', 2, async () => {
      await wait;
      return { replayed: false };
    });
  // Eight clean commits with demand waiting would otherwise widen to three.
  const ready = Array.from({ length: 8 }, () => start(first.opened));
  expect(admission.running.normal).toBe(2);
  expect(admission.waitingNormal).toBe(6);
  first.open();
  await Promise.all(ready);
  const next = gate();
  const requests = Array.from({ length: 4 }, () => start(next.opened));
  try {
    await admission.run('normal', later(), () => {
      expect(admission.running.normal).toBe(3);
      expect(admission.waitingNormal).toBe(2);
    });
  } finally {
    next.open();
    await Promise.all(requests);
  }
  expect(admission.waiting).toBe(0);
  expect(admission.running.normal).toBe(0);
});

function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open, opened };
}

test('a yielded normal permit admits queued work and reacquires before the reader continues', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 2 });
  const pause = gate();
  const yielded = Promise.withResolvers<void>();
  const order: string[] = [];
  const holder = admission.run('normal', later(), async (yieldPermit) => {
    order.push('before-wait');
    await yieldPermit(async () => {
      expect(admission.running.normal).toBe(0);
      yielded.resolve();
      await pause.opened;
      expect(admission.running.normal).toBe(0);
    });
    expect(admission.running.normal).toBe(1);
    order.push('after-wait');
  });

  await yielded.promise;
  await admission.run('normal', later(), async () => {
    order.push('queued-reader');
  });
  expect(order).toEqual(['before-wait', 'queued-reader']);
  expect(admission.running.normal).toBe(0);
  pause.open();
  await holder;
  expect(order).toEqual(['before-wait', 'queued-reader', 'after-wait']);
  expect(admission.running).toEqual({ normal: 0, reserved: 0, bearer: 0 });
});

test('an aborted yielded reader leaves no active permit', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 2 });
  const pause = gate();
  const entered = Promise.withResolvers<void>();
  const controller = new AbortController();
  const failure = new Error('caller aborted');
  const holder = admission.run('normal', { ...later(), signal: controller.signal }, async (yieldPermit) => {
    await yieldPermit(async () => {
      entered.resolve();
      await pause.opened;
    });
  });
  await entered.promise;
  controller.abort(failure);
  pause.open();
  await expect(holder).rejects.toBe(failure);
  expect(admission.running.normal).toBe(0);
  expect(admission.waiting).toBe(0);
});

test('a yielded reader keeps the original deadline and releases after wait failure', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 2 });
  const context = later();
  await expect(
    admission.run('normal', context, async (yieldPermit) => {
      await yieldPermit(async () => {
        context.deadline = Date.now() - 1;
      });
    }),
  ).rejects.toThrow();
  expect(admission.running.normal).toBe(0);
  const failure = new Error('wait failed');
  await expect(
    admission.run('normal', later(), async (yieldPermit) => {
      await yieldPermit(async () => {
        throw failure;
      });
    }),
  ).rejects.toBe(failure);
  expect(admission.running.normal).toBe(0);
});

test('yield reacquisition queues behind work that arrived first', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 3 });
  const pause = gate();
  const blocked = gate();
  const entered = Promise.withResolvers<void>();
  const blockerStarted = Promise.withResolvers<void>();
  const order: string[] = [];
  const holder = admission.run('normal', later(), async (yieldPermit) => {
    await yieldPermit(async () => {
      entered.resolve();
      await pause.opened;
    });
    order.push('resumed');
  });
  await entered.promise;
  const blocker = admission.run('normal', later(), async () => {
    blockerStarted.resolve();
    await blocked.opened;
  });
  await blockerStarted.promise;
  const earlier = admission.run('normal', later(), async () => {
    order.push('earlier');
  });
  pause.open();
  await Promise.resolve();
  blocked.open();
  await Promise.all([holder, blocker, earlier]);
  expect(order).toEqual(['earlier', 'resumed']);
  expect(admission.running.normal).toBe(0);
});

test('a job ending during an outstanding yield cannot leak a reacquired permit', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 2 });
  const pause = gate();
  let pending!: Promise<unknown>;
  const failure = new Error('sibling failed');
  await expect(
    admission.run('normal', later(), (yieldPermit) => {
      pending = yieldPermit(() => pause.opened);
      throw failure;
    }),
  ).rejects.toBe(failure);
  pause.open();
  await expect(pending).rejects.toThrow('finished');
  expect(admission.running.normal).toBe(0);
  expect(admission.waiting).toBe(0);
});

test('a reserved return trades an occupied queue position and keeps older normal work ahead', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 1, normalQueue: 1 });
  const startWait = gate();
  const external = gate();
  const finishEarlier = gate();
  const holding = gate();
  const earlierEntered = gate();
  const order: string[] = [];
  const holder = admission.run('normal', later(), async (yieldPermit) => {
    holding.open();
    await startWait.opened;
    await yieldPermit(
      async () => {
        await external.opened;
      },
      {
        reserveReturn: true,
        async ifUnfunded() {
          throw new Error('An earlier waiter can fund this return');
        },
      },
    );
    order.push('original resumed');
  });
  await holding.opened;
  const earlier = admission.run('normal', later(), async () => {
    order.push('earlier admitted');
    earlierEntered.open();
    await finishEarlier.opened;
  });
  expect(admission.waiting).toBe(1);
  startWait.open();
  await earlierEntered.opened;
  await expect(admission.run('normal', later(), async () => {})).rejects.toMatchObject({ code: 'overloaded' });
  external.open();
  await Promise.resolve();
  await Promise.resolve();
  expect(order).toEqual(['earlier admitted']);
  finishEarlier.open();
  await Promise.all([holder, earlier]);
  expect(order).toEqual(['earlier admitted', 'original resumed']);
  expect(admission.running.normal).toBe(0);
  expect(admission.waiting).toBe(0);
});

test('the reserved wait keeps a live permit when admission cannot fund a return position', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 0 });
  const context = later();
  await admission.run('normal', context, (yieldPermit) =>
    yieldPermit(
      async () => {
        expect(admission.running.normal).toBe(1);
        expect(await admission.prepare(context, async () => 1, yieldPermit)).toBe(1);
      },
      { reserveReturn: true },
    ),
  );
  expect(admission.running.normal).toBe(0);
});

test('an unfunded speculative wait takes its alternative on the live permit', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 0 });
  const context = later();
  const result = await admission.run('normal', context, (yieldPermit) =>
    yieldPermit(
      async () => {
        throw new Error('The speculative wait would hold the only permit');
      },
      {
        reserveReturn: true,
        ifUnfunded: () => admission.prepare(context, async () => admission.running.normal, yieldPermit),
      },
    ),
  );
  expect(result).toBe(1);
  expect(admission.running.normal).toBe(0);
  expect(admission.waiting).toBe(0);
});

test('a funded continuation trades a waiting position and yields three starts to ordinary FIFO work', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 8, normalQueue: 8 });
  const blocker = gate();
  const holding = admission.run('normal', later(), () => blocker.opened);
  const order: string[] = [];
  const ordinary = Array.from({ length: 8 }, (_, id) =>
    admission.run('normal', later(), async () => order.push(`ordinary ${id}`)).catch((error: unknown) => error),
  );
  expect(admission.waitingNormal).toBe(8);
  const credited = [1, 2].map((id) =>
    admission.run('normal', later(), async () => order.push(`continuation ${id}`), 'continuation'),
  );
  expect(admission.waitingNormal).toBe(8);
  await expect(admission.run('normal', later(), async () => {}, 'continuation')).rejects.toMatchObject({
    admission: { stage: 'continuation', reason: 'lane_queue_full' },
  });
  for (const displaced of await Promise.all(ordinary.slice(-2)))
    expect(displaced).toMatchObject({ admission: { stage: 'entry', reason: 'displaced' } });
  blocker.open();
  await Promise.all([holding, ...ordinary, ...credited]);
  expect(order).toEqual([
    'continuation 1',
    'ordinary 0',
    'ordinary 1',
    'ordinary 2',
    'continuation 2',
    'ordinary 3',
    'ordinary 4',
    'ordinary 5',
  ]);
  expect(admission.waitingNormal).toBe(0);
  expect(admission.running.normal).toBe(0);
});

test('a reserved return is bounded separately from the total available queue', async () => {
  const admission = new Admission({ permits: 3, reserved: 1, queue: 5 });
  const work = gate();
  const entered = [gate(), gate(), gate()];
  const activeAtWait = [0, 0, 0];
  const requests = entered.map((barrier, index) =>
    admission.run('normal', later(), (yieldPermit) =>
      yieldPermit(
        async () => {
          activeAtWait[index] = admission.running.normal;
          barrier.open();
          await work.opened;
        },
        { reserveReturn: true },
      ),
    ),
  );
  await Promise.all(entered.map((barrier) => barrier.opened));
  expect(activeAtWait).toEqual([2, 1, 1]);
  expect(admission.running.normal).toBe(1);
  work.open();
  await Promise.all(requests);
  expect(admission.running.normal).toBe(0);
  expect(admission.waiting).toBe(0);
});
