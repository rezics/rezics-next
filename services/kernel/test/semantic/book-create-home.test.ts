import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createPool } from '../../src/database/pool.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { createRealAccess } from './real-access.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import {
  admitIdentityTerminalCapture,
  runIdentityTerminalCommand,
} from '../../src/semantic/identity-terminal-closure-command.ts';
import { createSemanticDriver } from './outcome-driver.ts';
import { seedLegacyRoot } from './support/identity-epoch.ts';
import { isolatedDeployment } from './support/identity-terminal-closure.ts';

test('capture of a fresh original binds its native home on the first protected read', async () => {
  const db = await isolatedDeployment();
  try {
    await seedLegacyRoot(db, 0x7200);
    await db.install();
    const route = 0x721f;
    const partition = partitionOf(route);
    const original = newId(route);
    const rollback = new Error('Stop after admission');
    await expect(
      runIdentityTerminalCommand(db.pool, { partition }, async (tx) => {
        await admitIdentityTerminalCapture(tx, [newId(0x7220), original, original]);
        const { rows } = await tx.query('SELECT semantic.terminal_test_home() AS home');
        expect(rows).toEqual([{ home: partition }]);
        throw rollback;
      }),
    ).rejects.toThrow(rollback.message);
  } finally {
    await db.close();
  }
});

test('ordinary Book birth waits for its own home and crosses a held historical stripe', async () => {
  const driver = await createSemanticDriver(undefined, { isolatedAuth: true, strictCleanup: true });
  const { fixtures } = driver;
  const lockFamily = 0x525a4160;
  const held = await fixtures.pool.connect();
  const requests: ReturnType<typeof fixtures.send>[] = [];
  try {
    const writer = await fixtures.person('birthhomewriter');
    await fixtures.grantAccount(writer, ['subject:create'], GLOBAL_CONTEXT);
    await fixtures.renewCredential(writer);
    expect((await fixtures.authenticatedAccount(writer)).accountId).toBe(writer.accountId);
    const routeKey = Buffer.from(fixtures.runtime.routeKey, 'base64url');
    const blockedKey = 'birth-home-held';
    const blockedHome = partitionOf(subjectTarget(routeKey, writer.accountId, blockedKey).route);
    let independent: { home: number; key: string } | undefined;
    for (let original = 0; original < 4096; original++) {
      const key = `birth-home-sibling-${original}`;
      const home = partitionOf(subjectTarget(routeKey, writer.accountId, key).route);
      if (home !== blockedHome && home % 64 === blockedHome % 64) {
        independent = { home, key };
        break;
      }
    }
    if (!independent) throw new Error('No independent home shares the historical stripe');

    const before = await fixtures.pool.query(
      'SELECT partition_no, birth_revision::text FROM semantic.identity_home WHERE partition_no=ANY($1) ORDER BY 1',
      [[blockedHome, independent.home]],
    );
    const create = (key: string, label: string) =>
      fixtures.send(
        writer,
        'POST',
        '/v1/subjects',
        { type: 'schema:Book', labels: { en: label } },
        { 'idempotency-key': JSON.stringify(key) },
      );

    await held.query('SELECT pg_advisory_lock($1::integer,$2::integer)', [lockFamily, blockedHome]);
    const pending = create(blockedKey, 'Held Book');
    requests.push(pending);
    const deadline = performance.now() + 5000;
    for (;;) {
      const locks = await held.query(
        `SELECT 1 FROM pg_locks
         WHERE locktype='advisory' AND database=(SELECT oid FROM pg_database WHERE datname=current_database())
           AND classid=$1::oid AND objid=$2::oid AND objsubid=2 AND NOT granted`,
        [lockFamily, blockedHome],
      );
      if (locks.rowCount === 1) break;
      if (performance.now() >= deadline) throw new Error('The held Book did not enter its native home wait');
      await Bun.sleep(10);
    }

    const siblingRequest = create(independent.key, 'Independent Book');
    requests.push(siblingRequest);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sibling = await Promise.race([
      siblingRequest,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('The independent home waited on the historical stripe')), 5000);
      }),
    ]).finally(() => clearTimeout(timer));
    expect(sibling.status, JSON.stringify(sibling.body)).toBe(201);
    const siblingId = (sibling.body.subject as { id: string }).id;
    expect(partitionOf(routeOf(siblingId)!)).toBe(independent.home);
    const whileHeld = await fixtures.pool.query(
      'SELECT partition_no,birth_revision::text FROM semantic.identity_home WHERE partition_no=ANY($1) ORDER BY 1',
      [[blockedHome, independent.home]],
    );
    expect(whileHeld.rows).toEqual(
      before.rows.map(({ partition_no, birth_revision }) => ({
        partition_no,
        birth_revision: (BigInt(birth_revision) + (partition_no === independent.home ? 1n : 0n)).toString(),
      })),
    );

    await held.query('SELECT pg_advisory_unlock($1::integer,$2::integer)', [lockFamily, blockedHome]);
    const original = await pending;
    expect(original.status, JSON.stringify(original.body)).toBe(201);
    const originalId = (original.body.subject as { id: string }).id;
    expect(partitionOf(routeOf(originalId)!)).toBe(blockedHome);
    const replay = await create(blockedKey, 'Held Book');
    expect(replay.status).toBe(201);
    expect(replay.body).toEqual(original.body);
    expect((await create(blockedKey, 'Different Book')).status).toBe(422);

    const durable = await fixtures.pool.query(
      `SELECT s.subject_id::text AS id,h.birth_revision::text,
              count(DISTINCT r.transaction_id)::int AS receipts,count(DISTINCT o.id)::int AS events
       FROM semantic.subject s JOIN semantic.identity_home h ON h.partition_no=s.route/16
       JOIN core.receipt r ON r.partition_no=h.partition_no AND r.transaction_id=s.recorded_transaction_id
         AND r.principal_id=$1::uuid AND r.command_kind='subject.create'
       JOIN core.outbox o ON (o.partition_no,o.epoch,o.position)=(r.partition_no,r.epoch,r.position)
       WHERE s.subject_id=ANY($2::uuid[]) AND o.type='com.rezics.subject.created.v1' AND o.subject=s.subject_id::text
       GROUP BY s.subject_id,h.birth_revision ORDER BY id`,
      [writer.accountId, [originalId, siblingId]],
    );
    expect(durable.rows).toEqual(
      [originalId, siblingId].sort().map((id) => ({
        id,
        birth_revision: (
          BigInt(before.rows.find((row) => row.partition_no === partitionOf(routeOf(id)!))!.birth_revision) + 1n
        ).toString(),
        receipts: 1,
        events: 1,
      })),
    );
  } finally {
    await held.query('SELECT pg_advisory_unlock_all()').catch(() => {});
    held.release();
    await Promise.allSettled(requests);
    await driver.close();
  }
}, 120_000);

test('simultaneous signed Book births settle independent receipts and replay their full responses', async () => {
  const db = await openIsolatedDatabase();
  const pool = createPool(db.url, { pipeline: true });
  let ordered = 0;
  let guarded = 0;
  pool.on('connect', (client) => {
    const native = client.query;
    client.query = ((...args: unknown[]) => {
      const statement = args[0] as { name?: string } | undefined;
      if (statement?.name === 'core_open_subject_v1') guarded++;
      if (statement?.name === 'core_book_fence_v1') ordered++;
      return Reflect.apply(native, client, args);
    }) as typeof native;
  });
  try {
    await bootstrapRelease(pool, bundledRelease);
    const accounts: Record<string, string> = {};
    for (let index = 0; index < 4; index++) accounts[String(index)] = newId(0x5100 + 16 * index);
    const access = await createRealAccess(pool, accounts, ['subject:create'], {
      credentialClock: () => new Date(Date.now() - 1000),
    });
    const routeKey = new Uint8Array(32).fill(82);
    const kernel = createKernel({
      pool,
      access: access.access,
      receiptKeys: testReceiptKeys(),
      routeKey,
      writeRate: access.writeRate,
    });
    for (const writer of Object.keys(accounts))
      await access.grant({ route: 0, id: GLOBAL_CONTEXT }, writer, 'subject:create');
    const post = async (writer: string, key: string, body: unknown) => {
      const response = await kernel.handle(
        new Request('http://kernel.test/v1/subjects', {
          method: 'POST',
          headers: {
            authorization: 'Bearer ' + access.bearer(writer),
            'content-type': 'application/json',
            'idempotency-key': JSON.stringify(key),
          },
          body: JSON.stringify(body),
        }),
      );
      return { status: response.status, bytes: await response.text(), location: response.headers.get('location') };
    };
    const keyword = await post('0', 'keyword', { type: 'skos:Concept', labels: { en: 'New releases' } });
    expect(keyword.status).toBe(201);
    const tag = JSON.parse(keyword.bytes).subject.id;
    const statement = (id: string, content: unknown) => ({ property: { id }, value: { type: 'value', content } });
    const create = (writer: string, key: string) =>
      post(writer, key, {
        type: 'schema:Book',
        labels: writer === '0' ? { en: key, ja: '別の書名' } : { en: key },
        statements: {
          'schema:keywords': [statement('schema:keywords', tag)],
          'schema:wordCount': [statement('schema:wordCount', { amount: '+100002', unit: '1' })],
        },
      });
    // Exercise distinct true homes in the same burst. A lost response must
    // recover the original transaction's own Source set, location and body.
    const homes = new Set<number>();
    const items = Object.keys(accounts).map((writer) => {
      for (let attempt = 0; attempt < 64; attempt++) {
        const key = 'concurrent-' + writer + '-' + attempt;
        const home = partitionOf(subjectTarget(routeKey, accounts[writer]!, key).route);
        if (!homes.has(home)) {
          homes.add(home);
          return { writer, key, home };
        }
      }
      throw new Error('Cannot locate independent homes');
    });
    // One command has a second label and must keep its separate visible increment.
    const counts = await pool.query(
      'SELECT partition_no,visible::text FROM semantic.partition_subjects WHERE partition_no=ANY($1::int[])',
      [[...homes]],
    );
    const first = await Promise.all(items.map(({ writer, key }) => create(writer, key)));
    expect(ordered).toBeGreaterThanOrEqual(items.length);
    expect(guarded).toBeGreaterThanOrEqual(items.length);
    const beforeReplay = ordered;
    for (const [index, { writer, key, home }] of items.entries()) {
      const initial = first[index]!;
      expect(initial.status).toBe(201);
      const probes = guarded;
      const settled = await create(writer, key);
      expect(guarded).toBeGreaterThan(probes);
      expect(settled.status).toBe(201);
      const { subject } = JSON.parse(settled.bytes);
      expect(subject.labels.en).toBe(key);
      expect(subject.revision).toBe(1);
      expect(subject.statements['schema:keywords'][0].value.content).toBe(tag);
      expect(subject.statements['schema:wordCount'][0].value.content).toEqual({ amount: '+100002', unit: '1' });
      expect(settled.location).toBe('/v1/subjects/' + subject.id);
      expect(partitionOf(routeOf(subject.id)!)).toBe(home);
      expect(settled).toEqual(initial);
      expect(ordered).toBe(beforeReplay);
      const { rows } = await pool.query(
        `SELECT s.subject_id::text AS id,r.position=o.position AS same_position,m.sealed,m.members,p.visible::text
           FROM semantic.subject s
           JOIN semantic.partition_subjects p ON p.partition_no=s.route/16
           JOIN core.receipt r ON (r.partition_no,r.transaction_id)=(s.route/16,s.recorded_transaction_id)
           JOIN core.outbox o ON (o.partition_no,o.epoch,o.position)=(r.partition_no,r.epoch,r.position)
           JOIN semantic.record_source_set m ON (m.partition_no,m.transaction_id)=(r.partition_no,r.transaction_id)
           WHERE s.route/16=$1 AND s.canonical_name=$2 AND r.command_kind='subject.create'
             AND r.principal_id=$3 AND o.type='com.rezics.subject.created.v1' AND o.subject=s.subject_id::text`,
        [home, key, accounts[writer]],
      );
      const before = counts.rows.find((row) => row.partition_no === home);
      expect(rows).toEqual([
        {
          id: subject.id,
          same_position: true,
          sealed: true,
          members: writer === '0' ? 4 : 3,
          visible: (BigInt(before.visible) + 1n).toString(),
        },
      ]);
    }
    // Once the current parent grant is gone the completed original gives
    // no authority to run a receipt probe, let alone another installation.
    const published = items[0]!;
    const beforeRevocation = guarded;
    await access.revoke({ route: 0, id: GLOBAL_CONTEXT }, published.writer, 'subject:create');
    expect((await create(published.writer, published.key)).status).toBe(403);
    expect(guarded).toBe(beforeRevocation);
    expect(ordered).toBe(beforeReplay);
  } finally {
    await pool.end();
    await db.close();
  }
}, 120_000);
