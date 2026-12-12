import { expect, test } from 'bun:test';
import {
  createRealmClaimReview,
  type RealmClaimReviewRead,
  type RealmClaimReviewRequest,
} from '../src/community/realm-claim-review';

const realmId = '01a1a000-0000-7000-8000-000000000011';
const row: RealmClaimReviewRequest = {
  realmId,
  requestId: '01a1a000-0000-7000-8000-000000000099',
  claimantAccountId: '01a1a000-0000-7000-8000-000000000033',
  state: 'pending',
  orphanedAt: '2026-09-01T10:00:00.000Z',
  claimEligibleAt: '2026-10-01T10:00:00.000Z',
  requestedAt: '2026-10-31T10:00:00.000Z',
};

test('retry preserves an opaque cursor and a stale cursor restarts from the first page', async () => {
  const cursor = 'native.signed/opaque?realm=unchanged';
  const reads: (string | undefined)[] = [];
  const responses: RealmClaimReviewRead[] = [
    { kind: 'unavailable' },
    { kind: 'stale-cursor' },
    { kind: 'ready', page: { claimRequests: [], next: null } },
  ];
  const control = createRealmClaimReview(
    realmId,
    { kind: 'ready', page: { claimRequests: [row], next: cursor } },
    {
      read: async ({ cursor: selected }) => {
        reads.push(selected);
        return responses.shift()!;
      },
      approve: async () => ({ kind: 'unavailable' }),
    },
  );

  await control.next();
  await control.retryPage();
  expect(control.getSnapshot().read.kind).toBe('stale-cursor');
  await control.retryPage();
  await control.restart();

  expect(reads).toEqual([cursor, cursor, undefined]);
  expect(control.getSnapshot().read).toEqual({ kind: 'ready', page: { claimRequests: [], next: null } });
});

test('the current queue stays visible during explicit paging and is withheld on denial or a fresh visit', async () => {
  const first: RealmClaimReviewRead = { kind: 'ready', page: { claimRequests: [row], next: 'second-page' } };
  const reads: (string | undefined)[] = [];
  let settle!: (value: RealmClaimReviewRead) => void;
  const adapter = {
    read: ({ cursor }: { cursor?: string }) => {
      reads.push(cursor);
      return new Promise<RealmClaimReviewRead>((resolve) => (settle = resolve));
    },
    approve: async () => ({ kind: 'denied' as const }),
  };
  const control = createRealmClaimReview(realmId, first, adapter);
  const next = control.next();
  expect(control.getSnapshot()).toMatchObject({ read: first, busy: true });
  await control.next();
  expect(reads).toEqual(['second-page']);
  settle({ kind: 'denied' });
  await next;
  expect(control.getSnapshot()).toMatchObject({ read: { kind: 'denied' }, busy: false });
  const replacement = createRealmClaimReview(realmId, first, adapter);
  const visit = replacement.loadInitial();
  expect(replacement.getSnapshot()).toMatchObject({ read: { kind: 'unavailable' }, busy: true });
  settle(first);
  await visit;
  expect(replacement.getSnapshot().read).toEqual(first);
});

test('only synchronous mount replay can retain an untouched queue, and disconnect retires pending reads', async () => {
  const first: RealmClaimReviewRead = { kind: 'ready', page: { claimRequests: [row], next: null } };
  let reads = 0;
  let settle!: (value: RealmClaimReviewRead) => void;
  const visit = () =>
    createRealmClaimReview(realmId, first, {
      read: () => {
        reads++;
        return new Promise<RealmClaimReviewRead>((resolve) => (settle = resolve));
      },
      approve: async () => ({ kind: 'denied' }),
    });

  const replay = visit();
  replay.disconnect();
  expect(replay.getSnapshot().read.kind).toBe('unavailable');
  replay.reconnect();
  await Promise.resolve();
  expect(replay.getSnapshot().read).toEqual(first);
  expect(reads).toBe(0);

  const departed = visit();
  departed.disconnect();
  await Promise.resolve();
  departed.reconnect();
  expect(departed.getSnapshot().read.kind).toBe('unavailable');

  const active = visit();
  const refresh = active.refresh();
  active.disconnect();
  active.reconnect();
  settle(first);
  await refresh;
  expect(active.getSnapshot().read.kind).toBe('unavailable');
  expect(reads).toBe(1);
});
