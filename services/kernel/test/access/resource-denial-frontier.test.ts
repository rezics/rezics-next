import { expect, test } from 'bun:test';
import pg from 'pg';
import { ACTIVE_ACCOUNTS } from '../../src/access/grant-subject.ts';
import { readResourceDenialFrontier } from '../../src/access/resource-denial-frontier.ts';
import { mintReadTime } from '../../src/command/command.ts';
import { newId } from '../../src/route/route.ts';

test('an exact denial frontier tracks half-open intervals, revisions and source replacement', async () => {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL must name the migrated test database');
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    const account = { kind: 'account', id: newId(503) } as const;
    const realm = { kind: 'realm', id: newId(504), role: 'member' } as const;
    const action = 'moderation:read_reports';
    const now = new Date();
    const start = new Date(now.getTime() + 2_000);
    const end = new Date(now.getTime() + 4_000);
    const at = await mintReadTime(client, () => now);
    const query = { subjects: [account, realm, ACTIVE_ACCOUNTS], action, at };
    const frontier = () => readResourceDenialFrontier(client, query);
    const addDenial = async (subjectId: string, role: string, operation: string, valid: string) => {
      const result = await client.query<{ key: string }>(
        `INSERT INTO access.resource_denial(route,resource_id,subject_id,subject_role,action,reason,valid,transaction_id)
         VALUES (1,$1,$2,$3,$4,'resource',$5,$6) RETURNING erasure_key::text AS key`,
        [newId(1), subjectId, role, operation, valid, newId(1)],
      );
      return result.rows[0]!.key;
    };

    expect(await frontier()).toMatchObject({ validUntil: null });
    const nearer = `(,${new Date(now.getTime() + 1_000).toISOString()})`;
    await addDenial(realm.id, 'owner', action, nearer);
    expect(await frontier()).toMatchObject({ validUntil: null });
    await addDenial(account.id, '', 'moderation:takedown', nearer);
    const beforeMatch = await frontier();
    expect(beforeMatch).toMatchObject({ validUntil: null });

    const key = await addDenial(realm.id, realm.role, action, `[${start.toISOString()},${end.toISOString()})`);
    const original = await frontier();
    expect(original).toMatchObject({ validUntil: start.getTime() });
    expect(original?.epoch).not.toBe(beforeMatch?.epoch);
    expect(await readResourceDenialFrontier(client, { ...query, subjects: [realm, account, account] })).toEqual(
      original,
    );
    await addDenial(newId(505), '', action, nearer);
    expect(await frontier()).toEqual(original);
    expect(await readResourceDenialFrontier(client, { ...query, at: await mintReadTime(client, () => start) })).toEqual(
      {
        epoch: original?.epoch,
        validUntil: end.getTime(),
      },
    );
    expect(await readResourceDenialFrontier(client, { ...query, at: await mintReadTime(client, () => end) })).toEqual({
      epoch: original?.epoch,
      validUntil: null,
    });

    await client.query('SAVEPOINT before_replacement');
    const deleted = await client.query('DELETE FROM access.resource_denial WHERE route=1 AND erasure_key=$1', [key]);
    expect(deleted.rowCount).toBe(1);
    const erased = await frontier();
    expect(erased).toMatchObject({ validUntil: null });
    expect(erased?.epoch).not.toBe(original?.epoch);
    await client.query('TRUNCATE access.resource_denial');
    const replaced = await frontier();
    expect(replaced).toMatchObject({ validUntil: null });
    expect(replaced?.epoch).not.toBe(erased?.epoch);
    await client.query('ROLLBACK TO SAVEPOINT before_replacement');
    expect(await frontier()).toEqual(original);
  } finally {
    try {
      await client.query('ROLLBACK');
    } finally {
      await client.end();
    }
  }
});
