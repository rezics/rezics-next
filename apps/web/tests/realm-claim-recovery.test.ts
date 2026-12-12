import { expect, test } from 'bun:test';
import {
  createContainerLifecycle,
  type ContainerLifecycleAdapter,
  type LifecycleDestination,
} from '../src/community/container-lifecycle';
import { createRealmClaimStatus, type RealmClaimStatusRead } from '../src/community/realm-claim-status';

const target = { kind: 'realm', id: '01a1a000-0000-7000-8000-000000000011' } as const;
const head = '01a1a000-0000-7000-8000-000000000012';
const requestId = '01a1a000-0000-7000-8000-000000000013';
const orphanedAt = '2026-09-01T10:00:00.000Z';

test('requester sees the original receipt during a check and loses it immediately on refusal', async () => {
  const initial: RealmClaimStatusRead = {
    kind: 'ready',
    source: {
      realmId: target.id,
      contextId: head,
      headRevisionId: head,
      orphanedAt,
      governanceReadOnly: true,
      claimEligibleAt: '2026-10-01T10:00:00.000Z',
      ownershipState: 'orphaned',
    },
    claimRequest: {
      realmId: target.id,
      requestId,
      state: 'pending',
      currentEpisode: true,
      approvedAt: null,
      requestedAt: '2026-10-31T10:00:00.000Z',
      orphanedAt,
    },
  };
  let settle!: (value: RealmClaimStatusRead) => void;
  const control = createRealmClaimStatus({ realmId: target.id, requestId }, initial, {
    read: () => new Promise((resolve) => (settle = resolve)),
    withdraw: async () => {
      throw new Error('A refresh cannot withdraw a claim');
    },
  });
  const check = control.refresh();
  control.prepareWithdrawal();
  expect(control.getSnapshot()).toMatchObject({ read: initial, busy: true, intent: null });
  settle({ kind: 'denied' });
  await check;
  expect(control.getSnapshot()).toMatchObject({ read: { kind: 'denied' }, busy: false, intent: null });
});

test('removal advice cannot turn the recovery address into management', async () => {
  let writes = 0;
  const control = createContainerLifecycle(
    target,
    {
      read: async () => ({
        kind: 'ready',
        snapshot: {
          target,
          head,
          version: '6',
          contextId: null,
          state: 'active',
          actions: ['remove'],
        },
      }),
      change: async () => {
        writes++;
        return { kind: 'unavailable' };
      },
      destination: async () => ({ kind: 'unavailable' }),
    },
    undefined,
    undefined,
    true,
  );
  await control.refresh();
  control.setReason('Remove');
  await control.submit('remove');
  expect(writes).toBe(0);
  expect(control.getSnapshot().read.kind).toBe('unavailable');
});

test('a restore receipt survives a slow or withheld destination and refresh never replays the change', async () => {
  let writes = 0;
  let started!: () => void;
  const waiting = new Promise<void>((resolve) => (started = resolve));
  let settle!: (result: LifecycleDestination) => void;
  const adapter: ContainerLifecycleAdapter = {
    read: async () => ({
      kind: 'ready',
      snapshot: {
        target,
        head,
        version: writes ? '7' : '6',
        contextId: null,
        state: writes ? 'active' : 'removed',
        actions: writes ? [] : ['restore'],
      },
    }),
    change: async () => {
      writes++;
      return { kind: 'confirmed', action: 'restore', target, head, contextId: null };
    },
    destination: async (_target, _context, restored) => {
      expect(restored).toEqual({ head, version: '7' });
      started();
      return new Promise((resolve) => (settle = resolve));
    },
  };
  const control = createContainerLifecycle(target, adapter, undefined, undefined, true);
  await control.refresh();
  const command = control.submit('restore');
  await waiting;
  expect(control.getSnapshot()).toMatchObject({ outcome: 'confirmed', busy: true, destination: null });
  settle({ kind: 'unavailable' });
  await command;
  expect(control.getSnapshot()).toMatchObject({ outcome: 'confirmed', busy: false, destination: null });
  const href = `/en/realms/${target.id}`;
  const retry = new Promise<void>((resolve) => (started = resolve));
  const refresh = control.refresh();
  await retry;
  settle({ kind: 'available', href, target, contextId: null });
  await refresh;
  expect(control.getSnapshot().destination).toBe(href);
  expect(writes).toBe(1);
});
