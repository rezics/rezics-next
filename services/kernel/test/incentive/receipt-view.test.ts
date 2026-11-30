import { afterAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import type { FirstPostReceipt } from '../../src/incentive/first-post.ts';
import { readFirstPostProgression, type FirstPostViewPorts } from '../../src/incentive/receipt-view.ts';
import { grantFirstPostXp } from '../../src/progression/track.ts';
import type { AccountActor } from '../../src/request/access.ts';
import { newId } from '../../src/route/route.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated test database');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());

function account(): AccountActor {
  return { kind: 'account', accountId: newId(16), clientId: 'test', scopes: [], requestedBy: null, authnEpoch: 1 };
}

async function recipient() {
  const actor = account();
  const sourceEventId = newId(32);
  const actionId = crypto.randomUUID();
  const { entryId } = await grantFirstPostXp(pool, { accountId: actor.accountId, actionId, sourceEventId });
  const receipt: FirstPostReceipt = {
    accountId: actor.accountId,
    sourceEventId,
    postId: newId(32),
    occurredAt: '2026-11-30T00:00:00.000Z',
    original: { partition: 2, epoch: 1, position: '4', eventId: sourceEventId },
    policyVersion: 1,
    actions: {
      xp: { actionId, result: { status: 'succeeded', ownerReceiptId: entryId } },
      achievement: { actionId: crypto.randomUUID(), result: null },
      test_credit: {
        actionId: crypto.randomUUID(),
        result: { status: 'refused', reason: 'not_eligible', ownerReceiptId: crypto.randomUUID() },
      },
    },
  };
  return { actor, receipt };
}

test('anonymous and delegated callers close before invoking any receipt owner', async () => {
  const unexpected = async () => {
    throw new Error('An unverified self caller reached an owner port');
  };
  const ports: FirstPostViewPorts = {
    authorize: unexpected,
    readReceipt: unexpected,
    readAchievement: unexpected,
    readTestCredit: unexpected,
  };
  const delegated = { ...account(), requestedBy: newId(16) };

  expect(await readFirstPostProgression(pool, ports, { kind: 'anonymous' })).toEqual({ admission: 'closed' });
  expect(await readFirstPostProgression(pool, ports, delegated)).toEqual({ admission: 'closed' });
});

test('revocation while an owner is disclosing a reward closes the entire response', async () => {
  const { actor, receipt } = await recipient();
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  let allowed = true;
  const decisions: boolean[] = [];
  const ports: FirstPostViewPorts = {
    authorize: async (caller) => {
      expect(caller).toEqual(actor);
      decisions.push(allowed);
      return allowed;
    },
    readReceipt: async (accountId) => (accountId === actor.accountId ? receipt : null),
    readAchievement: async () => {
      started.resolve();
      await release.promise;
      return { name: 'Private first contribution', status: 'pending' };
    },
    readTestCredit: async () => ({ status: 'refused' }),
  };

  const reading = readFirstPostProgression(pool, ports, actor);
  try {
    await Promise.race([
      started.promise,
      reading.then(() => {
        throw new Error('The view returned before its owner response');
      }),
    ]);
    expect(decisions).toEqual([true]);
    allowed = false;
  } finally {
    release.resolve();
  }
  expect(await reading).toEqual({ admission: 'closed' });
  expect(decisions).toEqual([true, false]);
});

test('only the recipient gets the independent reward statuses and redacted XP explanation', async () => {
  const { actor, receipt } = await recipient();
  const other = account();
  const reads: string[] = [];
  const ownerCalls: string[] = [];
  const ports: FirstPostViewPorts = {
    authorize: async (caller) => [actor.accountId, other.accountId].includes(caller.accountId),
    readReceipt: async (accountId) => {
      reads.push(accountId);
      return accountId === actor.accountId ? receipt : null;
    },
    readAchievement: async (caller, action) => {
      expect(caller).toEqual(actor);
      expect(action).toEqual(receipt.actions.achievement);
      ownerCalls.push('achievement');
      return { name: 'First contribution', status: 'pending' };
    },
    readTestCredit: async (caller, action) => {
      expect(caller).toEqual(actor);
      expect(action).toEqual(receipt.actions.test_credit);
      ownerCalls.push('test_credit');
      return { status: 'refused' };
    },
  };

  expect(await readFirstPostProgression(pool, ports, actor)).toEqual({
    admission: 'admitted',
    progress: { track: 'contribution', version: 1, level: 2, totalXp: 100, levelStartXp: 100, nextLevelXp: null },
    explanation: { kind: 'approved_opening_post', deltaXp: 100 },
    achievement: { name: 'First contribution', status: 'pending' },
    testCredit: { status: 'refused' },
  });
  expect(await readFirstPostProgression(pool, ports, other)).toEqual({
    admission: 'admitted',
    progress: { track: 'contribution', version: 1, level: 1, totalXp: 0, levelStartXp: 0, nextLevelXp: 100 },
    explanation: null,
  });
  expect(await readFirstPostProgression(pool, ports, account())).toEqual({ admission: 'closed' });
  expect(reads).toEqual([actor.accountId, other.accountId]);
  expect(ownerCalls).toEqual(['achievement', 'test_credit']);
});

test('an owner view must match the recorded state of its own reward action', async () => {
  const { actor, receipt } = await recipient();
  const ports: FirstPostViewPorts = {
    authorize: async (caller) => caller.accountId === actor.accountId,
    readReceipt: async (accountId) => (accountId === actor.accountId ? receipt : null),
    readAchievement: async () => ({ name: 'First contribution', status: 'pending' }),
    readTestCredit: async () => ({ status: 'pending' }),
  };

  const stale = await readFirstPostProgression(pool, ports, actor);
  expect(stale).toMatchObject({ admission: 'admitted', achievement: { status: 'pending' } });
  expect(stale).not.toHaveProperty('testCredit');

  const inconsistent = await readFirstPostProgression(
    pool,
    {
      ...ports,
      readAchievement: async () => ({ name: 'First contribution', status: 'refused' }),
      readTestCredit: async () => ({ status: 'complete', issued: '100', available: '50' }),
    },
    actor,
  );
  expect(inconsistent.admission).toBe('admitted');
  expect(inconsistent).not.toHaveProperty('achievement');
  expect(inconsistent).not.toHaveProperty('testCredit');
});
