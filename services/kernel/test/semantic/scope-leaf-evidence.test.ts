import { afterAll, beforeAll, expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { proposeStatement } from '../../src/semantic/candidates.ts';
import { batchCommand } from '../../src/semantic/bulk.ts';
import { takedownSourceFence } from '../../src/content/source-fence-command.ts';
import { ensureAccountAgent } from '../../src/semantic/account-agents.ts';
import { changeStatementDisclosure, readStatementAs } from '../../src/semantic/statement-disclosure.ts';
import type { FactClause } from '../../src/search/disclosure/check.ts';
import type { IndexedSubject } from '../../src/search/source.ts';
import { subjectSource } from '../../src/semantic/search-source.ts';
import { searchCandidatePage } from '../../src/semantic/search-candidate-page.ts';
import { readTitleCardStream } from '../../src/semantic/search-relations.ts';
import { activeRelease } from '../../src/semantic/definition-release-read.ts';
import { withReadTransaction } from '../../src/semantic/read.ts';
import { withQueryAccounting } from '../../src/database/pool.ts';
import candidateContent from '../../src/semantic/search-candidate-content.sql';
import candidateProvenance from '../../src/semantic/scope-leaf-selection-provenance.sql';
import { newId, partitionOf, routeOf } from '../../src/route/route.ts';
import { capture, costOf, openGrowthDatabase, type GrowthDatabase } from '../support/growth.ts';
import {
  accounted,
  current,
  currentEvaluator,
  deadline,
  finishWitnessRepair,
  languageLeaf,
  leafFixture,
  leafReader,
  nativeRelease,
  stepBudget,
  statement,
  snak,
  routeKey,
  typeLeaf,
  type LeafEvidence,
  type LeafFixture,
  type LeafProgress,
} from './scope-leaf-evidence-fixture.ts';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL must name the migrated test database');
let db: GrowthDatabase;
let f: LeafFixture;
beforeAll(async () => {
  db = await openGrowthDatabase(url);
  f = await leafFixture(db.pool, db.admin);
});
afterAll(async () => {
  if (db) await db.close();
});
const filter = { statement: { property: 'schema:inLanguage', in: ['ja'] } } as const;

// Every native regression establishes usable current selection and actual Access before resolving new ports.
test('admitted point leaves read only current selected property evidence with explicit native work receipts', async () => {
  const book = await f.baseline();
  const read = await leafReader();
  const evaluate = await currentEvaluator();
  const type = current(await read(db.pool, f.request(book, typeLeaf), f.options()));
  expect(type.type).toBe('schema:Book');
  expect(type.facts).toEqual([]);
  expect(type.coverage?.kind).toBe('selection');
  expect(type.progress).toBeNull();
  accounted(type, stepBudget());
  const compact = current(await read(db.pool, f.request(book, languageLeaf), f.options()));
  expect(compact.facts.map((fact) => fact.statement)).toEqual([
    { property: 'schema:inLanguage', value: 'ja', facet: { kind: 'code' } },
  ]);
  expect(compact.coverage?.kind).toBe('selection');
  expect(evaluate(filter, [compact])).toBe(true);
  expect(evaluate({ not: filter }, [compact])).toBe(false);
  const candidate = await f.propose(book, 'schema:inLanguage', 'en');
  await f.accept(book, candidate);
  // Expanding the slot preserves the compact candidate until Global adopts the replacement.
  const expanded = current(await read(db.pool, f.request(book, languageLeaf), f.options()));
  expect(evaluate(filter, [expanded])).toBe(true);
  const headRow = await db.admin.query(
    'SELECT head FROM semantic.adoption WHERE route=$1 AND subject_id=$2 ORDER BY head DESC LIMIT 1',
    [routeOf(book), book],
  );
  let head = await f.adopt(book, 'schema:inLanguage', [candidate], Number(headRow.rows[0].head), { rank: 'preferred' });
  const adopted = current(await read(db.pool, f.request(book, languageLeaf), f.options()));
  expect(adopted.facts.map((fact) => [fact.statement.value, fact.rank])).toEqual([['en', 'preferred']]);
  expect(evaluate(filter, [adopted])).toBe(false);
  expect(evaluate({ not: filter }, [adopted])).toBe(true);
  head = await f.adopt(book, 'schema:inLanguage', [], head);
  const suppressed = current(await read(db.pool, f.request(book, languageLeaf), f.options()));
  expect(suppressed.facts).toEqual([]);
  expect(suppressed.coverage?.kind).toBe('selection');
  await f.adopt(book, 'schema:inLanguage', [candidate], head);
  const restored = current(await read(db.pool, f.request(book, languageLeaf), f.options()));
  await f.hideCandidate(book, candidate);
  const final = await read(
    db.pool,
    { ...f.request(book, languageLeaf), revalidate: restored.facts[0]!.witness },
    f.options(),
  );
  expect(final.state !== 'current' || final.facts.length === 0).toBe(true);
  expect(JSON.stringify(final)).not.toContain('Native current leaf fixture');
  const source = subjectSource(db.pool);
  expect((await source.read(partitionOf(routeOf(book)!), [book])).subjects[0]!.statements).toEqual([]);
  expect((await source.count(partitionOf(routeOf(book)!))).count).toBeGreaterThan(0);
}, 120_000);

test('unresolved witness work advances bounded native progress beyond two hundred fifty six', async () => {
  const book = await f.baseline();
  const read = await leafReader();
  const evaluate = await currentEvaluator();
  for (const count of [257, 4096]) {
    const subject = count === 257 ? book : await f.baseline();
    const target = await f.create();
    const entries = await f.witnesses(subject, target, count);
    await finishWitnessRepair(db.pool, subject);
    // The recorded hint must be among the stale witnesses, in addition to the first32 alternatives.
    const hint = await db.admin.query(
      `SELECT v.witness_id FROM semantic.relation_facet_build b
       JOIN semantic.relation_facet_witness_value v
         ON v.route=b.route AND v.subject_id=b.subject_id AND v.generation=b.published
       WHERE b.route=$1 AND b.subject_id=$2 AND v.property=$3 AND v.value=$4`,
      [routeOf(subject), subject, 'ex:credit', target],
    );
    expect(hint.rows).toHaveLength(1);
    const recorded = hint.rows[0].witness_id as string;
    const survivor = entries.at(-1)!;
    expect(recorded, 'the published native hint must be stale in this fixture').not.toBe(survivor.candidate);
    for (const entry of entries) if (entry !== survivor) await f.hideCandidate(subject, entry.candidate);
    const leaf: FactClause = { facet: 'statement', property: 'ex:credit', values: [target] };
    const expression = { statement: { property: 'ex:credit', in: [target] } };
    let after: LeafProgress | null = null;
    let found: LeafEvidence | undefined;
    const visited = new Set<string>();
    let raw = 0;
    for (let step = 0; step < count + 10; step++) {
      const measured = await capture(db, () => read(db.pool, f.request(subject, leaf, after), f.options()));
      const evidence = current(measured.value);
      accounted(evidence, stepBudget());
      raw += evidence.usage.witnesses;
      const sql = costOf(measured.capture);
      expect(evidence.usage.rows).toBeGreaterThanOrEqual(sql.rows);
      expect(evidence.usage.keys).toBeLessThanOrEqual(17);
      expect(evidence.facts.every((fact) => fact.statement.value === target)).toBe(true);
      if (evaluate(expression, [evidence]) === true) {
        found = evidence;
        break;
      }
      expect(evaluate(expression, [evidence])).toBe('not_proven');
      expect(evaluate({ not: expression }, [evidence])).toBe('not_proven');
      expect(evidence.coverage).toBeNull();
      expect(evidence.progress).not.toBeNull();
      const next = JSON.stringify(evidence.progress);
      expect(visited.has(next), 'raw native progress must strictly advance, never repeat a sample').toBe(false);
      visited.add(next);
      if (after && evidence.progress?.phase === after.phase && evidence.progress.valueOrdinal === after.valueOrdinal)
        expect(evidence.progress.after! > after.after!).toBe(true);
      after = evidence.progress;
    }
    expect(found, `last eligible native witness ${count} must be reached`).toBeDefined();
    expect(raw).toBeGreaterThan(256);
    const positive = current(found!);
    expect(positive.facts.map((fact) => fact.statement.qualifiers)).toContainEqual([
      { property: 'ex:key', value: survivor.key },
    ]);
    const final = current(
      await read(db.pool, { ...f.request(subject, leaf), revalidate: positive.facts[0]!.witness }, f.options()),
    );
    accounted(final, stepBudget());
    expect(final.usage.witnesses).toBeGreaterThan(0);
    expect(final.usage.points).toBeGreaterThan(0);
    expect(evaluate(expression, [final])).toBe(true);
    await f.hideSubject(target);
    const hidden = await read(
      db.pool,
      { ...f.request(subject, leaf), revalidate: positive.facts[0]!.witness },
      f.options(),
    );
    expect(hidden.state !== 'current' || hidden.facts.length === 0).toBe(true);
    await f.hideSubject(target, 'restore');
    const visible = current(
      await read(db.pool, { ...f.request(subject, leaf), revalidate: positive.facts[0]!.witness }, f.options()),
    );
    expect(evaluate(expression, [visible])).toBe(true);
  }
}, 1_800_000);

test('current absence never comes from sampled or historically rejected witnesses', async () => {
  const book = await f.baseline();
  const read = await leafReader();
  const evaluate = await currentEvaluator();
  const target = await f.create();
  const entries = await f.witnesses(book, target, 40);
  await finishWitnessRepair(db.pool, book);
  for (const entry of entries) await f.hideCandidate(book, entry.candidate);
  const leaf: FactClause = { facet: 'statement', property: 'ex:credit', values: [target] };
  const expression = { statement: { property: 'ex:credit', in: [target] } };
  let after: LeafProgress | null = null;
  let last: LeafEvidence | undefined;
  for (let step = 0; step < 10; step++) {
    const evidence = current(await read(db.pool, f.request(book, leaf, after), f.options()));
    expect(evidence.facts).toEqual([]);
    expect(evidence.coverage).toBeNull();
    expect(evaluate({ not: expression }, [evidence])).toBe('not_proven');
    last = evidence;
    if (!evidence.progress) break;
    after = evidence.progress;
  }
  expect(last).toBeDefined();
  // Source-local moderation changes invalidate raw progress rather than certifying absence from old rejected pages.
  await f.hideCandidate(book, entries[0]!.candidate, 'restore');
  const old = await read(db.pool, f.request(book, leaf, after), f.options());
  expect(old.state).toBe('basis_changed');
  expect(evaluate({ not: expression }, [old])).not.toBe(true);
  await finishWitnessRepair(db.pool, book);
  const fresh = current(await read(db.pool, f.request(book, leaf), f.options()));
  expect(evaluate(expression, [fresh])).toBe(true);
  // A foreign target can restore behind an unchanged raw keyset without touching source selection.
  await f.hideSubject(target);
  let foreignAfter: LeafProgress | null = null;
  for (let step = 0; step < 10; step++) {
    const hidden = current(await read(db.pool, f.request(book, leaf, foreignAfter), f.options()));
    expect(hidden.coverage).toBeNull();
    expect(evaluate({ not: expression }, [hidden])).toBe('not_proven');
    if (!hidden.progress) break;
    foreignAfter = hidden.progress;
  }
  await f.hideSubject(target, 'restore');
  const resumed = await read(db.pool, f.request(book, leaf, foreignAfter), f.options());
  expect(resumed.state !== 'current' || resumed.coverage === null).toBe(true);
  expect(evaluate({ not: expression }, [resumed])).not.toBe(true);
  expect(evaluate(expression, [current(await read(db.pool, f.request(book, leaf), f.options()))])).toBe(true);
  // Complete possible-pair absence is independent of sampled overflow and has no foreign witness to invalidate.
  const absent = await f.create();
  const absentLeaf: FactClause = { facet: 'statement', property: 'ex:credit', values: [absent] };
  const empty = current(await read(db.pool, f.request(book, absentLeaf), f.options()));
  accounted(empty, stepBudget());
  expect(empty.usage.points).toBeGreaterThan(0);
  expect(empty.usage.emptySeeks).toBeGreaterThan(0);
  expect(empty.facts).toEqual([]);
  expect(empty.coverage?.kind).toBe('empty_pair');
  expect(empty.progress).toBeNull();
  expect(evaluate({ not: { statement: { property: 'ex:credit', in: [absent] } } }, [empty])).toBe(true);
}, 300_000);

test('leaf reservations reject before SQL and deadline and unavailable errors remain errors', async () => {
  const book = await f.baseline();
  const read = await leafReader();
  for (const key of Object.keys(stepBudget()) as (keyof ReturnType<typeof stepBudget>)[]) {
    for (const value of [0, -1, 0.5, NaN, Infinity]) {
      const measured = await capture(db, async () => {
        await expect(
          read(db.pool, { ...f.request(book, languageLeaf), budget: { ...stepBudget(), [key]: value } }, f.options()),
        ).rejects.toBeInstanceOf(RangeError);
      });
      expect(costOf(measured.capture).statements).toBe(0);
    }
  }
  const malformed = await capture(db, async () => {
    await expect(
      read(db.pool, { ...f.request(book, languageLeaf), leaf: { and: [] } as unknown as FactClause }, f.options()),
    ).rejects.toThrow();
  });
  expect(costOf(malformed.capture).statements).toBe(0);
  await expect(
    read(db.pool, f.request(book, languageLeaf), { ...f.options(), deadline: Date.now() - 1 }),
  ).rejects.toThrow();
  const partition = partitionOf(routeOf(book)!);
  const previous = (await db.admin.query('SELECT write_state FROM core.partition WHERE partition_no=$1', [partition]))
    .rows[0].write_state;
  try {
    await db.admin.query(
      "UPDATE core.partition SET write_state='moved', moved_to='https://unavailable.example.test' WHERE partition_no=$1",
      [partition],
    );
    await expect(read(db.pool, f.request(book, languageLeaf), f.options())).rejects.toThrow();
  } finally {
    await db.admin.query('UPDATE core.partition SET write_state=$2, moved_to=NULL WHERE partition_no=$1', [
      partition,
      previous,
    ]);
  }
}, 120_000);

test('current selected meaning and foreign authority invalidate unsafe leaf continuations and final positives', async () => {
  const book = await f.baseline();
  const read = await leafReader();
  const before = current(await read(db.pool, f.request(book, languageLeaf), f.options()));
  // Neither an unrelated subject nor ordinary partition movement restarts source-local evidence.
  await f.create('schema:Person', {}, routeOf(book)!);
  const unchanged = current(await read(db.pool, f.request(book, languageLeaf), f.options()));
  expect(unchanged.basis).toBe(before.basis);
  const candidate = await f.propose(book, 'schema:inLanguage', 'en');
  await f.accept(book, candidate);
  const heads = await db.admin.query(
    'SELECT max(head) AS head FROM semantic.adoption WHERE route=$1 AND subject_id=$2',
    [routeOf(book), book],
  );
  await f.adopt(book, 'schema:inLanguage', [candidate], Number(heads.rows[0].head));
  const stale: LeafProgress = { basis: before.basis, phase: 'selection', valueOrdinal: 0, after: '0' };
  expect((await read(db.pool, f.request(book, languageLeaf, stale), f.options())).state).toBe('basis_changed');
  const final = await read(
    db.pool,
    { ...f.request(book, languageLeaf), revalidate: before.facts[0]!.witness },
    f.options(),
  );
  expect(final.state !== 'current' || final.facts.length === 0).toBe(true);
  await f.hideSubject(book);
  const hidden = await read(db.pool, f.request(book, typeLeaf), f.options());
  expect(hidden.state).toBe('not_ready');
  expect(Object.keys(hidden).sort()).toEqual(['state', 'usage']);
}, 120_000);

test('current normalized range unit and same-statement qualifier evidence uses the shared Search matcher', async () => {
  await f.baseline();
  const read = await leafReader();
  const evaluate = await currentEvaluator();
  const key = await f.create();
  const otherKey = await f.create();
  const recipe = await f.create('schema:Recipe', {
    'schema:datePublished': [
      statement('schema:datePublished', {
        time: '-0500-00-00T00:00:00Z',
        precision: 9,
        calendarmodel: 'http://www.wikidata.org/entity/Q1985727',
      }),
    ],
    'schema:recipeYield': [statement('schema:recipeYield', { amount: '+4', unit: '1' }, [snak('ex:key', key)])],
  });
  const timeLeaf: FactClause = {
    facet: 'statement',
    property: 'schema:datePublished',
    range: { gte: -499, lte: -499 },
  };
  const quantityLeaf: FactClause = {
    facet: 'statement',
    property: 'schema:recipeYield',
    range: { gte: 4, lte: 4, unit: '1' },
    qualifiers: [{ property: 'ex:key', in: [key] }],
  };
  const time = current(await read(db.pool, f.request(recipe, timeLeaf), f.options()));
  const quantity = current(await read(db.pool, f.request(recipe, quantityLeaf), f.options()));
  expect(time.facts[0]!.statement).toEqual({
    property: 'schema:datePublished',
    value: '-0500-00-00T00:00:00Z',
    facet: { kind: 'time', year: -499 },
  });
  expect(quantity.facts[0]!.statement).toEqual({
    property: 'schema:recipeYield',
    value: '+4',
    facet: { kind: 'quantity', amount: '4', indexedAmount: 4, unit: '1' },
    qualifiers: [{ property: 'ex:key', value: key }],
  });
  const timeFilter = { statement: { property: 'schema:datePublished', range: { gte: -499, lte: -499 } } };
  const quantityFilter = {
    statement: {
      property: 'schema:recipeYield',
      range: { gte: 4, lte: 4, unit: '1' },
      qualifiers: [{ property: 'ex:key', in: [key] }],
    },
  };
  expect(evaluate(timeFilter, [time])).toBe(true);
  expect(evaluate(quantityFilter, [quantity])).toBe(true);
  expect(evaluate({ and: [timeFilter, quantityFilter] }, [time, quantity])).toBe(true);
  expect(evaluate({ or: [timeFilter, quantityFilter] }, [time, quantity])).toBe(true);
  const wrongUnit = {
    statement: { ...quantityFilter.statement, range: { gte: 4, lte: 4, unit: 'https://example.test/other-unit' } },
  };
  expect(evaluate(wrongUnit, [quantity])).toBe(false);
  const wrongQualifier = {
    statement: { ...quantityFilter.statement, qualifiers: [{ property: 'ex:key', in: [otherKey] }] },
  };
  expect(evaluate(wrongQualifier, [quantity])).toBe(false);
  expect(evaluate({ not: { and: [timeFilter, wrongQualifier] } }, [time, quantity])).toBe(true);
}, 120_000);

async function adoptImportedLanguage(book: string) {
  const source = {
    source: 'openlibrary',
    external_id: randomUUID(),
    field_group: 'facts' as const,
    record_revision: 'unversioned',
    digest: 'e'.repeat(64),
    converter_revision: 'openlibrary@1',
  };
  const command = await f.command('statement:propose');
  const imported = await batchCommand(db.pool, {
    actor: f.editor,
    authorization: command.authorization,
    route: routeOf(book)!,
    release: nativeRelease,
    deadline: deadline(),
    clock: () => new Date(),
    command: {
      op: 'propose',
      key: randomUUID(),
      source,
      subject: book,
      statement: {
        property: { id: 'schema:inLanguage' },
        value: { type: 'value', content: 'en' },
        references: [
          {
            parts: [
              { property: { id: 'schema:url' }, value: { type: 'value', content: 'https://example.test/import' } },
            ],
          },
        ],
      },
    },
  });
  expect(imported.status).toBe(201);
  if (!('candidate' in imported.value)) throw new Error('Expected native imported candidate');
  const candidate = imported.value.candidate;
  await f.accept(book, candidate);
  const row = await db.admin.query('SELECT max(head) AS head FROM semantic.adoption WHERE route=$1 AND subject_id=$2', [
    routeOf(book),
    book,
  ]);
  await f.adopt(book, 'schema:inLanguage', [candidate], Number(row.rows[0].head));
  return source;
}

async function fenceImportedLanguage(source: Awaited<ReturnType<typeof adoptImportedLanguage>>) {
  await takedownSourceFence(
    { clock: () => new Date(), pool: db.pool, access: f.access, routeKey },
    f.editor,
    {
      source: source.source,
      external_id: source.external_id,
      field_group: 'facts',
      reason: 'Native final evidence fence',
    },
    { idempotencyKey: randomUUID(), deadline: deadline(), requestId: randomUUID() },
  );
}

test('native imported source fences invalidate leaf progress and a final recorded witness without a relay', async () => {
  const book = await f.baseline();
  const read = await leafReader();
  const source = await adoptImportedLanguage(book);
  const before = current(await read(db.pool, f.request(book, languageLeaf), f.options()));
  expect(before.facts[0]!.statement.value).toBe('en');
  await fenceImportedLanguage(source);
  const final = await read(
    db.pool,
    { ...f.request(book, languageLeaf), revalidate: before.facts[0]!.witness },
    f.options(),
  );
  expect(final.state !== 'current' || final.facts.length === 0).toBe(true);
  expect(JSON.stringify(final)).not.toContain(source.external_id);
  const oldProgress: LeafProgress = { basis: before.basis, phase: 'selection', valueOrdinal: 0, after: '0' };
  expect((await read(db.pool, f.request(book, languageLeaf, oldProgress), f.options())).state).toBe('basis_changed');
}, 120_000);

test('a missing card target costs its key and blocks even the present sibling’s content', async () => {
  const id = await f.baseline();
  const route = routeOf(id)!;
  await withReadTransaction(db.pool, async (client) => {
    const active = (await activeRelease(client))!;
    const keys = [{ id, route }];
    const fields = ['schema:inLanguage'];
    const reservations: number[] = [];
    const charge = (count: number) => {
      reservations.push(count);
      return true;
    };
    const page = await readTitleCardStream(client, keys, fields, 6, active, 'warm', charge);
    if (!page) throw new Error('Missing current Book');
    expect(page.packet.some((row) => row.stream === 1 && row.property === fields[0])).toBe(true);
    const stale = { ...active, head: active.head + 1 };
    expect(await readTitleCardStream(client, keys, fields, 6, stale, 'warm', charge)).toBe(false);
    reservations.length = 0;
    keys.push({ route, id: newId(route) });
    expect(await readTitleCardStream(client, keys, fields, 6, active, 'targets', charge)).toBeNull();
    // One home, two headers and two each of prefix, term and property.
    expect(reservations[0]).toBe(9);
  });
}, 120_000);

test('Book candidate content reads compact and imported provenance before applying current source fences', async () => {
  const book = await f.baseline();
  const partition = partitionOf(routeOf(book)!);
  const page = searchCandidatePage(db.pool, routeKey, async () => {
    throw new Error('Book candidate selection needed repair');
  });
  const language = (subject: IndexedSubject) =>
    subject.statements.filter(({ property }) => property === 'schema:inLanguage').map(({ value }) => value);
  const expectLanguages = async (expected: string[]) => {
    let packets = 0;
    let standaloneProvenance = 0;
    const result = await withQueryAccounting(
      {
        connection: (dispatch) => dispatch(),
        query(sql, _values, dispatch) {
          if (sql === candidateContent.sql) packets++;
          if (sql === candidateProvenance.sql) standaloneProvenance++;
          return dispatch();
        },
      },
      () => page.readBookFilterCandidates([book], deadline()),
    );
    expect(packets).toBe(1);
    expect(standaloneProvenance).toBe(0);
    const subject = result?.get(partition)?.subjects[0];
    expect(subject?.id).toBe(book);
    expect(language(subject!)).toEqual(expected);
    const ordinary = (await subjectSource(db.pool, routeKey).read(partition, [book])).subjects[0]!;
    expect(language(ordinary)).toEqual(expected);
  };
  await expectLanguages(['ja']);
  const source = await adoptImportedLanguage(book);
  await expectLanguages(['en']);
  await fenceImportedLanguage(source);
  await expectLanguages([]);
}, 120_000);

test('public consent and terminal retraction cannot disclose a private body through internal leaf keys', async () => {
  await f.baseline();
  const read = await leafReader();
  const agent = await ensureAccountAgent(db.pool, { account: f.editor, kind: 'person', name: 'Consent authority' });
  const pen = await f.create();
  const proposed = await proposeStatement(db.pool, {
    ...(await f.command('statement:propose')),
    actor: f.editor,
    subject: pen,
    release: nativeRelease,
    statement: { ...statement('rezics:penNameOf', agent.subject.id), references: [] },
  });
  const leaf: FactClause = { facet: 'statement', property: 'rezics:penNameOf', values: [agent.subject.id] };
  const privateRead = await read(db.pool, f.request(pen, leaf), f.options());
  expect(privateRead.state !== 'current' || privateRead.facts.length === 0).toBe(true);
  // Even the owner/moderator cannot accidentally opt this internal public evidence read into a private overlay.
  const ownerRead = await readStatementAs(db.pool, f.access, f.editor, deadline(), () =>
    read(db.pool, f.request(pen, leaf), { ...f.options(), actor: f.editor }),
  );
  expect(ownerRead.state !== 'current' || ownerRead.facts.length === 0).toBe(true);
  expect(JSON.stringify(privateRead)).not.toContain(agent.subject.id);
  await changeStatementDisclosure(db.pool, {
    ...(await f.command('statement:propose')),
    actor: f.editor,
    candidate: proposed.candidate,
  });
  await finishWitnessRepair(db.pool, pen);
  const publicRead = current(await read(db.pool, f.request(pen, leaf), f.options()));
  expect(publicRead.facts[0]!.statement.value).toBe(agent.subject.id);
  await changeStatementDisclosure(db.pool, {
    ...(await f.command('statement:propose')),
    actor: f.editor,
    candidate: proposed.candidate,
    retract: true,
  });
  const final = await read(db.pool, { ...f.request(pen, leaf), revalidate: publicRead.facts[0]!.witness }, f.options());
  expect(final.state !== 'current' || final.facts.length === 0).toBe(true);
}, 120_000);
