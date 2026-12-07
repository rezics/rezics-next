import { expect, test } from 'bun:test';
import { Admission } from '../src/http/admission.ts';

const later = () => ({ deadline: Date.now() + 5000 });
function gate() {
  let open!: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return { open, opened };
}

test('shared admission serves distinct request classes in turn and displaces only an unstarted tail', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, bearer: 1, queue: 5, normalQueue: 4 });
  const release = gate();
  const running = admission.run('normal', later(), () => release.opened);
  const order: string[] = [];
  const first = admission.run('normal', later(), () => order.push('detail one'));
  const second = admission.run('normal', later(), () => order.push('detail two'));
  const displaced = [3, 4].map((n) =>
    admission.run('normal', later(), () => order.push(`detail ${n}`)).catch((error: unknown) => error),
  );
  const search = { ...later(), admissionGroup: 'subject-search' as const };
  const create = { ...later(), admissionGroup: 'subject-create' as const };
  expect(await admission.verify(create, true, async () => 'verified')).toBe('verified');
  const searched = admission.run('normal', search, () => order.push('search'));
  const created = admission.run('normal', create, () => order.push('create'));
  expect(admission.waiting).toBe(4);
  for (const result of await Promise.all(displaced)) {
    expect(result).toMatchObject({ code: 'overloaded', headers: { 'retry-after': '1' } });
  }
  expect(await admission.run('reserved', later(), async () => 'healthy')).toBe('healthy');
  release.open();
  await Promise.all([running, first, second, searched, created]);
  expect(order).toEqual(['detail one', 'search', 'create', 'detail two']);
  expect(admission.running).toEqual({ normal: 0, bearer: 0, reserved: 0 });
  expect(admission.waiting).toBe(0);
});

test('a funded normal return keeps its queue position under competing request classes', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 3 });
  const startYield = gate();
  const returnNow = gate();
  const active = gate();
  const waiting = Promise.withResolvers<void>();
  const order: string[] = [];
  const returning = admission.run('normal', later(), async (yieldPermit) => {
    await startYield.opened;
    await yieldPermit(
      () => {
        waiting.resolve();
        return returnNow.opened;
      },
      { reserveReturn: true },
    );
    order.push('returned');
  });
  const first = admission.run('normal', later(), () => active.opened);
  const older = admission.run('normal', later(), () => order.push('older'));
  const tail = admission.run('normal', later(), () => order.push('tail')).catch((error: unknown) => error);
  startYield.open();
  await waiting.promise;
  returnNow.open();
  await returnNow.opened;
  await Promise.resolve();
  const search = admission.run('normal', { ...later(), admissionGroup: 'subject-search' }, () => order.push('search'));
  expect(await tail).toMatchObject({ code: 'overloaded' });
  active.open();
  await Promise.all([first, older, returning, search]);
  expect(order).toEqual(['search', 'older', 'returned']);
  expect(admission.waiting).toBe(0);
});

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
      { reserveReturn: true },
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
