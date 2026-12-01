import { afterAll, expect, test } from 'bun:test';

await import('reylo/register');
const { createPool } = await import('../../../src/database/pool.ts');
const { GLOBAL_CONTEXT, gateAuthorityActions, readExposure } = await import('../../../src/access/gates/catalogue.ts');
const {
  CHECKIN_GLOBAL_XP_GATE,
  CHECKIN_SPACE_XP_GATE,
  lockNativeCheckInAccount,
  lockNativeCheckInAdmission,
  readNativeCheckInAdmission,
} = await import('../../../src/access/gates/contribution-admission.ts');
const { AccessUnavailableError } = await import('../../../src/access/unavailable.ts');
const { newId, partitionOf } = await import('../../../src/route/route.ts');

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(databaseUrl);
afterAll(() => pool.end());

const groups = [CHECKIN_GLOBAL_XP_GATE, CHECKIN_SPACE_XP_GATE] as const;
const accountRoute = 0x719a;
const spaceRoute = 0x728b;
const global = { kind: 'global' } as const;
const space = { kind: 'space', spaceId: newId(spaceRoute) } as const;

test('the scoped XP gates are closed, with only the matching direct Global grant as authority', async () => {
  for (const group of groups) {
    expect(gateAuthorityActions(group)).toEqual([`gate:${group}`]);
    expect((await readExposure(pool, group, new Date(), Date.now() + 10_000)).open).toBe(false);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const combinations = [[], [groups[0]], [groups[1]], [...groups]];
    for (const scopes of combinations) {
      const accountId = newId(accountRoute);
      await client.query(
        `INSERT INTO access.account(route, account_id, kind, state, transaction_id)
         VALUES ($1, $2, 'actor', 'active', $2)`,
        [accountRoute, accountId],
      );
      const actions = ['gate:any', ...scopes.map((scope) => `gate:${scope}`)];
      await client.query(
        `INSERT INTO access.resource_grant(route, resource_id, subject_id, subject_role, action, valid, transaction_id, subject_kind)
         SELECT 0, $1, $2, '', action, '(,)'::tstzrange, $2, 'identity'
         FROM unnest($3::text[]) AS action`,
        [GLOBAL_CONTEXT.id, accountId, actions],
      );
      expect(await readNativeCheckInAdmission(client, { accountId, scope: global })).toBe(scopes.includes(groups[0]));
      expect(await readNativeCheckInAdmission(client, { accountId, scope: space })).toBe(scopes.includes(groups[1]));
      expect(await lockNativeCheckInAdmission(client, { accountId, scope: global })).toBe(scopes.includes(groups[0]));
      expect(await lockNativeCheckInAdmission(client, { accountId, scope: space })).toBe(scopes.includes(groups[1]));

      if (scopes.length === 2) {
        const subjectRoute = 0x739c;
        const contextRoute = 0x74ad;
        const sourceIds = [newId(subjectRoute), newId(contextRoute)];
        expect(await lockNativeCheckInAdmission(client, { accountId, scope: global, sourceIds })).toBe(true);
        expect(
          await lockNativeCheckInAdmission(client, { accountId, scope: global, sourceIds: ['invalid-source'] }),
        ).toBe(false);

        for (const sourceRoute of [subjectRoute, contextRoute]) {
          await client.query("UPDATE core.partition SET write_state = 'fenced' WHERE partition_no = $1", [
            partitionOf(sourceRoute),
          ]);
          await expect(
            lockNativeCheckInAdmission(client, { accountId, scope: global, sourceIds }),
          ).rejects.toBeInstanceOf(AccessUnavailableError);
          expect(await lockNativeCheckInAdmission(client, { accountId, scope: global })).toBe(true);
          expect(await lockNativeCheckInAdmission(client, { accountId, scope: space })).toBe(true);
          expect(await lockNativeCheckInAccount(client, { accountId, scope: space })).toBe(true);
          await client.query("UPDATE core.partition SET write_state = 'active' WHERE partition_no = $1", [
            partitionOf(sourceRoute),
          ]);
        }

        // A Space-home failure cannot prevent this actor from using the independent Global track.
        await client.query("UPDATE core.partition SET write_state = 'fenced' WHERE partition_no = $1", [
          partitionOf(spaceRoute),
        ]);
        await expect(lockNativeCheckInAdmission(client, { accountId, scope: space })).rejects.toBeInstanceOf(
          AccessUnavailableError,
        );
        expect(await lockNativeCheckInAdmission(client, { accountId, scope: global })).toBe(true);
        await client.query("UPDATE core.partition SET write_state = 'active' WHERE partition_no = $1", [
          partitionOf(spaceRoute),
        ]);

        await client.query('UPDATE access.account SET authn_fenced = true WHERE route = $1 AND account_id = $2', [
          accountRoute,
          accountId,
        ]);
        for (const scope of [global, space]) {
          expect(await readNativeCheckInAdmission(client, { accountId, scope })).toBe(false);
          expect(await lockNativeCheckInAdmission(client, { accountId, scope })).toBe(false);
        }
      }
    }
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test('ordinary Check-in attendance uses the active Account and selected Space home', async () => {
  const accountId = newId(accountRoute);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO access.account(route, account_id, kind, state, transaction_id)
       VALUES ($1, $2, 'actor', 'active', $2)`,
      [accountRoute, accountId],
    );
    await client.query("UPDATE core.partition SET write_state = 'fenced' WHERE partition_no = 0");
    expect(await lockNativeCheckInAccount(client, { accountId, scope: global })).toBe(true);
    expect(await lockNativeCheckInAccount(client, { accountId, scope: space })).toBe(true);

    await client.query("UPDATE core.partition SET write_state = 'fenced' WHERE partition_no = $1", [
      partitionOf(spaceRoute),
    ]);
    await expect(lockNativeCheckInAccount(client, { accountId, scope: space })).rejects.toBeInstanceOf(
      AccessUnavailableError,
    );
    expect(await lockNativeCheckInAccount(client, { accountId, scope: global })).toBe(true);

    await client.query('UPDATE access.account SET authn_fenced = true WHERE route = $1 AND account_id = $2', [
      accountRoute,
      accountId,
    ]);
    expect(await lockNativeCheckInAccount(client, { accountId, scope: global })).toBe(false);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});
