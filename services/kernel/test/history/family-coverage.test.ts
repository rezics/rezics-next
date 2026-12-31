import { afterAll, beforeAll, expect, test } from 'bun:test';
import { openErasureOperationalClient } from '../../src/access/erasure-operational-client.ts';
import { admitSharedHistory } from '../../src/history/adapters/shared-history.ts';
import { advanceSelectedHistoryOriginal } from '../../src/history/adapters/work.ts';
import { advanceDueAccountCopy } from '../../src/history/adapters/account-copy-work.ts';
import { registerHistoryFamilyCoverage } from '../../src/history/adapters/family-coverage-work.ts';
import type { WorkService } from '../../src/work/registry.ts';
import { noEffect, runCommand, type CommandTransaction } from '../../src/command/command.ts';
import { newId, partitionOf, PARTITIONS } from '../../src/route/route.ts';
import { HistoryRegistry, type HistoryBarrier, type HistoryFamilySource } from '../../src/history/contract/registry.ts';
import {
  advanceHistoryFamilyCoverage,
  installHistoryFamilyDefinitions,
} from '../../src/history/adapters/family-coverage.ts';
import {
  readHistoryOwnerCoverage,
  verifyHistoryOwnerCoverage,
  recordHistoryReceivingProof,
} from '../../src/history/adapters/receiving.ts';
import { bindCommandHistoryEvidence, declareEventHistory } from '../../src/history/application/index.ts';
import { minimizeHistoryReceipt } from '../../src/history/adapters/receipt.ts';
import { lookupEventType } from '../../src/events/catalogue.ts';
import { readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { classifyEvent } from '../../src/history/contract/contracts.ts';
import { decodeLocator, encodeLocator } from '../../src/history/contract/locator.ts';
import { custodyFixture, scope, type CustodyFixture } from './command-custody-fixture.ts';
import { type HistoryOwnerCoverage } from '../../src/history/contract/receiving-types.ts';

let f: CustodyFixture;
const route = 0x6a30;
const sources: readonly HistoryFamilySource[] = [
  { artifactType: 'command-receipt/v1', producer: 'access.account.preferences', version: 1 },
  { artifactType: 'command-receipt/v1', producer: 'access.account.preferences.former', version: 1 },
];
let registry: HistoryRegistry;
beforeAll(async () => {
  f = await custodyFixture();
  registry = new HistoryRegistry();
  registry.registerCoverage('access', ['command-receipt/v1', 'outbox-event/v1', 'durable-work/v1']);
  registry.registerFamilySources('access', 1, sources);
  registry.registerOwner({
    name: 'access.account.preferences',
    selectedReceiver: 'account-copy/v1',
    artifactType: 'command-receipt/v1',
    version: 1,
    async readiness() {
      return { ready: true };
    },
  });
  registry.seal();
  await f.db.admin.query(
    `INSERT INTO core.history_registry(singleton,digest,gaps) VALUES(true,$1,$2)
     ON CONFLICT(singleton) DO UPDATE SET digest=EXCLUDED.digest,gaps=EXCLUDED.gaps`,
    [registry.digest(), JSON.stringify(registry.gaps())],
  );
  await installHistoryFamilyDefinitions(f.db.admin, registry);
}, 180_000);
afterAll(async () => {
  await f?.close();
});

async function account() {
  const accountId = newId(route);
  await f.db.admin.query(
    `INSERT INTO access.account(route,account_id,kind,state,transaction_id) VALUES($1,$2,'actor','active',$2)`,
    [route, accountId],
  );
  return accountId;
}
async function erase(accountId: string): Promise<HistoryBarrier> {
  await f.db.admin.query("UPDATE access.account SET state='deleted' WHERE route=$1 AND account_id=$2", [
    route,
    accountId,
  ]);
  const row = (
    await f.db.admin.query<{ version: number; at: string }>(
      `INSERT INTO access.erasure(route,account_id,version,at) VALUES($1,$2,1,now()) RETURNING version,at::text`,
      [route, accountId],
    )
  ).rows[0]!;
  return { accountId, accountRoute: route, ...row };
}
/** The existing fixture's complete native producer catalogue has these two versions. Its owner
 * enrolls the actual native high-water cut, including all empty sealed homes. This is fixture
 * source enrollment; production owners must supply their own historical source inventory. */
async function enroll(barrier: HistoryBarrier, former = true, onlyHome?: number) {
  await f.db.admin.query(
    `INSERT INTO core.history_seal(partition_no,account_route,account_id,barrier_id,phase)
     SELECT partition_no,$1,$2,$2,'sealed' FROM core.partition WHERE $3::int IS NULL OR partition_no=$3
     ON CONFLICT(partition_no,account_route,account_id) DO UPDATE SET barrier_id=$2,phase='sealed'`,
    [route, barrier.accountId, onlyHome ?? null],
  );
  await f.db.admin.query(
    `INSERT INTO core.history_family_enrollment(family,account_route,account_id,partition_no,artifact_type,producer,
      producer_version,definition_digest,barrier_version,barrier_at,partition_epoch,source_cut)
     SELECT d.family,e.route,e.account_id,p.partition_no,s."artifactType",s.producer,s.version,d.digest,e.version,e.at::text,
       p.epoch,int8send(p.position)
     FROM core.history_family_definition d,core.partition p,access.erasure e,
       LATERAL jsonb_to_recordset(d.sources) AS s("artifactType" text,producer text,version integer)
     WHERE d.family='access' AND e.route=$1 AND e.account_id=$2 AND ($3 OR s.producer NOT LIKE '%.former') AND ($4::int IS NULL OR p.partition_no=$4)
     ON CONFLICT DO NOTHING`,
    [route, barrier.accountId, former, onlyHome ?? null],
  );
}
async function drive(barrier: HistoryBarrier) {
  for (let unit = 0; unit < PARTITIONS * 2 + 4; unit++) {
    const answer = await advanceHistoryFamilyCoverage({ pool: f.db.pool }, barrier, 'access');
    if (answer.state !== 'more') return answer;
  }
  throw new Error('Native family progress exceeded its finite fixture frontier');
}
const read = (barrier: HistoryBarrier) =>
  readHistoryOwnerCoverage({ pool: f.db.pool }, barrier, 'access', { deadline: Date.now() + 30_000 });
async function complete(barrier: HistoryBarrier): Promise<HistoryOwnerCoverage> {
  expect(await drive(barrier)).toEqual({ state: 'complete' });
  const result = await read(barrier);
  expect(result.state).toBe('complete');
  if (result.state !== 'complete') throw new Error('Native coverage issuer unavailable');
  return result.coverage;
}
async function final<T>(
  barrier: HistoryBarrier,
  body: (tx: CommandTransaction) => Promise<T>,
  partition = partitionOf(route),
) {
  return runCommand(
    f.db.pool,
    {
      principal: { kind: 'account', id: barrier.accountId },
      basis: { clientId: 'history-family-verification', requestedBy: null },
      partition,
      deadline: Date.now() + 30_000,
    },
    async (tx) => noEffect(await body(tx)),
  );
}
async function noAck(barrier: HistoryBarrier) {
  expect(
    (
      await f.db.admin.query('SELECT 1 FROM access.erasure_acknowledgement WHERE route=$1 AND account_id=$2', [
        route,
        barrier.accountId,
      ])
    ).rows,
  ).toHaveLength(0);
}

test('a quiet native family worker rediscovers an incomplete definition', async () => {
  let start!: () => WorkService | Promise<WorkService>;
  registerHistoryFamilyCoverage({
    pool: f.db.pool,
    history: registry,
    addService(fn) {
      start = fn;
    },
  });
  const service = await start();
  async function waitForAdmission() {
    const until = performance.now() + 5000;
    while (performance.now() < until) {
      const { rows } = await f.db.admin.query<{ admission_complete: boolean }>(
        "SELECT admission_complete FROM core.history_family_definition WHERE family='access'",
      );
      if (rows[0]?.admission_complete) return;
      await Bun.sleep(10);
    }
    throw new Error('Family worker did not admit the definition');
  }
  try {
    await waitForAdmission();
    await Bun.sleep(300);
    await f.db.admin.query("UPDATE core.history_family_definition SET admission_complete=false WHERE family='access'");
    await waitForAdmission();
  } finally {
    await service.stop();
  }
});

test('native sealed complete family history coverage issues exact opaque root-bound proof with account-home current verification and routing invalidation, while missing historical producer or receiving custody remains pending without a final ACK cycle', async () => {
  const barrier = await erase(await account());
  await enroll(barrier);
  const proof = await complete(barrier);
  expect(await read(barrier)).toMatchObject({ state: 'complete', applicable: false });
  expect(Object.keys(proof)).toEqual([]);
  expect((await final(barrier, (tx) => verifyHistoryOwnerCoverage(tx, barrier, 'access', proof))).value).toBe(true);
  expect((await final(barrier, (tx) => verifyHistoryOwnerCoverage(tx, barrier, 'access', { ...proof }))).value).toBe(
    false,
  );
  expect((await final(barrier, (tx) => verifyHistoryOwnerCoverage(tx, barrier, 'zones', proof))).value).toBe(false);
  expect(
    (await final(barrier, (tx) => verifyHistoryOwnerCoverage(tx, { ...barrier, version: 2 }, 'access', proof))).value,
  ).toBe(false);
  expect(
    (await final(barrier, (tx) => verifyHistoryOwnerCoverage(tx, barrier, 'access', proof), partitionOf(route) + 1))
      .value,
  ).toBe(false);
  const foreign = await readHistoryOwnerCoverage({ pool: f.db.pool }, barrier, 'semantic', {
    deadline: Date.now() + 30_000,
  });
  expect(foreign.state).toBe('pending');
  // An active epoch cannot change without native lineage reconciliation.
  // Fence a real home and keep the old proof invalid after reactivation.
  await f.db.admin.query("UPDATE core.partition SET write_state='fenced' WHERE partition_no=1970");
  try {
    expect((await final(barrier, (tx) => verifyHistoryOwnerCoverage(tx, barrier, 'access', proof))).value).toBe(false);
  } finally {
    await f.db.admin.query("UPDATE core.partition SET write_state='active' WHERE partition_no=1970");
  }
  expect((await final(barrier, (tx) => verifyHistoryOwnerCoverage(tx, barrier, 'access', proof))).value).toBe(false);
  expect((await read(barrier)).state).toBe('pending');
  await noAck(barrier);
}, 180_000);

test('a missing former native producer stays an exact gap even on an empty sealed prefix', async () => {
  const barrier = await erase(await account());
  await enroll(barrier, false);
  expect(await drive(barrier)).toEqual({
    state: 'pending',
    gap: 'access:command-receipt/v1:access.account.preferences.former:historical-enrollment',
  });
  expect(await read(barrier)).toEqual({
    state: 'pending',
    gaps: ['access:command-receipt/v1:access.account.preferences.former:historical-enrollment'],
  });
  await noAck(barrier);
}, 180_000);

test('historical copied native role union requires actual receiving custody and rejects physical source loss', async () => {
  const producer = await f.auth.person('family-history-producer');
  const prepare = async (home: number) => {
    const accountId = await account();
    await f.command(producer, `historical-family-copy-${home}`, scope({ accountId }), undefined, home);
    const barrier = await erase(accountId);
    await enroll(barrier);
    expect(await drive(barrier)).toEqual({ state: 'pending', gap: 'access:command-receipt/v1:receiving-custody' });
    const row = (
      await f.db.admin.query<{ locator: Buffer }>(
        `SELECT locator FROM core.history_locator WHERE partition_no=$3 AND account_route=$1 AND account_id=$2
         AND artifact_type='command-receipt/v1'`,
        [route, accountId, home],
      )
    ).rows[0]!;
    return { accountId, barrier, row, locator: decodeLocator('command-receipt/v1', row.locator) };
  };
  // The ordinary receipt cannot carry a foreign erasure root into the receiving command.
  const foreign = await prepare(0);
  const refusal = await final(
    foreign.barrier,
    (tx) => recordHistoryReceivingProof(tx, foreign.barrier, 0, foreign.locator),
    0,
  );
  expect(refusal.value).toBe('history-receiving-barrier-home-unavailable');
  await noAck(foreign.barrier);

  const client = await openErasureOperationalClient(f.db.pool);
  try {
    const jobId = Bun.randomUUIDv7();
    const clock = () => new Date();
    await final(foreign.barrier, (tx) => admitSharedHistory(tx, foreign.accountId, jobId));
    await f.db.admin.query(
      `UPDATE core.preference_history_job j SET registry_digest=r.digest,registry_generation=r.generation,
             next_run='-infinity' FROM core.history_registry r WHERE j.job_id=$1 AND r.singleton`,
      [jobId],
    );
    expect(await advanceSelectedHistoryOriginal({ pool: f.db.pool, registry, client, clock, env: {} })).toEqual({
      state: 'more',
      gap: null,
    });
    expect(await advanceDueAccountCopy(f.db.pool, registry, clock)).toBe(true);
    expect(await advanceDueAccountCopy(f.db.pool, registry, clock)).toBe(false);
    const coverage = await complete(foreign.barrier);
    expect(await read(foreign.barrier)).toMatchObject({ state: 'complete', applicable: true });
    expect(
      (await final(foreign.barrier, (tx) => verifyHistoryOwnerCoverage(tx, foreign.barrier, 'access', coverage))).value,
    ).toBe(true);
    await noAck(foreign.barrier);
  } finally {
    await client.close();
  }

  const home = partitionOf(route);
  const { accountId, barrier, row, locator } = await prepare(home);
  async function head() {
    const { rows } = await f.db.admin.query<{ epoch: number; position: string }>(
      'SELECT epoch,position FROM core.partition WHERE partition_no=$1',
      [home],
    );
    return { partition: home, epoch: rows[0]!.epoch, position: BigInt(rows[0]!.position) };
  }
  const before = await head();
  await runCommand(f.db.pool, { maintenance: true, partition: home, deadline: Date.now() + 30_000 }, async (tx) => {
    expect(
      await minimizeHistoryReceipt(
        tx,
        { partition_no: home, account_route: route, account_id: accountId },
        row.locator,
        registry,
        barrier,
      ),
    ).toBeNull();
    expect(await recordHistoryReceivingProof(tx, barrier, home, locator)).toBeNull();
    return { value: null, events: [{ type: 'com.rezics.history.minimized.v1', data: {} }] };
  });
  const minimized = await head();
  expect(minimized.position).toBe(before.position + 1n);
  const proof = await complete(barrier);
  const advanced = await head();
  expect(advanced.position).toBe(minimized.position + 1n);
  const marker = 'com.rezics.history.family-coverage-advanced.v1';
  const envelope = await readCommittedProjectionEnvelope(f.db.pool, advanced, 1);
  expect(envelope?.events).toHaveLength(1);
  expect(envelope?.events[0]).toMatchObject({ type: marker, data: {} });
  expect(envelope?.events[0]).not.toHaveProperty('subject');
  expect(lookupEventType(marker)?.Check({ accountId })).toBe(false);
  expect(classifyEvent(marker)).toEqual({ kind: 'non-personal', roles: [] });
  const markerKey = Buffer.from(
    encodeLocator({
      artifactType: 'outbox-event/v1',
      partitionNo: home,
      position: advanced.position,
      eventSeq: 0,
    }),
  );
  const checkMarker = async () => {
    const rows = await f.db.admin.query(
      `SELECT 1 FROM core.history_locator WHERE partition_no=$1 AND artifact_type='outbox-event/v1' AND locator=$2
       UNION ALL SELECT 1 FROM core.history_family_watch WHERE partition_no=$1 AND artifact_type='outbox-event/v1' AND locator=$2
       UNION ALL SELECT 1 FROM core.history_event_consumer WHERE partition_no=$1 AND position=$3 AND event_seq=0`,
      [home, markerKey, String(advanced.position)],
    );
    expect(rows.rowCount).toBe(0);
  };
  await checkMarker();
  expect(await drive(barrier)).toEqual({ state: 'complete' });
  const union = (
    await f.db.admin.query(
      `SELECT account_id,roles FROM core.history_locator WHERE partition_no=$2 AND artifact_type='command-receipt/v1'
     AND locator=$1 ORDER BY account_id`,
      [row.locator, home],
    )
  ).rows;
  expect(union.some((ref) => ref.account_id === accountId && ref.roles === 32)).toBe(true);
  expect(union.some((ref) => ref.account_id === producer.accountId && ref.roles > 0)).toBe(true);
  expect((await final(barrier, (tx) => verifyHistoryOwnerCoverage(tx, barrier, 'access', proof))).value).toBe(true);
  expect(await head()).toEqual(advanced);
  await checkMarker();
  const receivingAccount = await account();
  await expect(
    final(barrier, async (tx) => {
      await tx.query(
        `INSERT INTO core.history_locator(partition_no,account_route,account_id,artifact_type,locator,roles,minimizer_version)
       VALUES($4,$1,$2,'command-receipt/v1',$3,32,1)`,
        [route, receivingAccount, row.locator, home],
      );
      expect(await verifyHistoryOwnerCoverage(tx, barrier, 'access', proof)).toBe(false);
      throw new Error('receiving-role-rollback');
    }),
  ).rejects.toThrow('receiving-role-rollback');
  expect((await final(barrier, (tx) => verifyHistoryOwnerCoverage(tx, barrier, 'access', proof))).value).toBe(true);
  await f.db.admin.query(
    `DELETE FROM core.receipt WHERE partition_no=$2 AND principal_id=$1 AND command_kind='access.account.preferences'`,
    [producer.accountId, home],
  );
  expect((await final(barrier, (tx) => verifyHistoryOwnerCoverage(tx, barrier, 'access', proof))).value).toBe(false);
  expect(await drive(barrier)).toEqual({ state: 'pending', gap: 'access:command-receipt/v1:receiving-custody' });
  await noAck(barrier);
}, 180_000);

test('final verification and native invalidation roll back atomically', async () => {
  const barrier = await erase(await account());
  await enroll(barrier);
  const proof = await complete(barrier);
  const before = (
    await f.db.admin.query('SELECT revision FROM core.history_family_fence WHERE account_route=$1 AND account_id=$2', [
      route,
      barrier.accountId,
    ])
  ).rows[0]!.revision;
  await expect(
    final(barrier, async (tx) => {
      expect(await verifyHistoryOwnerCoverage(tx, barrier, 'access', proof)).toBe(true);
      await tx.query(
        `UPDATE core.history_family_enrollment SET source_cut=source_cut||decode('01','hex')
       WHERE account_route=$1 AND account_id=$2 AND partition_no=0`,
        [route, barrier.accountId],
      );
      expect(await verifyHistoryOwnerCoverage(tx, barrier, 'access', proof)).toBe(false);
      throw new Error('native-final-rollback');
    }),
  ).rejects.toThrow('native-final-rollback');
  expect(
    (
      await f.db.admin.query(
        'SELECT revision FROM core.history_family_fence WHERE account_route=$1 AND account_id=$2',
        [route, barrier.accountId],
      )
    ).rows[0]!.revision,
  ).toBe(before);
  expect((await final(barrier, (tx) => verifyHistoryOwnerCoverage(tx, barrier, 'access', proof))).value).toBe(true);
  await noAck(barrier);
}, 180_000);

test('the 101st declared source must enroll on the same sealed home before the cursor moves', async () => {
  const large = new HistoryRegistry();
  const names = Array.from({ length: 100 }, (_, i) => 'access.account.current.' + String(i).padStart(3, '0'));
  names.push('access.account.zz.former');
  large.registerCoverage('access', ['command-receipt/v1', 'outbox-event/v1', 'durable-work/v1']);
  large.registerFamilySources(
    'access',
    2,
    names.map((producer) => ({ artifactType: 'command-receipt/v1', producer, version: 1 })),
  );
  large.seal();
  const install = async (value: HistoryRegistry) => {
    await f.db.admin.query('UPDATE core.history_registry SET digest=$1,gaps=$2 WHERE singleton', [
      value.digest(),
      JSON.stringify(value.gaps()),
    ]);
    await installHistoryFamilyDefinitions(f.db.admin, value);
  };
  const barrier = await erase(await account());
  const step = () => advanceHistoryFamilyCoverage({ pool: f.db.pool }, barrier, 'access');
  try {
    await install(large);
    await enroll(barrier, false, 0);
    expect(await step()).toEqual({
      state: 'pending',
      gap: 'access:command-receipt/v1:access.account.zz.former:historical-enrollment',
    });
    await enroll(barrier, true, 0);
    expect(await step()).toEqual({ state: 'more' });
    const progress = await f.db.admin.query(
      `SELECT partition_cursor FROM core.history_family_coverage
        WHERE family='access' AND account_route=$1 AND account_id=$2`,
      [route, barrier.accountId],
    );
    expect(progress.rows).toEqual([{ partition_cursor: 0 }]);
    await noAck(barrier);
  } finally {
    await install(registry);
  }
}, 180_000);

test('a native multi-account page binds each original slot to only its own roles', async () => {
  const accounts = [await account(), await account()];
  const partition = partitionOf(route);
  const write = (missing: boolean) =>
    runCommand(f.db.pool, { partition, maintenance: true }, async (tx) => {
      bindCommandHistoryEvidence(tx, []);
      await declareEventHistory(
        tx,
        accounts.map((accountId, index) => ({
          artifactType: 'outbox-event/v1',
          accounts: missing && index === 1 ? [] : [{ accountId, accountRoute: route, roles: 32 }],
        })),
      );
      return {
        value: null,
        events: accounts.map((accountId) => ({
          type: 'com.rezics.access.account-updated.v1',
          subject: accountId,
          data: { accountId },
        })),
      };
    });
  await expect(write(true)).rejects.toThrow('Missing native event role');
  await write(false);
  const result = await f.db.admin.query(
    `SELECT o.event_seq,o.history_roles,l.account_id,l.roles
     FROM core.outbox o JOIN core.history_locator l ON l.partition_no=o.partition_no
       AND l.artifact_type='outbox-event/v1' AND l.locator=decode('0102','hex')||int2send(o.partition_no::smallint)
          ||int8send(o.position)||int2send(o.event_seq::smallint)
     WHERE o.partition_no=$1 AND o.subject=ANY($2::text[]) ORDER BY o.event_seq`,
    [partition, accounts],
  );
  expect(result.rows).toEqual(
    accounts.map((account_id, event_seq) => ({ event_seq, account_id, history_roles: 1, roles: 32 })),
  );
});

test('unknown technical writes and missing inverse roles survive payload loss as distinct gaps', async () => {
  const tx = await f.db.admin.connect();
  try {
    await tx.query('BEGIN');
    const home = (
      await tx.query(`SELECT partition_no FROM core.history_writer_home
      WHERE gap IS NULL ORDER BY partition_no DESC LIMIT 1`)
    ).rows[0]!.partition_no;
    const append = async (name: string, roles: number) => {
      const result = await tx.query(
        `WITH source AS (
        UPDATE core.partition SET position=position+1 WHERE partition_no=$1 RETURNING partition_no,epoch,position
      ) INSERT INTO core.outbox(partition_no,position,event_seq,event_count,epoch,id,type,data,history_roles)
         SELECT partition_no,position,0,1,epoch,gen_random_uuid(),$2,'{}',$3 FROM source RETURNING position`,
        [home, name, roles],
      );
      await tx.query('SET CONSTRAINTS ALL IMMEDIATE');
      await tx.query('DELETE FROM core.outbox WHERE partition_no=$1 AND position=$2', [home, result.rows[0]!.position]);
      await tx.query('SET CONSTRAINTS ALL DEFERRED');
    };
    await append('com.rezics.access.unknown-writer.v1', 0);
    expect(
      (
        await tx.query(`SELECT approved,observed,variant FROM core.history_writer_type
      WHERE producer='com.rezics.access.unknown-writer.v1'`)
      ).rows,
    ).toEqual([{ approved: false, observed: true, variant: 'technical' }]);
    await append('com.rezics.access.account-updated.v1', 1);
    expect(
      (await tx.query('SELECT gap FROM core.history_writer_home WHERE partition_no=$1', [home])).rows[0]!.gap,
    ).toBe('outbox-event/v1:com.rezics.access.account-updated.v1:source-unverified');
  } finally {
    await tx.query('ROLLBACK');
    tx.release();
  }
});
