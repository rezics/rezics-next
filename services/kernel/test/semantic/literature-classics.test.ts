import { expect, test } from 'bun:test';
import { randomUUID } from 'node:crypto';
import { bundledDigest, bundledRelease } from '@rezics/definitions/bundled';
import classics from '../../../../fixtures/literature/classics.json';
import type {
  HttpResponse,
  Json,
  Labels,
  Part,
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

function bookInput(book: Classic, author: string, characters: readonly string[], topics: readonly string[] = []) {
  return {
    type: bookType,
    labels: book.title,
    descriptions: book.synopsis,
    statements: {
      'schema:author': [cited('schema:author', author, book.source)],
      'schema:datePublished': [cited('schema:datePublished', publicationYear(book), book.source)],
      'schema:inLanguage': [cited('schema:inLanguage', book.language, book.source)],
      [appearanceProperty]: characters.map((id) => cited(appearanceProperty, id, book.source)),
      ...(topics.length ? { 'schema:keywords': topics.map((id) => cited('schema:keywords', id, book.source)) } : {}),
    },
  };
}

function relationship(relation: ClassicRelation, target: string): StatementInput {
  const qualifiers = relation.spoiler ? [snak(spoilerProperty, { amount: '+1', unit: '1' })] : [];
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

test('native readers recover the classic work, its cast, and exact sourced Character relationships', async () => {
  const book = classics.works.find(({ key }) => key === 'les-miserables')!;
  const { createSemanticDriver } = await import('./outcome-driver.ts');
  const driver = await createSemanticDriver(undefined, { strictCleanup: true });
  const key = () => ({ 'Idempotency-Key': `"${randomUUID()}"` });

  async function create(input: { type: string; labels: Labels }) {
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
    const author = await create({ type: 'schema:Person', labels: book.author.label });
    const topics = [];
    for (const label of book.topics) topics.push(await create({ type: 'skos:Concept', labels: { en: label } }));

    const propertySamples = ['wdt:P22', 'wdt:P25', 'wdt:P26', 'wdt:P3373', 'rezics:characterRival'];
    const samples = propertySamples.map((property) =>
      book.relations.find(
        (relation) => relation.property === property && (property !== 'wdt:P26' || relation.spoiler),
      )!,
    );
    const byFixtureId = new Map<string, string>();
    const requiredCharacters = new Set(samples.flatMap(({ from, to }) => [from, to]));
    for (const { id, label } of book.characters)
      if (requiredCharacters.has(id)) byFixtureId.set(id, await create({ type: characterType, labels: label }));
    const cast = [...byFixtureId.values()];
    const bookId = await create(bookInput(book, author, cast, topics));

    const workRead = await driver.request('anonymous', 'GET', `/v1/subjects/${bookId}`);
    expectStatus(workRead, 200, 'read classic book');
    const readable = workRead.body.subject as Subject;
    expect(readable).toMatchObject({ id: bookId, type: bookType, labels: book.title, descriptions: book.synopsis });
    expect(readable.statements['schema:author']?.[0]?.value.content).toBe(author);
    expect(readable.statements['schema:inLanguage']?.[0]?.value.content).toBe(book.language);
    expect(readable.statements['schema:datePublished']?.[0]?.value.content).toEqual(publicationYear(book));
    expect(readable.statements['schema:keywords']?.map((row) => row.value.content).sort()).toEqual(topics.sort());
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
      const holder = byFixtureId.get(relation.from)!;
      const target = byFixtureId.get(relation.to)!;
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
