import { expect, test } from 'bun:test';
import { rezicsAgent } from '@rezics/client/agent';
import {
  assessReadingChoice,
  mergeReadingChoices,
  previewFacts,
  readingChoiceAlternates,
  shortlist,
  startReadingChoices,
  type ChoiceBook,
  type ReadingChoicePage,
} from '@rezics/client/reading-choice';
import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { emptyReadingPlan, type ReadingPlan } from '@rezics/operations/reading-choice';
import type { ReadingSignals } from '@rezics/operations/reading-signals';
import { json } from './recording-client.ts';
import { agentAccount } from './agent-token.ts';

const work = '01951e0a-0001-7000-8000-000000000001';
const imported = '01951e0a-0001-7000-8000-000000000002';
const edition = '01951e0a-0001-7000-8000-000000000003';

// Lighthearted, in Chinese, at most 200,000 characters, no tragedy.
// A purchased copy and a book not yet started are preferences.
const plan: ReadingPlan = {
  ...emptyReadingPlan(),
  language: 'zh',
  maxCharacters: 200_000,
  moods: ['lighthearted'],
  avoid: ['tragedy'],
  owned: 'any',
  purchased: 'prefer',
  unread: 'prefer',
};
const book: ChoiceBook = {
  subjectId: edition,
  type: 'bf:Instance',
  title: 'Estuary',
  workId: work,
  workTitle: 'Estuary',
  cover: null,
  languages: ['zh-Hant'],
  characterCount: 200_000,
  planned: true,
  owned: true,
  purchased: true,
  started: false,
  read: false,
};
const signals: ReadingSignals = {
  subjectId: edition,
  readers: 5,
  moods: [{ value: 'lighthearted', count: 3 }],
  pace: [],
  difficulty: [],
  focus: [],
  dnfReason: [],
  warnings: [],
  noWarnings: 2,
  creator: null,
};

test('a repeated placement can retire a suggestion and a sparse cursor cycle cannot run forever', () => {
  const sparse: ReadingChoicePage = {
    matches: [],
    uncertain: [],
    examinedSubjects: [],
    rejected: 0,
    unavailable: 0,
    exclusions: {},
    next: 'a',
  };
  const first = mergeReadingChoices(startReadingChoices(), {
    ...sparse,
    matches: [assessReadingChoice(book, signals, plan).evidence],
    examinedSubjects: [edition],
  });
  const second = mergeReadingChoices(first, { ...sparse, next: 'b' });
  expect(second.matches).toHaveLength(1);
  expect(() => mergeReadingChoices(second, sparse)).toThrow();
  const latest = mergeReadingChoices(second, {
    ...sparse,
    examinedSubjects: [edition],
    rejected: 1,
    exclusions: { warnings: 1 },
    next: null,
  });
  expect(latest).toMatchObject({ matches: [], ended: true, rejected: 1, examined: 2 });
  expect(() => mergeReadingChoices(latest, sparse)).toThrow();
});

test('the inclusive limit admits the final character, and a later unstarted purchased edition displaces a lower preference', () => {
  const atLimit = assessReadingChoice(book, signals, plan);
  expect(atLimit.rejected).toEqual([]);
  expect(atLimit.evidence).toMatchObject({ missing: [], preferred: ['purchased', 'unread'], warningSource: 'readers' });
  expect(assessReadingChoice({ ...book, characterCount: 200_001 }, signals, plan).rejected).toEqual(['length']);
  const other = [work, imported, crypto.randomUUID()].map((subjectId) => {
    const seen = assessReadingChoice(
      { ...book, subjectId, owned: null, purchased: null, started: true, read: false },
      { ...signals, subjectId },
      plan,
    );
    expect(seen.rejected).toEqual([]);
    expect(seen.evidence.preferred).toEqual([]);
    return seen.evidence;
  });
  const selected = shortlist(other, [atLimit.evidence, atLimit.evidence], 3);
  expect(selected.map((row) => row.book.subjectId)).toEqual([edition, work, imported]);
});

test('a later purchased edition leads its work while same-title alternatives cannot crowd out other works', () => {
  const candidate = (workId: string | null, purchased: boolean) => {
    const subjectId = crypto.randomUUID();
    return assessReadingChoice(
      { ...book, subjectId, workId, purchased, workTitle: workId ? book.title : null },
      { ...signals, subjectId },
      plan,
    ).evidence;
  };
  const earlier = Array.from({ length: 5 }, () => candidate(work, false));
  const purchase = candidate(work, true);
  const others = [candidate(crypto.randomUUID(), false), candidate(null, false), candidate(null, false)];
  const selected = shortlist(earlier, [purchase, ...others]);
  expect(selected).toEqual([purchase, ...others, earlier[0]!]);
  expect(readingChoiceAlternates(selected).get(earlier[0]!.book.subjectId)).toEqual(purchase.book);
  expect(earlier[0]!.preferred).toEqual(['unread']);
  const last = candidate(crypto.randomUUID(), false);
  expect(shortlist(selected, [last])).toEqual([purchase, ...others, last]);
});

test('an owned gift and an unanswered purchase question have different outcomes under a purchase requirement', () => {
  const required: ReadingPlan = { ...plan, purchased: 'require' };
  const gift = { ...book, purchased: false };
  expect(assessReadingChoice(gift, signals, required).rejected).toEqual(['purchased']);
  expect(assessReadingChoice({ ...book, purchased: null }, signals, required).evidence.missing).toEqual(['purchased']);
  const optional = assessReadingChoice(gift, signals, plan);
  expect(optional.rejected).toEqual([]);
  expect(optional.evidence.preferred).toEqual(['unread']);
});

test('missing facts and votes for a sibling edition cannot satisfy strict conditions', () => {
  const unknown = assessReadingChoice(
    { ...book, languages: null, characterCount: null, owned: null, purchased: null, started: null, read: false },
    { ...signals, subjectId: work },
    { ...plan, owned: 'require', purchased: 'require', unread: 'require' },
  );
  expect(unknown.rejected).toEqual([]);
  expect(unknown.evidence.signals).toBeNull();
  expect(new Set(unknown.evidence.missing)).toEqual(
    new Set(['language', 'length', 'mood', 'warnings', 'owned', 'purchased', 'unread']),
  );
  const started = assessReadingChoice({ ...book, read: false, started: true }, signals, { ...plan, unread: 'require' });
  expect(started.rejected).toEqual(['unread']);
  const tied = assessReadingChoice(
    book,
    {
      ...signals,
      pace: [
        { value: 'fast', count: 1 },
        { value: 'slow', count: 1 },
      ],
    },
    { ...plan, pace: 'fast' },
  );
  expect(tied.evidence.missing).toEqual(['pace']);
});

test('a tragedy report from either side wins over an explicit all-clear, and unrelated warnings alone prove nothing', () => {
  const conflict = { warning: 'tragedy', intensity: 'mention' } as const;
  const reader = { ...signals, creator: { warnings: [] }, warnings: [{ ...conflict, count: 1 }] };
  const creator = { ...signals, creator: { warnings: [conflict] } };
  for (const facts of [reader, creator]) {
    const result = assessReadingChoice(book, facts, plan);
    expect(result.rejected).toEqual(['warnings']);
    expect(result.evidence.warningSource).toBeNull();
  }
  const other: ReadingSignals = {
    ...signals,
    noWarnings: 0,
    warnings: [{ warning: 'violence', intensity: 'moderate', count: 1 }],
  };
  expect(assessReadingChoice(book, other, plan).evidence.missing).toEqual(['warnings']);
  const clear = assessReadingChoice(
    { ...book, reference: { subjectId: imported, title: 'A private finish' } },
    { ...signals, noWarnings: 0, creator: { warnings: [] } },
    plan,
  );
  expect(clear.evidence.warningSource).toBe('creator');
  expect(previewFacts(clear.evidence)).toEqual({
    title: book.title,
    languages: book.languages,
    characterCount: 200_000,
    moods: ['lighthearted'],
    pace: null,
    difficulty: null,
    focus: [],
  });
});

test('a guest agent cannot turn a catalogue request into an account read or route a plan to a provider', async () => {
  const sent: Request[] = [];
  const agent = rezicsAgent({
    topics: ['reading'],
    origin: 'https://kernel.test',
    fetch: (async (input, init) => {
      sent.push(new Request(input, init));
      throw new Error('Unexpected request');
    }) as typeof fetch,
  });
  const selection = { plan, language: 'zh-Hans', source: { kind: 'catalogue' } };
  const { operations } = (await agent.call('rezics_capabilities', { tool: 'reading_choices' })) as {
    operations: string[];
  };
  expect(operations).toContain('subject.search');
  expect(operations).not.toContain('library_record.list');
  expect(operations).not.toContain('progress_session.discovery');
  for (const privateRequest of [
    { ...selection, includeLibrary: true },
    { ...selection, source: { kind: 'continuations' } },
    { ...selection, source: { kind: 'stalled' } },
    { ...selection, source: { kind: 'shelf' } },
    { ...selection, plan: { ...plan, provider: 'untrusted' } },
    { ...selection, accountId: crypto.randomUUID() },
  ])
    await expect(agent.call('reading_choices', privateRequest)).rejects.toThrow();
  await expect(agent.call('reading_taste', { year: 2024 })).rejects.toThrow('disabled');
  expect(sent).toHaveLength(0);
});

test('the agent bookshelf keeps status-only imports, completed sessions and a purchased edition on distinct subjects', async () => {
  const sessionId = crypto.randomUUID();
  const copyId = crypto.randomUUID();
  const summary = (id: string) => ({
    id,
    type: id === work ? 'schema:Book' : 'bf:Instance',
    label: { value: 'Estuary', language: 'en' },
  });
  const entry = (subjectId: string, state: string | null) => ({
    subjectId,
    state,
    subject: summary(subjectId),
    revision: 1,
  });
  const fact = (id: string, data_type: string, content: unknown) => ({
    id: crypto.randomUUID(),
    property: { id, data_type },
    value: { type: 'value', content },
    qualifiers: [],
    rank: 'normal',
  });
  const link = 'schema:exampleOfWork';
  const claims = new Map([imported, edition].map((id) => [id, fact(link, 'wikibase-item', work)]));
  const requests: Request[] = [];
  let expired = false;
  let busy = false;
  function reply(request: Request) {
    const { pathname, searchParams } = new URL(request.url);
    const subjectId = searchParams.get('subjectId');
    if (pathname === '/v1/libraryRecords')
      return json(200, {
        records: [entry(imported, 'completed'), entry(work, null), entry(edition, 'planned')],
        next: null,
      });
    if (busy && pathname === '/v1/copies') return json(429, {}, { 'Retry-After': '8' });
    if (pathname === '/v1/copies')
      return json(200, {
        copies:
          subjectId === edition
            ? [
                {
                  id: copyId,
                  subjectId,
                  kind: 'physical',
                  status: 'owned',
                  purchase: 'purchased',
                  source: 'Private seller',
                  note: 'Private receipt',
                },
              ]
            : [],
        next: null,
      });
    if (pathname === '/v1/progressSessions')
      return json(200, { hasVersionHistory: subjectId === edition, progressSessions: [], next: null });
    if (pathname === '/v1/progressSessionDiscovery')
      return json(200, {
        viewerState: 'signed_in',
        progressSessions:
          subjectId === work
            ? [
                {
                  id: sessionId,
                  subjectId,
                  subject: summary(work),
                  versionSubjectId: edition,
                  versionSubject: summary(edition),
                  state: 'completed',
                  allowedActions: { open: { allowed: true } },
                },
              ]
            : [],
        next: null,
      });
    const [, , kind, id, child] = pathname.split('/');
    if (kind !== 'subjects' || !id) throw new Error('Unexpected request');
    if (child === 'readingSignals') return expired ? json(401, {}) : json(200, { ...signals, subjectId: id });
    if (child === 'relations')
      return json(200, {
        relations: [{ target: work, statement: claims.get(id), summary: summary(work) }],
        freshness: { caught_up: true },
        next: null,
      });
    if (child) throw new Error('Unexpected subject request');
    const statements = {
      ...(claims.has(id) && { [link]: [claims.get(id)] }),
      'schema:inLanguage': [fact('schema:inLanguage', 'string', 'zh-Hans')],
      'rezics:characterCount': [fact('rezics:characterCount', 'quantity', { amount: '+200000', unit: '1' })],
    };
    return json(200, {
      summary: summary(id),
      subject: {
        id,
        type: summary(id).type,
        context: PAGE_GLOBAL_CONTEXT,
        statements,
        resolution: {},
        relationCounts: {},
      },
    });
  }
  const account = agentAccount();
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    topics: ['reading'],
    ...account,
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      requests.push(request);
      return reply(request);
    }) as typeof fetch,
  });
  const selection = { source: { kind: 'shelf' }, language: 'zh-Hans', plan };
  expect(await agent.call('rezics_capabilities', { tool: 'reading_choices' })).toMatchObject({
    operations: expect.arrayContaining(['library_record.list', 'progress_session.discovery', 'copy.list']),
  });
  const result = await agent.call('reading_choices', selection);
  expect(result).toMatchObject({
    matches: [
      { book: { subjectId: imported, workId: work, read: true, owned: false, purchased: false }, preferred: [] },
      { book: { subjectId: work, read: true, started: true }, preferred: [] },
      {
        book: { subjectId: edition, workId: work, read: true, started: true, owned: true, purchased: true },
        preferred: ['purchased'],
      },
    ],
    uncertain: [],
    unavailable: 0,
    next: null,
  });
  expect(JSON.stringify(result)).not.toContain(copyId);
  expect(JSON.stringify(result)).not.toContain(sessionId);
  expect(JSON.stringify(result)).not.toContain('Private seller');
  expect(JSON.stringify(result)).not.toContain('Private receipt');
  expect(
    requests.every(
      (request) => request.method === 'GET' && request.headers.get('authorization') === 'Bearer ' + account.token,
    ),
  ).toBeTrue();
  requests.length = 0;
  busy = true;
  await expect(agent.call('reading_choices', selection)).rejects.toThrow('Wait before repeating');
  const window = requests.filter((request) => new URL(request.url).pathname === '/v1/copies');
  expect(window.length).toBeGreaterThan(0);
  expect(window.every((request) => request.signal.aborted)).toBeTrue();
  expect(requests.some((request) => request.url.includes('/readingSignals'))).toBeFalse();
  busy = false;
  expired = true;
  await expect(agent.call('reading_choices', selection)).rejects.toThrow('access');
});
