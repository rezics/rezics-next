import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import { newId, partitionOf } from '../../src/route/route.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { currentPublicBookSql } from '../../src/semantic/book-detail-publication.ts';
import { subjectDetailEligibilityBatchSql } from '../../src/semantic/eligibility.ts';
import { SubjectRedirectError } from '../../src/semantic/merges.ts';
import { readSubjectReference } from '../../src/semantic/references.ts';
import { createSubject } from '../../src/semantic/subject.ts';
import { createRealAccess, subjectIdentityEditor } from './real-access.ts';
import { capture, checkGrowth, costOf, openGrowthDatabase, seed, type GrowthDatabase } from '../support/growth.ts';

let db: GrowthDatabase;
const route = 24320;
const target = newId(route);
const bounds = { rows: 'constant', statements: 'constant', blocks: 'logarithmic' } as const;
const encode = (value: unknown) =>
  JSON.stringify(value, (_, item) => (typeof item === 'bigint' ? item.toString() : item));

beforeAll(async () => {
  db = await openGrowthDatabase(process.env.DATABASE_URL!);
  await bootstrapRelease(db.pool, bundledRelease);
  // Stable production-shaped background for the normal planner, shared by all axes.
  await seed(
    db,
    {
      name: 'reference-background',
      hotPartition: partitionOf(route),
      hotShare: 1,
      rows: () => {
        const id = newId(route);
        const transaction = randomUUID();
        return {
          'semantic.subject': [{ route, subject_id: id, type: 'schema:Book', recorded_transaction_id: transaction }],
          'semantic.redirect': [
            {
              route,
              subject_id: id,
              sequence: 1,
              target: '00000000-0000-0000-0000-000000000000',
              recorded_transaction_id: transaction,
            },
          ],
        };
      },
    },
    { from: 0, to: 2048 },
  );
});
afterAll(async () => {
  if (db) await db.close();
});

test('paired Detail eligibility keeps four exact points on a growing shared route', async () => {
  const id = newId(route);
  const hidden = newId(route);
  const missing = newId(route);
  await db.admin.query(
    `INSERT INTO semantic.subject (route,subject_id,type,visibility,security_revision,recorded_transaction_id)
     VALUES ($1,$2,'schema:Book','visible',0,$4),($1,$3,'schema:Person','hidden',7,$5)`,
    [route, id, hidden, randomUUID(), randomUUID()],
  );
  const keys = [id, missing, hidden, id].map((subject_id, ordinal) => ({ ordinal, route, subject_id }));
  const operation = async () => {
    const { rows } = await db.pool.query({
      name: 'semantic_detail_eligibility_points_v1',
      text: subjectDetailEligibilityBatchSql,
      values: [JSON.stringify(keys)],
    });
    for (const row of rows) expect(Number.isFinite(Date.parse(row.databaseAt))).toBe(true);
    expect(rows.sort((a, b) => a.ordinal - b.ordinal)).toMatchObject([
      { ordinal: 0, id, visibility: 'visible', security_revision: '0', book: true },
      { ordinal: 2, id: hidden, visibility: 'hidden', security_revision: '7', book: false },
      { ordinal: 3, id, visibility: 'visible', security_revision: '0', book: true },
    ]);
  };
  const report = await checkGrowth(db, {
    name: 'Detail eligibility on a shared route',
    scales: [64, 512, 4096],
    bounds,
    grow: async (database, scale, previous) => {
      await seed(
        database,
        {
          name: 'eligibility-background',
          hotPartition: partitionOf(route),
          hotShare: 1,
          rows: () => ({
            'semantic.subject': [
              { route, subject_id: newId(route), type: 'schema:Book', recorded_transaction_id: randomUUID() },
            ],
          }),
        },
        { from: previous, to: scale },
      );
    },
    operation,
    warmup: async (database) => {
      const measured = await capture(database, operation);
      const cost = costOf(measured.capture);
      expect(cost.statements).toBe(1);
      expect(cost.relations['semantic.subject']!.sequentialScans).toBe(0);
      expect(JSON.stringify(measured.capture.plans)).toContain('subject_pkey');
    },
  });
  expect(report.samples).toHaveLength(3);
}, 60_000);

test('public Detail keeps point visibility and caps the complete link proof at a ninth row', async () => {
  const ids = Array.from({ length: 32 }, () => newId(route));
  const wide = ids[0]!,
    hidden = ids[1]!;
  await db.admin.query(
    `INSERT INTO semantic.subject(route,subject_id,type,visibility,security_revision,recorded_transaction_id,current_release)
     SELECT $1,id,'schema:Book',CASE WHEN id=$2 THEN 'hidden' ELSE 'visible' END,0,$3,$4
     FROM unnest($5::uuid[]) wanted(id)`,
    [route, hidden, randomUUID(), bundledDigest, ids.slice(0, 31)],
  );
  const observe = async () => {
    const { rows } = await db.pool.query<{ id: string; links: string | null }>({
      name: 'semantic_public_book_detail_v1',
      text: currentPublicBookSql,
      values: [ids.map(() => route), ids],
    });
    expect(rows).toHaveLength(30);
    expect(rows.some((r) => r.id === hidden || r.id === ids[31])).toBe(false);
    expect(rows.find((r) => r.id === wide)?.links).toBeNull();
    expect(rows.filter((r) => r.links?.length === 64)).toHaveLength(29);
  };
  const report = await checkGrowth(db, {
    name: 'Public Detail disclosure with growing outgoing links',
    scales: [64, 512, 4096],
    bounds,
    grow: async (database, scale, previous) => {
      await seed(
        database,
        {
          name: 'public-detail-outgoing',
          hotPartition: partitionOf(route),
          hotShare: 1,
          rows: ({ ordinal }) => ({
            'semantic.outbound_link': [
              {
                route,
                subject_id: wide,
                property: 'schema:keywords',
                filter_value: '00000000-0000-0000-0000-000000000000',
                order_key: String(ordinal),
                target_subject_id: newId(route),
                statement_id: newId(route),
                slot_id: newId(route),
                relation: true,
                source_revision: 1,
                value: 'value',
                present: true,
                recorded_transaction_id: randomUUID(),
              },
            ],
          }),
        },
        { from: previous, to: scale },
      );
    },
    operation: observe,
    warmup: async (database) => {
      const measured = await capture(database, observe);
      const cost = costOf(measured.capture);
      expect(cost.statements).toBe(1);
      expect(cost.relations['semantic.subject']!.sequentialScans).toBe(0);
      expect(cost.relations['semantic.outbound_link']!.sequentialScans).toBe(0);
      expect(JSON.stringify(measured.capture.plans)).toContain('subject_pkey');
    },
  });
  expect(report.samples).toHaveLength(3);

  // A maximum-size warmup hides the plan chosen on a connection serving
  // ordinary Book + Concept pairs. Give a different Subject a dense reject
  // history, then revisit each roster size on one fresh prepared statement.
  const reject = ids[4]!;
  await db.admin.query(
    `INSERT INTO semantic.revision(route,subject_id,revision,kind,release,recorded_transaction_id)
     VALUES ($1,$2,1,'create',$3,$4)`,
    [route, reject, bundledDigest, randomUUID()],
  );
  await seed(
    db,
    {
      name: 'public-detail-rejections',
      hotPartition: partitionOf(route),
      hotShare: 1,
      rows: () => {
        const slot = newId(route);
        const candidate = newId(route);
        const acceptance = {
          route,
          subject_id: reject,
          candidate_id: candidate,
          context_id: GLOBAL_CONTEXT,
          head: 1,
          verdict: 'reject',
          revision: 1,
        };
        return {
          'semantic.candidate': [
            {
              route,
              subject_id: reject,
              candidate_id: candidate,
              slot_id: slot,
              property: 'schema:inLanguage',
              rank: 'normal',
              statement: { value: { type: 'value', content: 'ja' }, qualifiers: [], references: [] },
              release: bundledDigest,
              revision: 1,
              origin: 'proposal',
              view_order: 0,
            },
          ],
          'semantic.acceptance': [acceptance],
          'semantic.acceptance_current': [{ ...acceptance, slot_id: slot }],
        };
      },
    },
    { from: 0, to: 1024 },
  );
  const client = await db.pool.connect();
  try {
    const name = 'public_detail_pair_then_batch';
    const read = (roster: string[]) =>
      client.query<{ id: string; links: string | null }>({
        name,
        text: currentPublicBookSql,
        values: [roster.map(() => route), roster],
      });
    const plans = async () =>
      (
        await client.query<{ generic: number; custom: number }>(
          'SELECT generic_plans::int AS generic,custom_plans::int AS custom FROM pg_prepared_statements WHERE name=$1',
          [name],
        )
      ).rows[0]!;
    const pair = ids.slice(2, 4);
    const refused = [hidden, ids[31]!, reject];
    for (let i = 0; i < 10; i++) await read(pair);
    const before = await plans();
    const probes = [pair.slice(0, 1), pair, refused, ids];
    for (const roster of probes) {
      const measured = await capture(db, () => read(roster));
      const rows = measured.value.rows;
      expect(rows.map((r) => r.id).sort()).toEqual(roster.filter((id) => !refused.includes(id)).sort());
      if (roster.includes(wide)) expect(rows.find((r) => r.id === wide)?.links).toBeNull();
      const cost = costOf(measured.capture);
      expect(cost.statements).toBe(1);
      for (const table of ['semantic.subject', 'semantic.acceptance_current', 'semantic.outbound_link'])
        expect(cost.relations[table]!.sequentialScans).toBe(0);
      expect(cost.relations['semantic.acceptance_current']!.rows).toBeLessThanOrEqual(roster.length);
    }
    expect(await plans()).toEqual({ generic: before.generic + probes.length, custom: before.custom });
  } finally {
    client.release();
  }
}, 60_000);

test('reference resolution stays bounded as unrelated history and relation degree grow', async () => {
  const editor = await createRealAccess(db.admin, { editor: newId(route) }, ['subject:create'], {
    clientId: 'reference-growth',
  });
  await editor.grant({ route: 0, id: GLOBAL_CONTEXT }, 'editor', 'subject:create');
  for (const axis of ['subjects', 'redirects', 'editorial', 'relations'] as const) {
    const id = newId(route);
    await createSubject(db.pool, {
      ...(await subjectIdentityEditor(db.pool, editor, 'editor')),
      target: { route, id },
      digest: new Uint8Array(32),
      item: { type: 'schema:Book', labels: { en: 'Fixed reference' } },
      release: { digest: bundledDigest, release: bundledRelease },
    });
    let expected: string | undefined;
    const read = () =>
      readSubjectReference(db.pool, id, async () => true).catch((error: unknown) => {
        if (error instanceof SubjectRedirectError) return { from: error.from, to: error.to };
        throw error;
      });
    const report = await checkGrowth(db, {
      name: `Subject reference ${axis}`,
      scales: [64, 512, 4096],
      bounds,
      grow: async (database, scale, previous) => {
        await seed(
          database,
          {
            name: `reference-${axis}`,
            hotPartition: partitionOf(route),
            hotShare: 1,
            rows: ({ ordinal }) => {
              const transaction = randomUUID();
              if (axis === 'subjects')
                return {
                  'semantic.subject': [
                    { route, subject_id: newId(route), type: 'schema:Book', recorded_transaction_id: transaction },
                  ],
                };
              if (axis === 'redirects')
                return {
                  'semantic.redirect': [
                    {
                      route,
                      subject_id: id,
                      sequence: ordinal + 1,
                      target: ordinal === scale - 1 ? target : '00000000-0000-0000-0000-000000000000',
                      recorded_transaction_id: transaction,
                    },
                  ],
                };
              if (axis === 'editorial') {
                const candidate = newId(route);
                const slot = newId(route);
                return {
                  'semantic.revision': [
                    {
                      route,
                      subject_id: id,
                      revision: ordinal + 2,
                      kind: 'adopt',
                      release: bundledDigest,
                      recorded_transaction_id: transaction,
                    },
                  ],
                  'semantic.candidate': [
                    {
                      route,
                      subject_id: id,
                      candidate_id: candidate,
                      slot_id: slot,
                      property: 'schema:inLanguage',
                      rank: 'normal',
                      statement: { value: { type: 'value', content: 'en' } },
                      release: bundledDigest,
                      revision: ordinal + 2,
                      origin: 'proposal',
                    },
                  ],
                  'semantic.adoption': [
                    {
                      route,
                      subject_id: id,
                      slot_id: slot,
                      context_id: GLOBAL_CONTEXT,
                      head: 1,
                      mode: 'replace',
                      selection: [{ candidate, rank: 'normal' }],
                      revision: ordinal + 2,
                    },
                  ],
                };
              }
              const related = newId(route);
              const statement = newId(route);
              return {
                'semantic.outbound_link': [
                  {
                    route,
                    subject_id: id,
                    property: 'schema:author',
                    filter_value: '00000000-0000-0000-0000-000000000000',
                    order_key: String(ordinal),
                    target_subject_id: related,
                    statement_id: statement,
                    slot_id: newId(route),
                    relation: true,
                    source_revision: 1,
                    value: 'value',
                    present: true,
                    recorded_transaction_id: transaction,
                  },
                ],
                'semantic.inbound_link': [
                  {
                    route,
                    subject_id: id,
                    property: 'schema:author',
                    source_subject_id: related,
                    statement_id: statement,
                    source_revision: 1,
                    present: true,
                    recorded_transaction_id: transaction,
                  },
                ],
              };
            },
          },
          { from: previous, to: scale },
        );
        // Display text grows independently of the fixed identity input and result.
        await database.admin.query('UPDATE semantic.subject SET type=$3 WHERE route=$1 AND subject_id=$2', [
          route,
          id,
          `schema:T${'x'.repeat(scale)}`,
        ]);
        await database.admin.query(
          `INSERT INTO semantic.fact
          (route,subject_id,slot_id,log_seq,operation,kind,language,body,recorded_transaction_id)
          VALUES ($1,$2,$3,1,'assert','label','en',$4::jsonb,$5)`,
          [route, id, newId(route), JSON.stringify('Label'.repeat(scale)), randomUUID()],
        );
      },
      operation: async () => {
        const value = await read();
        expect(value).not.toBeNull();
        if (axis === 'redirects') expect(value).toEqual({ from: id, to: target });
        else expect(value).toHaveProperty('id', id);
        const bytes = encode(value);
        expected ??= bytes;
        expect(bytes).toBe(expected);
        return value;
      },
      warmup: async (database) => {
        const measured = await capture(database, read);
        const cost = costOf(measured.capture);
        const sql = measured.capture.statements.join('\n');
        expect(sql).not.toMatch(
          /consumer_checkpoint|projection_pending|semantic\.(?:fact|definition\w*|summary\w*|merge_member|outbound_link\w*|inbound_link\w*|revision|candidate|adoption)\b/i,
        );
        expect(Object.keys(cost.relations).sort()).toEqual(['core.partition', 'semantic.redirect', 'semantic.subject']);
        expect(cost.rows).toBe(axis === 'redirects' ? 3 : 2);
        expect(cost.statements).toBe(2);
        expect(cost.controlStatements).toBe(3);
        const plans = JSON.stringify(measured.capture.plans);
        expect(plans).toContain('subject_pkey');
        expect(plans).toContain('redirect_pkey');
        expect(cost.relations['semantic.subject']!.sequentialScans).toBe(0);
        expect(cost.relations['semantic.redirect']!.sequentialScans).toBe(0);
        expect(encode(measured.value)).toBe(expected ?? encode(measured.value));
      },
    });
    expect(report.samples).toHaveLength(3);
    console.log(
      `Reference ${axis}: ${encode(
        report.samples.map(({ scale, cost }) => ({
          scale,
          rows: cost.rows,
          statements: cost.statements,
          controls: cost.controlStatements,
          blocks: cost.blocks,
          bytes: Buffer.byteLength(expected!),
        })),
      )}`,
    );
  }
}, 60_000);
