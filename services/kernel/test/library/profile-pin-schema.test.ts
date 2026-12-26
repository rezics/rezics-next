import { afterAll, expect, test } from 'bun:test';
import pg, { type PoolClient } from 'pg';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL must name the migrated test database');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
afterAll(() => pool.end());
const route = 0x6c50;
const id = (n: number) => `00000000-0000-7000-8000-6c50${n.toString(16).padStart(8, '0')}`;
const at = '2026-10-27T12:00:00.000Z';
const digest = 'sha256:' + 'a'.repeat(64);
const normal = {
  provenance: 'profile',
  releaseDigest: digest,
  acceptingType: 'urn:test:Subject',
  profileId: 'test-profile',
};

async function expectCheck(client: PoolClient, body: () => Promise<unknown>, code = '23514') {
  await client.query('SAVEPOINT invalid_pin');
  let caught: unknown;
  try {
    await body();
  } catch (error) {
    caught = error;
  }
  await client.query('ROLLBACK TO SAVEPOINT invalid_pin');
  expect(caught).toMatchObject({ code });
}

test('personal facts require complete accepted pins and copies require an explicit kind', async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO library.entry
      (route,account_id,subject_id,state,revision,created_at,updated_at,transaction_id,library_profile_pin)
      VALUES ($1,$2,$3,'planned',7,$4,$4,$5,$6)`,
      [route, id(1), id(2), at, id(90), normal],
    );
    await client.query(
      `INSERT INTO library.progress_session
      (route,session_id,account_id,subject_id,mode,unit,completed_unit_count,state,revision,started_at,transaction_id,library_profile_pin)
      VALUES ($1,$2,$3,$4,'cursor_position','percent',0,'active',9,$5,$6,$7)`,
      [route, id(3), id(1), id(2), at, id(91), normal],
    );
    await client.query(
      `INSERT INTO library.copy
      (route,copy_id,account_id,subject_id,status,revision,created_at,updated_at,transaction_id,kind,library_profile_pin,kind_profile_pin,status_profile_pin)
      VALUES ($1,$2,$3,$4,'owned',11,$5,$5,$6,'physical',$7,$7,$7)`,
      [route, id(4), id(1), id(2), at, id(92), normal],
    );
    for (const [table, key, value] of [
      ['entry', 'subject_id', id(2)],
      ['progress_session', 'session_id', id(3)],
      ['copy', 'copy_id', id(4)],
    ] as const) {
      const required =
        table === 'copy'
          ? ['library_profile_pin', 'kind_profile_pin', 'status_profile_pin', 'kind']
          : ['library_profile_pin'];
      for (const column of required)
        await expectCheck(
          client,
          () => client.query(`UPDATE library.${table} SET ${column}=NULL WHERE route=$1 AND ${key}=$2`, [route, value]),
          '23502',
        );
      for (const pin of [
        null,
        [],
        {},
        { ...normal, provenance: 'unknown' },
        { ...normal, acceptingType: null },
        { ...normal, acceptingType: '' },
        { ...normal, profileId: '' },
        { ...normal, profileId: 1 },
        { ...normal, releaseDigest: 'sha256:bad' },
        { ...normal, profileRevision: 1 },
        { provenance: 'profile', releaseDigest: digest, profileId: 'test-profile' },
      ])
        await expectCheck(client, () =>
          client.query(`UPDATE library.${table} SET library_profile_pin=$1::jsonb WHERE route=$2 AND ${key}=$3`, [
            JSON.stringify(pin),
            route,
            value,
          ]),
        );
    }
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});
