import { expect, test } from 'bun:test';
import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/auth-contract';
import { rezicsAgent } from '@rezics/client/agent';
import { emptyReadingPlan } from '@rezics/operations/reading-choice';
import type { ReadingObservation } from '@rezics/operations/reading-report';
import { json } from './recording-client.ts';
import { agentAccount } from './agent-token.ts';

function paired(scopes: string[], reply: (request: Request) => Response) {
  const sent: Request[] = [];
  const agent = rezicsAgent({
    topics: ['reading', 'library'],
    access: 'publish',
    host: { authorize: () => true },
    personalSession: {
      origin: 'https://kernel.test',
      accountId: Bun.randomUUIDv7(),
      clientId: PERSONAL_AGENT_CLIENT_ID,
      sessionId: crypto.randomUUID(),
      expiresAt: Date.now() + 60_000,
      scopes,
      isActive: () => true,
      allows: (id) => personalAgentAllows(scopes, id),
      fetch: (async (input, init) => {
        const request = new Request(input, init);
        sent.push(request);
        return reply(request);
      }) as typeof fetch,
    },
  });
  return { agent, sent };
}

const activity = { year: 2026, cohort: 'read', detail: 'activity' };
const finish: ReadingObservation = {
  key: 'private-equality-key',
  title: null,
  editionCaption: null,
  purchased: null,
  repetition: null,
  comparison: null,
  month: 1,
  day: 9,
  score: 0,
  pages: '9007199254740992.75',
  seconds: '0',
  percent: null,
  totalPages: null,
  dimensions: null,
  feedback: null,
};
const report = { ...activity, revision: 'a', rows: [finish], examined: 1, unsupported: 0, next: null };

test('a private report checks both optional grants before dispatch, even on a combined comparison', async () => {
  const progress = 'agent_progress:read';
  const library = 'agent_library:read';
  const ratings = 'agent_ratings:read';
  const combined = { ...activity, cohort: 'owned', scores: 'compare' };
  const basic = paired([progress], () => json(200, report));
  for (const extra of [{ cohort: 'planned' }, { cohort: 'owned' }, { scores: 'compare' }])
    await expect(basic.agent.call('reading_report', { selection: { ...activity, ...extra } })).rejects.toThrow(
      'grants',
    );
  expect(basic.sent).toHaveLength(0);
  const matched = await basic.agent.call('reading_report', { selection: { ...activity, match: 'owned' } });
  expect(matched).toMatchObject({ rows: [{ key: finish.key }] });
  expect(basic.sent).toHaveLength(1);
  expect(new URL(basic.sent[0]!.url).searchParams.get('match')).toBe('owned');
  for (const scopes of [[library, ratings], [progress, ratings], [progress, library]]) {
    const host = paired(scopes, () => json(200, report));
    await expect(host.agent.call('reading_report', { selection: combined })).rejects.toThrow();
    expect(host.sent).toHaveLength(0);
  }
  const comparison = {
    questionId: '00000000-0000-7000-8000-000000000001',
    questionRevision: 1,
    ownUnits: 4,
    globalMean: 6,
    globalCount: 15,
    voteRevision: 3,
    figureRevision: '7',
  };
  const owned = {
    ...finish,
    month: null,
    day: null,
    score: null,
    pages: null,
    seconds: null,
    purchased: false,
    comparison,
  };
  const host = paired([progress, library, ratings], () => json(200, { ...report, cohort: 'owned', rows: [owned] }));
  const call = (selection: object) => host.agent.call('reading_report', { selection });
  const item = { key: owned.key, comparison };
  const page = (await call(combined)) as { rows: unknown[] };
  expect(page.rows).toEqual([item]);
  expect(await call({ ...combined, includePurchases: true })).toMatchObject({ rows: [{ ...item, purchased: false }] });
  expect(host.sent.map((request) => Object.fromEntries(new URL(request.url).searchParams))).toEqual([
    { ...combined, year: '2026' },
    { ...combined, year: '2026' },
  ]);
});

test('an empty report page continues once with the same disclosure and revision, without leaking hidden scores', async () => {
  const more = 'next/+?%2F';
  let revision = report.revision;
  const { agent, sent } = paired(['agent_progress:read'], (request) =>
    json(
      200,
      new URL(request.url).searchParams.has('cursor')
        ? { ...report, revision }
        : { ...report, rows: [], examined: 64, unsupported: 2, next: more },
    ),
  );
  const start = (await agent.call('reading_report', { selection: activity })) as { next: object };
  expect(start).toMatchObject({ booksOnPage: 0, rows: [], examined: 64, unsupported: 2 });
  expect(sent).toHaveLength(1);
  await expect(
    agent.call('reading_report', { selection: { ...activity, includeAssessments: true }, cursor: start.next }),
  ).rejects.toThrow('Discard');
  expect(sent).toHaveLength(1);
  const resume = { selection: activity, cursor: start.next };
  const page = await agent.call('reading_report', resume);
  expect(page).toEqual({
    ...report,
    booksOnPage: 1,
    rows: [{ month: 1, day: 9, pages: finish.pages, seconds: '0', percent: null, totalPages: null }],
  });
  const url = new URL(sent[1]!.url);
  expect(url.pathname).toBe('/v1/libraryReadingReport');
  expect(url.searchParams.get('cursor')).toBe(more);
  revision = 'changed';
  await expect(agent.call('reading_report', resume)).rejects.toThrow('Discard');
});

test('journal scores and spoiler warnings are separate from feedback and only stopping reports show reasons', async () => {
  const feedback = {
    mood: ['reflective'],
    pace: [],
    focus: [],
    difficulty: [],
    reason: ['private'],
    warning: ['spoiler'],
  };
  const page = { ...report, detail: 'feedback', rows: [{ ...finish, feedback }] };
  const { agent } = paired(['agent_progress:read'], () => json(200, page));
  const selection = { ...activity, detail: 'feedback', includeAssessments: true };
  const reply = await agent.call('reading_report', { selection });
  expect(reply).toMatchObject({ rows: [{ assessmentUnits: 0, feedback: { mood: ['reflective'] } }] });
  expect(JSON.stringify(reply)).not.toContain('spoiler');
  expect(JSON.stringify(reply)).not.toContain('private');
  expect(await agent.call('reading_report', { selection: { ...selection, includeWarnings: true } })).toMatchObject({
    rows: [{ feedback: { warning: ['spoiler'] } }],
  });
});

test('a paired catalogue read needs no shelf grant and refuses private additions before the first request', async () => {
  const { agent, sent } = paired(['agent_subjects:read', 'agent_progress:read'], () =>
    json(200, { subjects: [], next: null }),
  );
  const { operations } = (await agent.call('rezics_capabilities', { tool: 'reading_choices' })) as {
    operations: string[];
  };
  expect(operations).toContain('subject.search');
  // Progress alone cannot supply a complete private source.
  expect(operations).not.toContain('progress_session.discovery');
  const query = { language: 'en', plan: emptyReadingPlan(), source: { kind: 'catalogue' } };
  for (const extra of [{ includeLibrary: true }, { source: { kind: 'stalled' } }, { source: { kind: 'next' } }])
    await expect(agent.call('reading_choices', { ...query, ...extra })).rejects.toThrow('host grant');
  expect(sent).toHaveLength(0);
  expect(await agent.call('reading_choices', query)).toMatchObject({ matches: [], next: null });
  expect(sent).toHaveLength(1);
  expect(new URL(sent[0]!.url).pathname).toBe('/v1/subjects:search');
});

test('Everything needs the Collection read while a selected book and personal catalogue facts do not', async () => {
  const scopes = ['agent_library:read', 'agent_progress:read', 'agent_subjects:read'];
  const { agent, sent } = paired(scopes, () => json(200, { subjects: [], next: null }));
  const input = { language: 'en', plan: emptyReadingPlan() };
  for (const kind of ['shelf', 'owned', 'planned'])
    await expect(agent.call('reading_choices', { ...input, source: { kind } })).rejects.toThrow('host grant');
  await expect(agent.call('library_book_candidates', { language: 'en' })).rejects.toThrow('disabled');
  await expect(agent.call('library_books', { language: 'en' })).rejects.toThrow('subjectId');
  expect(sent).toHaveLength(0);
  expect(
    await agent.call('reading_choices', { ...input, source: { kind: 'catalogue' }, includeLibrary: true }),
  ).toMatchObject({ matches: [] });
  expect(sent).toHaveLength(1);
  const full = paired([...scopes, 'agent_collections:read'], () => json(200, { records: [], next: null }));
  expect(await full.agent.call('library_book_candidates', { language: 'en' })).toMatchObject({ books: [] });
  expect(await full.agent.call('reading_choices', { ...input, source: { kind: 'shelf' } })).toMatchObject({
    matches: [],
  });
  expect(full.sent.map(({ url }) => new URL(url).searchParams.get('scope'))).toEqual(['everything', 'everything']);
});

test('personal Collection editing can inspect an endorsement but only a separate publisher can change it', async () => {
  const id = Bun.randomUUIDv7();
  const change = { targetRevision: 4, revision: null, purpose: 'series' };
  const input = { id, key: crypto.randomUUID(), confirmed: true, change };
  const reply = (request: Request) =>
    json(200, {
      targetRevision: 4,
      revision: request.method === 'GET' ? null : Bun.randomUUIDv7(),
      designation: request.method === 'GET' ? null : { purpose: 'series', issuer: { kind: 'global' } },
      canManage: true,
      purposes: ['series'],
    });
  const { agent, sent } = paired(['agent_collections:read', 'agent_collections:write'], reply);
  expect(await agent.call('rezics_capabilities', { tool: 'collection_designation_get' })).toMatchObject({
    operations: ['collection_designation.get'],
  });
  await expect(agent.call('collection_designation_get', { source: 'subjects', id })).rejects.toThrow('grant');
  for (const source of ['collections', 'subjects'])
    await expect(agent.call('collection_designation_put', { ...input, source })).rejects.toThrow('disabled');
  expect(sent).toHaveLength(0);
  expect(await agent.call('collection_designation_get', { id, source: 'collections' })).toMatchObject({
    revision: null,
  });
  expect(sent.map((request) => request.method)).toEqual(['GET']);
  const publisher = rezicsAgent({
    origin: 'https://kernel.test',
    ...agentAccount(Bun.randomUUIDv7()),
    topics: ['library'],
    access: 'publish',
    host: { authorize: () => true },
    fetch: (async (input, init) => {
      const request = new Request(input, init);
      sent.push(request);
      return reply(request);
    }) as typeof fetch,
  });
  expect(await publisher.call('collection_designation_put', { ...input, source: 'collections' })).toMatchObject({
    designation: { purpose: 'series' },
  });
  expect(sent.map((request) => request.method)).toEqual(['GET', 'PUT']);
  const path = '/v1/collections/' + id + '/designation';
  expect(sent.every((request) => new URL(request.url).pathname === path)).toBe(true);
});
