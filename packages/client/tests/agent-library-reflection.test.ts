import { expect, test } from 'bun:test';
import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/auth-contract';
import { rezicsAgent } from '@rezics/client/agent';
import { json } from './recording-client.ts';

function paired(replies: Response[], { allowDiscard = false, deny = '' } = {}) {
  const sent: Request[] = [];
  const scopes = ['agent_progress:read', 'agent_progress:write'];
  const agent = rezicsAgent({
    topics: ['library'],
    access: 'draft',
    allowDiscard,
    host: { authorize: () => true },
    personalSession: {
      origin: 'https://kernel.test',
      accountId: Bun.randomUUIDv7(),
      clientId: PERSONAL_AGENT_CLIENT_ID,
      sessionId: crypto.randomUUID(),
      expiresAt: Date.now() + 60_000,
      scopes,
      isActive: () => true,
      allows: (id) => id !== deny && personalAgentAllows(scopes, id),
      fetch: (async (input, init) => {
        sent.push(new Request(input, init));
        return replies.shift()!;
      }) as typeof fetch,
    },
  });
  return { agent, sent };
}

const zone = 'America/Los_Angeles';
const day = '2024-03-09';
const page = {
  generation: 'a'.repeat(64),
  canEdit: true,
  observedAt: Date.parse('2024-03-11T00:30:00Z'),
  source: 'checkins',
  rows: [],
  examined: 0,
  next: null,
};

test('a streak resumes across empty journal pages, keeping the original local day, evidence and selection', async () => {
  const revision = Bun.randomUUIDv7();
  const token = 'opaque+/=';
  const { agent, sent } = paired([
    json(200, { ...page, rows: [{ day, kind: 'checkin', revision }], examined: 1 }),
    json(200, { ...page, source: 'journal', examined: 128, next: token }),
    json(503, {}),
    json(200, {
      ...page,
      source: 'journal',
      examined: 1,
      rows: [
        { day, kind: 'started', revision: null },
        { day: '2024-03-10', kind: 'finished', revision: null },
      ],
    }),
  ]);
  const tool = 'library_reading_streak';
  const pending = (await agent.call(tool, { zone, day })) as { next: string };
  expect(pending).toMatchObject({ state: 'pending', examined: '129' });
  expect(pending).not.toHaveProperty('days');
  const cursor = pending.next;
  await expect(agent.call(tool, { zone: 'UTC', day, cursor })).rejects.toThrow('without a cursor');
  await expect(agent.call(tool, { zone, cursor })).rejects.toThrow('without a cursor');
  expect(sent).toHaveLength(2);
  await expect(agent.call(tool, { zone, day, cursor })).rejects.toThrow('Retry with the same request');
  expect(await agent.call(tool, { zone, day, cursor })).toMatchObject({
    state: 'complete',
    examined: '130',
    next: null,
    today: '2024-03-10',
    days: 2,
    current: 2,
    longest: 2,
    selected: { day, evidence: { started: true, finished: false, revision } },
    actions: ['library_reading_day_save'],
  });
  expect(sent.slice(2).map((request) => new URL(request.url).searchParams.get('cursor'))).toEqual([token, token]);
  await expect(agent.call(tool, { zone, day, cursor })).rejects.toThrow('without a cursor');
});

test('cancel only the selected streak and discard its private evidence locally', async () => {
  const { agent, sent } = paired([
    json(200, page),
    json(200, { ...page, source: 'journal', examined: 128, next: 'next' }),
  ]);
  const tool = 'library_reading_streak';
  const { next: cursor } = (await agent.call(tool, { zone })) as { next: string };
  await expect(agent.call(tool, { zone, day, cursor, cancel: true })).rejects.toThrow('without a cursor');
  expect(await agent.call(tool, { zone, cursor, cancel: true })).toEqual({
    state: 'cancelled',
    examined: '128',
    next: null,
  });
  await expect(agent.call(tool, { zone, cursor })).rejects.toThrow('without a cursor');
  expect(sent).toHaveLength(2);
});

test('follow an empty check-in page into the journal and discard evidence if the reader changes it', async () => {
  const { agent, sent } = paired(
    [json(200, page), json(200, { ...page, source: 'journal', generation: 'b'.repeat(64) })],
    { deny: 'library_reading_day.update' },
  );
  const tool = 'library_reading_days';
  const first = (await agent.call(tool, { zone })) as { next: unknown };
  expect(first).toMatchObject({ source: 'checkins', canEdit: true, actions: [], next: { source: 'journal', zone } });
  await expect(agent.call(tool, { zone, cursor: first.next })).rejects.toThrow('without a cursor');
  expect(sent.map((request) => new URL(request.url).search)).toEqual(['?source=checkins', '?source=journal']);
});

test('a lost move reply preserves its key and a replay never substitutes for current calendar evidence', async () => {
  const from = day,
    to = '2024-03-10';
  const move = { zone, from, to, revision: Bun.randomUUIDv7(), key: crypto.randomUUID(), confirmed: true };
  const receipt = { from, to, revision: Bun.randomUUIDv7() };
  const { agent, sent } = paired([json(503, {}), json(200, receipt)]);
  const tool = 'library_reading_day_save';
  await expect(agent.call(tool, { ...move, to: null })).rejects.toThrow();
  const removal = { zone, from, revision: move.revision, confirmed: true, key: crypto.randomUUID() };
  await expect(agent.call('library_reading_day_remove', removal)).rejects.toThrow();
  expect(sent).toHaveLength(0);
  expect(await agent.call(tool, move)).toMatchObject({ kind: 'uncertain', next: 'retry_same_request' });
  expect(await agent.call(tool, move)).toMatchObject({ kind: 'applied', receipt, next: 'read_state' });
  for (const request of sent) {
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(move.key));
    expect(await request.json()).toEqual({ zone, from, to, revision: move.revision });
  }
  const discard = paired([json(200, { from, to: null, revision: null })], { allowDiscard: true });
  expect(await discard.agent.call('library_reading_day_remove', removal)).toMatchObject({
    kind: 'applied',
    next: 'read_state',
  });
  expect(await discard.sent[0]!.json()).toEqual({ zone, from, to: null, revision: move.revision });
});

test('only a successful exact-edition lookup can report no feedback and only consent reveals warnings', async () => {
  const subjectId = Bun.randomUUIDv7();
  const item = {
    subjectId,
    revision: Bun.randomUUIDv7(),
    shared: true,
    creatorCreditId: Bun.randomUUIDv7(),
    feedback: { pace: 'slow', warnings: [{ warning: 'death', intensity: 'mention' }] },
  };
  const { agent } = paired([
    json(403, {}),
    json(200, { item: { ...item, subjectId: Bun.randomUUIDv7() } }),
    json(200, { item: null }),
    json(200, { item }),
    json(200, { item }),
    json(200, { item: { ...item, feedback: { warnings: [] } } }),
  ]);
  const tool = 'library_reading_feedback';
  await expect(agent.call(tool, { subjectId })).rejects.toThrow('unavailable');
  await expect(agent.call(tool, { subjectId })).rejects.toThrow('unavailable');
  expect(await agent.call(tool, { subjectId })).toEqual({ state: 'none', subjectId, revision: null });
  expect(await agent.call(tool, { subjectId })).toEqual({
    state: 'saved',
    subjectId,
    revision: item.revision,
    shared: true,
    creatorDeclaration: true,
    feedback: { pace: 'slow' },
    warningAnswer: 'withheld',
  });
  expect(await agent.call(tool, { subjectId, includeWarnings: true })).toMatchObject({
    warningAnswer: 'reported',
    feedback: item.feedback,
  });
  expect(await agent.call(tool, { subjectId, includeWarnings: true })).toMatchObject({
    warningAnswer: 'none_observed',
  });
});

test('a private edit routes existing shared answers and author declarations to the site before a write', async () => {
  const subjectId = Bun.randomUUIDv7();
  const item = { subjectId, revision: Bun.randomUUIDv7(), shared: true, feedback: { warnings: [] } };
  const { agent, sent } = paired([
    json(200, { item }),
    json(200, { item: { ...item, creatorCreditId: Bun.randomUUIDv7() } }),
    json(200, { item: { ...item, shared: false } }),
    json(403, {}),
  ]);
  for (let i = 0; i < 3; i++) {
    const edit = {
      ...item,
      shared: false,
      feedback: { pace: 'fast' },
      replaceAll: true,
      confirmed: true,
      key: crypto.randomUUID(),
    };
    await expect(agent.call('library_reading_feedback_save', edit)).rejects.toThrow('My reading feedback');
  }
  // The last racing share was visible only to the command. Do not repeat it as an unshare.
  expect(sent.map((request) => request.method)).toEqual(['GET', 'GET', 'GET', 'PUT']);
});

test('a private replacement cannot publish, inherit creator credit or disclose later answers from another device', async () => {
  const subjectId = Bun.randomUUIDv7();
  const input = {
    subjectId,
    revision: Bun.randomUUIDv7(),
    shared: false,
    feedback: { pace: 'steady' },
    confirmed: true,
    key: crypto.randomUUID(),
  };
  const receipt = { subjectId, revision: Bun.randomUUIDv7() };
  const current = {
    subjectId,
    revision: Bun.randomUUIDv7(),
    shared: false,
    feedback: { warnings: [{ warning: 'death', intensity: 'graphic' }] },
  };
  const prior = { subjectId, revision: input.revision, shared: false, feedback: { pace: 'slow' } };
  const { agent, sent } = paired([
    json(200, { item: prior }),
    json(503, {}),
    json(200, { item: current }),
    json(200, receipt),
    json(200, { item: current }),
  ]);
  const tool = 'library_reading_feedback_save';
  await expect(agent.call(tool, input)).rejects.toThrow('replacement');
  const edit = { ...input, replaceAll: true };
  for (const change of [
    { shared: true },
    { creatorCreditId: Bun.randomUUIDv7() },
    { feedback: { warnings: [...current.feedback.warnings, { warning: 'death', intensity: 'mention' }] } },
  ])
    await expect(agent.call(tool, { ...edit, ...change })).rejects.toThrow();
  expect(sent).toHaveLength(0);
  await expect(agent.call(tool, edit)).rejects.toThrow('original key and payload');
  expect(await agent.call(tool, edit)).toEqual({
    receipt,
    verification: 'changed',
    current: { revision: current.revision, shared: false, matches: false },
  });
  expect(sent.map((request) => request.method)).toEqual(['GET', 'PUT', 'GET', 'PUT', 'GET']);
  for (const request of sent) expect(new URL(request.url).pathname).toBe('/v1/libraryReadingFeedback/' + subjectId);
  for (const request of sent.filter((request) => request.method === 'PUT')) {
    expect(await request.json()).toEqual({ feedback: input.feedback, shared: false, revision: input.revision });
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(input.key));
  }
});

test('a private answer can commit despite an unavailable readback and a read grant is required before starting', async () => {
  const subjectId = Bun.randomUUIDv7();
  const input = {
    subjectId,
    revision: null,
    shared: false,
    feedback: { warnings: [] },
    confirmed: true,
    key: crypto.randomUUID(),
  };
  const receipt = { subjectId, revision: Bun.randomUUIDv7() };
  const tool = 'library_reading_feedback_save';
  const denied = paired([], { deny: 'reading_feedback.get' });
  await expect(denied.agent.call(tool, input)).rejects.toThrow();
  expect(denied.sent).toHaveLength(0);
  const { agent, sent } = paired([json(200, { item: null }), json(200, receipt), json(403, {})]);
  expect(await agent.call(tool, input)).toMatchObject({
    receipt,
    verification: 'unavailable',
    recovery: { effect_status: 'applied', next: 'read_state' },
  });
  expect(sent.map((request) => request.method)).toEqual(['GET', 'PUT', 'GET']);
});

const insights = 'library_reading_insights';
const year = 2024;

test('a partial overview keeps unavailable coverage and only routes the authorized year and month to the diary', async () => {
  const operationId = 'library_diary.list';
  const unavailable = {
    state: 'unavailable',
    reason: 'initializing',
    coverage: { initializedSessions: '0', retainedSessions: '1' },
  };
  const failed = { status: 'failed', reason: 'overloaded' };
  const remainder = {
    groupCount: '0',
    occurrences: '0',
    currentValueCount: '0',
    missingCurrentValueCount: '0',
    totalValueCount: '0',
    missingTotalValueCount: '0',
  };
  const activeGroup = {
    meaning: {
      profilePin: {
        provenance: 'profile',
        profileId: 'pages',
        acceptingType: 'book',
        releaseDigest: 'sha256:' + 'a'.repeat(64),
      },
      unitId: 'page',
      meaningRevision: 1,
      mode: 'scalar_amount',
      unit: 'page',
      dimension: null,
      precision: 0,
      minimum: '0',
      maximum: null,
      totalPolicy: 'optional',
      identityKind: 'none',
      structureKind: 'none',
      locator: null,
    },
    occurrences: '1',
    currentValue: '0',
    currentValueCount: '1',
    missingCurrentValueCount: '0',
    totalValue: null,
    totalValueCount: '0',
    missingTotalValueCount: '1',
  };
  const progress = {
    scope: 'active_and_backlog_sessions',
    state: 'available',
    limit: 8,
    currentness: {
      state: 'snapshot',
      source: 'reading_insights_current_progress_v1',
      revision: 'b',
      retainedSourceRevision: 'a',
    },
    coverage: {
      initializedSessions: '2',
      retainedSessions: '2',
      currentSessions: '2',
      activeSessions: '1',
      backlogSessions: '1',
      coveredSessions: '1',
      unsupportedSessions: '1',
    },
    active: { sessionCount: '1', coveredSessions: '1', groups: [activeGroup], remainder },
    backlog: { sessionCount: '1', coveredSessions: '0', groups: [], remainder },
  };
  const panels = {
    allTime: failed,
    reportedYear: failed,
    profiles: { status: 'received', value: { ...unavailable, scope: 'selected_reported_year', year } },
    assessments: { status: 'received', value: { ...unavailable, scope: 'retained_nonretired_sessions' } },
    currentProgress: { status: 'received', value: progress },
  };
  const actions = {
    diary: { operationId, query: { year } },
    months: Array.from({ length: 12 }, (_, i) => ({ operationId, month: i + 1, query: { year, month: i + 1 } })),
    unallocatedMonth: { operationId, query: { year, month: 'unallocated' } },
  };
  const result = { scope: 'private_reading_insights', year, panels, actions };
  const selection = { focus: 'overview', year };
  const wrong = structuredClone(result);
  wrong.actions.months[1]!.query.month = 3;
  const { agent, sent } = paired([json(200, result), json(200, wrong)]);
  expect(await agent.call(insights, selection)).toEqual(result);
  await expect(agent.call(insights, selection)).rejects.toThrow('selection');
  expect(sent).toHaveLength(2);
  const restricted = paired([json(200, result)], { deny: operationId });
  expect(await restricted.agent.call(insights, selection)).toEqual({ scope: result.scope, year, panels });
});

test('historical profile pins stay distinct across releases and totals include unknown pins and the remaining groups', async () => {
  const counts = (completedOccurrences: string) => ({ completedOccurrences, repeatOccurrencesWithinProfile: '0' });
  const profiles = Array.from({ length: 8 }, (_, i) => ({
    ...counts(i === 0 ? '9007199254740993' : '1'),
    profile: {
      provenance: 'profile',
      profileId: 'pages',
      acceptingType: 'book',
      releaseDigest: 'sha256:' + String(i).repeat(64),
    },
  }));
  const snapshot = {
    state: 'available',
    scope: 'selected_reported_year',
    year,
    dateSource: 'explicitly_reported_journal_finish',
    grouping: 'exact_retained_profile_pin',
    historicalLabels: 'unavailable',
    currentness: { state: 'snapshot', source: 'reading_insights_v1', revision: 'b', retainedSourceRevision: 'a' },
    coverage: {
      nativeSessions: 'complete',
      otherHistory: 'unavailable',
      initializedSessions: '9007199254741002',
      retainedSessions: '9007199254741002',
    },
    profiles,
    limit: 8,
    unknown: counts('1'),
    remainder: { ...counts('1'), profileGroups: '1' },
    totals: counts('9007199254741002'),
  };
  const { agent, sent } = paired(
    [json(200, snapshot), json(200, { ...snapshot, totals: counts('9007199254741001') })],
    { deny: 'library_reading_insights.overview' },
  );
  await expect(agent.call(insights, { focus: 'overview', year })).rejects.toThrow('host grant');
  const query = { focus: 'profiles', year };
  expect(await agent.call(insights, query)).toEqual(snapshot);
  expect(new URL(sent[0]!.url).pathname).toBe('/v1/libraryReadingInsightsProfiles');
  await expect(agent.call(insights, query)).rejects.toThrow('selection');
});

test('assessments retain zero, absent, explicit null and historical unknown in their own meaning revisions across years', async () => {
  const snapshot = {
    scope: 'retained_nonretired_sessions',
    state: 'available',
    currentness: {
      state: 'snapshot',
      source: 'reading_insights_assessments_v1',
      revision: 'c',
      retainedSourceRevision: 'a',
    },
    coverage: { includedSessions: '5', retainedSessions: '5', initializedSessions: '5' },
    revisions: [
      {
        meaningRevision: 1,
        counts: { absent: '1', explicitNull: '1', historicalUnknown: '1', value: '1' },
        values: [{ units: 0, occurrences: '1' }],
      },
      {
        meaningRevision: 2,
        counts: { absent: '0', explicitNull: '0', historicalUnknown: '0', value: '1' },
        values: [{ units: 20, occurrences: '1' }],
      },
    ],
  };
  const { agent, sent } = paired([json(200, snapshot)]);
  const focus = 'assessments';
  await expect(agent.call(insights, { focus, year })).rejects.toThrow('Omit year');
  expect(await agent.call(insights, { focus })).toEqual(snapshot);
  expect(sent).toHaveLength(1);
  const url = new URL(sent[0]!.url);
  expect(url.pathname).toBe('/v1/libraryReadingInsightsAssessments');
  expect(url.search).toBe('');
});
