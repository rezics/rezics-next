import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { withQueryAccounting, withoutQueryAccounting } from '../../src/database/pool.ts';
import { readBatch, type CloudEvent } from '../../src/events/log.ts';
import { configureTestReceiptKeys } from '../support/receipt-keys.ts';
import { readContextRoleProvenance, type ContextRoleProvenance } from '../../src/access/shared-history-context.ts';
import { runCommand, type CommandTransaction } from '../../src/command/command.ts';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import {
  CONTEXT_DIRECTORY_CHANGED,
  populateContextDirectory,
  stepContextDirectory,
} from '../../src/semantic/context-directory.ts';
import { enrollContextRoleProvenance } from '../../src/semantic/context-role-provenance.ts';
import {
  beginSemanticErasure,
  createSemanticLocatorEffect,
  SEMANTIC_LOCATOR_SCHEDULED,
  SEMANTIC_LOCATOR_ADVANCED,
} from '../../src/semantic/account-erasure.ts';
import { SEMANTIC_LOCATOR_ADMITTED } from '../../src/semantic/erasure-locator-receipt.ts';
import { accountErasureFixture, type AccountErasureFixture } from './support/account-erasure-fixture.ts';

let f: AccountErasureFixture;
let single: Pool;
beforeAll(async () => {
  f = await accountErasureFixture();
  single = new Pool({ connectionString: f.db.url, max: 1 });
  configureTestReceiptKeys(single);
  configureTestReceiptKeys(f.db.pool);
});
afterAll(async () => {
  await single?.end();
  await f?.close();
});
const platform = {
  actorAccountId: '00000000-0000-8000-8000-000000000001',
  clientId: 'internal-semantic-erasure',
  requestedBy: null,
};

async function context(creator: Awaited<ReturnType<AccountErasureFixture['author']>>) {
  const result = await f.call(creator, 'POST', '/v1/contexts', { labels: { en: 'Historical owners' } });
  expect(result.status, JSON.stringify(result.body)).toBe(201);
  const id = result.body.context.id as string;
  return { id, route: routeOf(id)! };
}
async function occurrences(tx: CommandTransaction, resource: { id: string; route: number }, accountId: string) {
  const page = await readContextRoleProvenance(tx, { resource, accountId });
  for (const row of page)
    await tx.query('SELECT 1 FROM access.resource_role_provenance WHERE route=$1 AND occurrence=$2 FOR UPDATE', [
      resource.route,
      row.occurrence,
    ]);
  return page;
}
async function enroll(resource: { id: string; route: number }, accountId: string) {
  return runCommand(
    single,
    {
      partition: partitionOf(resource.route),
      principal: { kind: 'account', id: platform.actorAccountId },
      basis: { clientId: platform.clientId, requestedBy: platform.requestedBy },
    },
    async (tx) => {
      const rows = await occurrences(tx, resource, accountId);
      const results = [];
      for (const row of rows)
        results.push(await enrollContextRoleProvenance(tx, { route: resource.route, occurrence: row }));
      const position = (
        await tx.query<{ position: string }>(
          'SELECT (position+1)::text AS position FROM core.partition WHERE partition_no=$1',
          [partitionOf(resource.route)],
        )
      ).rows[0]!.position;
      return { value: { rows, results }, events: [{ type: SEMANTIC_LOCATOR_SCHEDULED, data: { position } }] };
    },
  );
}
async function relay(result: Awaited<ReturnType<typeof enroll>>) {
  const effect = createSemanticLocatorEffect(single);
  // A late receipt can require several bounded child minimization turns.
  for (let step = 0; step < 12; step++) {
    await effect.run({
      specversion: '1.0',
      id: randomUUID(),
      source: `urn:rezics:log:${result.partition}.${result.epoch}`,
      type: SEMANTIC_LOCATOR_SCHEDULED,
      time: new Date().toISOString(),
      datacontenttype: 'application/json',
      sequence: String(result.position),
      data: { position: String(result.position) },
    });
    const cursor = await f.db.admin.query(
      'SELECT complete FROM semantic.erasure_delivery WHERE partition_no=$1 AND source_position=$2',
      [result.partition, String(result.position)],
    );
    if (cursor.rows[0]?.complete) return;
  }
  throw new Error('Context locator page did not finish');
}

test('a Book missing local enrollment delivers all its open-fence roles once across a lost source checkpoint', async () => {
  const author = await f.author();
  // Losing just the direct proof must leave the full receiving protocol live.
  await single.query(`CREATE FUNCTION public.withhold_original() RETURNS trigger LANGUAGE plpgsql AS
    $$BEGIN RETURN NULL; END$$`);
  await single.query(`CREATE TRIGGER withhold_original BEFORE INSERT ON semantic.erasure_delivery
    FOR EACH ROW WHEN (NEW.original_transaction_id IS NOT NULL) EXECUTE FUNCTION public.withhold_original()`);
  const created = await f
    .call(author, 'POST', '/v1/subjects', { type: 'schema:Book', labels: { en: 'Held Book' } })
    .finally(async () => {
      await single.query('DROP TRIGGER withhold_original ON semantic.erasure_delivery');
      await single.query('DROP FUNCTION public.withhold_original()');
    });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const subject = created.body.subject.id as string;
  const partition = partitionOf(routeOf(subject)!);
  const events: CloudEvent[] = [];
  await readBatch(single, {
    partition,
    consumer: 'test_semantic_book_locators',
    async apply(envelopes) {
      events.push(...envelopes.flatMap((envelope) => envelope.events));
    },
  });
  const original = events.find((e) => e.type === 'com.rezics.subject.created.v1' && e.subject === subject)!;
  expect(original.sequence).toMatch(/^\d{19}$/);
  const position = BigInt(original.sequence).toString();
  const projection = 'store,record_key::text,role,account_id::text,delivery_position::text';
  const source = await single.query(
    `SELECT ${projection} FROM semantic.erasure_locator WHERE partition_no=$1 AND delivery_position=$2 ORDER BY 1,2,3,4`,
    [partition, position],
  );
  expect(source.rows.length).toBeGreaterThan(1);
  expect(source.rows.length).toBeLessThanOrEqual(16);
  expect(source.rows.every((row) => row.account_id === author.accountId)).toBe(true);
  const counts = async () =>
    (
      await single.query<{ enrolled: number; next: number; done: number }>(
        `SELECT count(*) FILTER (WHERE type=$1 AND subject IS NULL AND data='{}'::jsonb
         AND EXISTS (SELECT FROM semantic.erasure_inbox i WHERE i.account_id=$4
           AND i.source_partition=$5 AND i.delivery_position=$6::text::bigint AND i.xmin=o.xmin))::int AS enrolled,
       count(*) FILTER (WHERE type=$2 AND partition_no=$5 AND data->>'position'=$6)::int AS next,
       count(*) FILTER (WHERE type=$3 AND partition_no=$5 AND data->>'position'=$6)::int AS done
     FROM core.outbox o WHERE partition_no=ANY($7::int[])`,
        [
          SEMANTIC_LOCATOR_ADMITTED,
          SEMANTIC_LOCATOR_SCHEDULED,
          SEMANTIC_LOCATOR_ADVANCED,
          author.accountId,
          partition,
          original.sequence,
          [partition, partitionOf(routeOf(author.accountId)!)],
        ],
      )
    ).rows[0]!;
  const before = await counts();
  const effect = createSemanticLocatorEffect(single);
  const withheld = BigInt(source.rows[0]!.record_key);
  await single.query(`CREATE FUNCTION public.withhold_locator() RETURNS trigger LANGUAGE plpgsql AS
    $$BEGIN RETURN NULL; END$$`);
  await single.query(`CREATE TRIGGER withhold_locator BEFORE INSERT ON semantic.erasure_inbox
    FOR EACH ROW WHEN (NEW.source_partition=${partition} AND NEW.delivery_position=${position}
      AND NEW.record_key=${withheld}) EXECUTE FUNCTION public.withhold_locator()`);
  try {
    await expect(effect.run(original)).rejects.toThrow('Missing native Semantic locator admission');
    expect(
      (
        await single.query('SELECT 1 FROM semantic.erasure_inbox WHERE source_partition=$1 AND delivery_position=$2', [
          partition,
          position,
        ])
      ).rowCount,
    ).toBe(0);
    expect(await counts()).toEqual(before);
  } finally {
    await single.query('DROP TRIGGER withhold_locator ON semantic.erasure_inbox');
    await single.query('DROP FUNCTION public.withhold_locator()');
  }
  await single.query(`CREATE FUNCTION public.reject_locator_checkpoint() RETURNS trigger LANGUAGE plpgsql AS
    $$BEGIN RAISE EXCEPTION 'Source checkpoint unavailable'; END$$`);
  await single.query(`CREATE TRIGGER reject_locator_checkpoint BEFORE INSERT OR UPDATE ON semantic.erasure_delivery
    FOR EACH ROW WHEN (NEW.partition_no=${partition} AND NEW.source_position=${position}) EXECUTE FUNCTION public.reject_locator_checkpoint()`);
  try {
    await expect(effect.run(original)).rejects.toThrow('Source checkpoint unavailable');
    const accepted = await single.query(
      `SELECT ${projection} FROM semantic.erasure_inbox WHERE source_partition=$1 AND delivery_position=$2
       AND NOT late ORDER BY 1,2,3,4`,
      [partition, position],
    );
    expect(accepted.rows).toEqual(source.rows);
    expect(await counts()).toEqual({ enrolled: before.enrolled + 1, next: before.next, done: before.done });
  } finally {
    await single.query('DROP TRIGGER reject_locator_checkpoint ON semantic.erasure_delivery');
    await single.query('DROP FUNCTION public.reject_locator_checkpoint()');
  }
  await Promise.all([effect.run(original), createSemanticLocatorEffect(f.db.pool).run(original)]);
  await effect.run(original);
  expect(await counts()).toEqual({ enrolled: before.enrolled + 1, next: before.next, done: before.done + 1 });
  expect(
    (
      await single.query(
        'SELECT complete FROM semantic.erasure_delivery WHERE partition_no=$1 AND source_position=$2',
        [partition, position],
      )
    ).rows,
  ).toEqual([{ complete: true }]);
}, 120_000);

const nativeSourceLabels = { en: 'Native source', fr: 'Source native', de: 'Quelle' };
test.each([
  { outcome: 'fits the initial Subject page', labels: nativeSourceLabels, overflow: false },
  {
    outcome: 'retains all six native members on the original',
    labels: { ...nativeSourceLabels, ja: '原本', es: 'Fuente', it: 'Fonte' },
    overflow: false,
  },
  {
    outcome: 'fully expands both parts of a refused maximum original before commit',
    labels: { ...nativeSourceLabels, ja: '原本', es: 'Fuente', it: 'Fonte', pl: 'Źródło', nl: 'Bron', sv: 'Källa' },
    overflow: true,
    refuse: true,
  },
  {
    outcome: 'retains its next source cursor',
    labels: {
      ...nativeSourceLabels,
      ja: '原本',
      es: 'Fuente',
      it: 'Fonte',
      pl: 'Źródło',
      nl: 'Bron',
      sv: 'Källa',
      pt: 'Fonte original',
    },
    overflow: true,
  },
])(
  'an original with open-fence roles $outcome',
  async (scenario) => {
    const { labels, overflow } = scenario;
    const refuse = 'refuse' in scenario;
    const who = await f.author();
    if (refuse) {
      await single.query(`CREATE FUNCTION public.refuse_original_delivery() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NOT EXISTS (SELECT FROM semantic.erasure_original o
            WHERE (o.partition_no,o.transaction_id)=(NEW.partition_no,NEW.original_transaction_id)
              AND cardinality(o.continuation)=12) THEN RAISE EXCEPTION 'Expected full continuation'; END IF;
          RETURN NULL;
        END $$;
        CREATE TRIGGER decline_original BEFORE INSERT ON semantic.erasure_delivery
          FOR EACH ROW WHEN (NEW.original_transaction_id IS NOT NULL) EXECUTE FUNCTION public.refuse_original_delivery()`);
    }
    const result = await f
      .call(who, 'POST', '/v1/subjects', {
        type: 'schema:Book',
        labels,
      })
      .finally(async () => {
        if (refuse)
          await single.query(`DROP TRIGGER decline_original ON semantic.erasure_delivery;
        DROP FUNCTION public.refuse_original_delivery()`);
      });
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    const id = result.body.subject.id as string,
      partition = partitionOf(routeOf(id)!);
    const pending = async () => {
      const events: CloudEvent[] = [];
      await readBatch(single, {
        consumer: 'test_locator_pages',
        partition,
        async apply(rows) {
          events.push(...rows.flatMap((row) => row.events));
        },
      });
      return events;
    };
    const original = (await pending()).find((e) => e.type === 'com.rezics.subject.created.v1' && e.subject === id)!;
    const position = BigInt(original.sequence).toString();
    const total = (
      await single.query(
        `SELECT count(*)::int n FROM (
           SELECT FROM semantic.erasure_locator WHERE partition_no=$1 AND delivery_position=$2
           UNION ALL SELECT FROM semantic.erasure_original p CROSS JOIN LATERAL semantic.original_role_records(p) r
             WHERE p.partition_no=$1 AND p.position=$2
         ) roles`,
        [partition, position],
      )
    ).rows[0]!.n;
    expect(total).toBe(11 + 4 * Object.keys(labels).length);
    if (overflow) {
      expect(
        (
          await single.query(
            `SELECT
        (SELECT count(*)::int FROM semantic.erasure_original WHERE partition_no=$1 AND position=$2) AS pending,
        (SELECT count(*)::int FROM semantic.erasure_source_record WHERE partition_no=$1 AND delivery_position=$2) AS frozen,
        (SELECT count(*)::int FROM semantic.erasure_locator WHERE partition_no=$1 AND delivery_position=$2) AS live`,
            [partition, position],
          )
        ).rows,
      ).toEqual([{ pending: 0, frozen: total, live: total }]);
    }
    const effect = createSemanticLocatorEffect(single);
    if (!overflow) {
      const state = await single.query(
        `SELECT d.complete,d.after_account=$3 AS author,d.xmin=c.xmin AS same_command,
                (SELECT count(*)::int FROM semantic.erasure_original p CROSS JOIN LATERAL semantic.original_role_records(p) r
                  WHERE p.partition_no=$1 AND p.position=$2 AND p.transaction_id=c.transaction_id
                    AND p.account_id=$3 AND p.xmin=c.xmin AND r.native_present) AS enrolled
         FROM semantic.erasure_delivery d JOIN semantic.erasure_source_commit c
           ON (d.partition_no,d.source_position,d.original_epoch,d.original_transaction_id)=
              (c.partition_no,c.position,c.epoch,c.transaction_id)
         WHERE d.partition_no=$1 AND d.source_position=$2`,
        [partition, position, who.accountId],
      );
      expect(state.rows).toEqual([{ complete: true, author: true, same_command: true, enrolled: total }]);
      await Promise.all([effect.run(original), createSemanticLocatorEffect(f.db.pool).run(original)]);
      expect(
        (
          await single.query('SELECT FROM semantic.erasure_inbox WHERE source_partition=$1 AND delivery_position=$2', [
            partition,
            position,
          ])
        ).rowCount,
      ).toBe(0);
      await expect(
        single.query(
          `INSERT INTO semantic.erasure_locator(partition_no,account_id,role,store,record_key,source_transaction_id,source_position,delivery_position)
         SELECT r.partition_no,r.account_id,'owner',r.store,r.record_key,r.source_transaction_id,r.source_position,r.delivery_position
           FROM semantic.erasure_original p CROSS JOIN LATERAL semantic.original_role_records(p) r
           WHERE p.partition_no=$1 AND p.position=$2 AND r.store='subject' LIMIT 1`,
          [partition, position],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        single.query(
          `INSERT INTO semantic.erasure_source_seal(partition_no,account_id,version,at)
         VALUES($1,$2,1,statement_timestamp())`,
          [partition, who.accountId],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        single.query('DELETE FROM semantic.erasure_original WHERE partition_no=$1 AND position=$2', [
          partition,
          position,
        ]),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        single.query(
          'UPDATE semantic.erasure_delivery SET complete=false WHERE partition_no=$1 AND source_position=$2',
          [partition, position],
        ),
      ).rejects.toMatchObject({ code: '23514' });
      await expect(
        single.query('DELETE FROM semantic.erasure_delivery WHERE partition_no=$1 AND source_position=$2', [
          partition,
          position,
        ]),
      ).rejects.toMatchObject({ code: '23514' });
      return;
    }
    let input = original;
    let received = 0;
    while (received < total) {
      await effect.run(input);
      received = Math.min(received + (input === original ? 24 : 16), total);
      const state = await single.query(
        'SELECT complete FROM semantic.erasure_delivery WHERE partition_no=$1 AND source_position=$2',
        [partition, position],
      );
      expect(state.rows).toEqual([{ complete: received === total }]);
      const receipts = await single.query(
        'SELECT 1 FROM semantic.erasure_inbox WHERE source_partition=$1 AND delivery_position=$2 AND account_id=$3 AND NOT late',
        [partition, position, who.accountId],
      );
      expect(receipts.rowCount).toBe(received);
      if (received < total) {
        // A previous continuation could also advance the live cursor. Require
        // each page to publish the next durable wake before running it.
        const previous = BigInt(input.sequence);
        input = (await pending()).find(
          (e) =>
            e.type === SEMANTIC_LOCATOR_SCHEDULED &&
            (e.data as { position: string }).position === original.sequence &&
            BigInt(e.sequence) > previous,
        )!;
        expect(input).toBeDefined();
      }
    }
  },
  120_000,
);

test('Native Access Context creator new and former owner occurrences enroll exact actual Context erasure locators in the same source transaction and dirty late generations without claiming final history closure', async () => {
  const creator = await f.author();
  const owner = await f.person();
  await f.db.admin.query(
    "SELECT setval('semantic.erasure_record_key',9007199254740993,false),setval(pg_get_serial_sequence('access.resource_role_provenance','occurrence'),9007199254740993,false)",
  );
  const resource = await context(creator);
  const original = await enroll(resource, creator.accountId);
  expect(original.value.rows.some((row) => row.side === 'creator')).toBe(true);
  expect(original.value.rows.every((row) => BigInt(row.occurrence) > 9007199254740991n)).toBe(true);
  const key = (
    await f.db.admin.query<{ key: string }>(
      'SELECT erasure_key::text AS key FROM semantic.context WHERE route=$1 AND context_id=$2',
      [resource.route, resource.id],
    )
  ).rows[0]!.key;
  expect(BigInt(key)).toBeGreaterThan(9007199254740991n);
  expect(original.value.results.every((result) => result.state === 'enrolled' && result.contextKey === key)).toBe(true);

  const grant = {
    resource,
    subject: { kind: 'account', id: owner.accountId },
    role: 'semantic.context.owner',
    valid: '(,)',
  };
  expect((await f.call(creator, 'POST', '/v1/roleGrants', grant)).status).toBe(201);
  expect((await f.call(creator, 'POST', '/v1/roleGrants:revoke', grant)).status).toBe(200);
  const delivered = await enroll(resource, owner.accountId);
  expect(delivered.value.rows.map((row) => row.side)).toEqual(['new', 'former']);
  const former = delivered.value.rows.find((row) => row.side === 'former')!;
  expect(former.sourceTransaction).not.toBe(former.grantTransaction);
  expect(delivered.value.results).toEqual([
    { state: 'enrolled', contextKey: key },
    { state: 'enrolled', contextKey: key },
  ]);
  expect(
    (
      await f.db.admin.query(
        'SELECT 1 FROM access.resource_role_grant WHERE route=$1 AND resource_id=$2 AND subject_id=$3',
        [resource.route, resource.id, owner.accountId],
      )
    ).rowCount,
  ).toBe(0);
  const locators = await f.db.admin.query(
    "SELECT account_id::text,role,record_key::text FROM semantic.erasure_locator WHERE partition_no=$1 AND store='context' AND record_key=$2",
    [delivered.partition, key],
  );
  expect(locators.rows).toEqual(
    expect.arrayContaining([
      { account_id: creator.accountId, role: 'author', record_key: key },
      { account_id: owner.accountId, role: 'owner', record_key: key },
    ]),
  );
  const before = (
    await f.db.admin.query(
      "SELECT * FROM semantic.erasure_locator WHERE partition_no=$1 AND store='context' AND record_key=$2 ORDER BY account_id,role",
      [delivered.partition, key],
    )
  ).rows;
  await enroll(resource, owner.accountId);
  expect(
    (
      await f.db.admin.query(
        "SELECT * FROM semantic.erasure_locator WHERE partition_no=$1 AND store='context' AND record_key=$2 ORDER BY account_id,role",
        [delivered.partition, key],
      )
    ).rows,
  ).toEqual(before);
  expect((await f.call(creator, 'GET', `/v1/contexts/${resource.id}`)).status).toBe(200);

  // Before the executor writes its basis a just-staged grant is pending.
  // The real deferred receiver must bind it in that same commit.
  const another = await f.person();
  const produced = await runCommand(
    single,
    {
      partition: delivered.partition,
      principal: { kind: 'account', id: platform.actorAccountId },
      basis: { clientId: platform.clientId, requestedBy: platform.requestedBy },
    },
    async (tx, { transactionId }) => {
      await tx.query(
        `INSERT INTO access.resource_role_grant(route,resource_id,subject_kind,subject_id,subject_role,grant_role,valid,transaction_id)
      VALUES($1,$2,'identity',$3,'','semantic.context.owner','(,)',$4)`,
        [resource.route, resource.id, another.accountId, transactionId],
      );
      const row = (await occurrences(tx, resource, another.accountId))[0]!;
      expect(row.sourceTransaction).toBe(transactionId);
      expect(await enrollContextRoleProvenance(tx, { route: resource.route, occurrence: row })).toEqual({
        state: 'pending',
      });
      const position = (
        await tx.query('SELECT (position+1)::text AS position FROM core.partition WHERE partition_no=$1', [
          delivered.partition,
        ])
      ).rows[0]!.position;
      return {
        value: row.occurrence,
        events: [{ type: SEMANTIC_LOCATOR_SCHEDULED, data: { position } }],
      };
    },
  );
  const native = await single.query(
    `SELECT e.xmin=l.xmin AND e.xmin=p.xmin AND e.xmin=b.xmin AS same_transaction,
       e.enrollment_transaction::text,l.delivery_position::text,p.delivery,e.context_key::text
     FROM semantic.context_role_enrollment e
     JOIN access.resource_role_provenance p USING(route,occurrence)
     JOIN editorial.write_basis b ON (b.partition_no,b.transaction_id)=(e.route/16,e.enrollment_transaction)
     JOIN semantic.erasure_locator l ON l.partition_no=e.route/16 AND l.record_key=e.context_key
     WHERE e.route=$1 AND e.occurrence=$2 AND l.store='context' AND l.account_id=$3 AND l.role='owner'`,
    [resource.route, produced.value, another.accountId],
  );
  expect(native.rows).toEqual([
    {
      same_transaction: true,
      enrollment_transaction: produced.transactionId,
      delivery_position: produced.position.toString(),
      delivery: 'delivered',
      context_key: key,
    },
  ]);
});

test('late native Context generations reopen local obligations and the existing account-home receiver without a final ACK', async () => {
  const creator = await f.author();
  const owner = await f.person();
  const resource = await context(creator);
  const grant = {
    resource,
    subject: { kind: 'account', id: owner.accountId },
    role: 'semantic.context.owner',
    valid: '(,)',
  };
  expect((await f.call(creator, 'POST', '/v1/roleGrants', grant)).status).toBe(201);
  await enroll(resource, owner.accountId);
  const home = partitionOf(resource.route);
  for (let step = 0; step < 3; step++) {
    if (await stepContextDirectory(single, home)) break;
  }
  const copy = await f.db.admin.query<{ epoch: number; position: string }>(
    `SELECT DISTINCT b.epoch,b.position::text
     FROM semantic.context_directory_entry e
     JOIN semantic.erasure_copy_role r ON r.partition_no=0 AND r.store='context_directory_entry'
       AND r.record_key=e.erasure_key AND r.account_id=$2
     JOIN editorial.write_basis b ON b.partition_no=0 AND b.transaction_id=e.recorded_transaction_id
     WHERE e.route=0 AND e.context_id=$1`,
    [resource.id, owner.accountId],
  );
  expect(copy.rows).toHaveLength(1);
  await f.tombstone(owner);
  await beginSemanticErasure(single, owner.accountId);
  const initial = await enroll(resource, owner.accountId);
  const initialPosition = (
    await f.db.admin.query(
      `SELECT delivery_position::text FROM semantic.erasure_locator
    WHERE partition_no=$1 AND account_id=$2 AND role='owner' AND store='context'`,
      [initial.partition, owner.accountId],
    )
  ).rows[0]!.delivery_position;
  await relay({ ...initial, position: BigInt(initialPosition) });
  expect(
    (
      await f.db.admin.query(
        `SELECT state FROM semantic.erasure_locator WHERE partition_no=$1 AND account_id=$2
    AND role='owner' AND store='context'`,
        [initial.partition, owner.accountId],
      )
    ).rows[0]!.state,
  ).toBe('minimized');
  const receiving = copy.rows[0]!;
  await relay({ ...initial, partition: 0, epoch: receiving.epoch, position: BigInt(receiving.position) });
  const pendingCopies = () =>
    f.db.admin.query(
      `SELECT 1 FROM semantic.context_directory_entry
       WHERE route=0 AND context_id=$1 AND refresh_pending`,
      [resource.id],
    );
  expect((await pendingCopies()).rowCount).toBeGreaterThan(0);
  await populateContextDirectory(single, undefined, 1);
  expect((await pendingCopies()).rowCount).toBe(0);
  const rebuilt = await f.db.admin.query(
    `SELECT DISTINCT e.search_key,r.account_id::text
     FROM semantic.context_directory_entry e
     JOIN semantic.erasure_copy_role r ON r.partition_no=0 AND r.store='context_directory_entry'
       AND r.record_key=e.erasure_key
     WHERE e.route=0 AND e.context_id=$1 AND e.language='en'`,
    [resource.id],
  );
  expect(rebuilt.rows).toEqual([{ search_key: 'historical owners', account_id: creator.accountId }]);
  const custody = await f.db.admin.query(
    `SELECT c.directory_pending,d.disposition,b.client_id
     FROM semantic.context c
     JOIN semantic.erasure_source_disposition d ON d.partition_no=$3 AND d.store='context'
       AND d.record_key=c.erasure_key AND d.native_xmin=c.xmin::text
     JOIN semantic.erasure_source_commit s USING(partition_no,transaction_id)
     JOIN editorial.write_basis b USING(partition_no,transaction_id,epoch,position)
     JOIN core.outbox o USING(partition_no,epoch,position)
     WHERE c.route=$1 AND c.context_id=$2 AND o.type=$4 AND d.xmin=s.xmin AND d.xmin=b.xmin AND d.xmin=o.xmin`,
    [resource.route, resource.id, home, CONTEXT_DIRECTORY_CHANGED],
  );
  expect(custody.rows).toEqual([
    { directory_pending: false, disposition: 'retained-nonpersonal', client_id: 'internal-semantic-context-directory' },
  ]);
  expect((await f.call(creator, 'POST', '/v1/roleGrants:revoke', grant)).status).toBe(200);
  const late = await enroll(resource, owner.accountId);
  const next = (
    await f.db.admin.query(
      `SELECT state,delivery_position::text FROM semantic.erasure_locator
    WHERE partition_no=$1 AND account_id=$2 AND role='owner' AND store='context'`,
      [late.partition, owner.accountId],
    )
  ).rows[0]!;
  expect(next.state).toBe('pending');
  expect(BigInt(next.delivery_position)).toBeGreaterThan(BigInt(initialPosition));
  const delivery = { ...late, position: BigInt(next.delivery_position) };
  let inspected = false;
  let settledHome: string | undefined;
  // Complete the competing delivery after the first receiver releases its
  // inspection checkout, before it rechecks the now-empty pending page.
  await withQueryAccounting(
    {
      query(sql, values, run) {
        if (sql.includes('AS home_applied') && values[0] === late.partition && values[1] === owner.accountId)
          inspected = true;
        return run();
      },
      async connection(run) {
        const result = await run();
        if (inspected && !settledHome) {
          settledHome = await withoutQueryAccounting(async () => {
            await relay(delivery);
            const home = await f.db.admin.query<{ revision: string }>(
              `SELECT xmin::text AS revision FROM semantic.erasure_home WHERE partition_no=$1 AND account_id=$2
               AND NOT EXISTS (SELECT FROM semantic.erasure_locator WHERE partition_no=$1 AND account_id=$2
                 AND delivery_position=$3 AND state='pending')`,
              [late.partition, owner.accountId, next.delivery_position],
            );
            expect(home.rowCount).toBe(1);
            return home.rows[0]!.revision;
          });
        }
        return result;
      },
    },
    () => relay(delivery),
  );
  expect(settledHome).toBeDefined();
  const former = late.value.rows.find((row) => row.side === 'former')!;
  const locator = (
    await f.db.admin.query(
      `SELECT l.state,l.delivery_position::text,l.source_transaction_id::text,h.xmin::text AS home_revision
    FROM semantic.erasure_locator l JOIN semantic.context c ON c.erasure_key=l.record_key AND c.route=$1
    JOIN semantic.erasure_home h ON (h.partition_no,h.account_id)=(l.partition_no,l.account_id)
    WHERE l.partition_no=$2 AND c.context_id=$3 AND l.account_id=$4 AND l.role='owner' AND l.store='context'`,
      [resource.route, late.partition, resource.id, owner.accountId],
    )
  ).rows[0]!;
  expect(locator.home_revision).toBe(settledHome);
  expect(locator.source_transaction_id).toBe(former.sourceTransaction);
  expect(locator.state).toBe('minimized');
  const nativeLate = await f.db.admin.query(
    "SELECT locator,resolved_at FROM access.erasure_late_item WHERE route=$1 AND account_id=$2 AND participant='semantic' AND locator=$3",
    [
      routeOf(owner.accountId),
      owner.accountId,
      `semantic:${late.partition}:context:${late.value.results[0]!.state === 'enrolled' ? late.value.results[0]!.contextKey : ''}:owner:${locator.delivery_position}`,
    ],
  );
  expect(nativeLate.rows).toHaveLength(1);
  expect(nativeLate.rows[0]!.resolved_at).not.toBeNull();
  const status = await f.status(owner.accountId);
  expect(status?.participants.semantic?.outcome).toBe('pending');
  expect(status?.completedAt).toBeNull();
  expect((await f.call(creator, 'GET', `/v1/contexts/${resource.id}`)).status).toBe(200);
  const duplicate = await enroll(resource, owner.accountId);
  expect(duplicate.value.results.every((result) => result.state === 'enrolled')).toBe(true);
  expect(
    (
      await f.db.admin.query(
        "SELECT state FROM semantic.erasure_locator WHERE partition_no=$1 AND account_id=$2 AND role='owner' AND store='context'",
        [late.partition, owner.accountId],
      )
    ).rows[0]!.state,
  ).toBe('minimized');
});

test('unresolved native Context keys stay pending and caller rollback removes both native occurrence and enrollment', async () => {
  const creator = await f.author();
  const holder = await f.person();
  const resource = await context(creator);
  let rolledBack: ContextRoleProvenance | undefined;
  // Abort from the real deferred enrollment, after the executor's basis
  // exists. A throw in the earlier grant body cannot test this rollback.
  await single.query(`CREATE FUNCTION public.interrupt_context_enrollment() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF EXISTS (SELECT FROM access.resource_role_provenance p JOIN editorial.write_basis b
                   ON (b.partition_no,b.transaction_id)=(p.route/16,p.source_transaction)
                 WHERE p.route=NEW.route AND p.occurrence=NEW.occurrence AND p.xmin=b.xmin
                   AND p.source_transaction=NEW.enrollment_transaction AND b.xmin::text=pg_current_xact_id()::text)
        THEN RAISE EXCEPTION 'caller rollback'; END IF;
      RETURN NEW;
    END; $$`);
  await single.query(`CREATE TRIGGER interrupt_context_enrollment AFTER INSERT ON semantic.context_role_enrollment
    FOR EACH ROW WHEN (NEW.route=${resource.route} AND NEW.side='new') EXECUTE FUNCTION public.interrupt_context_enrollment()`);
  try {
    await expect(
      runCommand(
        single,
        {
          partition: partitionOf(resource.route),
          principal: { kind: 'account', id: platform.actorAccountId },
          basis: { clientId: platform.clientId, requestedBy: platform.requestedBy },
        },
        async (tx, { transactionId }) => {
          await tx.query(
            `INSERT INTO access.resource_role_grant(route,resource_id,subject_kind,subject_id,subject_role,grant_role,valid,transaction_id)
          VALUES($1,$2,'identity',$3,'','semantic.context.owner','(,)',$4)`,
            [resource.route, resource.id, holder.accountId, transactionId],
          );
          rolledBack = (await occurrences(tx, resource, holder.accountId))[0]!;
          expect((await enrollContextRoleProvenance(tx, { route: resource.route, occurrence: rolledBack })).state).toBe(
            'pending',
          );
          const position = (
            await tx.query('SELECT (position+1)::text AS position FROM core.partition WHERE partition_no=$1', [
              partitionOf(resource.route),
            ])
          ).rows[0]!.position;
          return { value: null, events: [{ type: SEMANTIC_LOCATOR_SCHEDULED, data: { position } }] };
        },
      ),
    ).rejects.toMatchObject({
      name: 'CommandCommitUncertainError',
      partition: partitionOf(resource.route),
      cause: { message: 'caller rollback', code: 'P0001' },
    });
  } finally {
    await single.query('DROP TRIGGER interrupt_context_enrollment ON semantic.context_role_enrollment');
    await single.query('DROP FUNCTION public.interrupt_context_enrollment()');
  }
  expect(
    (
      await f.db.admin.query('SELECT 1 FROM semantic.context_role_enrollment WHERE route=$1 AND occurrence=$2', [
        resource.route,
        rolledBack!.occurrence,
      ])
    ).rowCount,
  ).toBe(0);
  expect(
    (
      await f.db.admin.query('SELECT 1 FROM access.resource_role_provenance WHERE route=$1 AND occurrence=$2', [
        resource.route,
        rolledBack!.occurrence,
      ])
    ).rowCount,
  ).toBe(0);
  // A genuine row can still be pending when invoked in a different physical home.
  const source = (await enroll(resource, creator.accountId)).value.rows[0]!;
  const otherRoute = (resource.route + 16) % 65536;
  await runCommand(
    single,
    {
      partition: partitionOf(otherRoute),
      principal: { kind: 'account', id: platform.actorAccountId },
      basis: { clientId: platform.clientId, requestedBy: platform.requestedBy },
    },
    async (tx) => {
      expect(await enrollContextRoleProvenance(tx, { route: resource.route, occurrence: source })).toEqual({
        state: 'pending',
      });
      return { value: null, events: [{ type: SEMANTIC_LOCATOR_SCHEDULED, data: { position: '0' } }] };
    },
  );
  await runCommand(
    single,
    {
      partition: partitionOf(resource.route),
      principal: { kind: 'account', id: platform.actorAccountId },
      basis: { clientId: platform.clientId, requestedBy: platform.requestedBy },
    },
    async (tx) => {
      // Missing key is a Source lookup case; this altered input is deliberately not an Access receipt.
      expect(
        await enrollContextRoleProvenance(tx, {
          route: resource.route,
          occurrence: { ...source, resourceId: newId(resource.route) },
        }),
      ).toEqual({ state: 'pending' });
      return { value: null, events: [{ type: SEMANTIC_LOCATOR_SCHEDULED, data: { position: '0' } }] };
    },
  );
});
