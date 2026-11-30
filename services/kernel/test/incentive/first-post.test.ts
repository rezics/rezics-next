import { afterAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import { createFirstPostBinding } from '../../src/incentive/first-post-binding.ts';
import { correctFirstPostProgression } from '../../src/incentive/first-post-correction.ts';
import { createFirstPostIncentive, lockFirstPostIssuance } from '../../src/incentive/first-post.ts';
import { bindFirstPostRewardOwners, FirstPostIssuancePaused } from '../../src/incentive/owner-ports.ts';
import { grantFirstPostXp, readContributionTrack } from '../../src/progression/track.ts';
import { newId } from '../../src/route/route.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated test database');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());

const actions = ['xp', 'achievement', 'test_credit'] as const;
type Action = (typeof actions)[number];
type Ports = Parameters<typeof createFirstPostIncentive>[1];
type Source = Parameters<ReturnType<typeof createFirstPostIncentive>['admit']>[0];

function opening(position = '1'): Source {
  const contentRoute = 32;
  const sourceEventId = newId(contentRoute);
  return {
    accountId: newId(16),
    sourceEventId,
    postId: newId(contentRoute),
    occurredAt: '2026-11-30T00:00:00.000000Z',
    original: { partition: 2, epoch: 1, position, eventId: sourceEventId },
  };
}

test('private admission retains the first eligible source and denies a second award', async () => {
  const source = opening();
  const other = opening('2');
  let authorized = false;
  let locked = false;
  const seen: Parameters<Ports['xp']>[0][] = [];
  const complete: Ports['xp'] = async (input) => {
    seen.push(input);
    return { status: 'succeeded', ownerReceiptId: newId(16) };
  };
  const ports: Ports = {
    admit: async (input) => authorized && input.accountId === source.accountId,
    lockAdmission: async () => locked,
    xp: complete,
    achievement: complete,
    test_credit: async () => ({ status: 'refused', reason: 'not_eligible' }),
  };
  const incentive = createFirstPostIncentive(pool, ports);

  expect(await incentive.admit(source)).toEqual({ state: 'not_admitted' });
  expect(await incentive.read(source.accountId)).toBeNull();
  expect(seen).toEqual([]);

  authorized = true;
  expect(await incentive.admit(source)).toEqual({ state: 'not_admitted' });
  expect(await incentive.read(source.accountId)).toBeNull();
  locked = true;
  expect(await incentive.admit(source)).toEqual({ state: 'admitted' });
  expect(await incentive.admit(other)).toEqual({ state: 'not_admitted' });
  const pending = await incentive.read(source.accountId);
  expect(pending).not.toBeNull();
  if (!pending) throw new Error('First-post admission did not retain an action record');
  expect(pending.original).toEqual(source.original);
  expect(actions.map((action) => pending.actions[action].result)).toEqual([null, null, null]);
  expect(new Set(actions.map((action) => pending.actions[action].actionId)).size).toBe(3);

  const repeat = { ...source, sourceEventId: other.sourceEventId, postId: other.postId, original: other.original };
  expect((await incentive.admit(repeat)).state).not.toBe('admitted');
  authorized = false;
  expect(await incentive.admit(source)).toEqual({ state: 'already_admitted' });
  expect(await incentive.read(source.accountId)).toEqual(pending);

  authorized = true;
  await incentive.settle(source.accountId);
  const settled = await incentive.read(source.accountId);
  expect(settled?.actions.xp.result).toMatchObject({ status: 'succeeded' });
  expect(settled?.actions.achievement.result).toMatchObject({ status: 'succeeded' });
  expect(settled?.actions.test_credit.result).toEqual({ status: 'refused', reason: 'not_eligible' });
  expect(seen).toHaveLength(2);
  for (const input of seen) expect(input).toMatchObject(source);
  await incentive.settle(source.accountId);
  expect(seen).toHaveLength(2);
  expect(await incentive.read(source.accountId)).toEqual(settled);
});

test('a fresh coordinator recovers only a missing action after its owner committed and the response was lost', async () => {
  const source = opening();
  const owner = await pool.connect();
  try {
    await owner.query(`CREATE TEMP TABLE first_post_owner_receipt (
      action_id text PRIMARY KEY, receipt_id uuid NOT NULL
    )`);
    let interruptAchievement = true;
    const attempts: Record<Action, string[]> = { xp: [], achievement: [], test_credit: [] };
    function run(action: Action): Ports['xp'] {
      return async (input) => {
        expect(input).toMatchObject(source);
        attempts[action].push(input.actionId);
        await owner.query(
          `INSERT INTO first_post_owner_receipt(action_id, receipt_id) VALUES($1, $2)
           ON CONFLICT (action_id) DO NOTHING`,
          [input.actionId, newId(16)],
        );
        if (action === 'achievement' && interruptAchievement) {
          interruptAchievement = false;
          throw new Error('Achievement owner response lost after commit');
        }
        const { rows } = await owner.query<{ receipt_id: string }>(
          'SELECT receipt_id FROM first_post_owner_receipt WHERE action_id=$1',
          [input.actionId],
        );
        return { status: 'succeeded', ownerReceiptId: rows[0]!.receipt_id };
      };
    }
    const ports: Ports = {
      admit: async () => true,
      xp: run('xp'),
      achievement: run('achievement'),
      test_credit: run('test_credit'),
    };
    const beforeRestart = createFirstPostIncentive(pool, ports);
    expect(await beforeRestart.admit(source)).toEqual({ state: 'admitted' });
    await expect(beforeRestart.settle(source.accountId)).rejects.toThrow();

    const restarted = createFirstPostIncentive(pool, ports);
    const interrupted = await restarted.read(source.accountId);
    expect(interrupted).not.toBeNull();
    if (!interrupted) throw new Error('The interrupted run was lost');
    const receiptRows = await owner.query<{ action_id: string; receipt_id: string }>(
      'SELECT action_id, receipt_id FROM first_post_owner_receipt ORDER BY action_id',
    );
    expect(receiptRows.rows).toHaveLength(3);
    const receipts = new Map(receiptRows.rows.map(({ action_id, receipt_id }) => [action_id, receipt_id]));
    const receiptFor = (actionId: string): string => {
      const receipt = receipts.get(actionId);
      if (receipt === undefined) throw new Error('Missing exact owner receipt');
      return receipt;
    };
    expect(interrupted.actions.achievement.result).toBeNull();
    for (const action of ['xp', 'test_credit'] as const) {
      const { actionId, result } = interrupted.actions[action];
      expect(result).toEqual({ status: 'succeeded', ownerReceiptId: receiptFor(actionId) });
      expect(attempts[action]).toEqual([actionId]);
    }

    await restarted.settle(source.accountId);
    const recovered = await restarted.read(source.accountId);
    for (const action of actions) {
      const { actionId } = interrupted.actions[action];
      expect(recovered?.actions[action]).toEqual({
        actionId,
        result: { status: 'succeeded', ownerReceiptId: receiptFor(actionId) },
      });
      expect(attempts[action]).toEqual(action === 'achievement' ? [actionId, actionId] : [actionId]);
    }
    expect(
      (await owner.query('SELECT action_id, receipt_id FROM first_post_owner_receipt ORDER BY action_id')).rows,
    ).toEqual(receiptRows.rows);
    await restarted.settle(source.accountId);
    expect(await restarted.read(source.accountId)).toEqual(recovered);
    expect(actions.map((action) => attempts[action].length)).toEqual([1, 2, 1]);
  } finally {
    owner.release(true);
  }
});

test('withdrawal permits exact reconciliation and pauses all missing issuances until source authority returns', async () => {
  const source = opening();
  const achievementReceipt = { status: 'succeeded', ownerReceiptId: newId(16) } as const;
  const creditReceipt = { status: 'succeeded', ownerReceiptId: newId(16) } as const;
  const achievementIssues: string[] = [];
  const achievementReconciliations: string[] = [];
  const creditIssues: string[] = [];
  const creditReconciliations: string[] = [];
  const xpLocks: string[] = [];
  let committedAchievement: string | undefined;
  let visible = true;
  let xpAllowed = false;
  let withdrawnReads = 0;

  const owners: Parameters<typeof bindFirstPostRewardOwners>[1] = {
    async readApprovedOpening(locator) {
      expect(locator).toEqual(source.original);
      if (visible) return source;
      withdrawnReads++;
      return null;
    },
    authorizeRecipient: async () => true,
    async lockXpRecipient(_connection, input) {
      xpLocks.push(input.actionId);
      return xpAllowed;
    },
    achievement: {
      async issue(input) {
        achievementIssues.push(input.actionId);
        committedAchievement = input.actionId;
        throw new Error('Achievement persisted its result before interruption');
      },
      async reconcile(input) {
        achievementReconciliations.push(input.actionId);
        return input.actionId === committedAchievement ? achievementReceipt : null;
      },
    },
    testCredit: {
      async issue(input) {
        creditIssues.push(input.actionId);
        if (creditIssues.length === 1) throw new Error('Interrupted before Economy accepted the action');
        return creditReceipt;
      },
      async reconcile(input) {
        creditReconciliations.push(input.actionId);
        return null;
      },
    },
  };

  const initial = createFirstPostBinding(pool, bindFirstPostRewardOwners(pool, owners));
  await expect(initial.run(source.original)).rejects.toThrow(AggregateError);
  const interrupted = await initial.read(source.accountId);
  if (!interrupted) throw new Error('First-post action set is missing after interruption');
  const xpId = interrupted.actions.xp.actionId;
  const achievementId = interrupted.actions.achievement.actionId;
  const creditId = interrupted.actions.test_credit.actionId;
  expect(actions.map((action) => interrupted.actions[action].result)).toEqual([null, null, null]);
  expect(await readContributionTrack(pool, source.accountId)).toMatchObject({ progress: { level: 1, totalXp: 0 } });

  visible = false;
  xpAllowed = true;
  const resumed = createFirstPostBinding(pool, bindFirstPostRewardOwners(pool, owners));
  await expect(resumed.run(source.original)).rejects.toMatchObject({
    errors: [expect.any(FirstPostIssuancePaused), expect.any(FirstPostIssuancePaused)],
  });
  expect(await resumed.read(source.accountId)).toEqual({
    ...interrupted,
    actions: {
      ...interrupted.actions,
      achievement: { actionId: achievementId, result: achievementReceipt },
    },
  });
  expect(withdrawnReads).toBe(2);
  expect(xpLocks).toEqual([xpId]);
  expect(achievementIssues).toEqual([achievementId]);
  expect(creditIssues).toEqual([creditId]);
  expect(achievementReconciliations).toEqual([achievementId, achievementId]);
  expect(creditReconciliations).toEqual([creditId, creditId]);
  expect(await readContributionTrack(pool, source.accountId)).toMatchObject({ progress: { level: 1, totalXp: 0 } });

  visible = true;
  await resumed.run(source.original);
  expect(await resumed.read(source.accountId)).toMatchObject({
    actions: {
      xp: { actionId: xpId, result: { status: 'succeeded' } },
      achievement: { actionId: achievementId, result: achievementReceipt },
      test_credit: { actionId: creditId, result: creditReceipt },
    },
  });
  expect(xpLocks).toEqual([xpId, xpId]);
  expect(achievementIssues).toEqual([achievementId]);
  expect(achievementReconciliations).toEqual([achievementId, achievementId]);
  expect(creditIssues).toEqual([creditId, creditId]);
  expect(await readContributionTrack(pool, source.accountId)).toMatchObject({
    progress: { level: 2, totalXp: 100 },
    activity: [{ kind: 'first_post', xpDelta: 100 }],
  });
});

test('an exact correction compensates the original XP even after its acknowledgement was lost', async () => {
  const source = opening();
  const withdrawn = opening('2').original;
  const unrelated = opening('3').original;
  const decline: Ports['xp'] = async () => ({ status: 'refused', reason: 'not_eligible' });
  const incentive = createFirstPostIncentive(pool, {
    admit: async () => true,
    async xp(input) {
      await grantFirstPostXp(pool, input);
      throw new Error('XP acknowledgement lost');
    },
    achievement: decline,
    test_credit: decline,
  });
  expect(await incentive.admit(source)).toEqual({ state: 'admitted' });
  await expect(incentive.settle(source.accountId)).rejects.toThrow();
  const retained = await incentive.read(source.accountId);
  expect(retained?.actions.xp.result).toBeNull();

  const readWithdrawal = async (locator: typeof withdrawn) => ({
    accountId: source.accountId,
    publication: locator.eventId === withdrawn.eventId ? source.original : unrelated,
    correctionEventId: locator.eventId,
    reason: 'source_withdrawn' as const,
  });
  expect(await correctFirstPostProgression(pool, readWithdrawal, unrelated)).toBeNull();
  const correction = await correctFirstPostProgression(pool, readWithdrawal, withdrawn);
  expect(correction).toEqual({ entryId: expect.any(String) });
  expect(await correctFirstPostProgression(pool, readWithdrawal, withdrawn)).toEqual(correction);
  expect(await readContributionTrack(pool, source.accountId)).toMatchObject({
    progress: { level: 1, totalXp: 0 },
    activity: [
      { kind: 'first_post', xpDelta: 100 },
      { kind: 'correction', xpDelta: -100 },
    ],
  });
  expect(await incentive.read(source.accountId)).toEqual(retained);
});

test('a retained withdrawal waits for an in-flight XP grant and forbids new issuance', async () => {
  const source = opening();
  const withdrawal = opening('2').original;
  const decline: Ports['xp'] = async () => ({ status: 'refused', reason: 'not_eligible' });
  const incentive = createFirstPostIncentive(pool, {
    admit: async () => true,
    xp: decline,
    achievement: decline,
    test_credit: decline,
  });
  expect(await incentive.admit(source)).toEqual({ state: 'admitted' });
  const retained = await incentive.read(source.accountId);
  if (!retained) throw new Error('Expected the admitted first post');

  const locked = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const action = {
    accountId: source.accountId,
    sourceEventId: source.sourceEventId,
    actionId: retained.actions.xp.actionId,
  };
  const grant = grantFirstPostXp(pool, action, async (client) => {
    if (!(await lockFirstPostIssuance(client, action.accountId))) throw new Error('The source was closed early');
    locked.resolve();
    await release.promise;
  });
  await Promise.race([locked.promise, grant]);
  const observed = Promise.withResolvers<void>();
  const correction = correctFirstPostProgression(
    pool,
    async () => {
      observed.resolve();
      return {
        accountId: source.accountId,
        publication: source.original,
        correctionEventId: withdrawal.eventId,
        reason: 'source_withdrawn',
      };
    },
    withdrawal,
  );
  try {
    await observed.promise;
  } finally {
    release.resolve();
  }
  expect(await grant).toEqual({ entryId: expect.any(String) });
  expect(await correction).toEqual({ entryId: expect.any(String) });
  const client = await pool.connect();
  try {
    expect(await lockFirstPostIssuance(client, action.accountId)).toBe(false);
  } finally {
    client.release();
  }
  expect(await readContributionTrack(pool, action.accountId)).toMatchObject({
    progress: { level: 1, totalXp: 0 },
    activity: [
      { kind: 'first_post', xpDelta: 100 },
      { kind: 'correction', xpDelta: -100 },
    ],
  });
});
