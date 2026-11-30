import { afterAll, expect, test } from 'bun:test';
import { Pool } from 'pg';
import {
  correctContributionXp,
  findFirstPostXpGrant,
  grantFirstPostXp,
  ProgressionConflictError,
  readContributionProgress,
  readContributionTrack,
  type ContributionProgress,
} from '../../src/progression/track.ts';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated test database');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());

const levelOne: ContributionProgress = {
  track: 'contribution',
  version: 1,
  totalXp: 0,
  level: 1,
  levelStartXp: 0,
  nextLevelXp: 100,
};
const levelTwo: ContributionProgress = { ...levelOne, totalXp: 100, level: 2, levelStartXp: 100, nextLevelXp: null };

test('first-post XP crosses one threshold and exact concurrent replay retains one entry', async () => {
  const input = { accountId: crypto.randomUUID(), actionId: crypto.randomUUID(), sourceEventId: crypto.randomUUID() };
  const otherId = crypto.randomUUID();

  expect(await readContributionTrack(pool, input.accountId)).toEqual({ progress: levelOne, activity: [] });
  expect(await findFirstPostXpGrant(pool, input)).toBeNull();
  const [grant, duplicate] = await Promise.all([grantFirstPostXp(pool, input), grantFirstPostXp(pool, input)]);
  expect(duplicate).toEqual(grant);
  expect(await findFirstPostXpGrant(pool, input)).toEqual(grant);
  expect(await readContributionTrack(pool, input.accountId)).toEqual({
    progress: levelTwo,
    activity: [{ kind: 'first_post', xpDelta: 100, recordedAt: expect.any(String) }],
  });

  await expect(grantFirstPostXp(pool, { ...input, sourceEventId: crypto.randomUUID() })).rejects.toBeInstanceOf(
    ProgressionConflictError,
  );
  await expect(findFirstPostXpGrant(pool, { ...input, sourceEventId: crypto.randomUUID() })).rejects.toBeInstanceOf(
    ProgressionConflictError,
  );
  await expect(findFirstPostXpGrant(pool, { ...input, accountId: otherId })).rejects.toBeInstanceOf(
    ProgressionConflictError,
  );
  await expect(
    grantFirstPostXp(pool, { ...input, actionId: crypto.randomUUID(), sourceEventId: crypto.randomUUID() }),
  ).rejects.toBeInstanceOf(ProgressionConflictError);
  await expect(
    grantFirstPostXp(pool, { ...input, accountId: otherId, actionId: crypto.randomUUID() }),
  ).rejects.toBeInstanceOf(ProgressionConflictError);
  await pool.query(
    `INSERT INTO progression.xp_entry
       (account_id, track, version, kind, entry_id, action_id, source_event_id, xp_delta)
     SELECT gen_random_uuid(), 'contribution', 1, 'first_post', gen_random_uuid(), gen_random_uuid(),
            gen_random_uuid()::text, 100
     FROM generate_series(1, 128)`,
  );
  expect(await readContributionProgress(pool, input.accountId)).toEqual(levelTwo);
  expect(await readContributionTrack(pool, otherId)).toEqual({ progress: levelOne, activity: [] });
});

test('one linked compensation is durable and prior grant replay preserves the correction', async () => {
  const grantInput = {
    accountId: crypto.randomUUID(),
    actionId: crypto.randomUUID(),
    sourceEventId: crypto.randomUUID(),
  };
  const grant = await grantFirstPostXp(pool, grantInput);
  const correction = {
    accountId: grantInput.accountId,
    grantEntryId: grant.entryId,
    actionId: crypto.randomUUID(),
    reason: 'source_withdrawn',
  } as const;
  await expect(correctContributionXp(pool, { ...correction, accountId: crypto.randomUUID() })).rejects.toBeInstanceOf(
    ProgressionConflictError,
  );
  const [fixed, duplicate] = await Promise.all([
    correctContributionXp(pool, correction),
    correctContributionXp(pool, correction),
  ]);
  expect(duplicate).toEqual(fixed);
  expect(fixed.entryId).not.toBe(grant.entryId);
  expect(await findFirstPostXpGrant(pool, grantInput)).toEqual(grant);
  await expect(findFirstPostXpGrant(pool, { ...grantInput, actionId: correction.actionId })).rejects.toBeInstanceOf(
    ProgressionConflictError,
  );
  expect(await grantFirstPostXp(pool, grantInput)).toEqual(grant);
  await expect(correctContributionXp(pool, { ...correction, reason: 'eligibility_corrected' })).rejects.toBeInstanceOf(
    ProgressionConflictError,
  );
  await expect(correctContributionXp(pool, { ...correction, actionId: crypto.randomUUID() })).rejects.toBeInstanceOf(
    ProgressionConflictError,
  );
  await expect(
    grantFirstPostXp(pool, { ...grantInput, actionId: crypto.randomUUID(), sourceEventId: crypto.randomUUID() }),
  ).rejects.toBeInstanceOf(ProgressionConflictError);

  expect(await readContributionTrack(pool, grantInput.accountId)).toEqual({
    progress: levelOne,
    activity: [
      { kind: 'first_post', xpDelta: 100, recordedAt: expect.any(String) },
      { kind: 'correction', xpDelta: -100, reason: 'source_withdrawn', recordedAt: expect.any(String) },
    ],
  });
});

test('a guarded grant commits with its authorization transaction and a denied guard leaves no grant', async () => {
  const input = { accountId: crypto.randomUUID(), actionId: crypto.randomUUID(), sourceEventId: crypto.randomUUID() };
  const denied = new Error('Contribution admission lost');

  await expect(
    grantFirstPostXp(pool, input, async (client) => {
      await client.query('SAVEPOINT admission_check');
      throw denied;
    }),
  ).rejects.toBe(denied);
  expect(await findFirstPostXpGrant(pool, input)).toBeNull();
  expect(await readContributionProgress(pool, input.accountId)).toEqual(levelOne);

  const receipt = await grantFirstPostXp(pool, input, async (client) => {
    await client.query('SAVEPOINT admission_check');
    await client.query('RELEASE SAVEPOINT admission_check');
  });
  expect(await findFirstPostXpGrant(pool, input)).toEqual(receipt);
  expect(await readContributionProgress(pool, input.accountId)).toEqual(levelTwo);
});
