import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { createPublicBookReads } from '../../src/search/http/public-book-reads.ts';
import type { AuthoritativeTime } from '../../src/command/command.ts';
import type { AccessClient } from '../../src/request/access.ts';
import { createPublicBookIssuers } from '../../src/search/http/public-book-issuers.ts';
import { Admission } from '../../src/http/admission.ts';
import { ProblemError } from '../../src/http/problem-error.ts';
import {
  createBookRankContinuations,
  createStockBookRankOpenings,
} from '../../src/search/http/stock-book-rank-openings.ts';
import type { StockBookPageShare, StockBookRankLocator } from '../../src/search/stock-book-rank-window.ts';

async function holdNormalPermit(admission: Admission, job: { deadline: number }) {
  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const blocking = admission.run('normal', job, async () => {
    started.resolve();
    await finish.promise;
  });
  await started.promise;
  return async () => {
    finish.resolve();
    await blocking;
  };
}

test('a Book group seals peers after capture and admits later requests independently', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 4 });
  const job = { deadline: Date.now() + 5_000 };
  const capture = Promise.withResolvers<void>();
  const pit = Promise.withResolvers<void>();
  const sealed = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const key = 'same Book query';
  const open = createStockBookRankOpenings<string, string>();
  const share = {
    async check() {
      return true;
    },
    reply(page: string, { next }: { next: string | null }) {
      return page + next;
    },
  };
  const retained = { execution: 'fixture-execution' } as StockBookRankLocator;
  const leader = open(key, admission, job, {
    joinDuringCapture: true,
    async prepare() {
      return 'leader';
    },
    async read(permit, prepared, stock) {
      if (stock?.kind !== 'open' || !stock.seal) throw new Error('Missing native enrolment');
      expect(stock.members).toHaveLength(0);
      capture.resolve();
      await pit.promise;
      const peers = await stock.seal();
      expect(peers).toHaveLength(1);
      expect(await admission.prepare(job, async () => prepared, permit)).toBe(prepared);
      sealed.resolve();
      await finish.promise;
      stock.retained(retained);
      stock.share!.confirm(new Set(peers.map(({ id }) => id)));
      stock.share!.retainCursors(async () => ({ next: ':peer', kindsNext: null }));
      return prepared;
    },
    share,
  });
  await capture.promise;
  const members = [true, false].map((allowed) => {
    const memberJob = { ...job };
    return open(key, admission, memberJob, {
      prepare: (permit) =>
        admission.prepare(
          memberJob,
          async () => {
            if (!allowed) throw new ProblemError('forbidden');
            return 'peer';
          },
          permit,
        ),
      async read() {
        throw new Error('An enrolled peer started a new capture');
      },
      share,
    });
  });
  const replies = Promise.allSettled([leader, ...members]);
  pit.resolve();
  await sealed.promise;
  const independent = open(key, admission, job, {
    async prepare() {
      return 'independent';
    },
    async read(_permit, prepared, stock) {
      expect(stock).toBeUndefined();
      return prepared;
    },
  });
  finish.resolve();
  expect(await replies).toEqual([
    { status: 'fulfilled', value: 'leader' },
    { status: 'fulfilled', value: 'leader:peer' },
    { status: 'rejected', reason: expect.objectContaining({ code: 'forbidden' }) },
  ]);
  expect(await independent).toBe('independent');
  expect(admission.waiting).toBe(0);
});

test('only first uses of sibling cursors can join their own returning group on the issuing listener', () => {
  const admission = new Admission();
  const credits = createBookRankContinuations();
  credits.issue(admission, 'exact request', 'first cursor', 'first group');
  credits.issue(admission, 'exact request', 'peer cursor', 'first group');
  credits.issue(admission, 'exact request', 'other cursor', 'second group');
  expect(credits.claim(new Admission(), 'exact request', 'peer cursor')).toBeUndefined();
  expect(credits.claim(admission, 'changed request', 'peer cursor')).toBeUndefined();
  expect(credits.claim(admission, 'exact request', 'peer cursor')?.group).toBe('first group');
  expect(credits.claim(admission, 'exact request', 'peer cursor')).toBeUndefined();
  expect(credits.claim(admission, 'exact request', 'other cursor')?.group).toBe('second group');
  expect(credits.claim(admission, 'exact request', 'first cursor')?.group).toBe('first group');
  credits.issue(admission, 'exact request', 'first PIT', undefined, 'older cut');
  credits.issue(admission, 'exact request', 'second PIT', undefined, 'newer cut');
  expect(credits.claim(admission, 'exact request', 'second PIT')?.session).toBe('newer cut');
  expect(credits.claim(admission, 'changed request', 'first PIT')).toBeUndefined();
  expect(credits.claim(admission, 'exact request', 'first PIT')?.session).toBe('older cut');
  expect(credits.claim(admission, 'exact request', 'first PIT')).toBeUndefined();
});

test('returning Book visitors each require live final permission and never borrow a failed page', async () => {
  for (const fail of [false, true]) {
    const admission = new Admission({ permits: 1, reserved: 1, queue: 4 });
    const job = { deadline: Date.now() + 5_000 };
    const unblock = await holdNormalPermit(admission, job);
    const open = createStockBookRankOpenings<string, string>();
    const reads: string[] = [];
    const replies: string[] = [];
    const visit = (cursor: string) =>
      open('same retained page', admission, job, {
        cursor,
        joinDuringCapture: true,
        async prepare() {
          return cursor;
        },
        async read(_permit, prepared, stock) {
          reads.push(prepared);
          if (stock?.kind !== 'continue') throw new Error('Expected a returning visitor');
          await stock.seal();
          const accepted = new Set<string>();
          expect(stock.share!.peers.map((peer) => peer.cursor)).toEqual(['allowed', 'revoked']);
          for (const peer of stock.share!.peers)
            if (await peer.check({} as AccessClient, {} as AuthoritativeTime)) accepted.add(peer.member.id);
          stock.share!.retainCursors(async () => ({ next: null, kindsNext: null }));
          if (fail) throw new ProblemError('search_restart_required');
          stock.share!.confirm(accepted);
          return 'last';
        },
        share: {
          async check(member) {
            return member !== 'revoked';
          },
          reply(page, tokens) {
            expect(tokens.next).toBeNull();
            replies.push(cursor);
            return page;
          },
        },
      });
    const answers = Promise.allSettled([visit('leader'), visit('allowed'), visit('revoked')]);
    await unblock();
    const refused = {
      status: 'rejected',
      reason: expect.objectContaining({ code: 'search_restart_required' }),
    } as const;
    const delivered = { status: 'fulfilled', value: 'last' } as const;
    expect(await answers).toEqual(
      fail
        ? [refused, refused, refused]
        : [delivered, delivered, { status: 'rejected', reason: expect.objectContaining({ code: 'forbidden' }) }],
    );
    expect(reads).toEqual(['leader']);
    expect(replies).toEqual(fail ? [] : ['allowed']);
    expect(admission.waiting).toBe(0);
  }
});

test('a spent Book continuation cannot displace ordinary work or charge a canceled peer', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 4 });
  const job = { deadline: Date.now() + 5_000 };
  const unblock = await holdNormalPermit(admission, job);
  const open = createStockBookRankOpenings<string, string>();
  const order: string[] = [];
  const visit = (cursor: string, signal?: AbortSignal) =>
    open('spent session', admission, signal ? { ...job, signal } : job, {
      cursor,
      reentry: true,
      async prepare() {
        order.push(cursor);
        return cursor;
      },
      async read(_permit, prepared, stock) {
        if (stock?.kind !== 'continue') throw new Error('Expected a retained rank');
        await stock.seal();
        const peers = stock.share!.peers;
        expect(peers.map((peer) => peer.cursor)).toEqual(['live']);
        expect(await peers[0]!.check({} as AccessClient, {} as AuthoritativeTime)).toBeTrue();
        stock.share!.confirm(new Set([peers[0]!.member.id]));
        stock.share!.retainCursors(async () => ({ next: null, kindsNext: null }));
        return prepared;
      },
      share: {
        async check(member) {
          return member === 'live';
        },
        reply(page) {
          return page + ' peer';
        },
      },
    });
  const cancel = new AbortController();
  const queued = admission.run('normal', job, () => order.push('ordinary'));
  const answers = Promise.all([visit('leader'), visit('live')]);
  const abandoned = visit('abandoned', cancel.signal);
  try {
    expect(admission.waiting).toBe(4);
    await expect(visit('overflow')).rejects.toMatchObject({
      code: 'overloaded',
      headers: { 'retry-after': '1' },
      admission: { lane: 'normal', stage: 'entry', reason: 'shared_queue_full' },
    });
    cancel.abort(new ProblemError('deadline_exceeded'));
    await expect(abandoned).rejects.toMatchObject({ code: 'deadline_exceeded' });
    expect(admission.waiting).toBe(3);
    expect(order).toEqual([]);
  } finally {
    await unblock();
  }
  await queued;
  expect(await answers).toEqual(['leader', 'leader peer']);
  expect(order).toEqual(['ordinary', 'leader', 'live']);
  expect(admission.waiting).toBe(0);
});

test('the Book opener runs before its followers prepare their independent Access', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 4 });
  const job = { deadline: Date.now() + 5_000 };
  const unblock = await holdNormalPermit(admission, job);
  const open = createStockBookRankOpenings<string, string>();
  const order: string[] = [];
  // This permit scheduler routes a locator without opening or decoding it.
  const rank = { execution: 'fixture-execution' } as StockBookRankLocator;
  const first = open('same Book query', admission, job, {
    async prepare() {
      order.push('prepare opener');
      return 'opener';
    },
    async read(_permit, prepared, stock) {
      order.push('read opener');
      expect(stock?.kind).toBe('open');
      if (stock?.kind === 'open') {
        expect(stock.members).toHaveLength(2);
        stock.retained(rank);
      }
      return prepared;
    },
  });
  const next = open('same Book query', admission, job, {
    async prepare() {
      order.push('prepare follower');
      return 'follower';
    },
    async read(_permit, prepared, stock) {
      order.push('read follower');
      expect(stock?.kind).toBe('borrow');
      if (stock?.kind === 'borrow') expect(stock.rank).toBe(rank);
      return prepared;
    },
  });
  const denied = open('same Book query', admission, job, {
    async prepare() {
      order.push('prepare denied follower');
      throw new ProblemError('forbidden');
    },
    async read() {
      throw new Error('Denied follower attempted a rank read');
    },
  });
  const outcomes = Promise.allSettled([first, next, denied]);
  await unblock();
  expect(await outcomes).toEqual([
    { status: 'fulfilled', value: 'opener' },
    { status: 'fulfilled', value: 'follower' },
    { status: 'rejected', reason: expect.objectContaining({ code: 'forbidden' }) },
  ]);
  expect(order).toEqual([
    'prepare opener',
    'read opener',
    'prepare follower',
    'read follower',
    'prepare denied follower',
  ]);
  expect(admission.waiting).toBe(0);
});

test('a missing shared Book rank sends the follower to ordinary admission with one preparation', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 3 });
  const job = { deadline: Date.now() + 5_000 };
  const unblock = await holdNormalPermit(admission, job);
  const open = createStockBookRankOpenings<string, string>();
  let preparedFollower = 0;
  const first = open('same Book query', admission, job, {
    async prepare() {
      return 'opener';
    },
    async read(_permit, prepared, stock) {
      expect(stock?.kind).toBe('open');
      return prepared;
    },
  });
  const next = open('same Book query', admission, job, {
    async prepare() {
      preparedFollower++;
      return 'follower';
    },
    async read(_permit, prepared, stock) {
      expect(stock).toBeUndefined();
      return prepared;
    },
  });
  const results = Promise.all([first, next]);
  await unblock();
  expect(await results).toEqual(['opener', 'follower']);
  expect(preparedFollower).toBe(1);
  expect(admission.waiting).toBe(0);
});

test('a failed opening checkout retries live peers before the rank roster is admitted', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 4 });
  const job = { deadline: Date.now() + 5_000 };
  const unblock = await holdNormalPermit(admission, job);
  const client = {} as AccessClient;
  const open = createStockBookRankOpenings<string, string>(undefined, (_deadline, check) => check(client));
  const checked: string[] = [];
  const share = {
    async check() {
      return true;
    },
    reply() {
      return undefined;
    },
  };
  const rank = { execution: 'fixture-execution' } as StockBookRankLocator;
  const leader = open('same Book query', admission, job, {
    async prepare() {
      return 'leader';
    },
    async read(_permit, prepared, stock) {
      if (stock?.kind !== 'open') throw new Error('Missing rank roster');
      expect(stock.members).toHaveLength(2);
      expect(checked).toEqual(['first:shared', 'denied:shared', 'last:shared', 'first:scalar', 'last:scalar']);
      stock.retained(rank);
      return prepared;
    },
    share,
  });
  const followers = ['first', 'denied', 'last'].map((name) =>
    open('same Book query', admission, job, {
      async prepare(_permit, _opening, defer) {
        if (!defer) throw new Error('Missing grouped opening');
        defer(async (shared) => {
          checked.push(`${name}:${shared ? 'shared' : 'scalar'}`);
          if (name === 'denied') throw new ProblemError('forbidden');
          if (name === 'last' && shared) throw new Error('Lost shared opening transport');
        });
        return name;
      },
      async read(_permit, prepared, stock) {
        expect(stock?.kind).toBe('borrow');
        return prepared;
      },
      share,
    }),
  );
  const results = Promise.allSettled([leader, ...followers]);
  await unblock();
  expect(await results).toEqual([
    { status: 'fulfilled', value: 'leader' },
    { status: 'fulfilled', value: 'first' },
    { status: 'rejected', reason: expect.objectContaining({ code: 'forbidden' }) },
    { status: 'fulfilled', value: 'last' },
  ]);
});

test('a paid Book opening can enroll at the queue cap until its native roster seals', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 4, normalQueue: 4 });
  const deadline = Date.now() + 5_000;
  const unblock = await holdNormalPermit(admission, { deadline });
  const observed = Promise.withResolvers<number>();
  const finishOpening = Promise.withResolvers<void>();
  const rankStarted = Promise.withResolvers<void>();
  const finishRank = Promise.withResolvers<void>();
  const openingDeadlines: number[] = [];
  const open = createStockBookRankOpenings<string, string>(async (bound) => {
    openingDeadlines.push(bound);
    observed.resolve(bound);
    await finishOpening.promise;
    return true;
  });
  const rank = { execution: 'fixture-execution' } as StockBookRankLocator;
  const abort = new AbortController();
  const seen: string[] = [];
  const request = (name: string, at: number, signal?: AbortSignal) =>
    open(
      'same Book query',
      admission,
      { deadline: at, ...(signal && { signal }) },
      {
        async prepare(_permit, groupsOpened) {
          seen.push(`${name}:${groupsOpened === true}`);
          return name;
        },
        async read(_permit, value, stock) {
          if (name === 'first') {
            rankStarted.resolve();
            expect(stock?.kind).toBe('open');
            if (stock?.kind === 'open') {
              expect(stock.members).toHaveLength(2);
              await finishRank.promise;
              stock.retained(rank);
            }
          }
          if (name === 'late') expect(stock?.kind).toBe('borrow');
          return value;
        },
      },
    );

  const first = request('first', deadline - 500);
  const other = admission.run('normal', { deadline }, () => 'ordinary');
  const originals = Promise.allSettled([
    first,
    request('cancelled', deadline - 500, abort.signal),
    request('peer', deadline),
  ]);
  expect(admission.waiting).toBe(4);
  await expect(request('over limit', deadline)).rejects.toMatchObject({
    admission: { lane: 'normal', stage: 'entry', reason: 'lane_queue_full' },
  });
  await unblock();
  try {
    expect(await observed.promise).toBe(deadline);
    expect(admission.waitingNormal).toBe(1);
    const competing = [
      admission.run('normal', { deadline }, async () => 'new ordinary'),
      admission.run('normal', { deadline }, async () => 'new ordinary'),
      admission.run('normal', { deadline }, async () => 'new ordinary'),
    ];
    abort.abort(new Error('Cancelled while the shared opening read was active'));
    const late = request('late', deadline);
    expect(admission.waitingNormal).toBe(4);
    await expect(admission.run('normal', { deadline }, async () => {})).rejects.toMatchObject({
      admission: { lane: 'normal', stage: 'entry', reason: 'lane_queue_full' },
    });
    finishOpening.resolve();
    await rankStarted.promise;
    await expect(request('after seal', deadline)).rejects.toMatchObject({
      admission: { lane: 'normal', stage: 'entry', reason: 'lane_queue_full' },
    });
    finishRank.resolve();
    expect(await late).toBe('late');
    expect(await Promise.all(competing)).toEqual(['new ordinary', 'new ordinary', 'new ordinary']);
  } finally {
    finishOpening.resolve();
    finishRank.resolve();
  }
  expect(await originals).toEqual([
    { status: 'fulfilled', value: 'first' },
    { status: 'rejected', reason: abort.signal.reason },
    { status: 'fulfilled', value: 'peer' },
  ]);
  expect(await other).toBe('ordinary');
  expect(openingDeadlines).toEqual([deadline]);
  expect(seen).toEqual(['first:true', 'peer:true', 'late:false']);
  expect(admission.waiting).toBe(0);
  expect(admission.running.normal).toBe(0);
});

test('one confirmed Book packet lends separate cursors only to live peers with current Access', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 8 });
  const job = { deadline: Date.now() + 5_000 };
  const unblock = await holdNormalPermit(admission, job);
  const open = createStockBookRankOpenings<string, string>();
  const abort = new AbortController();
  const rank = { execution: 'fixture-execution' } as StockBookRankLocator;
  const client = {} as AccessClient;
  const cut = {} as AuthoritativeTime;
  const seen: string[] = [];
  let shared: StockBookPageShare | undefined;
  let cursors = 0;

  const request = (name: string, signal?: AbortSignal) =>
    open(
      'same Book query',
      admission,
      { ...job, ...(signal && { signal }) },
      {
        async prepare() {
          seen.push(`opening ${name}`);
          return name;
        },
        async read(_permit, member, stock) {
          seen.push(`read ${member}`);
          if (stock?.kind === 'open') {
            shared = stock.share!;
            const accepted = new Set<string>();
            for (const peer of shared.peers) if (await peer.check(client, cut)) accepted.add(peer.member.id);
            abort.abort(new Error('Cancelled before shared disclosure'));
            stock.retained(rank);
            shared.confirm(accepted);
            shared.retainCursors(async () => ({ next: `token-${++cursors}`, kindsNext: null }));
          } else {
            expect(stock?.kind).toBe('borrow');
            if (name === 'denied') throw new ProblemError('forbidden');
          }
          return member;
        },
        share: {
          async check(member, current, time) {
            expect(current).toBe(client);
            expect(time).toBe(cut);
            seen.push(`closing ${member}`);
            return member !== 'denied';
          },
          reply(page, { next }) {
            seen.push(`reply ${name}`);
            return `${page}:${next}`;
          },
        },
      },
    );

  const answers = Promise.allSettled([
    request('opener'),
    request('first'),
    request('denied'),
    request('cancelled', abort.signal),
    request('last'),
  ]);
  await unblock();
  expect(await answers).toEqual([
    { status: 'fulfilled', value: 'opener' },
    { status: 'fulfilled', value: 'opener:token-1' },
    { status: 'rejected', reason: expect.objectContaining({ code: 'forbidden' }) },
    { status: 'rejected', reason: abort.signal.reason },
    { status: 'fulfilled', value: 'opener:token-2' },
  ]);
  expect(seen).toEqual([
    'opening opener',
    'opening first',
    'opening denied',
    'opening cancelled',
    'opening last',
    'read opener',
    'closing first',
    'closing denied',
    'closing cancelled',
    'closing last',
    'reply first',
    'read denied',
    'reply last',
  ]);
  expect(admission.running.normal).toBe(0);
});

test('an unavailable shared late opening leaves its members on their individual Access path', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 4 });
  const job = { deadline: Date.now() + 5_000 };
  const started = Promise.withResolvers<void>();
  const prepared = Promise.withResolvers<void>();
  const rank = { execution: 'fixture-execution' } as StockBookRankLocator;
  let sharedReads = 0;
  const open = createStockBookRankOpenings<string, string>(async () => {
    sharedReads++;
    throw new ProblemError('index_not_ready');
  });
  const share = {
    async check() {
      return true;
    },
    reply() {
      return undefined;
    },
  };
  const first = open('same Book query', admission, job, {
    async prepare() {
      started.resolve();
      await prepared.promise;
      return 'opener';
    },
    async read(_permit, value, stock) {
      if (stock?.kind !== 'open') throw new Error('The exact roster was lost');
      expect(stock.members).toHaveLength(2);
      stock.retained(rank);
      return value;
    },
    share,
  });
  await started.promise;
  const late = (value: string) =>
    open('same Book query', admission, job, {
      async prepare(_permit, opening) {
        expect(opening).toBeUndefined();
        return value;
      },
      async read(_permit, result, stock) {
        expect(stock?.kind).toBe('borrow');
        return result;
      },
      share,
    });
  const answers = Promise.all([first, late('late-one'), late('late-two')]);
  prepared.resolve();
  expect(await answers).toEqual(['opener', 'late-one', 'late-two']);
  expect(sharedReads).toBe(1);
  expect(admission.waiting).toBe(0);
});

test('an unacknowledged Book FINAL sends its peer through independent admission', async () => {
  const admission = new Admission({ permits: 1, reserved: 1, queue: 4 });
  const job = { deadline: Date.now() + 5_000 };
  const unblock = await holdNormalPermit(admission, job);
  const open = createStockBookRankOpenings<string, string>();
  const uncertain = new ProblemError('index_not_ready');
  let peerPreparations = 0;
  const share = {
    async check() {
      return true;
    },
    reply() {
      throw new Error('An unconfirmed packet reached a peer');
    },
  };
  const opener = open('same Book query', admission, job, {
    async prepare() {
      return 'opener';
    },
    async read(_permit, _prepared, stock) {
      if (stock?.kind !== 'open' || !stock.share) throw new Error('Expected an enrolled peer');
      stock.share.retainCursors(async () => ({ next: 'unconfirmed', kindsNext: null }));
      throw uncertain;
    },
    share,
  });
  const peer = open('same Book query', admission, job, {
    async prepare() {
      peerPreparations++;
      return 'independent';
    },
    async read(_permit, value, stock) {
      expect(stock).toBeUndefined();
      return value;
    },
    share,
  });
  const answers = Promise.allSettled([opener, peer]);
  await unblock();
  expect(await answers).toEqual([
    { status: 'rejected', reason: uncertain },
    { status: 'fulfilled', value: 'independent' },
  ]);
  expect(peerPreparations).toBe(2);
});

test('a replacement First roster pays for dispatch and observes only after the real issuer wakes it', async () => {
  const admission = new Admission({ permits: 3, reserved: 1, queue: 2 });
  const enter = createPublicBookIssuers();
  const reads = createPublicBookReads<never, undefined>({} as Pool, () => new Date(), ['search', 'search_advanced']);
  const job = { deadline: Date.now() + 2_000 };
  const issuer = enter(admission, 'same', job);
  const waiting = enter(admission, 'same', job);
  if (!issuer || !('issue' in issuer) || !waiting || !('wait' in waiting)) throw new Error('Missing issuer');
  expect(enter(admission, 'same', job)).toBeUndefined();
  const release = admission.reserveNormalFollower(job);
  if (!release) throw new Error('Missing ordinary queue position');
  const selected: number[] = [];
  const checked: number[] = [];
  const open = (id: number, signal?: AbortSignal) => {
    const original = { ...job, ...(signal && { signal }) };
    const handoff = enter.handoff(admission, 'same', original);
    if (!handoff) throw new Error('Missing handoff');
    return reads(admission, original, handoff.key, false, {
      handoff,
      async select() {
        selected.push(id);
        // Simulate a second retirement before this member can open.
        return undefined;
      },
      async prepare() {
        throw new Error('No selection can prepare an opening');
      },
      async reply(permit) {
        checked.push(await admission.prepare(original, async () => admission.running.normal, permit));
        return undefined;
      },
    });
  };
  const first = open(0);
  if (!first) throw new Error('No paid roster');
  const unblock = await holdNormalPermit(admission, job);
  const cancelled = new AbortController();
  const aborted = open(1, cancelled.signal);
  if (!aborted) throw new Error('No late enrollment');
  cancelled.abort();
  await expect(aborted).rejects.toBe(cancelled.signal.reason);
  const members = Array.from({ length: 6 }, (_, i) => open(i + 2));
  expect(members.every(Boolean)).toBeTrue();
  expect(open(8)).toBeUndefined();
  expect(admission.running.normal).toBe(2);
  expect(admission.waiting).toBe(2);
  const credit = issuer.issue.proposed();
  issuer.issue.finished();
  const finish = credit.resume();
  expect(selected).toEqual([]);
  enter.published(new Admission(), 'same');
  enter.published(admission, 'other');
  await Promise.resolve();
  expect(selected).toEqual([]);
  enter.published(admission, 'same');
  await waiting.wait;
  await Promise.all([first, ...members]);
  expect(selected).toEqual([0, 2, 3, 4, 5, 6, 7]);
  expect(checked).toEqual(Array(7).fill(2));
  expect(admission.running.normal).toBe(1);
  expect(admission.waiting).toBe(1);
  finish();
  release();
  await unblock();
  expect(admission.running.normal).toBe(0);
});

test('a failed replacement can nominate one waiting First without releasing its peers or their roster', async () => {
  for (const end of ['published', 'failed', 'cancelled', 'sibling']) {
    const admission = new Admission({ permits: 3, reserved: 1, queue: 4 });
    const enter = createPublicBookIssuers((listener, key) => listener === admission && key === 'same');
    const reads = createPublicBookReads<never, undefined>({} as Pool, () => new Date(), ['search', 'search_advanced']);
    const job = { deadline: Date.now() + 2_000 };
    const cancel = new AbortController();
    const first = enter(admission, 'same', job);
    const pending = enter(admission, 'same', { ...job, signal: cancel.signal });
    const other = enter(admission, 'same', job);
    if (!first || !('issue' in first) || !pending || !('wait' in pending) || !other || !('wait' in other))
      throw new Error('Missing paid originals');
    expect(enter(admission, 'same', job)).toBeUndefined();
    const handoff = enter.handoff(admission, 'same', job);
    if (!handoff) throw new Error('Missing handoff');
    let selected = 0;
    const member = () =>
      reads(admission, job, handoff.key, false, {
        handoff,
        async select() {
          selected++;
          return undefined;
        },
        async prepare() {
          throw new Error('No retained page');
        },
        async reply() {
          return undefined;
        },
      });
    const leader = member();
    const release = await holdNormalPermit(admission, job);
    const roster = [leader, ...Array.from({ length: 7 }, member)];
    expect(roster.every(Boolean)).toBeTrue();
    expect(member()).toBeUndefined();
    await release();
    expect(admission.waiting).toBe(2);
    expect(admission.running.normal).toBe(1);

    const credit = first.issue.proposed();
    first.issue.finished();
    const finish = credit.resume();
    finish();
    if (end === 'cancelled') {
      cancel.abort();
      await expect(pending.wait).rejects.toBe(cancel.signal.reason);
    } else {
      if (end === 'sibling') enter.published(admission, 'same');
      const successor = await pending.wait;
      if (!successor) throw new Error('Missing paid successor');
      finish();
      expect(successor.current()).toBe(end !== 'sibling');
      if (end !== 'sibling') {
        expect(admission.waiting).toBe(1);
        expect(admission.running.normal).toBe(1);
        expect(selected).toBe(0);
        if (end === 'published') enter.published(admission, 'same');
        successor.finished();
      }
    }
    expect(await other.wait).toBeUndefined();
    await Promise.all(roster);
    expect(selected).toBe(8);
    expect(enter.replacing(admission, 'same')).toBeFalse();
    expect(admission.waiting).toBe(0);
    expect(admission.running.normal).toBe(0);
  }
});

test('an abandoned replacement roster releases every charge before dispatch', async () => {
  const admission = new Admission({ permits: 3, reserved: 1, queue: 4 });
  const enter = createPublicBookIssuers();
  const reads = createPublicBookReads<never, undefined>({} as Pool, () => new Date(), ['search', 'search_advanced']);
  const job = { deadline: Date.now() + 2_000 };
  const holds = await Promise.all(Array.from({ length: 3 }, () => holdNormalPermit(admission, job)));
  const issuer = enter(admission, 'same', job);
  if (!issuer || !('issue' in issuer)) throw new Error('Missing issuer');
  const waiters = Array.from({ length: 2 }, () => {
    const waiter = enter(admission, 'same', job);
    if (!waiter || !('wait' in waiter)) throw new Error('Missing ordinary issuer wait');
    return waiter.wait;
  });
  const cancel = new AbortController();
  const original = { ...job, signal: cancel.signal };
  const declined = async (): Promise<never> => {
    throw new Error('An abandoned member ran');
  };
  const handoff = enter.handoff(admission, 'same', original);
  if (!handoff) throw new Error('Missing handoff');
  const member = () =>
    reads(admission, original, handoff.key, false, { handoff, select: declined, prepare: declined, reply: declined });
  const group = Promise.allSettled([member(), member()]);
  expect(admission.waiting).toBe(4);
  expect(member()).toBeUndefined();
  cancel.abort();
  for (const result of await group) {
    expect(result.status).toBe('rejected');
    if (result.status === 'rejected') expect(result.reason).toBe(cancel.signal.reason);
  }
  expect(admission.waiting).toBe(2);
  issuer.issue.finished();
  await Promise.all(waiters);
  await Promise.all(holds.map((release) => release()));
  expect(admission.waiting).toBe(0);
  expect(admission.running.normal).toBe(0);
});

test('a cold Book pair funds waiting originals but never a speculative continuation', async () => {
  const enter = createPublicBookIssuers();
  const credits = createBookRankContinuations();
  const admission = new Admission({ permits: 1, reserved: 1, queue: 4 });
  const job = { deadline: Date.now() + 2_000 };
  const first = enter(admission, 'same', job);
  const other = enter(admission, 'other', job);
  if (!first || !('issue' in first) || !other || !('issue' in other)) throw new Error('Missing stock issuers');

  const controller = new AbortController();
  const cancelled = enter(admission, 'same', { ...job, signal: controller.signal });
  const waiting = enter(admission, 'same', job);
  if (!cancelled || !('wait' in cancelled) || !waiting || !('wait' in waiting))
    throw new Error('Expected waiting originals');
  expect(enter(admission, 'other', job)).toBeUndefined();
  expect(admission.waiting).toBe(2);
  expect(admission.running.normal).toBe(0);
  controller.abort();
  await expect(cancelled.wait).rejects.toBe(controller.signal.reason);
  expect(admission.waiting).toBe(1);
  const failed = enter(admission, 'other', job);
  if (!failed || !('wait' in failed)) throw new Error('Expected released seat');
  other.issue.finished();
  await failed.wait;
  expect(admission.waiting).toBe(1);

  credits.issue(admission, 'same', 'issued', undefined, undefined, first.issue.proposed());
  first.issue.finished();
  expect(credits.claim(admission, 'different', 'issued')).toBeUndefined();
  expect(credits.claim(new Admission(), 'same', 'issued')).toBeUndefined();
  const done = credits.claim(admission, 'same', 'issued')?.pending?.resume();
  if (!done) throw new Error('Missing native continuation');
  expect(credits.claim(admission, 'same', 'issued')).toBeUndefined();
  expect(admission.waiting).toBe(1);
  done();
  await waiting.wait;
  expect(admission.waiting).toBe(0);

  const next = enter(admission, 'same', job);
  const after = enter(admission, 'same', job);
  if (!next || !('issue' in next) || !after || !('wait' in after)) throw new Error('No new issuer');
  done();
  expect(admission.waiting).toBe(1);
  next.issue.proposed();
  next.issue.finished();
  await after.wait;
  expect(admission.waiting).toBe(0);
  expect(admission.running.normal).toBe(0);
});
