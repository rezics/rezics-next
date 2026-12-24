import { afterEach, expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import {
  PAGE_GLOBAL_CONTEXT,
  planReads,
  platformRegistry,
  type CompositionDocument,
  type View,
} from '@rezics/composition';
import {
  book,
  bookContents,
  bookEditions,
  bookId,
  bookParts,
  bookRealm,
  bookSeries,
  bookSubjectRead,
} from '../src/kernel/fixtures/book-showcase';
import { classicBook, classicFixtureId } from '../src/kernel/fixtures/classic-books';
import { atlasReviewPopulation, chamberReviewExamples } from '../src/kernel/fake/book-review-fixtures';
import { bookShowcasePage, prepareBookShowcase, routes, selectBookShowcase } from '../src/kernel/fake/book-showcase';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { subjectTabs } from '../src/features/pages/views';
import { recordedBookState } from '../src/kernel/fake/library-entry-states';
import { GLOBAL, QUESTION } from '../src/kernel/fake/ratings';

const views: View[] = [
  'overview',
  'editions',
  'contents',
  'characters',
  'credits',
  'relations',
  'reviews',
  'discussion',
  'lists',
  'details',
];
const client = () => createKernelClient('https://kernel.invalid', { fetch: createStoryRecordedKernelFetch() });
const headers = { authorization: 'Bearer story-viewer' };
afterEach(() => selectBookShowcase());

function leaf(page: ReturnType<typeof bookShowcasePage>, node: string) {
  const plan = planReads(platformRegistry, page.document as CompositionDocument, {
    subject: page.subject,
    context: page.context,
    ...(page.continuation ? { continuation: page.continuation } : {}),
  });
  return page.reads[plan.nodes[node]!]!;
}

test('the rich Book offers every applicable released tab and each direct entry is served by the transport', async () => {
  const overview = bookShowcasePage();
  expect(subjectTabs(overview).map((tab) => tab.view)).toEqual(views);
  const kernel = client();
  for (const view of views) {
    const result = await kernel.pages.$read.post({ target: { subject: book.id, view }, languages: ['en'] });
    expect(result.status).toBe(200);
    expect(result.data).toMatchObject({ subject: book.id, context: overview.context });
  }
  const reading = await kernel.threads({ id: bookId(1000) })['reading-page'].get({ headers });
  expect(reading.status).toBe(200);
  expect(reading.data).toMatchObject({
    viewer: { kind: 'account', id: 'story-viewer' },
    thread: { subjectIds: [book.id] },
  });
});

test('both Book fixtures serve ten native reviews and a distinct continuation with stable identities', async () => {
  const kernel = client();
  const chamber = classicBook('dream-of-the-red-chamber');
  for (const [id, firstId, firstTitle, examples] of [
    [book.id, bookId(1000), atlasReviewPopulation[0]!.title, atlasReviewPopulation.slice(1)],
    [chamber.id, classicFixtureId(chamber.id, 500), 'A family seen from inside its household', chamberReviewExamples],
  ] as const) {
    const titles = [firstTitle, ...examples.map(({ title }) => title)];
    const threads = kernel.subjects({ id }).threads;
    const query = { kind: 'review' as const, place: PAGE_GLOBAL_CONTEXT, limit: 10 };
    const first = await threads.get({ query });
    expect(first.status).toBe(200);
    const start = first.data!;
    expect(start.threads[0]!.id).toBe(firstId);
    expect(start.threads.map(({ title }) => title)).toEqual(titles.slice(0, 10));
    expect(start.next).toBeTruthy();

    const next = await threads.get({ query: { ...query, cursor: start.next! } });
    expect(next.status).toBe(200);
    const rows = [...start.threads, ...next.data!.threads];
    let cursor = next.data!.next;
    while (cursor && rows.length < titles.length) {
      const more = await threads.get({ query: { ...query, cursor } });
      expect(more.status).toBe(200);
      expect(more.data!.threads.length).toBeGreaterThan(0);
      rows.push(...more.data!.threads);
      cursor = more.data!.next;
    }
    expect(cursor).toBeNull();
    expect(rows.map(({ title }) => title)).toEqual(titles);
    if (id === book.id) expect(rows).toHaveLength(181);
    expect(new Set(rows.map(({ id }) => id)).size).toBe(titles.length);
    const authorIds = [...new Set(rows.map(({ authorId }) => authorId))];
    expect(authorIds.length).toBeGreaterThan(2);
    const authors = await kernel.accounts.get({ query: { ids: authorIds.join(',') } });
    expect(new Set(authors.data?.accounts.map(({ id }) => id))).toEqual(new Set(authorIds));
    expect(new Set(rows.flatMap(({ firstPost }) => firstPost?.voteCitation?.units ?? [])).size).toBeGreaterThan(2);

    const later = next.data!.threads[1]!;
    const reading = await kernel.threads({ id: later.id })['reading-page'].get();
    expect(reading.status).toBe(200);
    expect(reading.data).toMatchObject({
      thread: { id: later.id, authorId: later.authorId, firstPost: { authorId: later.authorId }, subjectIds: [id] },
      authors: { items: [{ id: later.authorId }] },
    });
  }
});

test('Atlas counts a shared author and platform theme once even beyond the first ten reviews', async () => {
  const threads = client().subjects({ id: book.id }).threads;
  const query = { kind: 'review', place: PAGE_GLOBAL_CONTEXT, limit: 10, reviewTotal: '1' } as const;
  const first = await threads.get({ query });
  const voice = first.data?.reviewTags?.find((tag) => tag.name === 'Narrative voice');
  expect(voice?.count).toBe(4);
  expect(first.data?.threads.map((row) => row.id)).not.toContain(bookId(1010));
  const filtered = await threads.get({ query: { ...query, reviewTagId: voice!.id } });
  expect(filtered.data?.threads.map((row) => row.id)).toEqual([1002, 1003, 1006, 1010].map((id) => bookId(id)));
  expect(filtered.data?.reviewTotal).toEqual({ state: 'exact', value: 4 });
});

test('Book text search can find published titles and review bodies outside the first preview window', async () => {
  const kernel = client();
  const chamber = classicBook('dream-of-the-red-chamber');
  for (const [id, q, title] of [
    [book.id, 'READING ALOUD', 'A good book for reading aloud'],
    [book.id, 'ONE INTERLUDE EACH NIGHT', 'A good book for reading aloud'],
    [chamber.id, 'GENEROUS PAYOFF', 'A difficult opening with a generous payoff'],
  ] as const) {
    const query = { kind: 'review' as const, place: PAGE_GLOBAL_CONTEXT, limit: 10, q };
    const response = await kernel.subjects({ id }).threads.get({ query });
    expect(response.status).toBe(200);
    expect(response.data?.threads.map((row) => row.title)).toEqual([title]);
    expect(response.data).toMatchObject({ reviewQuery: { q: q.toLowerCase() }, next: null });
  }
  const concealed = await kernel.subjects({ id: book.id }).threads.get({
    query: { kind: 'review', place: PAGE_GLOBAL_CONTEXT, q: 'the folded letter was my favourite part' },
  });
  expect(concealed.status).toBe(200);
  expect(concealed.data?.threads).toEqual([]);
});

test('the Atlas rating distribution has its own populated source', async () => {
  const kernel = client();
  const result = await kernel
    .subjects({ id: book.id })
    .ratings.get({ query: { question: QUESTION, population: [GLOBAL] } });
  expect(result.status).toBe(200);
  const [figure] = result.data!.figures;
  expect(figure?.count).toBe(922);
  expect(figure?.histogram?.filter((count) => count > 0)).toEqual([18, 47, 131, 346, 380]);
  expect(figure?.histogram?.reduce((sum, count) => sum + count, 0)).toBe(figure?.count!);
});

test('edition and series continuations retain statement identity, language and selected Realm', async () => {
  const initial = bookShowcasePage(book.id, 'editions', { locale: 'ja', realm: bookRealm });
  const first = leaf(initial, 'editions').body as { links: { subject: string; assertion: unknown }[]; next: string };
  const later = bookShowcasePage(book.id, 'editions', {
    locale: 'ja',
    realm: bookRealm,
    continuation: { node: 'editions', cursor: first.next },
  });
  const second = leaf(later, 'editions').body as typeof first;
  expect([...first.links, ...second.links].map((row) => row.subject)).toEqual(
    bookEditions.map((edition) => edition.id),
  );
  expect(new Set([...first.links, ...second.links].map((row) => JSON.stringify(row.assertion))).size).toBe(
    bookEditions.length,
  );
  expect(later.context).toEqual(initial.context);
  const edition = bookSubjectRead(first.links[2]!.subject, 'ja', initial.context!.id);
  expect(edition.subject.statements['schema:exampleOfWork']![0]!.value).toMatchObject({ content: book.id });
  const series = bookShowcasePage(bookSeries.id, 'contents');
  const volumes = leaf(series, 'series-works').body as {
    links: { subject: string; assertion: { qualifiers: unknown[] } }[];
  };
  expect(volumes.links[0]!.subject).toBe(book.id);
  expect(volumes.links[0]!.assertion.qualifiers).toMatchObject([{ value: { content: '1' } }]);
  expect(bookContents[0]!.statements['wdt:P361']![0]!.value).toMatchObject({ content: bookParts[0]!.id });
  expect(bookParts[0]!.statements['wdt:P361']![0]!.value).toMatchObject({ content: book.id });
});

test('the Atlas exact Contents return reads only its selected native relationship window', async () => {
  const kernel = client();
  const part = bookParts[0]!;
  const interludes = bookContents.filter(({ statements }) => {
    const value = statements['wdt:P361']![0]!.value;
    return value.type === 'value' && value.content === part.id;
  });
  const selected = await kernel.pages.$read.post({
    target: { subject: part.id, view: 'contents' },
    stream: 'parts',
  });
  expect(selected.status).toBe(200);
  const page = selected.data as ReturnType<typeof bookShowcasePage>;
  expect(page.streams).toEqual({
    entries: [
      { node: 'parts', property: 'wdt:P361', direction: 'inverse' },
      { node: 'episodes', property: 'schema:isPartOf', direction: 'inverse' },
    ],
    selected: 'parts',
  });
  expect(leaf(page, 'parts')).toMatchObject({
    status: 200,
    body: {
      links: interludes.map(({ id, statements }) => ({ subject: id, statement: statements['wdt:P361']![0]!.id })),
      next: null,
    },
  });
  expect(leaf(page, 'episodes')).toEqual({ status: 204, body: {} });

  const alternative = await kernel.pages.$read.post({
    target: { subject: part.id, view: 'contents' },
    stream: 'episodes',
  });
  const alternatePage = alternative.data as ReturnType<typeof bookShowcasePage>;
  expect(alternatePage.streams?.selected).toBe('episodes');
  expect(leaf(alternatePage, 'parts')).toEqual({ status: 204, body: {} });
  expect(leaf(alternatePage, 'episodes')).toMatchObject({ status: 200, body: { links: [], next: null } });
});

test('a failed editions leaf recovers through the ordinary route while reviews remain readable', async () => {
  selectBookShowcase('failure');
  const kernel = client();
  const first = await kernel.pages.$read.post({ target: { subject: book.id, view: 'editions' }, languages: ['en'] });
  expect(leaf(first.data as ReturnType<typeof bookShowcasePage>, 'editions').status).toBe(503);
  const reviews = await kernel.pages.$read.post({ target: { subject: book.id, view: 'reviews' }, languages: ['en'] });
  expect(leaf(reviews.data as ReturnType<typeof bookShowcasePage>, 'reviews').status).toBe(200);
  const retry = await kernel.pages.$read.post({ target: { subject: book.id, view: 'editions' }, languages: ['en'] });
  expect(leaf(retry.data as ReturnType<typeof bookShowcasePage>, 'editions').status).toBe(200);
});

test('member state and own score read back after writes, clear correctly and reject limited writes', async () => {
  selectBookShowcase();
  const kernel = client();
  const library = kernel.libraryEntries({ subjectId: book.id });
  const state = recordedBookState(2)!;
  expect((await library.put({ state }, { headers })).status).toBe(200);
  expect((await library.get({ headers })).data).toMatchObject({ libraryEntry: { subjectId: book.id, state } });
  const vote = kernel.subjects({ id: book.id }).ratings({ questionId: QUESTION }).vote;
  expect((await vote.put({ units: 19 }, { headers })).status).toBe(200);
  expect((await vote.get({ headers })).data).toMatchObject({ units: 19 });
  expect((await vote.delete(undefined, { headers })).status).toBe(204);
  expect((await vote.get({ headers })).status).toBe(404);
  selectBookShowcase('limited');
  expect((await vote.put({ units: 20 }, { headers })).status).toBe(403);
  expect((await vote.get({ headers })).data).toMatchObject({ units: 17 });
  expect((await library.put({ state }, { headers })).status).toBe(403);
});

test('fresh Book visits reset viewer data and retired cleanup cannot release the current fixture', async () => {
  const retireOld = prepareBookShowcase();
  const kernel = client();
  const vote = kernel.subjects({ id: book.id }).ratings({ questionId: QUESTION }).vote;
  await vote.put({ units: 20 }, { headers });
  await kernel.libraryEntries({ subjectId: book.id }).put({ state: recordedBookState(2)! }, { headers });
  const retireCurrent = prepareBookShowcase('limited');
  retireOld();
  expect((await vote.put({ units: 19 }, { headers })).status).toBe(403);
  expect((await vote.get({ headers })).data).toMatchObject({ units: 17 });
  expect((await kernel.libraryEntries({ subjectId: book.id }).get({ headers })).data).toMatchObject({
    libraryEntry: { state: recordedBookState(1)! },
  });
  retireCurrent();
  expect((await vote.put({ units: 19 }, { headers })).status).toBe(200);
});

test('an old request finishing after a fresh selection writes only to its retired Book visit', async () => {
  const kernel = client();
  for (const [path, body] of [
    [`/v1/subjects/${book.id}/ratings/${QUESTION}/vote`, { units: 20 }],
    [`/v1/libraryEntries/${book.id}`, { state: recordedBookState(2)! }],
  ] as const) {
    prepareBookShowcase();
    let finish!: (body: unknown) => void;
    const pendingBody = new Promise<unknown>((resolve) => {
      finish = resolve;
    });
    const request = new Request(`https://kernel.invalid${path}`, { method: 'PUT', headers });
    Object.defineProperty(request, 'json', { value: () => pendingBody });
    const route = routes.find(
      (route) => route.method === 'PUT' && route.path instanceof RegExp && route.path.test(path),
    )!;
    const pending = route.story!({ request, match: (route.path as RegExp).exec(path), recordings: {} });
    prepareBookShowcase();
    finish(body);
    expect(await pending).toMatchObject({ status: 200 });
    expect(
      (await kernel.subjects({ id: book.id }).ratings({ questionId: QUESTION }).vote.get({ headers })).data,
    ).toMatchObject({ units: 17 });
    expect((await kernel.libraryEntries({ subjectId: book.id }).get({ headers })).data).toMatchObject({
      libraryEntry: { state: recordedBookState(1)! },
    });
  }
});

test('Book library readback uses the requested locale independently of the preceding visit', async () => {
  const kernel = client();
  const library = kernel.libraryEntries({ subjectId: book.id });
  prepareBookShowcase('limited');
  prepareBookShowcase();
  const localizedHeaders = { ...headers, 'accept-language': 'ja' };
  const result = await library.get({ headers: localizedHeaders });
  expect(result.data).toMatchObject({
    libraryEntry: { subject: { id: book.id, label: { value: '借りた日々の地図帳', language: 'ja' } } },
  });
  expect((await library.put({ state: recordedBookState(2)! }, { headers: localizedHeaders })).data).toMatchObject({
    libraryEntry: { subject: { label: { language: 'ja' } }, state: recordedBookState(2)! },
  });
});
