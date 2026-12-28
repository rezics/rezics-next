import { expect, test } from 'bun:test';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { emptyReadingPlan } from '@rezics/operations/reading-choice';
import { mergeReadingChoices, readReadingChoices, startReadingChoices } from '../src/reading-choice.ts';
import { readChoiceSource } from '../src/reading-sources.ts';
import { json, recordingClient } from './recording-client.ts';

const language = 'en';
const work = crypto.randomUUID();
const series = crypto.randomUUID();
const later = crypto.randomUUID();
const freshness = { caught_up: true };
const cover = {
  media: crypto.randomUUID(),
  width: 240,
  height: 320,
  placeholder: { thumbhash: '', color: '#000000' },
  variants: [],
  focalPoint: null,
  credit: {
    rightsHolder: 'Studio',
    via: { name: 'Studio', url: 'https://example.test/studio' },
    license: 'CC0',
    obligations: [],
  },
};

function subject(id: string, type = 'schema:Book', statements: Record<string, unknown> = {}) {
  return json(200, {
    summary: { id, type, cover },
    subject: {
      id,
      type,
      context: PAGE_GLOBAL_CONTEXT,
      labels: { en: 'Estuary' },
      statements,
      resolution: {},
      relationCounts: {},
    },
  });
}

function membership(position: number) {
  return {
    id: crypto.randomUUID(),
    property: { id: 'wdt:P179', data_type: 'wikibase-item' },
    rank: 'normal',
    value: { type: 'value', content: series },
    qualifiers: [
      {
        property: { id: 'schema:position', data_type: 'string' },
        value: { type: 'value', content: String(position) },
      },
    ],
  };
}

function volume(id: string, position: number) {
  const assertion = membership(position);
  return {
    subject: id,
    type: 'schema:Book',
    statement: assertion.id,
    property: assertion.property.id,
    assertion,
    summary: { id, type: 'schema:Book' },
  };
}

test('a sparse series window keeps the exact ordinal and then resumes the next membership', async () => {
  const input = { source: { kind: 'series', id: work }, language } as const;
  const reference = membership(4);
  const forward = (statement = reference) =>
    json(200, {
      relations: [{ statement, target: series, summary: { id: series, type: 'schema:BookSeries' } }],
      freshness,
      next: 'another series',
    });
  const { client, sent } = recordingClient([
    subject(work),
    forward(),
    json(200, { links: [], freshness, next: 'ties/+?=%2F' }),
    subject(work),
    forward(),
    json(200, {
      links: [volume(later, 5), volume(crypto.randomUUID(), 6)],
      freshness,
      next: 'more later volumes',
    }),
    subject(later),
    subject(work),
    json(200, { relations: [], freshness, next: null }),
  ]);
  const first = await readChoiceSource(client, input);
  expect(first.books).toEqual([]);
  expect(new URL(sent[2]!.url).searchParams.get('position')).toBe('5');

  const second = await readChoiceSource(client, { ...input, cursor: first.next! });
  expect(second.books.map((book) => book.subjectId)).toEqual([later]);
  const query = new URL(sent[5]!.url).searchParams;
  expect(query.get('cursor')).toBe('ties/+?=%2F');
  expect(query.has('position')).toBe(false);

  expect((await readChoiceSource(client, { ...input, cursor: second.next! })).next).toBeNull();
  expect(new URL(sent[8]!.url).searchParams.get('cursor')).toBe('another series');

  const changed = recordingClient([subject(work), forward(membership(7))]);
  await expect(readChoiceSource(changed.client, { ...input, cursor: first.next! })).rejects.toMatchObject({
    status: 409,
  });
  expect(changed.sent).toHaveLength(2);
});

test('a start at a missing volume cannot suggest the next disclosed book', async () => {
  const { client, sent } = recordingClient([
    subject(series, 'schema:BookSeries'),
    json(200, { links: [volume(later, 3)], freshness, next: 'more' }),
  ]);
  const page = await readChoiceSource(client, { source: { kind: 'series', id: series, after: 1 }, language });
  expect(page).toEqual({ books: [], unavailable: 0, next: null });
  expect(sent).toHaveLength(2);
});

test('stalled uses exact active sessions and the last subject activity, preserving Continue preparation', async () => {
  const input = { source: { kind: 'stalled' }, language } as const;
  const old = new Date(Date.now() - 31 * 86400000).toISOString();
  const session = {
    id: crypto.randomUUID(),
    state: 'active',
    subjectId: work,
    versionSubjectId: later,
    startedAt: old,
  };
  const row = (id: string) => ({
    subjectId: id,
    subject: { id, type: 'schema:Book' },
    lastActivityAt: old,
    activeProgressSession: { ...session, id: crypto.randomUUID(), subjectId: id },
  });
  const { client, sent } = recordingClient(
    [
      json(202, { preparing: true }, { 'X-Rezics-Continue-Cursor': 'scan/+?=%2F', 'Retry-After': '7' }),
      json(200, {
        subjects: [
          { ...row(crypto.randomUUID()), activeProgressSession: null },
          { ...row(crypto.randomUUID()), lastActivityAt: new Date().toISOString() },
          { ...row(crypto.randomUUID()), activeProgressSession: { ...session, subjectId: later } },
          row(work),
        ],
        next: 'more',
      }),
      subject(work),
    ],
    { headers: { authorization: 'Bearer test-only' } },
  );
  const first = await readChoiceSource(client, input);
  expect(first).toEqual({ books: [], unavailable: 0, next: 'scan/+?=%2F', retryAfterSeconds: 7 });
  const next = await readChoiceSource(client, { ...input, cursor: first.next! });
  expect(new URL(sent[1]!.url).searchParams.get('cursor')).toBe(first.next);
  expect(next).toMatchObject({ books: [{ subjectId: work, started: true, read: null }], unavailable: 1, next: 'more' });
  expect(next.books).toHaveLength(1);
  expect(sent.every((call) => call.headers.get('authorization') === 'Bearer test-only')).toBeTrue();
  expect(sent).toHaveLength(3);
});

test('mixed lists preserve sparse pages and repeated positions without exposing notes or reading private facts', async () => {
  const input = { source: { kind: 'collection', id: crypto.randomUUID() }, language } as const;
  const item = { target: { family: 'subject', id: work }, subjectId: work, note: 'private note' };
  const { client, sent } = recordingClient([
    json(200, { members: [{ target: { family: 'post', id: later }, subjectId: null }], next: 'positions' }),
    json(200, {
      members: [
        { ...item, id: 'a' },
        { ...item, id: 'b' },
      ],
      next: null,
    }),
    subject(work),
  ]);
  const opening = await readChoiceSource(client, input);
  expect(opening).toEqual({ books: [], unavailable: 0, next: 'positions' });
  const page = await readChoiceSource(client, { ...input, cursor: opening.next! });
  expect(page.books.map((book) => book.subjectId)).toEqual([work, work]);
  expect(page.books[0]).toMatchObject({ workTitle: 'Estuary', cover });
  expect(JSON.stringify(page)).not.toContain(item.note);
  expect(new URL(sent[1]!.url).searchParams.get('view')).toBe('BASIC');
  expect(sent).toHaveLength(3);
});

test('a preparing dynamic collection retries the same selection without inventing a new position', async () => {
  const input = { source: { kind: 'collection', id: crypto.randomUUID() }, language, cursor: 'page2' } as const;
  const { client, sent } = recordingClient([
    json(202, { preparing: true }, { 'Retry-After': '3' }),
    json(200, { members: [{ kind: 'dynamic', subjectId: work }], next: null }),
    subject(work),
  ]);
  await expect(readChoiceSource(client, input)).rejects.toMatchObject({ status: 202, retryAfterSeconds: 3 });
  expect((await readChoiceSource(client, input)).books[0]?.subjectId).toBe(work);
  expect(sent[1]?.url).toBe(sent[0]?.url);
});

test('a catalogue hit uses exact edition metadata and makes no implicit owner reads', async () => {
  const { client, sent } = recordingClient([
    json(200, { subjects: [{ id: later, type: 'bf:Instance' }], next: 'more' }),
    subject(later, 'bf:Instance'),
  ]);
  const page = await readChoiceSource(client, { source: { kind: 'catalogue', query: 'Estuary' }, language });
  expect(page.books[0]).toMatchObject({
    subjectId: later,
    workId: null,
    planned: null,
    owned: null,
    purchased: null,
    read: null,
    started: null,
    languages: null,
  });
  expect(await sent[0]!.json()).toMatchObject({
    text: 'Estuary',
    filter: { type: { in: ['schema:Book', 'bf:Instance'] } },
  });
  expect(sent).toHaveLength(2);
});

test('an explicit private overlay reads each exact list subject once and cannot forward an outer cursor to a child', async () => {
  const source = { kind: 'collection', id: crypto.randomUUID() } as const;
  const member = { subjectId: work, target: { family: 'subject', id: work } };
  const { client, sent } = recordingClient((request) => {
    const { pathname } = new URL(request.url);
    if (pathname.endsWith('/members'))
      return json(200, {
        members: [member, { ...member, subjectId: later }, member],
        next: 'another',
      });
    if (pathname.endsWith('/' + work)) return subject(work);
    if (pathname.endsWith('/libraryRecords')) return json(200, { records: [], next: null });
    if (pathname.endsWith('/copies'))
      return json(200, {
        copies: [
          {
            id: crypto.randomUUID(),
            subjectId: work,
            status: 'owned',
            purchase: 'other',
            kind: 'physical',
            source: 'Private shop',
            note: 'Gift',
          },
        ],
        next: null,
      });
    if (pathname.endsWith('/progressSessionDiscovery'))
      return json(200, { viewerState: 'signed_in', progressSessions: [], next: null });
    throw new Error('Unexpected private lookup');
  });
  const page = await readChoiceSource(client, { source, language, cursor: 'prior', includeLibrary: true });
  expect(page.next).toBe('another');
  expect(page.unavailable).toBe(1);
  expect(page.books.map((book) => book.subjectId)).toEqual([work, work]);
  expect(page.books[0]).toMatchObject({ owned: true, purchased: false, planned: false, started: false, read: false });
  expect(JSON.stringify(page)).not.toContain('Private shop');
  expect(JSON.stringify(page)).not.toContain('Gift');
  expect(page.books[0]).not.toHaveProperty('holdings');
  expect(sent).toHaveLength(5);
  for (const request of sent.slice(1)) {
    const { pathname, searchParams } = new URL(request.url);
    expect(searchParams.has('cursor')).toBeFalse();
    expect(pathname.endsWith('/' + work) || searchParams.get('subjectId') === work).toBeTrue();
  }
});

test('an edition withheld during a private recheck cannot fall back to an earlier title', async () => {
  const property = 'schema:exampleOfWork';
  const statement = {
    id: crypto.randomUUID(),
    property: { id: property, data_type: 'wikibase-item' },
    rank: 'normal',
    value: { type: 'value', content: work },
    qualifiers: [],
  };
  const edition = { id: later, type: 'bf:Instance' };
  const { client, sent } = recordingClient([
    subject(work),
    json(200, {
      links: [
        {
          property,
          subject: later,
          statement: statement.id,
          type: edition.type,
          summary: edition,
          assertion: statement,
        },
      ],
      freshness,
      next: 'other editions',
    }),
    subject(later, edition.type, { [property]: [statement] }),
    json(200, {
      relations: [{ target: work, summary: { id: work, type: 'schema:Book' }, statement }],
      freshness,
      next: null,
    }),
    json(404, {}),
  ]);
  const page = await readChoiceSource(client, {
    source: { kind: 'editions', id: work },
    language,
    includeLibrary: true,
  });
  expect(page).toEqual({ books: [], unavailable: 1, next: 'other editions' });
  expect(sent).toHaveLength(5);
});

test('automatic continuation checks both finish sources and releases only proven unstarted volumes', async () => {
  const input = { source: { kind: 'continuations' }, language } as const;
  const sessionOnly = crypto.randomUUID();
  const paused = crypto.randomUUID();
  const uncertain = crypto.randomUUID();
  const membershipRow = membership(1);
  const holding = crypto.randomUUID();
  const status = (id: string, state: string) => ({
    subjectId: id,
    subject: { id, type: 'schema:Book' },
    state,
    revision: 1,
  });
  const { client, sent } = recordingClient((request) => {
    const { pathname, searchParams: query } = new URL(request.url);
    const selected = query.get('subjectId');
    if (pathname === '/v1/libraryRecords') {
      if (selected === uncertain) return json(403, {});
      const records = selected ? (selected === paused ? [status(paused, 'paused')] : []) : [status(work, 'completed')];
      return json(200, { records, next: null });
    }
    if (pathname === '/v1/progressSessionDiscovery') {
      const progressSessions = selected ? [] : [{ ...status(sessionOnly, 'completed'), id: crypto.randomUUID() }];
      return json(200, { viewerState: 'signed_in', progressSessions, next: null });
    }
    if (pathname === '/v1/copies')
      return json(200, {
        copies: [{ subjectId: selected, status: 'owned', purchase: null, kind: 'print', id: holding }],
        next: null,
      });
    if (pathname.endsWith('/relations'))
      return json(200, {
        relations: [{ statement: membershipRow, target: series, summary: { id: series, type: 'schema:BookSeries' } }],
        freshness,
        next: null,
      });
    if (pathname.endsWith('/links'))
      return json(200, { links: [volume(uncertain, 2), volume(paused, 2), volume(later, 2)], freshness, next: null });
    return subject(pathname.split('/').at(-1)!);
  });
  const first = await readChoiceSource(client, input);
  expect(first.books.map((book) => book.subjectId)).toEqual([later]);
  expect(first).toMatchObject({
    unavailable: 1,
    books: [
      { read: false, started: false, owned: true, purchased: null, reference: { subjectId: work, title: 'Estuary' } },
    ],
  });
  expect(JSON.stringify(first)).not.toContain(holding);
  const second = await readChoiceSource(client, { ...input, cursor: first.next! });
  expect(second.books[0]?.reference?.subjectId).toBe(sessionOnly);
  expect(second.next).toBeNull();
  const sources = sent
    .map((request) => new URL(request.url))
    .filter((url) => url.searchParams.get('state') === 'completed');
  expect(sources.map((source) => source.pathname)).toEqual(['/v1/libraryRecords', '/v1/progressSessionDiscovery']);
});

test('a repeated completion retires the same next volume if it has since been started', async () => {
  const selection = { source: { kind: 'continuations' }, language, plan: emptyReadingPlan() } as const;
  const viewer = { accountId: crypto.randomUUID() };
  const completed = { subjectId: work, subject: { id: work, type: 'schema:Book' }, state: 'completed' };
  const paused = { subjectId: later, subject: { id: later, type: 'schema:Book' }, state: 'paused', revision: 1 };
  const reference = membership(1);
  const nextVolume = volume(later, 2);
  let started = false;
  const { client, sent } = recordingClient((request) => {
    const { pathname, searchParams } = new URL(request.url);
    const exact = searchParams.get('subjectId') === later;
    if (pathname.endsWith('/libraryRecords'))
      return json(200, { records: exact ? (started ? [paused] : []) : [completed], next: null });
    if (pathname.endsWith('/progressSessionDiscovery')) {
      const progressSessions = exact ? [] : [{ ...completed, id: crypto.randomUUID() }];
      return json(200, { viewerState: 'signed_in', progressSessions, next: null });
    }
    if (pathname.endsWith('/copies')) return json(200, { copies: [], next: null });
    if (pathname.endsWith('/relations'))
      return json(200, {
        relations: [{ statement: reference, target: series, summary: { id: series, type: 'schema:BookSeries' } }],
        freshness,
        next: null,
      });
    if (pathname.endsWith('/links')) return json(200, { links: [nextVolume], freshness, next: null });
    if (pathname.endsWith('/readingSignals')) return json(404, {});
    return subject(pathname.split('/').at(-1)!);
  });
  const first = mergeReadingChoices(startReadingChoices(), await readReadingChoices(client, selection, viewer));
  expect(first.matches.map((row) => row.book.subjectId)).toEqual([later]);
  started = true;
  const repeated = await readReadingChoices(client, { ...selection, cursor: first.cursor! }, viewer);
  expect(repeated.examinedSubjects).toEqual([later]);
  expect(mergeReadingChoices(first, repeated)).toMatchObject({
    matches: [],
    uncertain: [],
    examined: 1,
    unavailable: 0,
    rejected: 0,
    ended: true,
  });
  expect(sent.filter((request) => new URL(request.url).pathname.endsWith('/readingSignals'))).toHaveLength(1);
});
