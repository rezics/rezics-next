import { expect, test } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { readBookCandidates, readBookShelf, readSelectedBooks } from '@rezics/client/reading-shelf';
import { json, recordingClient } from './recording-client.ts';

const work = crypto.randomUUID();
const japanese = crypto.randomUUID();
const english = crypto.randomUUID();
const subjectIds = [japanese, english];
const language = 'en';
const property = 'schema:exampleOfWork';
const statement = (id: string, data_type: string, content: unknown) => ({
  id: crypto.randomUUID(),
  property: { id, data_type },
  value: { type: 'value', content },
  qualifiers: [],
  rank: 'normal',
});
const links = new Map(subjectIds.map((id) => [id, statement(property, 'wikibase-item', work)]));
const summary = (id: string) => ({
  id,
  type: id === work ? 'schema:Book' : 'bf:Instance',
  label: { language: 'en', value: 'One title' },
});
const freshness = { caught_up: true };
function identity(id: string) {
  const count = id === japanese ? 'rezics:characterCount' : 'schema:wordCount';
  const statements =
    id === work
      ? {}
      : {
          [property]: [links.get(id)],
          'schema:inLanguage': [statement('schema:inLanguage', 'string', id === japanese ? 'ja' : 'en')],
          [count]: [statement(count, 'quantity', { unit: '1', amount: id === japanese ? '+0' : '+18492' })],
        };
  return json(200, {
    subject: {
      id,
      type: summary(id).type,
      context: PAGE_GLOBAL_CONTEXT,
      statements,
      resolution: {},
      relationCounts: {},
    },
    summary: summary(id),
  });
}
function records(request: Request) {
  const { pathname, searchParams } = new URL(request.url);
  const [, , resource, id, kind] = pathname.split('/');
  const subjectId = searchParams.get('subjectId');
  if (resource === 'subjects' && id) {
    if (kind === 'relations')
      return json(200, {
        freshness,
        relations: [{ target: work, statement: links.get(id), summary: summary(work) }],
        next: null,
      });
    if (kind === 'links')
      return json(200, {
        freshness,
        links: subjectIds.map((subject) => ({
          property,
          subject,
          statement: links.get(subject)!.id,
          assertion: links.get(subject),
          summary: summary(subject),
        })),
        next: null,
      });
    return identity(id);
  }
  if (resource === 'libraryRecords')
    return json(200, {
      records:
        subjectId === english
          ? [
              {
                subjectId,
                subject: summary(subjectId),
                state: 'planned',
                revision: 1,
                incarnationId: crypto.randomUUID(),
              },
            ]
          : [],
      next: null,
    });
  if (resource === 'copies')
    return json(200, {
      copies:
        subjectId === japanese
          ? [
              {
                id: crypto.randomUUID(),
                subjectId,
                kind: 'physical',
                status: 'owned',
                revision: 1,
                purchase: null,
              },
            ]
          : [],
      next: subjectId === japanese ? 'more-copies' : null,
      purchased: subjectId === japanese,
    });
  if (resource === 'progressSessions')
    return json(200, { hasVersionHistory: false, progressSessions: [], next: null });
  if (resource === 'progressSessionDiscovery')
    return json(200, {
      viewerState: 'signed_in',
      next: null,
      progressSessions:
        subjectId === japanese
          ? ['completed', 'active', 'completed'].map((state) => ({
              subjectId,
              id: crypto.randomUUID(),
              state,
              versionSubjectId: null,
              allowedActions: { open: { allowed: true } },
            }))
          : [],
    });
  throw new Error('Unexpected ' + pathname);
}

test('a work keeps the recorded edition, rereads and an untouched translation separate', async () => {
  const { client, sent } = recordingClient(records, { headers: { authorization: 'Bearer reader' } });
  const page = await readBookShelf(client, { language, subjectId: japanese });
  expect(page.books.map((row) => row.subjectId)).toEqual([japanese, work, english]);
  expect(page.books[0]).toMatchObject({
    workId: work,
    owned: true,
    purchased: true,
    holdingsNext: 'more-copies',
    planned: false,
    languages: ['ja'],
    characterCount: 0,
    started: true,
    read: true,
  });
  expect(page.books[0]?.sessions?.map((row) => row.state)).toEqual(['completed', 'active', 'completed']);
  expect(page.books[2]).toMatchObject({
    workId: work,
    owned: false,
    purchased: false,
    planned: true,
    languages: ['en'],
    characterCount: null,
    read: false,
    started: false,
  });
  expect(sent.every((request) => request.headers.get('authorization') === 'Bearer reader')).toBe(true);
  expect(
    sent
      .filter((request) => request.url.includes('/copies?'))
      .every((request) => {
        const query = new URL(request.url).searchParams;
        return (
          query.get('view') === 'BASIC' && query.get('purchaseSummary') === 'true' && query.get('status') === 'owned'
        );
      }),
  ).toBe(true);
});

test('an edition only takes positive version evidence from the current work and keeps its own history list', async () => {
  const reading = {
    id: crypto.randomUUID(),
    subjectId: work,
    subject: summary(work),
    versionSubjectId: english,
    versionSubject: summary(english),
    state: 'active',
  };
  const { client, sent } = recordingClient((request) => {
    const { pathname, searchParams } = new URL(request.url);
    if (pathname.endsWith('/progressSessions'))
      return json(200, { hasVersionHistory: true, progressSessions: [], next: null });
    if (pathname.endsWith('/progressSessionDiscovery') && searchParams.get('subjectId') === work)
      return json(200, {
        viewerState: 'signed_in',
        progressSessions: [
          { ...reading, id: crypto.randomUUID(), versionSubjectId: japanese, versionSubject: summary(japanese), state: 'completed' },
          reading,
        ],
        next: 'older',
      });
    return records(request);
  });
  const selected = await readSelectedBooks(client, { language, subjectIds: [english] });
  expect(selected.books[0]).toMatchObject({
    subjectId: english, started: true, read: null, planned: true, sessions: [], sessionsNext: null,
  });
  const probes = sent.map((request) => new URL(request.url)).filter((url) => url.pathname.endsWith('/progressSessions'));
  expect(probes).toHaveLength(1);
  expect(Object.fromEntries(probes[0]!.searchParams)).toEqual({
    subjectId: english, view: 'BASIC', checkHistory: 'VERSION', limit: '6',
  });
});

test('an uncertain version check never certifies an edition as untouched', async () => {
  for (const reason of ['missing', 'changed', 'unlinked', 'hidden', 'older']) {
    const { client } = recordingClient((request) => {
      const { pathname, searchParams } = new URL(request.url);
      if (pathname.endsWith('/relations') && reason === 'unlinked') return json(503, {});
      if (pathname.endsWith('/progressSessions'))
        return json(200, {
          ...(reason !== 'missing' && { hasVersionHistory: reason !== 'changed' }),
          progressSessions: reason === 'changed' ? [{ subjectId: english, id: crypto.randomUUID(), state: 'active' }] : [],
          next: null,
        });
      if (pathname.endsWith('/progressSessionDiscovery') && searchParams.get('subjectId') === work)
        return json(200, {
          viewerState: 'signed_in',
          progressSessions: reason === 'older' ? [] : [{
            subjectId: work, subject: summary(work), state: 'completed', versionSubjectId: english,
            versionSubject: reason === 'hidden' ? null : summary(english),
          }],
          next: reason === 'older' ? 'more' : null,
        });
      return records(request);
    });
    const page = await readSelectedBooks(client, { language, subjectIds: [english] });
    expect(page.books[0]).toMatchObject({ read: null, started: null, sessions: [] });
  }
});

test('denied status and partial history stay unknown, and a failed work lookup keeps the exact edition', async () => {
  const { client, sent } = recordingClient((request) => {
    const { pathname } = new URL(request.url);
    if (pathname.endsWith('/relations')) return json(503, {});
    if (pathname.endsWith('/libraryRecords') || pathname.endsWith('/copies')) return json(403, {});
    if (pathname.endsWith('/progressSessionDiscovery'))
      return json(200, { viewerState: 'signed_in', progressSessions: [], next: 'older' });
    return records(request);
  });
  const page = await readSelectedBooks(client, { language, subjectIds: [english, english] });
  expect(page.books).toHaveLength(2);
  expect(page.books[0]).toMatchObject({
    subjectId: english,
    workId: null,
    entryKnown: false,
    owned: null,
    purchased: null,
    read: null,
    started: null,
    sessionsNext: 'older',
  });
  expect(sent).toHaveLength(5);
  await expect(readSelectedBooks(client, { language, subjectIds: Array(7).fill(english) })).rejects.toMatchObject({
    status: 400,
  });
  expect(sent).toHaveLength(5);
});

test('one empty candidate window can continue with its own cursor without leaking it into child reads', async () => {
  const { client, sent } = recordingClient((request) => {
    const { searchParams, pathname } = new URL(request.url);
    if (pathname.endsWith('/libraryRecords')) {
      const after = searchParams.get('cursor');
      return json(200, {
        records: after
          ? [{ subjectId: english, state: 'planned', subject: summary(english), revision: 1 }]
          : [{ subjectId: english, state: 'planned', subject: summary(work) }],
        next: after ? null : 'more',
      });
    }
    return records(request);
  });
  expect(await readBookCandidates(client, { language })).toEqual({ books: [], next: 'more', unavailable: 1 });
  expect(sent).toHaveLength(1);
  expect((await readBookCandidates(client, { language, cursor: 'more' })).books).toMatchObject([
    { subjectId: english, planned: true },
  ]);
  expect(sent.filter((row) => new URL(row.url).searchParams.has('cursor'))).toHaveLength(1);
});
