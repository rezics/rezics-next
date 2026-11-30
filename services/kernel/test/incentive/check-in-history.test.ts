import { expect, test } from 'bun:test';
import { CHECKIN_GLOBAL_XP_GATE, CHECKIN_SPACE_XP_GATE, GLOBAL_CONTEXT } from '../../src/access/gates/catalogue.ts';
import { correctSpaceCheckInXp } from '../../src/incentive/check-in-correction.ts';
import { ProgressionConflictError } from '../../src/progression/track.ts';
import { postPublicationFixture } from '../content/support/post-publication-fixture.ts';
import { installIdentityGrants } from '../support/trusted-grants.ts';

const globalXp = '/v1/checkIn/global/xp';
const spaceXp = (spaceId: string) => `/v1/checkIn/spaces/${spaceId}/xp`;
const globalScopeId = '00000000-0000-0000-0000-000000000000';
const globalGrant = `gate:${CHECKIN_GLOBAL_XP_GATE}`;
const spaceGrant = `gate:${CHECKIN_SPACE_XP_GATE}`;
const award = (day: string) => ({ day, kind: 'award', xpDelta: 25 });

test('mounted Check-in history reads the newest private ledger entries for each independently admitted exact scope', async () => {
  const fixture = await postPublicationFixture();
  try {
    const { pool } = fixture;
    const accountId = fixture.author.actor.accountId;
    const otherId = fixture.system.actors.other.actor.accountId;
    const spaceA = fixture.realm.spaceId as string;
    const { space } = await fixture.command('/v1/spaces', { title: 'A second Space with its own XP history' });
    const spaceB = space.spaceId as string;
    await fixture.command('/v1/realms', {
      spaceId: spaceB,
      title: 'Another Realm in the same Context',
      visibility: 'public',
      contextId: GLOBAL_CONTEXT.id,
    });
    const globalHistory = `${globalXp}/history`;
    const historyA = `${spaceXp(spaceA)}/history`;
    const historyB = `${spaceXp(spaceB)}/history`;

    async function get(path: string, status: number, options?: { other?: boolean; anonymous?: boolean }) {
      const response = await fixture.call('GET', path, undefined, options);
      expect(response.status, JSON.stringify({ path, ...response.value })).toBe(status);
      return response.value;
    }

    async function setGrants(grants: readonly string[]) {
      await pool.query(
        `DELETE FROM access.resource_grant
         WHERE route = 0 AND resource_id = $1 AND subject_kind = 'identity' AND subject_id = $2
           AND action = ANY($3::text[])`,
        [GLOBAL_CONTEXT.id, accountId, [globalGrant, spaceGrant]],
      );
      await installIdentityGrants(pool, GLOBAL_CONTEXT.id, accountId, grants);
    }

    // Populate a long-lived ledger directly so the mounted read and real correction can be exercised against old grants.
    async function seedAwards(owner: string, scope: string, days: readonly string[]) {
      const entries = days.map((day) => ({
        day,
        entry_id: crypto.randomUUID(),
        subject_id: crypto.randomUUID(),
        candidate_id: crypto.randomUUID(),
      }));
      await pool.query(
        `WITH seeded AS (
           INSERT INTO progression.check_in_xp_entry
             (account_id, scope_id, day, version, entry_id, subject_id, candidate_id, adoption_revision, xp_delta)
           SELECT $1, $2, day, 1, entry_id, subject_id, candidate_id, 1, 25
           FROM jsonb_to_recordset($3::jsonb)
             AS entry(day date, entry_id uuid, subject_id uuid, candidate_id uuid)
           RETURNING xp_delta
         )
         INSERT INTO progression.check_in_xp_total (account_id, scope_id, total_xp)
         SELECT $1, $2, sum(xp_delta) FROM seeded`,
        [owner, scope, JSON.stringify(entries)],
      );
      return entries.map(({ entry_id }) => entry_id);
    }

    const globalDays = ['2024-01-04', '2024-01-05'];
    const spaceADays = Array.from({ length: 14 }, (_, index) => `2024-02-${String(index + 1).padStart(2, '0')}`);
    const spaceBDay = '2024-03-09';
    const otherGlobalDay = '2024-04-12';
    const otherSpaceDay = '2024-05-17';
    await seedAwards(accountId, globalScopeId, globalDays);
    const [oldGrant] = await seedAwards(accountId, spaceA, spaceADays);
    await seedAwards(accountId, spaceB, [spaceBDay]);
    await seedAwards(otherId, globalScopeId, [otherGlobalDay]);
    await seedAwards(otherId, spaceA, [otherSpaceDay]);

    const globalRows = globalDays.toReversed().map(award);
    const newestSpaceA = spaceADays.toReversed().map(award);
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, accountId, ['gate:any']);
    await get(globalHistory, 403, { anonymous: true });
    await get(historyA, 403, { anonymous: true });
    await get(globalHistory, 403);
    await get(historyA, 403);
    await get(historyB, 403);

    await setGrants([globalGrant]);
    expect(await get(globalHistory, 200)).toEqual({ rows: globalRows });
    await get(historyA, 403);
    await get(historyB, 403);

    await setGrants([spaceGrant]);
    await get(globalHistory, 403);
    expect(await get(historyA, 200)).toEqual({ rows: newestSpaceA.slice(0, 12) });
    expect(await get(historyB, 200)).toEqual({ rows: [award(spaceBDay)] });

    await setGrants([globalGrant, spaceGrant]);
    const globalBefore = await get(globalXp, 200);
    expect(globalBefore).toMatchObject({ progress: { version: 1, totalXp: 50, level: 1, nextLevelXp: 100 } });
    expect(await get(spaceXp(spaceA), 200)).toMatchObject({
      progress: { version: 1, totalXp: 350, level: 4, nextLevelXp: 400 },
    });
    const actionId = crypto.randomUUID();
    const request = {
      accountId,
      spaceId: spaceA,
      grantEntryId: oldGrant!,
      actionId,
      reason: 'source_withdrawn',
    } as const;
    const correction = await correctSpaceCheckInXp(pool, request, Date.now() + 10_000);
    expect(correction).toEqual({ grantEntryId: oldGrant, actionId });
    expect(await correctSpaceCheckInXp(pool, request, Date.now() + 10_000)).toEqual(correction);
    await expect(
      correctSpaceCheckInXp(pool, { ...request, spaceId: spaceB }, Date.now() + 10_000),
    ).rejects.toBeInstanceOf(ProgressionConflictError);
    const { rows: correctionTimes } = await pool.query<{ day: string }>(
      `SELECT to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS day
       FROM progression.check_in_xp_correction WHERE action_id = $1`,
      [actionId],
    );
    expect(await get(historyA, 200)).toEqual({
      rows: [
        { day: correctionTimes[0]!.day, kind: 'correction', xpDelta: -25, reason: 'source_withdrawn' },
        ...newestSpaceA.slice(0, 11),
      ],
    });
    expect(await get(spaceXp(spaceA), 200)).toMatchObject({
      progress: { version: 1, totalXp: 325, level: 4, nextLevelXp: 400 },
    });
    expect(await get(historyB, 200)).toEqual({ rows: [award(spaceBDay)] });
    expect(await get(globalHistory, 200)).toEqual({ rows: globalRows });
    expect(await get(globalXp, 200)).toEqual(globalBefore);

    await get(historyA, 403, { other: true });
    await installIdentityGrants(pool, GLOBAL_CONTEXT.id, otherId, [globalGrant, spaceGrant]);
    expect(await get(globalHistory, 200, { other: true })).toEqual({ rows: [award(otherGlobalDay)] });
    expect(await get(historyA, 200, { other: true })).toEqual({ rows: [award(otherSpaceDay)] });
    expect(await get(historyB, 200, { other: true })).toEqual({ rows: [] });

    await setGrants([globalGrant]);
    await get(historyA, 403);
    expect(await get(globalHistory, 200)).toEqual({ rows: globalRows });
  } finally {
    await fixture.close();
  }
}, 180_000);
