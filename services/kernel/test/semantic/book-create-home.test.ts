import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createPool } from '../../src/database/pool.ts';
import { readCommittedProjectionEnvelope } from '../../src/events/log.ts';
import { settleChangePage } from '../../src/events/change-page.ts';
import { linkProjection, LINKS_CONSUMER } from '../../src/semantic/links.ts';
import { labelOrderKey } from '../../src/semantic/link-keys.ts';
import { subjectBirthOriginal } from '../../src/semantic/subject-birth-original.ts';
import { initialLink, initialLinkDependency } from '../../src/semantic/initial-link-page.ts';
import { createKernel } from '../../src/http/kernel.ts';
import { composeBirthCanonicalCoverage } from '../../src/composition/rating.ts';
import { openIsolatedDatabase } from '../support/isolated-database.ts';
import { testReceiptKeys } from '../support/receipt-keys.ts';
import { createRealAccess } from './real-access.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { publicBookInputs } from '../../src/semantic/search-public-book-inputs.ts';
import { subjectTarget } from '../../src/semantic/subject.ts';
import {
  admitIdentityTerminalCapture,
  runIdentityTerminalCommand,
} from '../../src/semantic/identity-terminal-closure-command.ts';
import { createSemanticDriver } from './outcome-driver.ts';
import { seedLegacyRoot } from './support/identity-epoch.ts';
import { isolatedDeployment } from './support/identity-terminal-closure.ts';
import { checkInitialPageCut } from './support/subject-page-initial-cut.ts';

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
      runIdentityTerminalCommand(db.pool, { maintenance: true, partition }, async (tx) => {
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
  composeBirthCanonicalCoverage(pool);
  const observer = createPool(db.url, { max: 2 });
  let ordered = 0;
  let guarded = 0;
  let forgetReceipt = false;
  let checkPopulation = false;
  const announcementReads: number[] = [];
  pool.on('connect', (client) => {
    const native = client.query;
    client.query = ((...args: unknown[]) => {
      const statement = args[0] as { name?: string } | undefined;
      if (statement?.name === 'core_open_subject_v1') guarded++;
      if (statement?.name === 'core_book_fence_v1') ordered++;
      if (checkPopulation && statement?.name?.startsWith('semantic_book_birth_canonical_')) {
        return Promise.resolve(Reflect.apply(native, client, args)).then(async (result) => {
          // A shared queue leaf lets a distant writer invalidate an unrelated
          // predicate even when the two receipts both eventually succeed.
          // Observe independently. A later pipelined operation may have
          // failed already. Sending a query to the aborted transaction
          // would obscure its original error. Count only live predicates.
          const locks = await observer.query<{ queue: boolean }>(
            `SELECT relation='semantic.partition_subjects_canonical_unannounced'::regclass AS queue
              FROM pg_locks WHERE pid=$1 AND mode='SIReadLock'`,
            [(client as unknown as { processID: number }).processID],
          );
          if (locks.rows.length) announcementReads.push(locks.rows.filter((r) => r.queue).length);
          return result;
        });
      }
      if (forgetReceipt && statement?.name === 'semantic_prepare_birth_holder_v1') {
        return Promise.resolve(Reflect.apply(native, client, args)).then(async (result) => {
          // Lose only the transaction-local address, leaving the actual new
          // row intact. Falling back to an inherited erasure role is unsafe.
          await client.query("SELECT set_config('semantic.birth_receipt_row','',true)");
          forgetReceipt = false;
          return result;
        });
      }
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
    // Seven members need indexed Source rows but still fit the signed
    // original. Ten exceed both role arrays and require ordinary delivery.
    const labels = (writer: string, key: string) => {
      if (writer === '2' || writer === '3') {
        const indexed = { en: key, ja: '別の書名', fr: 'Titre', it: 'Titolo', es: 'Título' };
        return writer === '2' ? indexed : { ...indexed, de: 'Buch', pt: 'Livro', nl: 'Boek' };
      }
      return writer === '0' ? { en: key, ja: '別の書名' } : { en: key };
    };
    const create = (writer: string, key: string, additionalLabels: Record<string, string> = {}) =>
      post(writer, key, {
        type: 'schema:Book',
        labels: { ...labels(writer, key), ...additionalLabels },
        statements: {
          'schema:keywords': [statement('schema:keywords', tag)],
          'schema:wordCount': [statement('schema:wordCount', { amount: '+100002', unit: '1' })],
        },
      });
    // Exercise distinct true homes in the same burst. A lost response must
    // recover the original transaction's own Source set, location and body.
    const occupied = await pool.query(
      'SELECT partition_no FROM semantic.partition_subjects WHERE canonical_generation<>1',
    );
    const unavailable = new Set(occupied.rows.map((row) => row.partition_no));
    const homes = new Set<number>();
    const items = Object.keys(accounts).map((writer) => {
      const seen = new Map<number, string>();
      for (let attempt = 0; attempt < 1024; attempt++) {
        const key = 'concurrent-' + writer + '-' + attempt;
        const home = partitionOf(subjectTarget(routeKey, accounts[writer]!, key).route);
        if (unavailable.has(home) || homes.has(home)) continue;
        const first = seen.get(home);
        if (first) {
          homes.add(home);
          return { writer, key: first, next: key, home };
        }
        seen.set(home, key);
      }
      throw new Error('Cannot locate independent homes');
    });
    // Extra labels keep their canonical increments but add no visible Subjects.
    const counts = await pool.query(
      'SELECT partition_no,visible::text FROM semantic.partition_subjects WHERE partition_no=ANY($1::int[])',
      [[...homes]],
    );
    checkPopulation = true;
    const first = await Promise.all(items.map(({ writer, key }) => create(writer, key)));
    checkPopulation = false;
    expect(announcementReads.length).toBeGreaterThan(0);
    expect(announcementReads.every((n) => n === 0)).toBe(true);
    expect(ordered).toBeGreaterThanOrEqual(items.length);
    expect(guarded).toBeGreaterThanOrEqual(items.length);
    const beforeReplay = ordered;
    const holders = new Map<number, string>();
    for (const [index, { writer, key, home }] of items.entries()) {
      const initial = first[index]!;
      expect(initial.status).toBe(201);
      const probes = guarded;
      const settled = await create(writer, key);
      expect(guarded).toBeGreaterThan(probes);
      expect(settled.status).toBe(201);
      const { subject } = JSON.parse(settled.bytes);
      const expectedLabels = labels(writer, key);
      expect(subject.labels).toEqual(expectedLabels);
      expect(subject.revision).toBe(1);
      expect(subject.statements['schema:keywords'][0].value.content).toBe(tag);
      expect(subject.statements['schema:wordCount'][0].value.content).toEqual({ amount: '+100002', unit: '1' });
      expect(settled.location).toBe('/v1/subjects/' + subject.id);
      expect(partitionOf(routeOf(subject.id)!)).toBe(home);
      expect(settled).toEqual(initial);
      expect(ordered).toBe(beforeReplay);
      const { rows } = await pool.query(
        `SELECT s.subject_id::text AS id,s.canonical_name AS name,r.position=o.position AS same_position,m.sealed,m.members,p.visible::text,
                p.canonical_generation::int AS generation, c.revision::int AS coverage,
                p.canonical_generation=p.canonical_announced_generation
                  AND p.canonical_generation=p.canonical_delivered_generation
                  AND p.canonical_generation=c.canonical_generation
                  AND p.xmin=c.xmin AND r.xmin=c.xmin AND c.building_generation IS NULL AS exact
           FROM semantic.subject s
           JOIN semantic.partition_subjects p ON p.partition_no=s.route/16
           JOIN rating.realm_rank_canonical_state c ON c.partition_no=p.partition_no
           JOIN core.receipt r ON (r.partition_no,r.transaction_id)=(s.route/16,s.recorded_transaction_id)
           JOIN core.outbox o ON (o.partition_no,o.epoch,o.position)=(r.partition_no,r.epoch,r.position)
           JOIN semantic.record_source_set m ON (m.partition_no,m.transaction_id)=(r.partition_no,r.transaction_id)
           WHERE s.route/16=$1 AND s.subject_id=$2 AND r.command_kind='subject.create'
             AND r.principal_id=$3 AND o.type='com.rezics.subject.created.v1' AND o.subject=s.subject_id::text`,
        [home, subject.id, accounts[writer]],
      );
      const before = counts.rows.find((row) => row.partition_no === home);
      expect(rows).toEqual([
        {
          id: subject.id,
          // The canonical key is the first language in C order. Only the
          // ten-member original has a German label before English.
          name: 'de' in expectedLabels ? expectedLabels.de : expectedLabels.en,
          same_position: true,
          sealed: true,
          members: 2 + Object.keys(expectedLabels).length,
          visible: (BigInt(before.visible) + 1n).toString(),
          generation: 3 + 2 * Object.keys(expectedLabels).length,
          coverage: 3,
          exact: true,
        },
      ]);

      // Reopen the original after replay. Neither the response nor a
      // Subject id proves the complete ordered set owed to the receivers.
      const original = await pool.query<{
        epoch: number;
        position: string;
        transaction_id: string;
        ids: string[];
        statement_id: string;
        slot_id: string;
      }>(
        `SELECT r.epoch,r.position::text,r.transaction_id,f.statement_id,f.slot_id,
                ARRAY(SELECT o.id FROM core.outbox o
                  WHERE (o.partition_no,o.epoch,o.position)=(r.partition_no,r.epoch,r.position)
                  ORDER BY o.event_seq) AS ids
           FROM semantic.fact f
           JOIN core.receipt r ON (r.partition_no,r.transaction_id)=(f.route/16,f.recorded_transaction_id)
          WHERE f.route=$1 AND f.subject_id=$2 AND f.property='schema:keywords'
            AND f.relation AND f.operation='assert' AND r.command_kind='subject.create'`,
        [routeOf(subject.id), subject.id],
      );
      expect(original.rows).toHaveLength(1);
      const row = original.rows[0]!;
      if (writer === '2' || writer === '3') {
        const indexed = await pool.query(
          `SELECT count(*)::int AS members,
                  (SELECT coalesce(cardinality(o.continuation),0) FROM semantic.erasure_original o
                   WHERE (o.partition_no,o.transaction_id)=($1,$2)) AS continuation
           FROM semantic.record_source_set_member m WHERE (m.partition_no,m.transaction_id)=($1,$2)`,
          [home, row.transaction_id],
        );
        expect(indexed.rows).toEqual([
          writer === '2' ? { members: 7, continuation: 8 } : { members: 10, continuation: null },
        ]);
      }
      if (writer === '1') await checkInitialPageCut(pool, subject.id, row, tag);
      const cut = { partition: home, epoch: row.epoch, position: BigInt(row.position) };
      const envelope = await readCommittedProjectionEnvelope(pool, cut, 3, 'projector');
      if (!envelope) throw new Error('Incomplete original after signed replay');
      const link = initialLink([envelope]);
      if (!link) throw new Error('Missing initial link');
      expect(link.ids).toEqual(row.ids);
      expect(link.edge).toMatchObject({ statement: row.statement_id, slot_id: row.slot_id, target: tag });
      const holder = await pool.query(
        `SELECT l.recorded_transaction_id AS attempt,l.order_key,n.value::int AS members,
           l.xmin=d.xmin AND d.xmin=o.xmin AND d.holder_through=o.position AS same_commit,
           d.receiver_position IS NULL AND l.recorded_transaction_id<>o.transaction_id AS private,
           EXISTS (SELECT FROM semantic.erasure_source_role r
                   WHERE (r.partition_no,r.transaction_id,r.account_id,r.role)=($1,$2,$4,'operator')) AS operator,
           EXISTS (SELECT FROM semantic.erasure_locator a
                   WHERE (a.partition_no,a.store,a.record_key)=($1,'outbound_link',l.erasure_key)) AS located
         FROM semantic.outbound_link l
         JOIN semantic.outbound_link_count n USING(route,subject_id,property,filter_value)
         JOIN semantic.ordinary_link_delivery d ON (d.partition_no,d.holder_key,d.receiver_transaction_id)=
           ($1,l.erasure_key,l.recorded_transaction_id)
         JOIN semantic.erasure_original o ON (o.partition_no,o.transaction_id)=(d.partition_no,d.holder_original_v1)
         WHERE d.holder_original_v1=$2 AND l.subject_id=$3 AND l.present`,
        [home, row.transaction_id, subject.id, accounts[writer]],
      );
      if (writer === '3') expect(holder.rows).toEqual([]);
      else {
        expect(holder.rows).toEqual([
          {
            attempt: expect.any(String),
            order_key: labelOrderKey({ en: 'New releases' }),
            members: 1,
            same_commit: true,
            private: true,
            operator: true,
            located: false,
          },
        ]);
        holders.set(home, holder.rows[0].attempt);
      }
      expect(initialLinkDependency(link)).toMatchObject({
        changeId: row.transaction_id,
        eventId: row.ids[2],
        owner: { kind: 'subject', key: tag },
        component: { kind: 'relation', key: row.statement_id },
      });
      if (index === 0) {
        // A valid whole payload at another cut cannot nominate this original.
        expect(initialLink([{ ...envelope, position: envelope.position + 1n }])).toBeUndefined();
        expect(subjectBirthOriginal({ ...envelope, epoch: envelope.epoch + 1 })).toBeUndefined();
        for (const suffix of [
          { subject: tag },
          { type: 'com.rezics.history.minimized.v1', data: {} },
          { id: row.ids[0]! },
        ]) {
          const events = envelope.events.slice();
          events[2] = { ...events[2]!, ...suffix };
          if ('type' in suffix) delete events[2].subject;
          expect(subjectBirthOriginal({ ...envelope, events })).toBeUndefined();
        }
      }
    }
    // The first two eligible origins share only their target. Restart the
    // remaining one as an ordinary isolated grant. No holder is rewritten.
    const offered = [...holders.keys()];
    const paired = offered.slice(0, 2);
    const solo = offered[2]!;
    await pool.query(
      'INSERT INTO core.consumer_checkpoint(partition_no,consumer) SELECT unnest($1::int[]),$2 ON CONFLICT DO NOTHING',
      [offered, LINKS_CONSUMER],
    );
    const relay = () => linkProjection(pool, undefined, { receivePageDependencies: true });
    const accepted = await settleChangePage(pool, [
      {
        consumer: LINKS_CONSUMER,
        homes: paired.map((partition_no) => ({ partition_no, position: '1' })),
        projection: relay().projectionPage!,
      },
    ]);
    expect(accepted.get(LINKS_CONSUMER)).toEqual(new Set(paired));
    expect((await relay().run(solo)).status).toBe('read');
    const copies = await pool.query(
      `SELECT l.route/16 AS home, l.recorded_transaction_id AS attempt, h.position::int AS head,
          c.position::int AS through, i.recorded_transaction_id AS inverse
       FROM semantic.outbound_link l JOIN core.partition h ON h.partition_no=l.route/16
       JOIN core.consumer_checkpoint c ON c.partition_no=h.partition_no AND c.consumer=$1
       JOIN semantic.inbound_link i ON (i.subject_id,i.source_subject_id,i.statement_id)=
          (l.target_subject_id,l.subject_id,l.statement_id)
       WHERE l.route/16=ANY($2) AND l.target_subject_id=$3 AND i.present AND l.present`,
      [LINKS_CONSUMER, offered, tag],
    );
    expect(copies.rows).toHaveLength(3);
    for (const copy of copies.rows)
      expect(copy).toMatchObject({ head: 1, through: 1, attempt: holders.get(copy.home) });
    expect(new Set(copies.rows.map((row) => row.inverse)).size).toBe(2);
    // A lost watermark must roll back the attempted Book, receipt and
    // certificate. The same key can then advance the previous complete state.
    const empty = items[0]!;
    const state = async (home: number) =>
      (
        await pool.query(
          `SELECT p.canonical_generation::int AS generation,p.canonical_announced_generation::int AS announced,
              p.canonical_delivered_generation::int AS delivered,c.canonical_generation::int AS covered,
              c.building_generation::int AS building,c.revision::int AS revision,
              (SELECT count(*)::int FROM core.receipt WHERE partition_no=$1 AND command_kind='subject.create') AS receipts
         FROM semantic.partition_subjects p JOIN rating.realm_rank_canonical_state c USING (partition_no)
        WHERE p.partition_no=$1`,
          [home],
        )
      ).rows[0];
    // Changing the authenticated original or attaching a late actor to
    // the receiving identity must roll back even the signed birth.
    const rejected = items[1]!;
    const unchanged = await state(rejected.home);
    forgetReceipt = true;
    expect((await create(rejected.writer, rejected.next)).status).toBe(500);
    expect(forgetReceipt).toBe(false);
    expect(await state(rejected.home)).toEqual(unchanged);
    for (const proof of ['original', 'role']) {
      await pool.query(`CREATE OR REPLACE FUNCTION public.tamper_birth_holder() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          ${
            proof === 'original'
              ? 'NEW.holder_original_v1:=gen_random_uuid();'
              : `INSERT INTO semantic.erasure_source_role(partition_no,transaction_id,account_id,role)
             VALUES (NEW.partition_no,NEW.receiver_transaction_id,'${accounts[rejected.writer]!}','operator');`
          }
          RETURN NEW;
        END $$;
        CREATE TRIGGER tamper_birth_holder BEFORE INSERT ON semantic.ordinary_link_delivery
        FOR EACH ROW WHEN (NEW.receiver_position IS NULL) EXECUTE FUNCTION public.tamper_birth_holder()`);
      try {
        expect((await create(rejected.writer, rejected.next)).status).toBe(500);
        expect(await state(rejected.home)).toEqual(unchanged);
      } finally {
        await pool.query('DROP TRIGGER tamper_birth_holder ON semantic.ordinary_link_delivery');
      }
    }
    // Hold two exact public inputs after both Links checkpoints. A failed
    // birth, and then a different successful one in the first Book's home,
    // must preserve the signed rank inputs. Full title observers still move.
    const ids = first.slice(0, 2).map(({ bytes }) => JSON.parse(bytes).subject.id as string);
    const inputs = publicBookInputs(ids, ['1', '1'], tag)!;
    const stamp = async () => {
      const { rows } = await pool.query<{ digest: string }>(inputs);
      expect(rows).toHaveLength(1);
      return rows[0]!.digest;
    };
    const full = async () =>
      (await pool.query('SELECT revision FROM semantic.title_input_home_revision WHERE partition_no=$1', [empty.home]))
        .rows[0]!.revision;
    const beforeStamp = await stamp();
    const beforeRevision = await full();
    const prior = await state(empty.home);
    await pool.query(`CREATE FUNCTION public.refuse_birth_ack() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RETURN NULL; END $$;
      CREATE TRIGGER refuse_birth_ack BEFORE UPDATE OF canonical_delivered_generation ON semantic.partition_subjects
        FOR EACH ROW EXECUTE FUNCTION public.refuse_birth_ack()`);
    expect((await create(empty.writer, empty.next)).status).toBe(500);
    expect(await state(empty.home)).toEqual(prior);
    expect(await full()).toBe(beforeRevision);
    expect(await stamp()).toBe(beforeStamp);
    await pool.query('DROP TRIGGER refuse_birth_ack ON semantic.partition_subjects');
    expect((await create(empty.writer, empty.next)).status).toBe(201);
    expect(await state(empty.home)).toEqual({
      generation: 13,
      announced: 13,
      delivered: 13,
      covered: 13,
      building: null,
      revision: 5,
      receipts: 2,
    });

    expect(await full()).not.toBe(beforeRevision);
    expect(await stamp()).toBe(beforeStamp);
    // Rewriting an existing input in this home must still retire the stamp.
    const existing = await pool.query(
      'UPDATE semantic.identity_epoch_dirty SET captured_revision=captured_revision WHERE route=$1 AND original=$2',
      [routeOf(ids[0]!), ids[0]],
    );
    expect(existing.rowCount).toBe(1);
    expect(await stamp()).not.toBe(beforeStamp);

    // One real scored row, one unfinished rebuild and one unannounced change.
    // None may be acknowledged by the next independent original in that home.
    await pool.query(
      `INSERT INTO rating.realm_rank(partition_no,question_id,population_id,subject_id,count,mean,score,
        prior_epoch,prior_generation,revision,as_of)
       VALUES ($1,gen_random_uuid(),gen_random_uuid(),$2,5,1,1,1,1,1,now())`,
      [items[1]!.home, JSON.parse(first[1]!.bytes).subject.id],
    );
    await pool.query(
      `UPDATE rating.realm_rank_canonical_state
       SET building_generation=canonical_generation,canonical_generation=NULL,revision=revision+1
       WHERE partition_no=$1`,
      [items[2]!.home],
    );
    await pool.query(
      `UPDATE semantic.partition_subjects SET canonical_generation=canonical_generation+1
       WHERE partition_no=$1`,
      [items[3]!.home],
    );
    // A second input in the same transaction must invalidate an older
    // member even though it was the new Subject that first advanced the home.
    const priorMember = await stamp();
    await pool.query(`CREATE FUNCTION public.modify_existing_input() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        UPDATE semantic.identity_epoch_dirty SET captured_revision=captured_revision
          WHERE route=${routeOf(ids[1]!)} AND original='${ids[1]!}'::uuid;
        IF NOT FOUND THEN RAISE EXCEPTION 'Missing first identity input'; END IF;
        RETURN NEW;
      END $$;
      CREATE TRIGGER modify_existing_input AFTER INSERT ON semantic.subject
      FOR EACH ROW WHEN (NEW.route/16=${items[1]!.home}) EXECUTE FUNCTION public.modify_existing_input()`);
    for (const { home, writer, next } of items.slice(1)) {
      const before = await state(home);
      expect((await create(writer, next)).status).toBe(201);
      expect(await state(home)).toEqual({
        ...before,
        generation: before.generation + 2 + 2 * Object.keys(labels(writer, next)).length,
        receipts: 2,
      });
    }
    await pool.query('DROP TRIGGER modify_existing_input ON semantic.subject');
    expect(await stamp()).not.toBe(priorMember);
    // Seven labels and two statements must keep the entire opening scalar.
    const wide = await create('2', 'full-page-overflow', { de: 'Buch', pt: 'Livro' });
    expect(wide.status).toBe(201);
    const id = JSON.parse(wide.bytes).subject.id;
    const scalar = await pool.query(
      `SELECT initial_changes IS NULL AS scalar, completed_position::int AS tail,
          (SELECT count(*)::int FROM semantic.subject_page_component WHERE (route,subject_id)=($1,$2)) AS components,
          (SELECT count(*)::int FROM semantic.subject_page_change WHERE (route,subject_id)=($1,$2)) AS changes
       FROM semantic.subject_page_publication WHERE (route,subject_id)=($1,$2)`,
      [routeOf(id), id],
    );
    expect(scalar.rows).toEqual([{ scalar: true, tail: 9, components: 9, changes: 9 }]);
    // Once the current parent grant is gone the completed original gives
    // no authority to run a receipt probe, let alone another installation.
    const published = items[0]!;
    const beforeRevocation = guarded;
    const installed = ordered;
    await access.revoke({ route: 0, id: GLOBAL_CONTEXT }, published.writer, 'subject:create');
    expect((await create(published.writer, published.key)).status).toBe(403);
    expect(guarded).toBe(beforeRevocation);
    expect(ordered).toBe(installed);
  } finally {
    await observer.end();
    await pool.end();
    await db.close();
  }
}, 120_000);
