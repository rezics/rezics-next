import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import classics from '../../../fixtures/literature/classics.json';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { prepareClassicBookFixture } from '../src/kernel/fake/classic-books';
import { recordedBookState } from '../src/kernel/fake/library-entry-states';
import { QUESTION } from '../src/ratings/question-ids';
import { classicBook, classicBooks, classicSubjectRead } from '../src/kernel/fixtures/classic-books';

const client = () => createKernelClient('https://kernel.invalid', { fetch: createStoryRecordedKernelFetch() });

test('the Questions page can open each distinct reader and return to the same question across windows', async () => {
  const kernel = client();
  const { id } = classicBook('dream-of-the-red-chamber');
  const community = kernel.subjects({ id }).community;
  const query = { kind: 'question', limit: '2' } as const;
  const first = await community.get({ query });
  expect(first.status).toBe(200);
  expect(first.data!.entries).toHaveLength(2);
  expect(first.data!.next).toBeTruthy();
  const second = await community.get({ query: { ...query, cursor: first.data!.next! } });
  expect(second.status).toBe(200);
  expect(second.data!.next).toBeNull();
  const entries = [...first.data!.entries, ...second.data!.entries];
  expect(entries).toHaveLength(3);
  const questions = entries.map((entry) => {
    if (entry.kind !== 'question') throw new Error('Only questions belong in this window');
    return entry.thread;
  });
  expect(new Set(questions.map((question) => question.id)).size).toBe(3);
  expect(new Set(questions.map((question) => question.authorId)).size).toBe(3);
  expect(questions[1]!.title).toBe('Which chapter introduces the Grand View Garden?');
  for (const question of questions) {
    const response = await kernel.threads({ id: question.id })['reading-page'].get();
    expect(response.status).toBe(200);
    expect(response.data).toMatchObject({
      thread: {
        id: question.id,
        authorId: question.authorId,
        subjectIds: [id],
        title: question.title,
        firstPost: { threadId: question.id, authorId: question.authorId, createdAt: question.createdAt },
      },
      authors: { items: [{ id: question.authorId }] },
    });
  }
});

test('the four classic subjects use the installed Book route and serve their sourced characters and synopsis', async () => {
  const kernel = client();
  for (const book of classicBooks) {
    const response = await kernel.pages.$read.post({ target: { subject: book.id }, languages: ['zh-Hant'] });
    expect(response.status).toBe(200);
    const page = response.data!;
    expect(page.subject).toBe(book.id);
    const plan = planReads(platformRegistry, page.document as CompositionDocument, { subject: book.id });
    const leaf =
      page.reads[plan.nodes.summary!] ??
      Object.values(page.reads).find(({ body }) => body && typeof body === 'object' && 'documents' in body);
    expect(leaf?.status).toBe(200);
    const body = leaf?.body as {
      subject: { sourceRecords: { url: string }[]; statements: Record<string, unknown[]> };
      summary: { label: { value: string } };
      documents: Record<string, { id: string; language: string; digest: string }>;
    };
    expect(body.summary.label.value).toBe(book.title['zh-Hant']);
    expect(body.subject.sourceRecords).toEqual(expect.arrayContaining([expect.objectContaining({ url: book.source })]));
    expect(body.subject.statements['schema:character']).toHaveLength(book.characters.length);
    const synopsis = Object.values(body.documents).find(
      ({ language }) => language === (book.synopsis['zh-Hant'] ? 'zh-Hant' : 'en'),
    )!;
    expect(synopsis.digest).toMatch(/^[0-9a-f]{64}$/);
    const exact = await kernel.documents({ id: synopsis.id }).get();
    expect(exact.status).toBe(200);
    expect(exact.data?.document.digest).toBe(synopsis.digest);
  }
});

test('a localized family keyword opens all four classics and the historical genre opens only War and Peace', async () => {
  const kernel = client();
  const { familyRelationships: family, historicalFiction: history } = classics.concepts;
  async function works(id: string, property: string) {
    const result = await kernel.subjects({ id }).links.get({ query: { property, limit: 12 } });
    expect(result.status).toBe(200);
    return result.data!.links.map(({ subject }) => subject).sort();
  }

  for (const concept of Object.values(classics.concepts)) {
    const { subject, related } = classicSubjectRead(concept.id, 'zh-Hant');
    expect(subject.statements['skos:inScheme']).toMatchObject([{ value: { content: concept.scheme } }]);
    expect(related[concept.scheme]).toMatchObject({ type: 'skos:ConceptScheme' });
    expect(await works(concept.id, concept.property)).toEqual(concept.works.toSorted());
  }
  for (const book of classicBooks) {
    const { subject, related } = classicSubjectRead(book.id, 'zh-Hant');
    expect(related[family.id]).toMatchObject({ label: { value: '家庭關係', language: 'zh-Hant' } });
    expect(subject.statements['schema:keywords']).toContainEqual(
      expect.objectContaining({
        value: { type: 'value', content: family.id },
        references: [expect.objectContaining({ hash: book.source })],
      }),
    );
  }
  expect(await works(family.id, 'schema:keywords')).toEqual(classicBooks.map(({ id }) => id).sort());
  expect(await works(history.id, 'schema:genre')).toEqual([classicBook('war-and-peace').id]);
  expect(await works(history.id, 'schema:keywords')).toEqual([]);
  expect(await works(family.id, 'schema:genre')).toEqual([]);
});

test('all 120 Cheng–Jia chapters have stable ordered CreativeWork membership across native pages', async () => {
  const kernel = client();
  const book = classicBook('dream-of-the-red-chamber');
  const seen = [];
  let cursor: string | null = null;
  for (let window = 0; window < 10; window++) {
    const response = await kernel.pages.$read.post({
      target: { subject: book.id, view: 'contents' },
      languages: ['zh-Hant'],
      ...(cursor ? { continuation: { node: 'parts', cursor } } : {}),
    });
    expect(response.status).toBe(200);
    const data = response.data!;
    const plan = planReads(platformRegistry, data.document as CompositionDocument, {
      subject: book.id,
      ...(cursor ? { continuation: { node: 'parts', cursor } } : {}),
    });
    const result = data.reads[plan.nodes.parts!]!.body as {
      links: Array<{
        subject: string;
        label: string;
        type: string;
        assertion: { qualifiers: { value: { content: string } }[] };
      }>;
      count: { value: number; exact: boolean };
      next: string | null;
    };
    expect(result.count).toEqual({ value: 120, exact: true });
    expect(result.links).toHaveLength(12);
    seen.push(...result.links);
    cursor = result.next;
  }
  expect(cursor).toBeNull();
  expect(new Set(seen.map(({ subject }) => subject)).size).toBe(120);
  expect(seen.map(({ assertion }) => assertion.qualifiers[0]!.value.content)).toEqual(
    Array.from({ length: 120 }, (_, index) => String(index + 1)),
  );
  expect(seen[0]).toMatchObject({ label: '第一回', type: 'schema:CreativeWork' });
  expect(seen.at(-1)).toMatchObject({ label: '第一百二十回', type: 'schema:CreativeWork' });
});

test('the real classic has an independent writable member Library state and successful empty commerce', async () => {
  const book = classicBook('dream-of-the-red-chamber');
  const releaseFixture = prepareClassicBookFixture();
  const kernel = client();
  try {
    const entry = kernel.libraryEntries({ subjectId: book.id });
    expect((await entry.get()).status).toBe(401);
    const headers = { authorization: 'Bearer story-viewer' };
    expect((await entry.get({ headers })).data).toMatchObject({
      libraryEntry: { subjectId: book.id, revision: 1, state: recordedBookState(1) },
    });
    const changed = recordedBookState(2)!;
    expect((await entry.put({ state: changed }, { headers })).status).toBe(200);
    expect((await entry.get({ headers })).data).toMatchObject({ libraryEntry: { state: changed, revision: 2 } });
    const commerce = await kernel.subjects({ id: book.id }).offers.get({ query: { limit: 10 } });
    expect(commerce.data).toEqual({ offers: [], next: null, projectionState: 'ready' });
  } finally {
    releaseFixture();
  }
});

test('the rich Book fixture reads back the member’s saved rating and starts each visit unrated', async () => {
  const kernel = client();
  const work = (key: Parameters<typeof classicBook>[0]) =>
    kernel.subjects({ id: classicBook(key).id }).ratings({ questionId: QUESTION }).vote;
  const vote = work('dream-of-the-red-chamber');
  const headers = { authorization: 'Bearer story-viewer' };
  const releaseVisit = prepareClassicBookFixture();
  try {
    expect((await vote.put({ units: 16 })).status).toBe(401);
    expect((await vote.get({ headers })).status).toBe(404);
    expect((await vote.put({ units: 16 }, { headers })).data).toMatchObject({ units: 16, revision: 1 });
    expect((await vote.get({ headers })).data).toMatchObject({ units: 16, revision: 1 });
    expect((await work('war-and-peace').get({ headers })).status).toBe(404);
    expect((await vote.put({ units: 8 }, { headers })).data).toMatchObject({ units: 8, revision: 2 });
    expect((await vote.delete(undefined, { headers })).status).toBe(204);
    expect((await vote.get({ headers })).status).toBe(404);
    expect((await vote.put({ units: 20 }, { headers })).status).toBe(200);
  } finally {
    releaseVisit();
  }
  expect((await vote.get({ headers })).status).toBe(404);
});
