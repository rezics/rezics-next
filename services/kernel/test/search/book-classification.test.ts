import { expect, test } from 'bun:test';
import { randomBytes, randomUUID } from 'node:crypto';
import { bundledDigest } from '@rezics/definitions/bundled';
import { jsonParameter } from '../../src/database/json.ts';
import { partitionOf, routeOf } from '../../src/route/route.ts';
import readPairs from '../../src/search/book-classification-pairs.sql';
import { deadlineFor } from '../../src/request/deadline.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { relationSource } from '../../src/semantic/search-relations.ts';
import { bookClassificationSource, disclosedBookLink } from '../../src/search/book-classification.ts';
import { advanceConceptBrowse, startConceptBrowse } from '../../src/search/concept-browse.ts';
import {
  matchNativeConceptStatements,
  type ConceptStatementRequest,
} from '../../src/search/concept-browse-statements.ts';
import { createConceptBrowseStore } from '../../src/search/concept-browse-store.ts';
import { createScopePreparationStore } from '../../src/search/scope-preparation-store.ts';
import { zoneWork } from '../../src/zones/membership.ts';
import { resourceFixture } from '../zones/resource-fixture.ts';

const snak = (id: string, content: unknown) => ({ property: { id }, value: { type: 'value', content } });
const statement = (id: string, target: string, spoiler = false) => ({
  ...snak(id, target),
  qualifiers: spoiler ? [snak('rezics:spoilerLevel', { amount: '+1', unit: '1' })] : [],
  references: [{ parts: [snak('schema:url', 'https://www.gutenberg.org/ebooks/135')] }],
});

function subjectCreator(fixture: Awaited<ReturnType<typeof resourceFixture>>) {
  return async function create(
    type: string,
    label: string,
    statements: Record<string, unknown[]> = {},
    translations: Record<string, string> = {},
  ) {
    const result = await fixture.call('owner', 'POST', '/v1/subjects', {
      type,
      labels: { en: label, ...translations },
      statements,
    });
    expect(result.status, JSON.stringify(result.body)).toBe(201);
    return result.body.subject as { id: string; statements: Record<string, { id: string }[]> };
  };
}

test('Reylo binds the exact target seek and the batch limit independently', async () => {
  const fixture = await resourceFixture();
  try {
    await fixture.available();
    const create = subjectCreator(fixture);
    const scheme = await create('skos:ConceptScheme', 'Themes');
    const property = 'skos:inScheme';
    const concept = await create('skos:Concept', 'Family', {
      [property]: [statement(property, scheme.id)],
    });
    const request = { route: routeOf(concept.id), subject_id: concept.id, property, target: scheme.id };
    const requests = jsonParameter([request, { ...request, target: concept.id }]);
    const read = (per_request_limit: number, total_limit: number) =>
      readPairs.run(fixture.db.pool, { requests, per_request_limit, total_limit });
    const rows = await read(1, 2);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.target === scheme.id)).toMatchObject({
      subject: concept.id,
      property,
      ready: true,
      candidate: expect.any(String),
    });
    expect(rows.find((row) => row.target === concept.id)).toMatchObject({ ready: true, candidate: null });
    expect(await read(2, 1)).toHaveLength(1);
    // An exhausted lateral range still returns its readiness row.
    expect((await read(0, 2)).map((row) => row.candidate)).toEqual([null, null]);
  } finally {
    await fixture.close();
  }
}, 120_000);

test('native browse counts foreign edges but only matches descendants in the requested scheme', async () => {
  const fixture = await resourceFixture();
  try {
    await fixture.available();
    const create = subjectCreator(fixture);
    const themes = await create('skos:ConceptScheme', 'Almanac themes');
    const other = await create('skos:ConceptScheme', 'Other themes');
    const root = await create('skos:Concept', 'Stargazing', {
      'skos:inScheme': [statement('skos:inScheme', themes.id)],
    });
    const child = (scheme: string) =>
      create('skos:Concept', 'Meteor showers', {
        'skos:inScheme': [statement('skos:inScheme', scheme)],
        'skos:broader': [statement('skos:broader', root.id)],
      });
    const inside = await child(themes.id);
    const outside = await child(other.id);
    const property = 'schema:keywords';
    const book = await create('schema:Book', 'Glass Almanac', { [property]: [statement(property, inside.id)] });

    const pool = fixture.db.pool;
    const relations = relationSource(pool, new Uint8Array(32).fill(73));
    const exact = { property, concept: root.id, scheme: themes.id };
    const selection = { ...exact, includeChildren: true } as const;
    const identity = { principal: 'anonymous', request: 'almanac' };
    const wrongScheme = relations.conceptBrowse({ ...selection, scheme: other.id }, identity);
    expect((await wrongScheme.observe()).status).toBe('rejected');
    const source = relations.conceptBrowse(selection, identity);
    const observed = await source.observe();
    if (observed.status !== 'current') throw new Error(`Root membership was ${observed.status}`);

    const id = randomBytes(32).toString('hex');
    const prefix = `concept-${randomUUID().slice(0, 8)}-`;
    const expiresAt = Date.now() + 60_000;
    const leaseUntil = Date.now() + 30_000;
    const reader = createConceptBrowseStore(pool, prefix, id, { expiresAt });
    const initial = await startConceptBrowse(selection, observed.binding, reader);
    if (!initial) throw new Error('Failed to seed the root');
    const claim = await createScopePreparationStore(pool, prefix).claim(id, initial.retained.revision, leaseUntil);
    if (!claim) throw new Error('Failed to claim the closure');
    const writer = createConceptBrowseStore(pool, prefix, id, { expiresAt, leaseUntil });
    const result = await advanceConceptBrowse(
      source,
      writer,
      { ...initial, retained: { id, revision: claim.revision } },
      { pages: 4, edges: 4, pageSize: 1 },
    );
    // Two full root pages, then an empty terminal seek for the root and its one admitted child.
    expect(result).toMatchObject({ status: 'complete', pages: 4, edges: 2 });
    if (result.status !== 'complete') throw new Error('Incomplete native closure');
    expect(await reader.contains(result.state, outside.id)).toBe(false);
    const partition = partitionOf(routeOf(book.id)!);
    const match = (criterion: ConceptStatementRequest['selection']) =>
      matchNativeConceptStatements(relations.readConceptStatements, source, reader, result.state, partition, {
        subject: book.id,
        selection: criterion,
      });
    expect(await match(exact)).toMatchObject({ status: 'current', match: false });
    expect(await match(selection)).toMatchObject({ status: 'current', match: true });
  } finally {
    await fixture.close();
  }
}, 120_000);

test('only absent or exactly zero spoiler evidence on this assertion can disclose its own target', () => {
  const body = (levels: unknown[]) => ({
    value: { type: 'value', content: 'term' },
    qualifiers: levels.map((amount) => ({
      property: 'rezics:spoilerLevel',
      value: { type: 'value', content: { amount, unit: '1' } },
    })),
  });
  expect(disclosedBookLink(body([]), 'term')).toBe(true);
  expect(disclosedBookLink(body(['+0']), 'term')).toBe(true);
  expect(disclosedBookLink(body(['+0']), 'namesake')).toBe(false);
  for (const levels of [['+1'], ['+2'], ['+0', '+1'], ['bad'], [null]])
    expect(disclosedBookLink(body(levels), 'term')).toBe(false);
});

test('the scoped native producer resolves localized classification witnesses and removes a withdrawn statement before indexing', async () => {
  const fixture = await resourceFixture({ scopes: ['moderation:hide'] });
  try {
    await fixture.available();
    await fixture.access.grant({ route: 0, id: GLOBAL_CONTEXT }, 'owner', 'moderation:hide');
    const create = subjectCreator(fixture);
    const tags = await create('skos:ConceptScheme', 'Themes');
    const genres = await create('skos:ConceptScheme', 'Genres');
    const concept = (name: string, scheme: string, translations: Record<string, string>) =>
      create('skos:Concept', name, { 'skos:inScheme': [statement('skos:inScheme', scheme)] }, translations);
    const family = await concept('Family', tags.id, { 'zh-Hant': '家庭', 'pt-BR': 'Família' });
    const history = await concept('History', genres.id, { 'zh-Hant': '歷史', 'pt-br': 'História' });
    const spoiler = await concept('Spoiler', tags.id, { 'zh-Hant': '劇透' });
    const keyword = 'schema:keywords';
    const genre = 'schema:genre';
    const a = await create('schema:Book', 'A', { [keyword]: [statement(keyword, family.id)] });
    const b = await create('schema:Book', 'B', {
      [keyword]: [statement(keyword, family.id), statement(keyword, spoiler.id, true)],
      [genre]: [statement(genre, history.id)],
    });
    const outside = await concept('Family', genres.id, { 'zh-Hant': '家庭' });
    const other = await create('schema:Book', 'Outside', { [keyword]: [statement(keyword, outside.id)] });

    const access = fixture.access.access({ actions: new Map([['subject:read', { anonymous: true }]]) });
    function source(languages: readonly string[] = ['zh-Hant']) {
      const deadline = deadlineFor(30_000);
      return bookClassificationSource({
        pool: fixture.db.pool,
        routeKey: new Uint8Array(32).fill(73),
        access,
        actor: { kind: 'anonymous' },
        deadline,
        work: zoneWork(deadline),
        releaseDigest: bundledDigest,
        languages,
      });
    }
    const first = source();
    expect(await first.generation()).toBeTruthy();
    const { supports, next } = await first.page([a.id, b.id, a.id], {});
    expect(next).toBeUndefined();
    expect(supports).toHaveLength(3);
    expect(
      supports
        .filter((row) => row.concept === family.id)
        .map((row) => row.work)
        .sort(),
    ).toEqual([a.id, b.id].sort());
    expect(supports.find((row) => row.property === genre)).toMatchObject({
      work: b.id,
      scheme: genres.id,
      concept: history.id,
    });
    const selection = { property: keyword, concept: family.id, scheme: tags.id } as const;
    expect(await source().validate([selection])).toBe(true);
    expect(await source().validate([{ ...selection, scheme: genres.id }])).toBe(false);
    const works = [a.id, b.id, other.id];
    const initial = await source().page(works, {});
    expect(initial.next?.work).toBeDefined();
    const resumed = await source().page(works, initial.next!);
    expect(resumed.next).toBeUndefined();
    const combined = [...initial.supports, ...resumed.supports];
    expect(combined).toHaveLength(4);
    expect(combined).toEqual(
      expect.arrayContaining([
        ...supports,
        expect.objectContaining({
          work: other.id,
          property: keyword,
          concept: outside.id,
          scheme: genres.id,
        }),
      ]),
    );
    const witness = supports.find((row) => row.work === b.id && row.property === keyword)!;
    const hidden = await fixture.call(
      'owner',
      'POST',
      '/v1/subjects/' + b.id + '/candidates/' + witness.candidate + ':hide',
      { reason: 'Withhold this assertion' },
    );
    expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);
    const remaining = async (languages?: readonly string[]) => {
      const disclosed = await source(languages).disclose(supports);
      expect(disclosed).toHaveLength(2);
      return disclosed.map(({ support: { work, property, concept, scheme }, label }) => ({
        work,
        property,
        concept,
        scheme,
        label,
      }));
    };
    const expected = (tag: string, genreLabel: string) =>
      expect.arrayContaining([
        { ...selection, work: a.id, label: tag },
        { property: genre, work: b.id, concept: history.id, scheme: genres.id, label: genreLabel },
      ]);
    expect(await remaining()).toEqual(expected('家庭', '歷史'));
    expect(await remaining(['fr', 'ZH-hant-tw'])).toEqual(expected('家庭', '歷史'));
    expect(await remaining(['zh-TW'])).toEqual(expected('家庭', '歷史'));
    expect(await remaining(['pt-BR'])).toEqual(expected('Família', 'História'));
    expect(await remaining(['fr'])).toEqual(expected('Family', 'History'));
  } finally {
    await fixture.close();
  }
}, 120_000);
