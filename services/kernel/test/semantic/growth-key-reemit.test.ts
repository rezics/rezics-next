import { createRealAccess, subjectIdentityEditor, type RealAccessFixture } from './real-access.ts';
import { seedReceivingCommands } from './support/receiving-commands.ts';
import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { createSubject, updateSubjectIdentity } from '../../src/semantic/subject.ts';
import { linkProjection } from '../../src/semantic/links.ts';
import { LINK_KEYS_CHANGED, SUBJECT_REVISED } from '../../src/semantic/events.ts';
import { BATCH_ENVELOPES } from '../../src/events/log.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import {
  capture,
  catalogStatementBound,
  checkGrowthPair,
  costOf,
  openGrowthDatabase,
  seed,
  type Capture,
  type GrowthCheck,
  type GrowthDatabase,
  type Population,
  type SeedRange,
} from '../support/growth.ts';
import {
  assertUnforcedIndexes,
  logGrowthSeeding,
  seedSemanticPopulation,
  unrelatedSemanticPopulation,
} from './planner-fixtures.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name the migrated test database');
const NIL = '00000000-0000-0000-0000-000000000000';
const FILTERS = [NIL, '00000000-0000-0000-0000-000000000001'];
const route = 18000;
const mirrorRoute = route + 16;
let editor: RealAccessFixture<'editor'>;
let db: GrowthDatabase;

function relations(holder: string, target: string, holderRoute: number, targetRoute: number, original: string) {
  const statement = randomUUID();
  const slot = randomUUID();
  const transaction = randomUUID();
  return {
    'semantic.outbound_link': FILTERS.map((filter) => ({
      route: holderRoute,
      subject_id: holder,
      property: 'schema:author',
      filter_value: filter,
      order_key: '0initial',
      target_subject_id: target,
      statement_id: statement,
      slot_id: slot,
      relation: true,
      source_type: 'schema:Book',
      source_order_key: '0initial',
      outbound_order: 'name',
      source_revision: 1,
      source_security_revision: 0,
      target_revision: 1,
      target_type: 'schema:Book',
      external: null,
      value: 'value',
      present: true,
      recorded_transaction_id: transaction,
    })),
    'semantic.inbound_link': FILTERS.map((filter) => ({
      route: targetRoute,
      subject_id: target,
      property: 'schema:author',
      source_subject_id: holder,
      outbound_order: 'name',
      statement_id: statement,
      source_revision: 1,
      source_security_revision: 0,
      present: true,
      recorded_transaction_id: transaction,
      source_type: 'schema:Book',
      order_key: '0initial',
      filter_value: filter,
    })),
    // Relation slots are uncapped. Identity reads must not walk them to find a label/date key.
    'semantic.fact': [
      {
        route: holderRoute,
        subject_id: holder,
        slot_id: slot,
        log_seq: 1,
        operation: 'assert',
        kind: 'statement',
        language: null,
        property: 'schema:author',
        statement_id: statement,
        body: { rank: 'normal', value: { type: 'value', content: target }, qualifiers: [], references: [] },
        relation: true,
        release: bundledDigest,
        recorded_transaction_id: original,
      },
    ],
  };
}

// The general seeder can keep a transaction open when an ordinal spans two
// batches. Give it complete ordinals here, retaining its byte and value guards.
async function seedWholeOrdinals(population: Population, range: SeedRange, perCommit: number) {
  const { finish, ...data } = population;
  const started = performance.now();
  let reported = range.from;
  for (let from = range.from; from < range.to; from += perCommit) {
    const to = Math.min(range.to, from + perCommit);
    const last = to === range.to;
    await seed(
      db,
      last && finish ? { ...data, finish: (admin) => finish(admin, range) } : data,
      { from, to },
      last ? {} : { maintenance: false },
    );
    if (last || to - reported >= 256_000) {
      console.info(
        `Semantic population seed ${JSON.stringify({
          name: population.name,
          hotPartition: population.hotPartition,
          from: range.from,
          to,
          ordinals: to - range.from,
          elapsedMs: performance.now() - started,
        })}`,
      );
      reported = to;
    }
  }
}

beforeAll(async () => {
  db = await openGrowthDatabase(url);
  await bootstrapRelease(db.pool, bundledRelease);
  editor = await createRealAccess(db.admin, { editor: newId(route) }, ['subject:create']);
  await editor.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', 'subject:create');
  await seedWholeOrdinals(
    {
      name: 'key-reemit-history',
      hotPartition: partitionOf(route),
      hotShare: 1,
      rows: ({ ordinal }) => {
        const holder = newId(route);
        const target = newId(mirrorRoute);
        const transaction = randomUUID();
        return {
          'semantic.subject': [holder, target].map((id, index) => ({
            route: index ? mirrorRoute : route,
            subject_id: id,
            type: 'schema:Book',
            recorded_transaction_id: transaction,
            current_release: bundledDigest,
          })),
          'semantic.revision': [
            {
              route,
              subject_id: holder,
              revision: 1,
              kind: 'create',
              release: bundledDigest,
              recorded_transaction_id: transaction,
            },
          ],
          ...relations(holder, target, route, mirrorRoute, transaction),
          'semantic.outbound_link_count': [
            { route, subject_id: holder, property: 'schema:author', filter_value: NIL, value: 1 },
          ],
          'semantic.inbound_link_count': [
            { route: mirrorRoute, subject_id: target, property: 'schema:author', filter_value: NIL, value: 1 },
          ],
          'core.outbox': [
            {
              partition_no: 4095,
              position: ordinal + 1,
              event_seq: 0,
              event_count: 1,
              epoch: 1,
              id: randomUUID(),
              type: 'fixture.history',
              data: {},
            },
          ],
          'core.consumer_checkpoint': [{ partition_no: ordinal, consumer: 'fixture_history' }],
        };
      },
    },
    { from: 0, to: 4096 },
    41, // 12 direct rows per ordinal
  );
}, 60_000);
afterAll(async () => {
  if (db) await db.close();
});

// costOf counts filtered rows and repeated index probes, not just returned rows. Inspect each SQL independently
// so a scan cannot hide behind aggregate growth tolerances or a LIMIT above a sort. Catalog classification is shared.
function pageViolations(raw: Capture, scale: number): string[] {
  const failures: string[] = [];
  const catalog = catalogStatementBound(raw);
  if (catalog.catalogStatements > catalog.allowedStatements)
    failures.push(`catalog probes ${catalog.catalogStatements} > ${catalog.allowedStatements}`);
  for (const document of raw.plans) {
    const entries = (Array.isArray(document) ? document : [document]) as { 'Query Text': string }[];
    for (const entry of entries) {
      const sql = entry['Query Text'];
      const cost = costOf({ statements: [sql], plans: [entry] });
      for (const [relation, work] of Object.entries(cost.relations)) {
        // One source page plus lookahead; mirror upserts may read old, retire old, write new and probe counters.
        const source = sql.includes('LIMIT 101');
        const limit = source ? 101 : 4 * 100 + 1;
        if (work.rows > limit)
          failures.push(`scale ${scale}: ${relation} examined ${work.rows} rows > ${limit}; SQL:\n${sql}`);
      }
    }
  }
  return failures;
}

async function prepareDirection(direction: 'holder' | 'target', route: number, mirrorRoute: number) {
  const subject = newId(route);
  const mirror = newId(mirrorRoute);
  const holder = direction === 'holder' ? subject : mirror;
  const target = direction === 'holder' ? mirror : subject;
  const holderRoute = direction === 'holder' ? route : mirrorRoute;
  const targetRoute = direction === 'holder' ? mirrorRoute : route;
  const relay = linkProjection(db.pool);
  const partitions = [partitionOf(route), partitionOf(mirrorRoute)];
  const failures: string[] = [];
  await editor.renew('editor');
  for (const [id, at] of [
    [subject, route],
    [mirror, mirrorRoute],
  ] as const)
    await createSubject(db.pool, {
      ...(await subjectIdentityEditor(db.pool, editor, 'editor')),
      target: { route: at, id },
      digest: new Uint8Array(32),
      item: { type: 'schema:Book', labels: { en: 'Initial' } },
      release: { digest: bundledDigest, release: bundledRelease },
    });

  // Every seeded edge models a revision-one statement. Its Search source
  // belongs to that immutable revision, independently of the two projections.
  const { rows: originals } = await db.admin.query<{ transaction_id: string }>(
    `SELECT recorded_transaction_id::text AS transaction_id FROM semantic.revision
     WHERE (route, subject_id, revision, kind)=($1, $2, 1, 'create')`,
    [holderRoute, holder],
  );
  expect(originals).toHaveLength(1);
  const original = originals[0]!.transaction_id;

  async function drain() {
    for (let step = 0; step < 100; step++) {
      let count = 0;
      for (const partition of partitions) {
        const result = await relay.run(partition);
        expect(result.status).toBe('read');
        if (result.status === 'read') count += result.envelopes;
      }
      if (count === 0) return;
    }
    throw new Error('Key continuation did not catch up within 100 batches');
  }
  let revision = 1;
  let key = '0initial';
  let degree = 0;
  let stagedIdentityPosition: bigint | undefined;
  let identityChange = 0;
  async function verify(expected: number) {
    const result =
      direction === 'holder'
        ? await db.admin.query(
            `SELECT count(*)::int AS n FROM (
            SELECT * FROM semantic.inbound_link
            WHERE route=$1 AND subject_id=$2 AND source_subject_id=$3 AND present
            ORDER BY statement_id, filter_value LIMIT $6
          ) page WHERE source_revision=1 AND source_key_revision=$4 AND order_key=$5 AND source_type='schema:Book'`,
            [targetRoute, target, holder, revision, key, expected],
          )
        : await db.admin.query(
            `SELECT count(*)::int AS n FROM (
            SELECT * FROM semantic.outbound_link
            WHERE route=$1 AND subject_id=$2 AND target_subject_id=$3 AND present
            ORDER BY statement_id, filter_value LIMIT $6
          ) page WHERE target_revision=$4 AND order_key=$5 AND target_type='schema:Book'`,
            [holderRoute, holder, target, revision, key, expected],
          );
    expect(result.rows[0].n).toBe(expected);
  }
  async function nativeSnapshot() {
    const bounds = await db.admin.query<{ checkpoint: string; head: string }>(
      `SELECT c.position::text AS checkpoint, p.position::text AS head
       FROM core.consumer_checkpoint c JOIN core.partition p USING (partition_no)
       WHERE c.partition_no=$1 AND c.consumer=$2`,
      [partitionOf(route), relay.consumer],
    );
    expect(bounds.rows).toHaveLength(1);
    const checkpoint = BigInt(bounds.rows[0]!.checkpoint);
    const head = BigInt(bounds.rows[0]!.head);
    const last = head < checkpoint + BigInt(BATCH_ENVELOPES) ? head : checkpoint + BigInt(BATCH_ENVELOPES);
    const snapshot = await db.admin.query<{
      position: string;
      event_seq: number | null;
      event_count: number | null;
      type: string | null;
      subject: string | null;
      data: Record<string, unknown> | null;
    }>(
      `WITH positions AS (
         SELECT generated.position
         FROM generate_series($2::bigint + 1, $3::bigint) AS generated(position)
       )
       SELECT positions.position::text AS position, o.event_seq, o.event_count, o.type, o.subject, o.data
       FROM positions LEFT JOIN core.outbox o
         ON o.partition_no=$1 AND o.position=positions.position
       ORDER BY positions.position, o.event_seq`,
      [partitionOf(route), checkpoint.toString(), last.toString()],
    );
    const groups: { position: bigint; rows: typeof snapshot.rows }[] = [];
    for (const row of snapshot.rows) {
      const position = BigInt(row.position);
      let group = groups.at(-1);
      if (!group || group.position !== position) {
        group = { position, rows: [] };
        groups.push(group);
      }
      group.rows.push(row);
    }
    for (const group of groups) {
      const count = group.rows[0]?.event_count;
      expect(typeof count, `native event_count at ${group.position}`).toBe('number');
      expect(group.rows).toHaveLength(count!);
      expect(group.rows.map((row) => row.event_seq)).toEqual(Array.from({ length: count! }, (_, index) => index));
    }
    expect(groups.length).toBeGreaterThan(0);
    expect(groups.at(-1)?.position).toBe(last);
    return {
      checkpoint,
      head,
      envelopes: groups.length,
      position: last,
      positions: groups.map((group) => group.position),
    };
  }
  async function catchUp() {
    try {
      await drain();
      await verify(degree * FILTERS.length);
      stagedIdentityPosition = undefined;
    } catch (error) {
      failures.push(`scale ${degree}: eventual ${direction} catch-up failed: ${String(error)}`);
      // A poisoned continuation must fail this acceptance, but must not prevent diagnostics at later scales.
      // Discard it only AFTER recording the failure. This is fixture recovery outside every measured step;
      // it can never make this test pass or stand in for successful eventual catch-up.
      for (const partition of partitions)
        await db.admin.query(
          `UPDATE core.consumer_checkpoint c SET position=p.position, epoch=p.epoch
          FROM core.partition p WHERE c.partition_no=p.partition_no AND c.partition_no=$1 AND c.consumer=$2`,
          [partition, relay.consumer],
        );
    }
  }
  async function prepare(repetition: number) {
    // Large population loads and the previous direction can outlive a bearer.
    await editor.renew('editor');
    const label = `Changed ${direction} ${repetition} ${++identityChange}`;
    const result = await updateSubjectIdentity(db.pool, {
      subject,
      labels: { en: label },
      release: { digest: bundledDigest, release: bundledRelease },
      ...(await subjectIdentityEditor(db.pool, editor, 'editor')),
    });
    revision = result.value.revision;
    key = `0${label.toLowerCase()}`;

    // The writer appends the identity event and both key directions at one native position.
    const identityGroup = await db.admin.query<{
      event_seq: number;
      event_count: number;
      type: string;
      subject: string | null;
      data: Record<string, unknown>;
    }>(
      `SELECT event_seq, event_count, type, subject, data FROM core.outbox
       WHERE partition_no=$1 AND position=$2 ORDER BY event_seq`,
      [partitionOf(route), result.position.toString()],
    );
    expect(identityGroup.rows).toHaveLength(3);
    expect(identityGroup.rows.map((row) => row.event_seq)).toEqual([0, 1, 2]);
    expect(identityGroup.rows.map((row) => row.event_count)).toEqual([3, 3, 3]);
    expect(identityGroup.rows.map((row) => row.type)).toEqual([SUBJECT_REVISED, LINK_KEYS_CHANGED, LINK_KEYS_CHANGED]);
    expect(identityGroup.rows.map((row) => row.subject)).toEqual([subject, subject, subject]);
    expect(identityGroup.rows[0]?.data).toMatchObject({ id: subject, revision, kind: 'identity' });
    expect(identityGroup.rows.slice(1).map((row) => row.data.direction)).toEqual(['holder', 'target']);
    expect(identityGroup.rows.slice(1).map((row) => row.data.cursor)).toEqual([[], []]);
    stagedIdentityPosition = result.position;
    console.info(
      `Native ${direction} identity event group ${JSON.stringify({
        identityPosition: result.position.toString(),
        eventGroup: identityGroup.rows.map(({ event_seq, event_count, type, subject: eventSubject, data }) => ({
          event_seq,
          event_count,
          type,
          subject: eventSubject,
          direction: data?.direction ?? null,
          cursor: data?.cursor ?? null,
        })),
      })}`,
    );
  }
  async function step() {
    // Inspect the persisted consumer cursor and finite native log snapshot immediately before projectBatch reads it.
    // This includes any already persisted continuation group and avoids treating a page as an envelope.
    expect(stagedIdentityPosition).toBeDefined();
    const snapshot = await nativeSnapshot();
    expect(snapshot.positions).toContain(stagedIdentityPosition!);
    expect(snapshot.positions[0]).toBe(stagedIdentityPosition!);
    console.info(
      `Native ${direction} consumer snapshot ${JSON.stringify({
        checkpoint: snapshot.checkpoint.toString(),
        head: snapshot.head.toString(),
        identityPosition: stagedIdentityPosition!.toString(),
        envelopePositions: snapshot.positions.map((position) => position.toString()),
      })}`,
    );
    const result = await relay.run(partitionOf(route));
    expect(result.status).toBe('read');
    if (result.status === 'read') {
      expect(result.envelopes).toBe(snapshot.envelopes);
      expect(result.position).toBe(snapshot.position);
    }
    await verify(100);
    const pending = await db.admin.query<{ data: Record<string, unknown>; event_seq: number; event_count: number }>(
      `SELECT data, event_seq, event_count FROM core.outbox
      WHERE partition_no=$1 AND position>$2 AND type=$3 AND subject=$4 AND data->>'revision'=$5`,
      [
        partitionOf(route),
        result.status === 'read' ? String(result.position) : '0',
        LINK_KEYS_CHANGED,
        subject,
        String(revision),
      ],
    );
    const postSnapshot = await db.admin.query<{ position: string }>(
      'SELECT position::text AS position FROM core.partition WHERE partition_no=$1',
      [partitionOf(route)],
    );
    console.info(
      `Native ${direction} continuation boundary ${JSON.stringify({
        snapshotPosition: result.status === 'read' ? result.position.toString() : null,
        partitionHead: postSnapshot.rows[0]?.position ?? null,
        pending: pending.rows,
      })}`,
    );
    expect(pending.rows).toHaveLength(1);
    const continuation = pending.rows[0]!;
    expect(continuation).toMatchObject({ event_seq: 0, event_count: 1 });
    expect(continuation.data.direction).toBe(direction);
    expect(continuation.data.cursor).toHaveLength(5);
    expect(continuation.data.revision).toBe(revision);
  }
  await drain();
  async function growDegree(scale: number, previous: number) {
    await seedSemanticPopulation(
      db,
      {
        name: `${direction}-key-degree`,
        hotPartition: partitionOf(route),
        hotShare: 1,
        rows: () => relations(holder, target, holderRoute, targetRoute, original),
        finish: async (admin) => {
          for (const [table, at, id] of [
            ['outbound_link_count', holderRoute, holder],
            ['inbound_link_count', targetRoute, target],
          ] as const)
            for (const filter of FILTERS)
              await admin.query(
                `INSERT INTO semantic.${table}(route,subject_id,property,filter_value,value)
            VALUES($1,$2,'schema:author',$3,$4) ON CONFLICT(route,subject_id,property,filter_value)
            DO UPDATE SET value=EXCLUDED.value`,
                [at, id, filter, scale],
              );
        },
      },
      { from: previous, to: scale },
    );
    // Two fixed filter rows per link fill a 100-row page even at degree 64. The qualifier fanout
    // stays two and the mirror partition count stays one at every scale; no small-page allowance.
    degree = scale;
  }
  function check(grow: GrowthCheck['grow']): GrowthCheck & { captureMode: 'cost-folded' } {
    return {
      name: `${direction} key re-emission`,
      scales: [64, 512, 4096],
      repetitions: 1,
      // Fold every measured notice under the shared cap. The separate preparation
      // capture retains full plans for per-statement and access-path assertions.
      captureMode: 'cost-folded',
      bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
      grow,
      // The separate plan capture in prepare consumes this scale's staged envelope and restores it for measurement.
      warmup: async () => {},
      prepare: async (_, scale, repetition) => {
        // A discarded cold-backend operation may already have committed a continuation.
        if (stagedIdentityPosition !== undefined) await catchUp();
        await prepare(repetition);
        const measured = await capture(db, () => step());
        const cost = costOf(measured.capture);
        console.log(`${direction} preparation ${scale}: ${JSON.stringify(cost)}`);
        assertUnforcedIndexes(`${direction} key re-emission`, scale, measured.capture, {
          ...(direction === 'holder'
            ? { 'semantic.outbound_link': ['outbound_link_ordered_reemit', 'outbound_link_maintenance'] }
            : { 'semantic.inbound_link': ['inbound_link_ordered_reemit', 'inbound_link_key_reemit'] }),
        });
        failures.push(...pageViolations(measured.capture, scale));
        await catchUp();
        // Re-stage the action consumed by the captured probe for the measured operation.
        await prepare(repetition);
      },
      operation: async () => step(),
      verify: async (_, scale, repetition, _value, measured) => {
        const { rows, blocks, statements, relations } = costOf(measured);
        const ledgers = ['editorial.write_basis', 'semantic.erasure_provenance', 'semantic.outbound_link'].map(
          (name) => {
            const cost = relations[name];
            return { name, rows: cost?.rows, scans: cost?.sequentialScans };
          },
        );
        const mirrors =
          'foregroundOccurrences' in measured
            ? measured.foregroundOccurrences.flatMap((occurrence) => {
                const name = measured.statements[occurrence.index]?.match(
                  /(read-outbound-for-target-reemit|upsert-(?:outbound|inbound)-links)\.sql/,
                )?.[1];
                return name ? [{ name, rows: occurrence.rows, blocks: occurrence.blocks }] : [];
              })
            : [];
        console.info(
          `Key re-emission capture ${JSON.stringify({ direction, scale, repetition, rows, blocks, statements, ledgers, mirrors })}`,
        );
      },
    };
  }
  return { check, growDegree, catchUp, failures };
}

test('holder and target key re-emission independently bound each page as degree grows', async () => {
  // Both seeks hit the same hot route. Each edited pair has its own mirror
  // home and immutable statement provenance. No continuation crosses a probe.
  const primary = 18032;
  const holder = await prepareDirection('holder', primary, 18048);
  const target = await prepareDirection('target', primary, 18080);
  const unrelated = unrelatedSemanticPopulation('holder-key-reemit-unrelated', partitionOf(primary));
  async function verifyPopulation(scale: number) {
    const { rows } = await db.admin.query(
      `SELECT value::integer AS count FROM semantic.inbound_link_count
       WHERE route=$1 AND subject_id=$2 AND property='schema:author' AND filter_value=$3`,
      [primary, unrelated.target, NIL],
    );
    expect(rows).toEqual([{ count: scale * 500 }]);
  }
  try {
    const reports = await checkGrowthPair(
      db,
      holder.check(async (_, scale, previous) => {
        if (previous) await target.catchUp();
        else {
          // The fixed outbox rows carry no receiving commands. Grow all three
          // ledgers through actual Link delivery before varying only degree.
          await editor.renew('editor');
          await seedReceivingCommands({
            db,
            route: primary,
            async person(at) {
              const id = newId(at);
              await createSubject(db.pool, {
                ...(await subjectIdentityEditor(db.pool, editor, 'editor')),
                target: { route: at, id },
                digest: new Uint8Array(32),
                item: { type: 'schema:Person', labels: { en: id } },
                release: { digest: bundledDigest, release: bundledRelease },
              });
              return id;
            },
          });
        }
        await holder.growDegree(scale, previous);
        await target.growDegree(scale, previous);
        // Each unrelated Book contributes seven base rows. Only ordinal zero
        // also creates the shared Person anchor, with three additional rows.
        await seedWholeOrdinals(unrelated.population, { from: previous * 500, to: scale * 500 }, 71);
        await verifyPopulation(scale);
      }),
      target.check(async (_, scale) => {
        const started = performance.now();
        await holder.catchUp();
        await verifyPopulation(scale);
        console.info(
          `Key re-emission holder drained ${JSON.stringify({ scale, elapsedMs: performance.now() - started })}`,
        );
      }),
    );
    // The first profile owns all shared inserts. Verify their charged volume
    // independently of the derived counter, including both degree fixtures.
    let previous = 0;
    for (const { scale, seeding } of reports[0].samples) {
      const added = scale - previous;
      expect(seeding.rowsWritten).toBeGreaterThanOrEqual(added * (500 * 7 + 2 * 5) + (previous === 0 ? 3 : 0));
      previous = scale;
    }
    for (const report of reports) {
      logGrowthSeeding(report);
      console.log(`${report.name} measured: ${JSON.stringify(report.samples)}`);
    }
    // Keep both outcomes together in the bounded terminal tail after a transport interruption.
    for (const { name, samples, verdicts } of reports)
      console.info(
        `Key re-emission series ${JSON.stringify({
          name,
          outcomes: [verdicts.rows.outcome, verdicts.blocks.outcome, verdicts.statements.outcome],
          samples: samples.map(({ scale, cost: { rows, blocks, statements }, seeding, settleFailures }) => ({
            scale,
            rows,
            blocks,
            statements,
            seeding,
            settleFailures,
          })),
        })}`,
      );
  } catch (error) {
    console.error('Key re-emission growth failure:', error);
    if (error instanceof Error && 'samples' in error) console.error(`Measured: ${JSON.stringify(error.samples)}`);
    throw error;
  } finally {
    // Each measured last page still owes its full eventual catch-up even when cost is red.
    await target.catchUp();
    await holder.catchUp();
    for (const { failures } of [holder, target]) {
      if (failures.length) console.error(`First page-bound failure: ${failures[0]}`);
      const failure = failures.find((failure) => failure.includes('catch-up failed'));
      if (failure) console.error(failure);
    }
  }
  expect(holder.failures, holder.failures[0]).toEqual([]);
  expect(target.failures, target.failures[0]).toEqual([]);
}, 3_600_000);
