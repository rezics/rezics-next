import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { bundledRelease } from '@rezics/definitions/bundled';
import { applyAccountAgentEffect, synchronizeAccountAgent } from '../../src/access/account-agent-effect.ts';
import { accountDiscoverySource } from '../../src/access/account-discovery-source.ts';
import { readPublicIdentities } from '../../src/access/account-data.ts';
import { platformMainAuthority } from '../../src/access/main-authority.ts';
import { readContributionAttributions, readFollowAgentAttributions } from '../../src/access/public-identity.ts';
import { bindMainAuthority } from '../../src/command/main-protocol.ts';
import { bootstrapRelease } from '../../src/semantic/definitions.ts';
import { accountAgentId } from '../../src/semantic/agents.ts';
import { ensureAccountAgent } from '../../src/semantic/account-agents.ts';
import subject from '../../src/semantic/account-agent-subject.sql';
import { migratePlatform } from '../../scripts/migrations.ts';
import { advanceMainLifecycle, mainLifecycleSweep, readMainLifecycle } from '../../src/access/main-lifecycle.ts';
import { MAIN_LIFECYCLE_PAGE_SIZE, type MainLifecycleReader } from '../../src/access/main-lifecycle-contract.ts';
import { enableMainErasureReceiving } from '../../src/access/main-erasure.ts';
import { ERASURE_PARTICIPANT_VERSION } from '../../src/access/contract/erasure.ts';
import fence from '../../src/access/lifecycle-fence.sql';
import erase from '../../src/access/lifecycle-erasure.sql';
import expire from '../../src/access/lifecycle-registration-expiry.sql';
import { createPool } from '../../src/database/pool.ts';
import { newId, partitionOf, PARTITIONS } from '../../src/route/route.ts';
import { ACCOUNT_ROLE_BITS, decodeLocator } from '../../src/history/contract/index.ts';
import { closeDatabaseResources } from '../support/drop-test-database.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';

const route = 64003;
const partition = partitionOf(route);
const at = '2026-12-30 12:34:56.123456+00';

async function terminate(pool: Pool, accountId: string, expired = false) {
  const connection = await pool.connect();
  const transactionId = Bun.randomUUIDv7();
  const receiptId = newId(route);
  try {
    await connection.query('BEGIN');
    const input = { route, account_id: accountId, transaction_id: transactionId };
    await fence.run(connection, {
      ...input,
      receipt_id: receiptId,
      tombstone: true,
      kind: 'tombstone',
      prior_operator_id: '',
      at,
    });
    if (expired) await expire.run(connection, { ...input, reservation_id: newId(route), handle: 'expired' });
    else await erase.run(connection, { route, account_id: accountId, version: ERASURE_PARTICIPANT_VERSION, at });
    await connection.query('COMMIT');
    return receiptId;
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally {
    connection.release();
  }
}

async function historical(platform: Pool, main: Pool) {
  const removed = newId(route);
  const suspended = newId(route);
  const advance = () =>
    advanceMainLifecycle(
      main,
      partition,
      (cursor, deadline) => readMainLifecycle(platform, cursor, deadline),
      Date.now() + 15_000,
    );
  await platform.query(
    "INSERT INTO access.account (route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','active',gen_random_uuid())",
    [route, removed],
  );
  await terminate(platform, removed);
  await platform.query('UPDATE access.erasure SET completed_at=clock_timestamp() WHERE route=$1 AND account_id=$2', [
    route,
    removed,
  ]);
  // Restore the post-purge shape of a historical Platform without replaying
  // its separate Auth receiving service in this lifecycle test.
  const restore = await platform.connect();
  try {
    await restore.query('BEGIN');
    await restore.query('SET LOCAL session_replication_role=replica');
    await restore.query('DELETE FROM access.lifecycle_fence_receipt WHERE route=$1 AND account_id=$2', [
      route,
      removed,
    ]);
    await restore.query('COMMIT');
  } catch (error) {
    await restore.query('ROLLBACK');
    throw error;
  } finally {
    restore.release();
  }
  await platform.query(
    `INSERT INTO access.account (route,account_id,kind,state,authn_fenced,transaction_id)
     VALUES ($1,$2,'actor','suspended',true,gen_random_uuid())`,
    [route, suspended],
  );
  // No evidence of ordering before enrollment yet.
  await expect(advance()).rejects.toThrow('original Platform fence receipt');
  await enableMainErasureReceiving(platform, Date.now() + 15_000);

  // A partial Main restore with progress metadata but no owner cannot skip.
  await main.query('INSERT INTO library.progress_discovery_generation (route,account_id) VALUES ($1,$2)', [
    route,
    removed,
  ]);
  await expect(advance()).rejects.toThrow('fenced');
  expect(
    (await main.query('SELECT FROM access.main_lifecycle_checkpoint WHERE partition_no=$1', [partition])).rows,
  ).toEqual([]);
  await main.query('DELETE FROM library.progress_discovery_generation WHERE route=$1 AND account_id=$2', [
    route,
    removed,
  ]);
  await main.query(
    'INSERT INTO library.hosted_reading_fence (route,account_id,subject_id,revision) VALUES ($1,$2,$3,1)',
    [route, removed, newId(route)],
  );
  await expect(advance()).rejects.toThrow('fenced');
  await main.query('DELETE FROM library.hosted_reading_fence WHERE route=$1 AND account_id=$2', [route, removed]);
  expect((await advance()).more).toBe(true);
  expect((await advance()).more).toBe(false);
  expect(
    (
      await main.query('SELECT account_id,state FROM access.account WHERE route=$1 AND account_id=ANY($2::uuid[])', [
        route,
        [removed, suspended],
      ])
    ).rows,
  ).toEqual([{ account_id: suspended, state: 'suspended' }]);
  expect(
    (await main.query('SELECT FROM access.erasure WHERE route=$1 AND account_id=$2', [route, removed])).rows,
  ).toEqual([]);
}

async function handoff(platform: Pool, main: Pool) {
  const read: MainLifecycleReader = (request, deadline) => readMainLifecycle(platform, request, deadline);
  const advance = (reader = read) => advanceMainLifecycle(main, partition, reader, Date.now() + 15_000);
  const ids = Array.from({ length: MAIN_LIFECYCLE_PAGE_SIZE + 1 }, () => newId(route));
  const accountId = ids[0]!;
  const other = ids.at(-1)!;
  const owner = async () =>
    (
      await main.query(
        'SELECT state, authn_fenced, minimum_authn_epoch, display_name FROM access.account WHERE route=$1 AND account_id=$2',
        [route, accountId],
      )
    ).rows[0];
  const checkpoint = async () =>
    (await main.query('SELECT revision FROM access.main_lifecycle_checkpoint WHERE partition_no=$1', [partition]))
      .rows[0].revision;

  await platform.query(
    `INSERT INTO access.account (route, account_id, kind, state, transaction_id, display_name)
     SELECT $1, id, 'actor', 'active', gen_random_uuid(), 'Public name'
     FROM unnest($2::uuid[]) WITH ORDINALITY AS account(id,n) ORDER BY n`,
    [route, ids],
  );
  const first = await advance();
  expect(first.more).toBe(true);
  // The private service projects a batch without impersonating a user. An
  // unrelated member of this page must never be attached to another slot.
  const batch = await main.query(
    `SELECT d.position, l.account_id, l.locator, w.gap
       FROM access.main_lifecycle_delivery d
       JOIN core.history_writer_home w USING (partition_no)
       JOIN core.history_locator l USING (partition_no)
      WHERE d.partition_no=$1 AND d.revision=$2
        AND l.account_id=ANY($3::uuid[]) AND l.artifact_type='outbox-event/v1'`,
    [partition, first.after, ids],
  );
  expect(batch.rows).toHaveLength(MAIN_LIFECYCLE_PAGE_SIZE);
  for (const row of batch.rows) {
    expect(row.gap).toBeNull();
    expect(decodeLocator('outbox-event/v1', row.locator)).toEqual({
      artifactType: 'outbox-event/v1',
      partitionNo: partition,
      position: BigInt(row.position),
      eventSeq: ids.indexOf(row.account_id),
    });
  }
  expect(await owner()).toEqual({
    state: 'active',
    authn_fenced: false,
    minimum_authn_epoch: '1',
    display_name: 'Public name',
  });

  // Rewriting the first item after the page moves it beyond the cursor.
  // A slower reader returning an old page cannot rewind the new checkpoint.
  await expect(
    advance(async (cursor, deadline) => {
      const delayed = await read(cursor, deadline);
      expect(delayed.rows.map((row) => row.accountId)).toEqual([other]);
      await platform.query(
        `UPDATE access.account SET state='suspended', authn_fenced=true, minimum_authn_epoch=2
       WHERE route=$1 AND account_id=$2`,
        [route, accountId],
      );
      expect((await advance()).more).toBe(false);
      return delayed;
    }),
  ).rejects.toThrow('contention');
  expect(await owner()).toMatchObject({ state: 'suspended', authn_fenced: true, minimum_authn_epoch: '2' });

  await platform.query(
    "UPDATE access.account SET state='active', authn_fenced=false WHERE route=$1 AND account_id=$2",
    [route, accountId],
  );
  const resumed = await advance();
  expect(await owner()).toMatchObject({ state: 'active', authn_fenced: false, minimum_authn_epoch: '2' });
  await platform.query(
    `INSERT INTO access.main_authority_decision (partition_no, attempt_id, binding, outcome, pending_actor)
     SELECT $1, gen_random_uuid(), repeat('x',43), 'commit', $2 FROM generate_series(1,2)`,
    [partition, accountId],
  );
  const receiptId = await terminate(platform, accountId);
  await platform.query("UPDATE access.account SET state='suspended' WHERE route=$1 AND account_id=$2", [route, other]);
  await expect(advance()).rejects.toThrow('contention');
  expect(await checkpoint()).toBe(resumed.after);
  await platform.query(
    `UPDATE access.main_authority_decision SET pending_actor=NULL
     WHERE partition_no=$1 AND attempt_id=(SELECT attempt_id FROM access.main_authority_decision WHERE pending_actor=$2 LIMIT 1)`,
    [partition, accountId],
  );
  await expect(advance()).rejects.toThrow('contention');
  expect(await owner()).toMatchObject({ state: 'active' });
  await platform.query('UPDATE access.main_authority_decision SET pending_actor=NULL WHERE pending_actor=$1', [
    accountId,
  ]);

  // A new source revision of the same terminal root must not duplicate
  // the deletion event or reproduce any already retired evidence.
  const deleted = await advance();
  expect(deleted.more).toBe(true);
  expect(await owner()).toMatchObject({ state: 'deleted', authn_fenced: true, minimum_authn_epoch: '3' });
  await platform.query('UPDATE access.account SET display_name=NULL WHERE route=$1 AND account_id=$2', [
    route,
    accountId,
  ]);
  expect((await advance()).more).toBe(true);
  const repeated = await advance();
  expect(repeated.more).toBe(false);
  expect(
    (
      await main.query(
        `SELECT e.at::text, o.minimum_authn_epoch, o.receipt_id, e.version
     FROM access.erasure e JOIN access.auth_erasure_obligation o USING (route,account_id,version,at)
     WHERE e.route=$1 AND e.account_id=$2`,
        [route, accountId],
      )
    ).rows,
  ).toEqual([{ at, version: ERASURE_PARTICIPANT_VERSION, minimum_authn_epoch: '3', receipt_id: receiptId }]);
  expect(
    (
      await main.query(
        `SELECT data FROM core.outbox WHERE partition_no=$1 AND subject=$2 AND type='com.rezics.access.account-tombstoned.v1'`,
        [partition, accountId],
      )
    ).rows,
  ).toEqual([
    { data: { receiptId, accountId, kind: 'tombstone', minimumAuthnEpoch: '3', priorOperatorAccountId: null } },
  ]);

  // Even an otherwise valid later page cannot resurrect a local tombstone.
  await expect(
    advance(async (cursor, deadline) => {
      const empty = await read(cursor, deadline);
      const revision = String(BigInt(cursor.after) + 1n);
      return {
        ...empty,
        rows: [
          {
            accountId,
            kind: 'actor',
            state: 'active',
            fenced: false,
            attribution: { handle: null, displayName: 'Obsolete', automated: false },
            minimumAuthnEpoch: '4',
            transactionId: Bun.randomUUIDv7(),
            revision,
            erasure: null,
          },
        ],
      };
    }),
  ).rejects.toThrow('fenced');
  expect(await checkpoint()).toBe(repeated.after);
  expect((await owner()).state).toBe('deleted');

  const expired = newId(route);
  await platform.query(
    "INSERT INTO access.account (route,account_id,kind,state,transaction_id) VALUES ($1,$2,'actor','pending',gen_random_uuid())",
    [route, expired],
  );
  await terminate(platform, expired, true);
  await advance();
  expect(
    (
      await main.query(
        `SELECT a.state, e.version FROM access.account a LEFT JOIN access.erasure e USING (route,account_id)
     WHERE a.route=$1 AND a.account_id=$2`,
        [route, expired],
      )
    ).rows,
  ).toEqual([{ state: 'deleted', version: null }]);
}

async function restartedSweep(platform: Pool, main: Pool) {
  const tail = PARTITIONS - 1;
  const tailRoute = tail * 16;
  const ids = Array.from({ length: 5 }, () => newId(tailRoute));
  await platform.query(
    `INSERT INTO access.account (route, account_id, kind, state, transaction_id)
     SELECT $1, id, 'actor', 'active', gen_random_uuid() FROM unnest($2::uuid[]) AS id`,
    [tailRoute, ids],
  );
  const visited: number[] = [];
  let failing = true;
  const read: MainLifecycleReader = async (request, deadline) => {
    visited.push(request.partition);
    if (request.partition === tail - 1 && failing) throw new Error('One unavailable home');
    // One row per page forces the four-page allowance to expire at the tail.
    const page = await readMainLifecycle(platform, request, deadline);
    return { ...page, rows: page.rows.slice(0, 1), more: page.rows.length > 1 };
  };
  const deadline = () => Date.now() + 5000;
  const restart = async () => (await mainLifecycleSweep(main, read)).step(deadline());
  const observe = async () => (await mainLifecycleSweep(main, read)).observe(deadline());
  // Skip the unrelated idle prefix of each sweep.
  const seek = (round: number) =>
    main.query(
      "UPDATE access.main_lifecycle_scan SET visit=$1, started_at=statement_timestamp() - interval '90 seconds'",
      [4 * (round * PARTITIONS - 2)],
    );
  await seek(1);
  await expect(restart()).rejects.toThrow('One unavailable home');
  for (let i = 0; i < 4; i++) expect(await restart()).toBe(i < 3);
  await restart();
  expect(visited).toEqual([tail - 1, tail, tail, tail, tail, 0]);
  await main.query(
    `UPDATE access.main_lifecycle_lag
     SET pending_since=statement_timestamp() - interval '3 minutes',
         stalled_since=statement_timestamp() - interval '3 minutes',
         retry_at=statement_timestamp() + interval '1 minute'
     WHERE partition_no=$1`,
    [tail - 1],
  );
  const lag = await observe();
  expect(lag).toMatchObject({ pendingHomes: 2, stalledHomes: 1 });
  expect(lag.lastSweepAt).toBeGreaterThan(lag.oldestPendingAt!);
  expect(lag.maxSweepMs).toBeGreaterThanOrEqual(90_000);
  visited.length = 0;
  await seek(2);
  await restart();
  await restart();
  expect(visited).toEqual([tail]);
  expect(await observe()).toMatchObject({ pendingHomes: 1, stalledHomes: 1 });
  const delivered = await main.query('SELECT FROM access.account WHERE route=$1 AND account_id=ANY($2::uuid[])', [
    tailRoute,
    ids,
  ]);
  expect(delivered.rowCount).toBe(5);
  await seek(3);
  await main.query('UPDATE access.main_lifecycle_lag SET retry_at=statement_timestamp()');
  failing = false;
  await restart();
  expect(visited).toEqual([tail, tail - 1]);
  expect(await observe()).toMatchObject({ pendingHomes: 0, stalledHomes: 0, oldestPendingAt: null });
}

async function attribution(platform: Pool, main: Pool) {
  await bootstrapRelease(main, bundledRelease);
  bindMainAuthority(main, { ...platformMainAuthority(platform), recoveryBinding: 'a'.repeat(43) });
  const accountId = newId(route);
  const organization = newId(route);
  const agent = accountAgentId(accountId);
  const read: MainLifecycleReader = (request, deadline) => readMainLifecycle(platform, request, deadline);
  const advance = () => advanceMainLifecycle(main, partition, read, Date.now() + 15_000);
  const node = async (id = agent) => {
    const result = await subject.run(main, { route, subject_id: id });
    return Array.isArray(result) ? result[0] : result;
  };
  const search = async () => (await accountDiscoverySource(main).read(partition, [accountId])).accounts;
  const follow = async () => (await readFollowAgentAttributions(main, [agent])).get(agent);
  const author = async () => (await readContributionAttributions(main, [accountId])).get(accountId);
  const source = async () =>
    (
      await main.query(
        `SELECT a.discovery_revision::text AS revision, a.main_source_position::text AS "mainPosition",
                o.id, o.type, o.subject, o.data, o.epoch
           FROM access.account a JOIN core.outbox o ON (o.partition_no,o.position,o.event_seq)=
             (a.route/16,a.main_source_position,a.main_source_slot)
          WHERE a.route=$1 AND a.account_id=$2`,
        [route, accountId],
      )
    ).rows[0];

  await platform.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id,display_name,biography,handle)
     VALUES ($1,$2,'actor','active',gen_random_uuid(),'Before','Outside the attribution allowlist',NULL),
            ($1,$3,'organization','active',gen_random_uuid(),NULL,NULL,'guild')`,
    [route, accountId, organization],
  );
  await advance();
  await synchronizeAccountAgent(main, organization);
  expect(await node(accountAgentId(organization))).toMatchObject({
    type: 'schema:Organization',
    labels: { und: 'guild' },
  });
  const first = await source();
  const delivery = {
    specversion: '1.0' as const,
    id: first.id,
    type: first.type,
    data: first.data,
    subject: first.subject,
    source: `urn:rezics:log:${partition}.${first.epoch}`,
    sequence: first.mainPosition.padStart(19, '0'),
    time: new Date().toISOString(),
    datacontenttype: 'application/json' as const,
  };
  expect(delivery.type).toBe('com.rezics.access.account-updated.v1');
  expect(delivery.data).toEqual({ accountId });
  const replay = () => applyAccountAgentEffect(main, delivery);
  await replay();
  const initial = await node();
  expect(initial).toMatchObject({ type: 'schema:Person', labels: { und: 'Before' } });
  const history = await main.query(
    `SELECT locator, roles FROM core.history_locator
     WHERE partition_no=$1 AND account_route=$2 AND account_id=$3 AND artifact_type='outbox-event/v1'`,
    [partition, route, accountId],
  );
  const projected = history.rows.filter(({ locator }) => {
    const event = decodeLocator('outbox-event/v1', locator);
    return event.artifactType === 'outbox-event/v1' && event.position > BigInt(first.mainPosition);
  });
  // Birth and first label both enroll the subject without an actor or principal.
  expect(projected.length).toBeGreaterThanOrEqual(2);
  for (const { roles } of projected) expect(roles).toBe(ACCOUNT_ROLE_BITS.subject);
  await replay();
  expect((await node())?.revision).toBe(initial?.revision);

  await platform.query("UPDATE access.account SET display_name='After' WHERE route=$1 AND account_id=$2", [
    route,
    accountId,
  ]);
  await advance();
  await replay();
  expect((await node())?.labels).toEqual({ und: 'After' });
  expect(await follow()).toMatchObject({ id: accountId, displayName: 'After' });
  expect(await author()).toEqual({ id: accountId, kind: 'actor', displayName: 'After' });
  expect(await search()).toMatchObject([{ id: accountId, displayName: 'After' }]);

  // Same label, different kind. The public flag grants no local operator relationship.
  await platform.query('UPDATE access.account SET operator_account_id=$3 WHERE route=$1 AND account_id=$2', [
    route,
    accountId,
    organization,
  ]);
  await advance();
  await replay();
  expect(await node()).toMatchObject({ type: 'schema:SoftwareApplication', labels: { und: 'After' } });
  expect(await readPublicIdentities(main, [route], [accountId])).toMatchObject([
    { automated: true, operatorId: null },
  ]);
  expect(
    (await main.query('SELECT biography,operator_account_id FROM access.account WHERE route=$1 AND account_id=$2', [
      route,
      accountId,
    ])).rows,
  ).toEqual([{ biography: null, operator_account_id: null }]);
  const { revision, mainPosition } = await source();
  await platform.query('UPDATE access.account SET display_name=NULL WHERE route=$1 AND account_id=$2', [
    route,
    accountId,
  ]);
  await advance();
  await replay();
  await expect(ensureAccountAgent(main, { account: accountId, projection: { revision, mainPosition } })).rejects.toThrow(
    'projection changed',
  );
  expect((await node())?.labels).toEqual({});
  expect(await follow()).toMatchObject({ id: accountId, displayName: null });
  expect(await author()).toMatchObject({ id: accountId, displayName: null });
  expect(await search()).toMatchObject([{ id: accountId, displayName: null }]);

  // Two valid names require separate replies after JSON escaping.
  await platform.query(
    'UPDATE access.account SET display_name=$3, operator_account_id=NULL WHERE route=$1 AND account_id=ANY($2::uuid[])',
    [route, [accountId, organization], '\u0001'.repeat(4096)],
  );
  expect((await advance()).more).toBe(true);
  expect((await advance()).more).toBe(false);
  await replay();
  expect(await node()).toMatchObject({ type: 'schema:Person', labels: {} });
  await platform.query("UPDATE access.account SET display_name='Restored' WHERE route=$1 AND account_id=$2", [
    route,
    accountId,
  ]);
  await advance();
  await replay();
  expect((await node())?.labels).toEqual({ und: 'Restored' });
  await terminate(platform, accountId);
  await advance();
  await replay();
  expect((await node())?.labels).toEqual({});
  expect(await follow()).toBeUndefined();
  expect(await author()).toEqual({ displayName: 'Deleted account' });
  expect(await search()).toEqual([]);
}

test('Platform hands off changed accounts and waits for every accepted effect before Main tombstones once', async () => {
  const empty = new URL(process.env.DATABASE_URL!);
  empty.pathname = '/template0';
  const issuer = await openIsolatedDatabase(empty);
  const platform = createPool(issuer.url, { max: 1 });
  try {
    await migratePlatform(issuer.url);
    const product = await openIsolatedDatabase();
    const main = createPool(product.url, { max: 1 });
    try {
      await historical(platform, main);
      await handoff(platform, main);
      await restartedSweep(platform, main);
      await attribution(platform, main);
    } finally {
      await closeDatabaseResources(() => main.end(), product.close);
    }
  } finally {
    await closeDatabaseResources(() => platform.end(), issuer.close);
  }
}, 180_000);
