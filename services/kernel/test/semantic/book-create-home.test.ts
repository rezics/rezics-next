import { expect, test } from 'bun:test';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import { createSemanticDriver } from './outcome-driver.ts';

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
