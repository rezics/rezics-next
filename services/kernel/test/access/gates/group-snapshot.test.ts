import { expect, test } from 'bun:test';
import {
  areExposureGroupsOpen,
  readExposureGroupsAt,
  withCurrentExposureGroups,
} from '../../../src/access/gates/catalogue.ts';
import {
  authoritativeTimeValue,
  mintReadTime,
  releaseOperationalTime,
  type AuthoritativeTime,
} from '../../../src/command/command.ts';
import { createPool, withConnection } from '../../../src/database/pool.ts';

test('anonymous admission requires every opening to contain the same request instant', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const opening = new Date('2026-12-03T00:00:00.000Z');
  const expiry = new Date('2026-12-03T00:00:01.000Z');
  const groups = ['book_test_admission_search', 'book_test_admission_advanced'];
  const check = (at: Date) => areExposureGroupsOpen(pool, groups, at, Date.now() + 5_000);
  try {
    expect(await check(opening)).toBe(false);
    await pool.query(
      `INSERT INTO access.exposure_opening ("group",valid,transaction_id)
       VALUES($1,tstzrange($3,$4,'[)'),gen_random_uuid()),
             ($2,tstzrange($3,$4::timestamptz+interval '1 second','[)'),gen_random_uuid())`,
      [...groups, opening, expiry],
    );
    expect(await check(opening)).toBe(true);
    expect(await check(expiry)).toBe(false);
  } finally {
    try {
      await pool.query('DELETE FROM access.exposure_opening WHERE route = 0 AND "group" = ANY($1)', [groups]);
    } finally {
      await pool.end();
    }
  }
});

test('the Global partition witness and ordered temporal openings share the same native read', async () => {
  const pool = createPool(process.env.DATABASE_URL!);
  const clock = () => new Date('2026-12-03T00:00:00.000Z');
  const groups = ['book_final_closed', 'book_final_open', 'book_final_closed', 'book_final_open'];
  try {
    await withConnection(pool, async (client) => {
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
      const time = await mintReadTime(client, clock);
      const at = authoritativeTimeValue(time);
      const expected = groups.map((group) => ({ group, at, open: group === 'book_final_open' }));
      try {
        expect(await readExposureGroupsAt(client, groups, time)).toEqual(
          groups.map((group) => ({ group, at, open: false })),
        );
        // The native clock returns a row even when the partition join is empty.
        const missingPartition = {
          query: (async () => ({ rows: [[at, null, null, '{}']] })) as unknown as typeof client.query,
        };
        await expect(readExposureGroupsAt(missingPartition, groups, time)).rejects.toMatchObject({
          reason: 'overloaded',
          partition: 0,
        });
        await expect(
          withCurrentExposureGroups(missingPartition, groups, clock, async () => undefined),
        ).rejects.toMatchObject({
          reason: 'overloaded',
          partition: 0,
        });
        await client.query(
          `INSERT INTO access.exposure_opening ("group",valid,transaction_id)
           VALUES($1,tstzrange($3::timestamptz,$3::timestamptz+interval '1 microsecond','[)'),gen_random_uuid()),
                 ($2,tstzrange($3::timestamptz-interval '1 second',$3::timestamptz,'[)'),gen_random_uuid())`,
          ['book_final_open', 'book_final_closed', at],
        );
        expect(await readExposureGroupsAt(client, groups, time)).toEqual(expected);
        let checked: AuthoritativeTime | undefined;
        const combined = await withCurrentExposureGroups(client, groups, clock, async (openings, current) => {
          expect(authoritativeTimeValue(current)).toBe(at);
          checked = current;
          return openings;
        });
        expect(combined).toEqual(expected);
        expect(() => authoritativeTimeValue(checked!)).toThrow('live command attempt');
        const databaseTime = await mintReadTime(client);
        try {
          await withCurrentExposureGroups(client, groups, undefined, async (_, current) => {
            expect(authoritativeTimeValue(current)).toBe(authoritativeTimeValue(databaseTime));
          });
        } finally {
          releaseOperationalTime(databaseTime);
        }
        await client.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=0");
        expect(await readExposureGroupsAt(client, groups, time)).toEqual(expected);
        await client.query(
          "UPDATE core.partition SET write_state='moved',moved_to='owner-after-handoff' WHERE partition_no=0",
        );
        await expect(readExposureGroupsAt(client, groups, time)).rejects.toMatchObject({
          reason: 'moved',
          partition: 0,
          movedTo: 'owner-after-handoff',
        });
        await expect(withCurrentExposureGroups(client, groups, clock, async () => undefined)).rejects.toMatchObject({
          reason: 'moved',
          partition: 0,
          movedTo: 'owner-after-handoff',
        });
      } finally {
        releaseOperationalTime(time);
        await client.query('ROLLBACK');
      }
      await expect(readExposureGroupsAt(client, [], time)).rejects.toThrow('live command attempt');
    });
  } finally {
    await pool.end();
  }
});
