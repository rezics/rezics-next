import { afterAll, beforeAll, expect, test } from 'bun:test';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import type { PoolClient } from 'pg';
import { createPool } from '../../src/database/pool.ts';
import { newId } from '../../src/route/route.ts';
import { bootstrapRelease, GLOBAL_CONTEXT, StaleEditorialHeadError } from '../../src/semantic/definitions.ts';
import { itemFacts } from '../../src/semantic/item.ts';
import {
  effectiveGlobalSlotFacts,
  effectiveGlobalSlotFactsBatch,
  effectiveSlotFacts,
  expandSlot,
  propertySlotViews,
  insertAcceptance,
  insertAdoption,
  resolveSlot,
  slotId,
  slotView,
} from '../../src/semantic/slots.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name the migrated test database');
const pool = createPool(url);
beforeAll(() => bootstrapRelease(pool, bundledRelease));
afterAll(() => pool.end());

async function createCompactSlot(client: PoolClient) {
  const route = 471;
  const subject = newId(route);
  const property = 'schema:author';
  const firstTransaction = newId(route);
  const secondTransaction = newId(route);
  const expansionTransaction = newId(route);
  await client.query(
    "INSERT INTO semantic.subject (route, subject_id, type, recorded_transaction_id) VALUES ($1, $2, 'schema:Book', $3)",
    [route, subject, firstTransaction],
  );
  for (const [index, tx] of [firstTransaction, secondTransaction, expansionTransaction].entries()) {
    await client.query(
      `INSERT INTO semantic.revision (route, subject_id, revision, kind, release, recorded_transaction_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [route, subject, index + 1, index ? 'propose' : 'create', bundledDigest, tx],
    );
  }
  const statements = itemFacts(subject, {
    type: 'schema:Book',
    labels: { en: 'Compact history' },
    statements: {
      [property]: ['preferred', 'normal'].map((rank) => ({
        property: { id: property },
        rank,
        value: { type: 'value', content: newId(route) },
      })),
    },
  }).filter((fact) => fact.kind === 'statement');
  for (const [index, row] of statements.entries()) {
    await client.query(
      `INSERT INTO semantic.fact
       (route, subject_id, slot_id, log_seq, operation, kind, release, property, statement_id, body, recorded_transaction_id)
       VALUES ($1, $2, $3, $4, 'assert', 'statement', $5, $6, $7, $8, $9)`,
      [
        route,
        subject,
        row.slot_id,
        row.log_seq,
        bundledDigest,
        property,
        row.statement_id,
        JSON.stringify(row.body),
        index ? secondTransaction : firstTransaction,
      ],
    );
  }
  return { route, subject, property, expansionTransaction, statements };
}

test('expansion preserves multiple compact revisions, view order, provenance and virtual heads', async () => {
  const client = await pool.connect();
  await client.query('BEGIN');
  try {
    const immutableTables = ['fact', 'candidate', 'acceptance', 'adoption', 'revision'];
    // PostgreSQL checks pending row triggers before firing a table's TRUNCATE guard.
    for (const table of immutableTables) {
      await client.query('SAVEPOINT immutable');
      await expect(client.query(`TRUNCATE semantic.${table} CASCADE`)).rejects.toMatchObject({ code: '23514' });
      await client.query('ROLLBACK TO SAVEPOINT immutable');
    }
    const { route, subject, property, expansionTransaction, statements } = await createCompactSlot(client);
    const before = await resolveSlot(client, subject, property);
    const view = await slotView(client, subject, property);
    expect(before.adoption).toMatchObject({ mode: 'replace', head: 2, revision: 2 });
    await expandSlot(client, subject, property, expansionTransaction);
    await expandSlot(client, subject, property, expansionTransaction);
    const after = await resolveSlot(client, subject, property);
    expect(after.expanded).toBe(true);
    expect(after.adoption).toEqual(before.adoption);
    expect(await slotView(client, subject, property)).toEqual(view);
    const candidates = await client.query(
      'SELECT release, revision, origin FROM semantic.candidate WHERE route = $1 AND subject_id = $2 ORDER BY revision',
      [route, subject],
    );
    expect(candidates.rows).toEqual(
      [1, 2].map((revision) => ({ release: bundledDigest, revision, origin: 'compact' })),
    );
    const expansions = await client.query(
      "SELECT log_seq FROM semantic.fact WHERE route = $1 AND subject_id = $2 AND operation = 'expand'",
      [route, subject],
    );
    expect(expansions.rows).toEqual([{ log_seq: 33 }]);

    const candidate = statements[0]!.statement_id!;
    const slot = slotId(subject, property);
    await expect(
      insertAcceptance(client, subject, candidate, GLOBAL_CONTEXT, null, 'reject', 3, slot),
    ).rejects.toBeInstanceOf(StaleEditorialHeadError);
    expect(await insertAcceptance(client, subject, candidate, GLOBAL_CONTEXT, 1, 'abstain', 3, slot)).toBe(2);
    await expect(
      insertAdoption(client, subject, property, GLOBAL_CONTEXT, 1, 'suppress', [], 3),
    ).rejects.toBeInstanceOf(StaleEditorialHeadError);
    expect(await insertAdoption(client, subject, property, GLOBAL_CONTEXT, 2, 'suppress', [], 3)).toBe(3);
    expect(await insertAcceptance(client, subject, candidate, GLOBAL_CONTEXT, 2, 'reject', 3, slot)).toBe(3);
    const properties = [property, 'schema:isbn'];
    const expected = [];
    for (const property of properties) expected.push(await slotView(client, subject, property));
    const queries: string[] = [];
    const measured = {
      query: ((...args: unknown[]) => {
        const cfg = args[0];
        if (typeof cfg === 'string') queries.push(cfg);
        else if (cfg && typeof cfg === 'object' && 'text' in cfg) queries.push(String(cfg.text));
        return Reflect.apply(client.query, client, args);
      }) as typeof client.query,
    };
    const views = await propertySlotViews(measured, subject, properties, GLOBAL_CONTEXT, {});
    expect(properties.map((property) => views.get(property))).toEqual(expected);
    expect(views.get(property)!.facts.map((fact) => fact.statement_id)).toContain(candidate);
    const effective = await effectiveGlobalSlotFactsBatch(client, [{ subject: subject, property: property }]);
    expect(effective[0]!.facts.map((fact) => fact.statement_id)).not.toContain(candidate);
    expect(
      queries.filter((sql) => sql.includes('semantic.acceptance_current') && sql.includes('jsonb_to_recordset')),
    ).toHaveLength(1);
    expect(
      queries.filter((sql) => sql.startsWith('SELECT mode, head, selection, revision FROM semantic.adoption')),
    ).toHaveLength(0);

    for (const table of immutableTables) {
      for (const sql of [
        `UPDATE semantic.${table} SET route = route WHERE subject_id = $1`,
        `DELETE FROM semantic.${table} WHERE subject_id = $1`,
      ]) {
        await client.query('SAVEPOINT immutable');
        await expect(client.query(sql, [subject])).rejects.toMatchObject({ code: '23514' });
        await client.query('ROLLBACK TO SAVEPOINT immutable');
      }
    }
    await client.query('SAVEPOINT wrong_route');
    await expect(
      client.query(
        `INSERT INTO semantic.candidate
       (route, subject_id, candidate_id, slot_id, property, rank, statement, release, revision, origin)
       VALUES ($1, $2, $3, $4, $5, 'normal', '{}', $6, 3, 'proposal')`,
        [route + 1, subject, newId(route + 1), statements[0]!.slot_id, property, bundledDigest],
      ),
    ).rejects.toMatchObject({ code: '23514' });
    await client.query('ROLLBACK TO SAVEPOINT wrong_route');
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test('Context rejection can leave display history while the effective selection is unresolved', async () => {
  const client = await pool.connect();
  await client.query('BEGIN');
  try {
    const { route, subject, property, expansionTransaction, statements } = await createCompactSlot(client);
    const context = newId(route);
    const slot = slotId(subject, property);
    const original = statements[0]?.statement_id;
    const corrected = statements[1]?.statement_id;
    if (!original || !corrected) throw new Error('Expected both compact statement IDs');
    const defaults = { [property]: 'suppress' } as const;
    const display = async (laterPacket = false) => {
      const single = await slotView(client, subject, property, context, defaults);
      // Exercise a later packet and a suppressed slot with no underlying fact.
      const absent = 'schema:isbn';
      const properties = laterPacket
        ? [...Array.from({ length: 255 }, (_, i) => 'test:absent' + i), absent, property]
        : [absent, property];
      const page = await propertySlotViews(client, subject, properties, context, { ...defaults, [absent]: 'suppress' });
      expect(page.get(absent)).toEqual({ facts: [], resolution: 'suppressed' });
      expect(page.get(property)).toEqual(single);
      return single;
    };
    const effective = () => effectiveSlotFacts(client, subject, property, context, defaults);
    const suppressed = { facts: [], resolution: 'suppressed' as const };
    expect((await propertySlotViews(client, subject, [property], context, {})).get(property)).toEqual(
      await slotView(client, subject, property, context),
    );
    expect(await display()).toEqual(suppressed);
    expect(await effective()).toEqual(suppressed);

    await expandSlot(client, subject, property, expansionTransaction);
    const selection = [{ candidate: corrected, rank: 'preferred' as const }];
    await insertAdoption(client, subject, property, GLOBAL_CONTEXT, 2, 'replace', selection, 3);
    await insertAcceptance(client, subject, original, GLOBAL_CONTEXT, 1, 'reject', 3, slot);
    expect(await display()).toEqual(suppressed);
    expect(await effective()).toEqual(suppressed);

    await insertAdoption(client, subject, property, context, null, 'inherit', [], 3);
    const current = { statement_id: corrected, body: { rank: 'preferred' }, fact_revision: 2 };
    const history = { statement_id: original, body: { rank: 'deprecated' }, fact_revision: 1 };
    const displayed = await display(true);
    expect(displayed.facts).toMatchObject([current, history]);
    const [selected] = displayed.facts;
    if (!selected) throw new Error('Expected the corrected fact before rejected history');
    const inherited = await effective();
    expect(inherited).toEqual({ facts: [selected] });
    const locked = await effectiveGlobalSlotFacts(client, subject, property, slot, true);
    expect(locked.facts).toEqual(inherited.facts);
    expect(locked.basis).toMatchObject({ head: 3, selection });

    await insertAcceptance(client, subject, corrected, context, null, 'reject', 3, slot);
    const rejected = await display();
    expect(rejected.resolution).toBeUndefined();
    expect(rejected.facts).toMatchObject([history]);
    // Rejecting the entire combined selection is unresolved before hidden rows are removed.
    await insertAcceptance(client, subject, original, context, null, 'reject', 3, slot);
    expect(await display()).toEqual({ facts: [], resolution: 'unresolved' });
    await insertAcceptance(client, subject, original, context, 1, 'accept', 3, slot);
    expect(await effective()).toEqual({ facts: [], resolution: 'unresolved' });
    await insertAcceptance(client, subject, corrected, context, 1, 'accept', 3, slot);
    expect(await effective()).toEqual(inherited);

    await insertAdoption(client, subject, property, GLOBAL_CONTEXT, 3, 'replace', [], 3);
    expect(await effective()).toEqual({ facts: [] });
    expect((await display()).facts).toMatchObject([history]);

    // A selected ID without a matching row must fail before applying local decisions.
    const missing = [{ candidate: newId(route), rank: 'normal' as const }];
    await insertAdoption(client, subject, property, GLOBAL_CONTEXT, 4, 'replace', missing, 3);
    expect((await display()).facts).toMatchObject([history]);
    await expect(effective()).rejects.toMatchObject({ reason: 'contention' });
    await expect(effectiveGlobalSlotFacts(client, subject, property, slot, true)).rejects.toMatchObject({
      reason: 'contention',
    });

    const local = [{ candidate: original, rank: 'normal' as const }];
    await insertAdoption(client, subject, property, context, 1, 'replace', local, 3);
    const replacement = await display();
    expect(replacement.facts).toMatchObject([{ statement_id: original, body: { rank: 'normal' } }]);
    expect(await effective()).toEqual(replacement);

    await client.query(
      `INSERT INTO semantic.hidden_candidate (route, subject_id, candidate_id, visibility, security_revision)
       VALUES ($1, $2, $3, 'hidden', 1)`,
      [route, subject, original],
    );
    expect(await display()).toEqual({ facts: [] });
    expect(await effective()).toEqual({ facts: [] });
    await insertAdoption(client, subject, property, context, 2, 'suppress', [], 3);
    expect(await slotView(client, subject, property, context)).toEqual(suppressed);
    expect((await propertySlotViews(client, subject, [property], context, {})).get(property)).toEqual(suppressed);
    expect(await effectiveSlotFacts(client, subject, property, context)).toEqual(suppressed);
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});
