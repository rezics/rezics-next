import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import classics from '../../../../fixtures/literature/classics.json';
import type {
  HttpResponse,
  Json,
  Labels,
  Part,
  SemanticDriver,
  Statement,
  StatementInput,
  Subject,
} from '../../../../specs/semantic-driver.ts';
import { checkTyped } from '../../src/semantic/rules.ts';

const bookType = 'schema:Book';
const characterType = 'wd:Q95074';
const appearanceProperty = 'schema:character';
const spoilerProperty = 'rezics:spoilerLevel';
const gregorian = 'http://www.wikidata.org/entity/Q1985727';
type Classic = (typeof classics.works)[number];
type ClassicRelation = Classic['relations'][number];
type RelationRow = { statement: Statement; summary: { id: string; type: string } };

const snak = (id: string, content: Json): Part => ({ property: { id }, value: { type: 'value', content } });

function cited(property: string, value: Json, source: string, qualifiers: Part[] = []): StatementInput {
  return { ...snak(property, value), qualifiers, references: [{ parts: [snak('schema:url', source)] }] };
}

function publicationYear(book: Classic) {
  return { time: `+${book.year}-00-00T00:00:00Z`, precision: 9, calendarmodel: gregorian };
}

function classifications(book: Classic, ids?: ReadonlyMap<string, string>) {
  const statements: Record<string, StatementInput[]> = {};
  for (const concept of Object.values(classics.concepts)) {
    if (!concept.works.includes(book.id)) continue;
    const target = ids ? ids.get(concept.id)! : concept.id;
    (statements[concept.property] ??= []).push(cited(concept.property, target, book.source));
  }
  return statements;
}

function bookInput(book: Classic, author: string, characters: readonly string[], ids?: ReadonlyMap<string, string>) {
  return {
    type: bookType,
    labels: book.title,
    descriptions: book.descriptions,
    statements: {
      'schema:author': [cited('schema:author', author, book.source)],
      'schema:datePublished': [cited('schema:datePublished', publicationYear(book), book.source)],
      'schema:inLanguage': [cited('schema:inLanguage', book.language, book.source)],
      ...(characters.length
        ? { [appearanceProperty]: characters.map((id) => cited(appearanceProperty, id, book.source)) }
        : {}),
      ...classifications(book, ids),
    },
  };
}

function relationship(relation: ClassicRelation, target: string): StatementInput {
  const qualifiers =
    'spoiler' in relation && relation.spoiler ? [snak(spoilerProperty, { amount: '+1', unit: '1' })] : [];
  return cited(relation.property, target, relation.source, qualifiers);
}

function expectStatus(response: HttpResponse, status: number, operation: string) {
  expect(response.status, `${operation}: ${JSON.stringify(response.body)}`).toBe(status);
}

function expectCitation(statement: Statement, source: string) {
  expect(statement.references).toMatchObject([{ parts: [snak('schema:url', source)] }]);
}

test('all shared classics use released Book facts and sourced Character relationship shapes', () => {
  for (const book of classics.works) {
    const characters = new Map(book.characters.map(({ id, label }) => [id, label]));
    const work = bookInput(book, book.author.id, [...characters.keys()]);
    expect(checkTyped(bundledRelease, bundledDigest, work).violations, book.key).toEqual([]);
    for (const relation of book.relations) {
      expect(characters.has(relation.from), relation.from).toBe(true);
      expect(characters.has(relation.to), relation.to).toBe(true);
      expect(bundledRelease.properties[relation.property]?.targets, relation.property).toContain(characterType);
      const input = {
        type: characterType,
        labels: characters.get(relation.from),
        statements: { [relation.property]: [relationship(relation, relation.to)] },
      };
      expect(checkTyped(bundledRelease, bundledDigest, input).violations, `${book.key} ${relation.property}`).toEqual(
        [],
      );
    }
  }
});

async function expectReverseWorks(driver: SemanticDriver, id: string, property: string, expected: string[]) {
  const path = `/v1/subjects/${id}/links?${new URLSearchParams({ property, type: bookType, limit: '12' })}`;
  const deadline = performance.now() + 15_000;
  for (;;) {
    const result = await driver.request('anonymous', 'GET', path);
    expectStatus(result, 200, `reverse ${property}`);
    const ids = (result.body.links as { subject: string }[]).map(({ subject }) => subject);
    if (ids.length >= expected.length || performance.now() >= deadline) {
      expect(ids.sort()).toEqual(expected.toSorted());
      expect(result.body.next).toBeNull();
      return;
    }
    await Bun.sleep(50);
  }
}

test('readers find four classics by family ID across a rename, distinct schemes and genres, and recover sourced cast relationships', async () => {
  const book = classics.works.find(({ key }) => key === 'les-miserables')!;
  const { createSemanticDriver } = await import('./outcome-driver.ts');
  const driver = await createSemanticDriver(undefined, { strictCleanup: true });
  const key = () => ({ 'Idempotency-Key': `"${randomUUID()}"` });

  async function create(input: { type: string; labels: Labels; statements?: Record<string, StatementInput[]> }) {
    const result = await driver.request('editor', 'POST', '/v1/subjects', input, key());
    expectStatus(result, 201, `create ${input.labels.en ?? input.type}`);
    return (result.body.subject as Subject).id;
  }

  async function adopt(holder: string, statement: StatementInput) {
    const path = `/v1/subjects/${holder}`;
    const property = statement.property.id;
    const result = await driver.request('editor', 'POST', `${path}/candidates`, { statement }, key());
    expectStatus(result, 201, `propose ${property}`);
    const candidate = result.body.candidate as string;
    const context = driver.globalContext;
    expectStatus(
      await driver.request(
        'acceptor',
        'POST',
        `${path}/candidates/${candidate}:accept`,
        {
          context,
          expected_head: null,
        },
        key(),
      ),
      200,
      `accept ${property}`,
    );
    expectStatus(
      await driver.request(
        'acceptor',
        'POST',
        `${path}:adopt`,
        {
          context,
          property,
          target: statement.value.content,
          mode: 'replace',
          selection: [{ candidate, rank: 'normal' }],
          expected_head: null,
        },
        key(),
      ),
      200,
      `adopt ${property}`,
    );
    return candidate;
  }

  async function readRelations(holder: string, property: string): Promise<RelationRow[]> {
    const path = `/v1/subjects/${holder}/relations?property=${encodeURIComponent(property)}`;
    const result = await driver.request('anonymous', 'GET', path, undefined, { 'Accept-Language': 'en' });
    expectStatus(result, 200, `read ${property}`);
    return result.body.relations as RelationRow[];
  }

  async function waitForRelationship(holder: string, property: string, statementId: string) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const rows = await readRelations(holder, property);
      const row = rows.find(({ statement }) => statement.id === statementId);
      if (row) return row;
      await Bun.sleep(50);
    }
    throw new Error(`Anonymous ${property} projection did not disclose selected statement ${statementId}`);
  }

  try {
    // Bind each reviewed fixture identity once to its native ID, independently of its labels.
    const ids = new Map<string, string>();
    for (const scheme of classics.schemes)
      ids.set(scheme.id, await create({ type: 'skos:ConceptScheme', labels: scheme.labels }));
    const createConcept = (labels: Labels, scheme: string) =>
      create({
        type: 'skos:Concept',
        labels,
        statements: { 'skos:inScheme': [cited('skos:inScheme', scheme, classics.classificationSource)] },
      });
    for (const concept of Object.values(classics.concepts))
      ids.set(concept.id, await createConcept(concept.labels, ids.get(concept.scheme)!));

    const propertySamples = ['wdt:P22', 'wdt:P25', 'wdt:P26', 'wdt:P3373', 'rezics:characterRival'];
    const samples = propertySamples.map((property) =>
      book.relations.find(
        (relation) =>
          relation.property === property && (property !== 'wdt:P26' || ('spoiler' in relation && relation.spoiler)),
      )!,
    );
    const requiredCharacters = new Set(samples.flatMap(({ from, to }) => [from, to]));
    for (const { id, label } of book.characters)
      if (requiredCharacters.has(id)) ids.set(id, await create({ type: characterType, labels: label }));
    const cast = [...requiredCharacters].map((id) => ids.get(id)!);
    for (const work of classics.works) {
      const author = await create({ type: 'schema:Person', labels: work.author.label });
      ids.set(work.author.id, author);
      ids.set(work.id, await create(bookInput(work, author, work === book ? cast : [], ids)));
    }
    const author = ids.get(book.author.id)!;
    const bookId = ids.get(book.id)!;
    const { familyRelationships: family, historicalFiction: history } = classics.concepts;
    const familyId = ids.get(family.id)!;
    const historyId = ids.get(history.id)!;
    const works = classics.works.map(({ id }) => ids.get(id)!);
    expect(works).toHaveLength(4);
    const warAndPeace = classics.works.find(({ key }) => key === 'war-and-peace')!;

    // A second scheme uses the same labels on a different work. Neither ID selects the other.
    const otherScheme = await create({ type: 'skos:ConceptScheme', labels: { en: 'Independent reading topics' } });
    const namesake = await createConcept(family.labels, otherScheme);
    const otherWork = await create({
      type: bookType,
      labels: { en: 'Independent reader' },
      statements: { 'schema:keywords': [snak('schema:keywords', namesake)] },
    });
    await expectReverseWorks(driver, namesake, 'schema:keywords', [otherWork]);
    await expectReverseWorks(driver, familyId, 'schema:keywords', works);
    await expectReverseWorks(driver, historyId, 'schema:genre', [ids.get(warAndPeace.id)!]);
    await expectReverseWorks(driver, historyId, 'schema:keywords', []);
    await expectReverseWorks(driver, familyId, 'schema:genre', []);
    for (const [id, scheme] of [
      [familyId, ids.get(family.scheme)!],
      [namesake, otherScheme],
      [historyId, ids.get(history.scheme)!],
    ] as const) {
      const membership = await readRelations(id, 'skos:inScheme');
      expect(membership.map(({ summary }) => summary.id)).toEqual([scheme]);
    }

    const labels = { en: 'Family ties', 'zh-Hant': '親情與家庭' };
    const renamed = await driver.request(
      'editor',
      'PATCH',
      `/v1/subjects/${familyId}/terms`,
      { labels },
      { ...key(), 'If-Match': '"1"' },
    );
    expectStatus(renamed, 200, 'rename family in two languages');
    const revised = await driver.request('anonymous', 'GET', `/v1/subjects/${familyId}`);
    expectStatus(revised, 200, 'read renamed family');
    expect(revised.body.subject).toMatchObject({ id: familyId, labels });
    await expectReverseWorks(driver, familyId, 'schema:keywords', works);

    const workRead = await driver.request('anonymous', 'GET', `/v1/subjects/${bookId}`);
    expectStatus(workRead, 200, 'read classic book');
    const readable = workRead.body.subject as Subject;
    expect(readable).toMatchObject({ id: bookId, type: bookType, labels: book.title, descriptions: book.descriptions });
    expect(readable.statements['schema:author']?.[0]?.value.content).toBe(author);
    expect(readable.statements['schema:inLanguage']?.[0]?.value.content).toBe(book.language);
    expect(readable.statements['schema:datePublished']?.[0]?.value.content).toEqual(publicationYear(book));
    const keywords = readable.statements['schema:keywords']!;
    const expected = classifications(book, ids)['schema:keywords']!;
    expect(keywords.map((row) => row.value.content).sort()).toEqual(expected.map((row) => row.value.content).sort());
    expectCitation(
      keywords.find((row) => row.value.content === familyId)!,
      book.source,
    );
    expect(workRead.body.related).toMatchObject({ [familyId]: { labels } });
    expectCitation(readable.statements['schema:author']![0]!, book.source);
    const authorRead = await driver.request('anonymous', 'GET', `/v1/subjects/${author}`);
    expectStatus(authorRead, 200, 'read classic author');
    expect(authorRead.body.subject).toMatchObject({ id: author, type: 'schema:Person', labels: book.author.label });

    const castRead = await readRelations(bookId, appearanceProperty);
    expect(castRead.map(({ summary }) => summary.id).sort()).toEqual(cast.sort());
    for (const { summary, statement } of castRead) {
      expect(summary.type).toBe(characterType);
      expect(statement.value.content).toBe(summary.id);
      expectCitation(statement, book.source);
    }

    for (const relation of samples) {
      const holder = ids.get(relation.from)!;
      const target = ids.get(relation.to)!;
      const statement = relationship(relation, target);
      const statementId = await adopt(holder, statement);
      const row = await waitForRelationship(holder, relation.property, statementId);
      expect(row.statement).toMatchObject({
        id: statementId,
        property: statement.property,
        value: statement.value,
        qualifiers: statement.qualifiers,
      });
      expectCitation(row.statement, relation.source);
      expect(row.summary).toMatchObject({ id: target, type: characterType });
    }
  } finally {
    await driver.close();
  }
}, 120_000);
