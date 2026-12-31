import { expect, test } from 'bun:test';
import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/auth-contract';
import { rezicsAgent, type AgentHost, type AgentPolicy } from '@rezics/client/agent';
import { BOOK_REVIEW_QUESTION_ID as standard, PAGE_GLOBAL_CONTEXT as global } from '@rezics/composition';
import { PROBLEMS, PROBLEM_TYPE_BASE } from '@rezics/operations/problem';
import { agentAccount } from './agent-token.ts';
import { json } from './recording-client.ts';

const id = () => Bun.randomUUIDv7();
const accountId = id();
const origin = 'https://kernel.test';
const topics = ['ratings'] as const;
const account = { origin, topics, ...agentAccount(accountId), access: 'publish' as const, allowDiscard: true };
const viewer = { accountId };
const targetId = id();
const questionId = id();
const criterion = {
  id: questionId,
  label: 'Characterization',
  meaning: 'Do the decisions make sense as characters change?',
  lifecycle: { state: 'active', revision: 2 },
  grain: 'work',
  scale: { min: 0, max: 10, displayStep: 1 },
};
const subject = {
  id: targetId,
  type: 'schema:Book',
  label: { value: 'Selected work', language: 'en' },
  types: ['schema:Book'],
  creativeWork: true,
  cover: null,
};
const at = '2026-12-21T13:34:00.000Z';
const cursor = 'next/+?=&';
const read = ['agent_ratings:read'];
const write = [...read, 'agent_ratings:write'];
const missing = () =>
  json(404, {
    ...PROBLEMS.not_found,
    type: PROBLEM_TYPE_BASE + 'not_found',
    code: 'not_found',
    request_id: 'missing',
    effect_status: 'not_applicable',
  });
const personal = (targetId: string, answer: { units: number | null; revision: number } | null, extra = {}) =>
  json(200, { targetId, questions: [{ ...criterion, targetChanged: false, answer, ...extra }], next: null });
const answers = (changes = {}) =>
  json(200, { viewer, question: criterion, canClear: true, answers: [], next: null, ...changes });

function transport(...replies: (Response | null)[]) {
  const sent: Request[] = [];
  const fetcher = (async (input, init) => {
    sent.push(new Request(input, init));
    const response = replies.shift();
    if (!response) throw new Error('Lost response');
    return response;
  }) as typeof fetch;
  return { sent, fetch: fetcher };
}

function paired(source: ReturnType<typeof transport>, scopes = write, host: AgentHost = { authorize: () => true }) {
  return rezicsAgent({
    topics,
    host,
    access: 'publish',
    allowDiscard: true,
    personalSession: {
      origin,
      accountId,
      sessionId: id(),
      clientId: PERSONAL_AGENT_CLIENT_ID,
      expiresAt: Date.now() + 60_000,
      scopes,
      isActive: () => true,
      allows: (operation) => personalAgentAllows(scopes, operation),
      fetch: source.fetch,
    },
  });
}

type Preview = { command: { key: string; review: Record<string, unknown>; reviewSha256: string } };

test('private directory keeps duplicate labels and secret prefixes, then follows a fully withheld score window', async () => {
  const other = { ...criterion, id: id(), meaning: 'Are motives clear at the beginning?' };
  const merged = id();
  const votes = [
    { subject, targetId, targetState: 'current', units: 8, at, revision: 2 },
    { subject, targetId: merged, targetState: 'merged', units: 0, at, revision: 4 },
  ];
  const source = transport(
    json(200, { viewer, questions: [criterion, other], next: cursor }),
    answers({ next: cursor }),
    answers({ answers: votes }),
    answers({ viewer: { accountId: id() }, answers: votes }),
  );
  const { call } = paired(source, read);
  const directory = { state: 'active', prefix: 'Char' };
  expect(await call('rating_personal_directory', directory)).toEqual({ questions: [criterion, other], next: cursor });
  expect(source.sent[0]!.url).toBe(origin + '/v1/me/rating-questions:directory');
  expect(await source.sent[0]!.json()).toEqual(directory);
  expect(await call('rating_personal_answers', { questionId })).toMatchObject({ answers: [], next: cursor });
  expect(await call('rating_personal_answers', { questionId, cursor })).toMatchObject({
    answers: [
      { targetId, units: 8 },
      { targetId: merged, units: 0, subject: { id: targetId } },
    ],
  });
  expect(await source.sent[2]!.json()).toEqual({ questionId, cursor });
  await expect(call('rating_personal_answers', { questionId })).rejects.toThrow('selection');
  expect(source.sent.map((request) => request.method)).toEqual(['POST', 'POST', 'POST', 'POST']);
});

test('an exact comparison preserves zero, clear revision, absence and concealment without scanning the inventory', async () => {
  const targets = [targetId, id(), id(), id()];
  const source = transport(
    personal(targetId, { units: 0, revision: 4 }),
    personal(targets[1]!, { units: null, revision: 5 }, { targetChanged: true }),
    personal(targets[2]!, null),
    missing(),
    personal(targetId, null),
    personal(targets[1]!, null, { lifecycle: { state: 'retired', revision: 3 } }),
  );
  const { call } = paired(source, read);
  const compare = (targetIds: string[]) => call('rating_personal_compare', { questionId, targetIds });
  await expect(compare([targetId, targetId])).rejects.toThrow();
  await expect(compare(Array.from({ length: 9 }, id))).rejects.toThrow();
  expect(await compare(targets)).toMatchObject({
    question: criterion,
    items: [
      { state: 'answered', targetId, answer: { units: 0 } },
      { state: 'cleared', targetId: targets[1], targetChanged: true, answer: { revision: 5 } },
      { state: 'unanswered', targetId: targets[2], answer: null },
      { state: 'unavailable', targetId: targets[3] },
    ],
  });
  expect(source.sent.map((request) => Object.fromEntries(new URL(request.url).searchParams))).toEqual(
    targets.map((targetId) => ({ targetId, questionId })),
  );
  await expect(compare(targets.slice(0, 2))).rejects.toThrow('criterion changed');
});

test('a private re-answer pins the clear and lifecycle revisions through a lost reply and later edit', async () => {
  const source = transport(
    personal(targetId, { units: null, revision: 8 }),
    null,
    json(200, { revision: 9 }, { 'rezics-session-token': 'read-own-command' }),
    personal(targetId, { units: 8, revision: 10 }),
  );
  const { call } = paired(source);
  const { command } = (await call('rating_personal_work', { targetId, questionId, proposedUnits: 0 })) as Preview;
  const input = { ...command, confirmed: true };
  const tool = 'rating_personal_answer_set';
  for (const scopes of [read, ['agent_ratings:write']])
    await expect(paired(source, scopes).call(tool, input)).rejects.toThrow('disabled');
  await expect(call(tool, { ...input, audience: 'public' })).rejects.toThrow();
  await expect(call(tool, { ...input, review: { ...command.review, units: 4 } })).rejects.toThrow('reviewed');
  await expect(call(tool, input)).rejects.toThrow();
  expect(await call(tool, input)).toMatchObject({
    receipt: { targetId, questionId, revision: 9 },
    verification: 'changed',
    current: { answer: { units: 8, revision: 10 } },
  });
  expect(source.sent.map((request) => request.method)).toEqual(['GET', 'PUT', 'PUT', 'GET']);
  for (const request of source.sent.slice(1, 3)) {
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(command.key));
    expect(request.url).toBe(origin + '/v1/me/rating-questions/' + questionId + '/answers/' + targetId);
    expect(await request.json()).toEqual({ units: 0, expectedRevision: 8, expectedLifecycleRevision: 2 });
  }
  expect(source.sent[3]!.headers.get('rezics-session-token')).toBe('read-own-command');
});

test('clearing a retired, merged score addresses only the original pair and preserves an acknowledged but unreadable result', async () => {
  const prior = () =>
    personal(
      targetId,
      { units: 0, revision: 1 },
      {
        lifecycle: { state: 'retired', revision: 3 },
        targetChanged: true,
      },
    );
  const source = transport(prior(), prior(), json(200, { revision: 2 }), missing());
  const { call } = paired(source);
  const work = (proposedUnits: number | null) => call('rating_personal_work', { targetId, questionId, proposedUnits });
  await expect(work(1)).rejects.toThrow('active');
  const { command } = (await work(null)) as Preview;
  const input = { ...command, confirmed: true };
  const limited = rezicsAgent({ ...account, allowDiscard: false, fetch: source.fetch });
  await expect(limited.call('rating_personal_answer_set', input)).rejects.toThrow('discard');
  expect(await call('rating_personal_answer_set', input)).toMatchObject({
    receipt: { targetId, questionId, revision: 2 },
    verification: 'unavailable',
    recovery: { next: 'read_state' },
  });
  expect(await source.sent[2]!.json()).toEqual({ units: null, expectedRevision: 1, expectedLifecycleRevision: 3 });
  expect(source.sent).toHaveLength(4);
});

test('criterion creation uses the assigned ID even for duplicate labels and a retire receipt cannot overwrite a restoration', async () => {
  const question = { ...criterion, lifecycle: { state: 'active', revision: 1 } };
  const unrelated = { subject, targetId, targetState: 'current', units: 9, at, revision: 2 };
  const source = transport(
    json(201, { id: questionId }),
    answers({ question }),
    answers({ question }),
    json(200, { questionId, lifecycle: { state: 'retired', revision: 2 } }),
    answers({ question: { ...criterion, lifecycle: { state: 'active', revision: 3 } }, answers: [unrelated] }),
  );
  const { call } = paired(source);
  const input = { key: id(), label: question.label, meaning: question.meaning, confirmed: true };
  expect(await call('rating_personal_create', input)).toMatchObject({
    receipt: { questionId },
    verification: 'current',
  });
  expect(await source.sent[1]!.json()).toEqual({ questionId });
  const { command } = (await call('rating_personal_answers', { questionId, proposedState: 'retired' })) as Preview;
  const updated = await call('rating_personal_lifecycle', { ...command, confirmed: true });
  expect(await source.sent[3]!.json()).toEqual({ state: 'retired', expectedLifecycleRevision: 1 });
  expect(updated).toMatchObject({ verification: 'changed', current: { lifecycle: { state: 'active', revision: 3 } } });
  expect(JSON.stringify(updated)).not.toContain(targetId);
});

const votePath = '/v1/subjects/' + targetId + '/ratings/' + standard + '/vote';
const question = {
  id: standard,
  revision: 1,
  grain: 'work',
  label: 'How much did you like this work?',
  scale: { min: 0, max: 20, displayStep: 1 },
};
const own = { audience: 'private', units: 17, revision: 5, at };
const entry = {
  targetId,
  subject,
  questionId: standard,
  question,
  own,
  actions: { state: 'editable', put: votePath, readback: votePath, clear: votePath },
};
const inventory = (row = {}) => json(200, { viewer, votes: [{ ...entry, ...row }], next: null });
const summary = (changes = {}) =>
  json(200, { previews: [{ original: targetId, summary: { ...subject, ...changes } }] });
const selection = { targetId, questionId: standard, cursor, audience: 'private', expectedRevision: 5 };
type Proposal = { proposal: { rules: [{ tool: string; exact: Preview['command'] }] } };
const policy = ({ rules }: Proposal['proposal']): AgentPolicy => ({
  origin,
  accountId,
  rules,
  expiresAt: Date.now() + 60_000,
});

test('a private-audience vote on a custom 0–20 scale stays literal and exposes no command paths', async () => {
  const custom = {
    ...question,
    id: id(),
    realmId: id(),
    canonicalLabel: 'Characterization',
    label: 'Characters',
    labelRevision: 2,
    meaning: criterion.meaning,
    lifecycle: { state: 'retired', revision: 2 },
  };
  const path = '/v1/subjects/' + targetId + '/ratings/' + custom.id + '/vote';
  const source = transport(
    inventory({
      questionId: custom.id,
      question: custom,
      realmTitle: 'Reading group',
      actions: { state: 'retired', reason: 'question_retired', readback: path, clear: path },
    }),
    missing(),
  );
  const { call } = paired(source, read);
  const result = await call('rating_own_votes', { audience: 'private' });
  expect(result).toMatchObject({
    votes: [{ questionId: custom.id, question: custom, score: 17, own, advice: { state: 'retired' } }],
  });
  expect(JSON.stringify(result)).not.toContain(path);
  expect(await call('rating_own_vote', { targetId, questionId: custom.id })).toMatchObject({ state: 'not_visible' });
});

test('a paired rating preview cannot vote, even with host approval. A separate account policy pins one score and audience', async () => {
  const current = { ...own, units: 0, audience: 'public', revision: 6 };
  const source = transport(
    inventory(),
    summary({ id: id() }),
    summary(),
    json(200, own),
    json(200, current),
    json(200, current),
  );
  const reader = paired(source);
  const after = { score: 0, audience: 'public' };
  const { proposal } = (await reader.call('rating_vote_preview', { ...selection, after })) as Proposal;
  const [{ tool, exact }] = proposal.rules;
  expect(tool).toBe('rating_vote_edit');
  expect(exact.review).toMatchObject({ before: { score: 8.5, audience: 'private' }, after });
  expect(new URL(source.sent[0]!.url).searchParams.get('cursor')).toBe(cursor);
  await expect(reader.call(tool, exact)).rejects.toThrow('disabled');
  await expect(rezicsAgent({ ...account, fetch: source.fetch }).call(tool, exact)).rejects.toThrow('disabled');
  const connect = (host: AgentHost) => rezicsAgent({ ...account, fetch: source.fetch, host });
  await expect(connect({ authorize: () => true }).call(tool, exact)).rejects.toThrow('single exact');
  const approval = policy(proposal);
  const combined = { ...approval, rules: [...approval.rules, { tool: 'rating_own_votes', read: {} }] };
  await expect(connect({ policy: combined }).call(tool, exact)).rejects.toThrow('disabled');
  const supervisor = connect({ policy: approval });
  const altered = { ...exact, review: { ...exact.review, after: { score: 0, audience: 'private' } } };
  await expect(supervisor.call(tool, altered)).rejects.toThrow('approval');
  await expect(supervisor.call(tool, exact)).rejects.toThrow('original');
  expect(await supervisor.call(tool, exact)).toMatchObject({ receipt: current, verification: 'current' });
  expect(source.sent.map((request) => request.method)).toEqual(['GET', 'GET', 'GET', 'GET', 'PUT', 'GET']);
  const request = source.sent[4]!;
  expect(request.url).toBe(origin + votePath);
  expect(await request.json()).toEqual({ units: 0, audience: 'public', expectedRevision: 5 });
  expect(JSON.parse(request.headers.get('x-rating-observation')!)).toMatchObject({
    subjectId: targetId,
    ownVoteRevision: 5,
    question: { id: standard, meaning: question.label, scale: question.scale },
  });
  expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(exact.key));
});

test('a merged shared vote stays read only. A supervised clear binds the revision and reports concealment honestly', async () => {
  const merged = { subject: { ...subject, id: id() }, actions: { state: 'unavailable', reason: 'merged_source' } };
  const source = transport(
    inventory(merged),
    inventory(),
    summary(),
    json(200, own),
    new Response(null, { status: 204 }),
    missing(),
  );
  const { call } = paired(source);
  const preview = () => call('rating_vote_preview', { ...selection, after: null });
  await expect(preview()).rejects.toThrow('original');
  const { proposal } = (await preview()) as Proposal;
  const [{ tool, exact }] = proposal.rules;
  expect(tool).toBe('rating_vote_clear');
  const supervisor = rezicsAgent({ ...account, host: { policy: policy(proposal) }, fetch: source.fetch });
  expect(await supervisor.call(tool, exact)).toMatchObject({
    receipt: { targetId, questionId: standard, clearedRevision: 5 },
    verification: 'not_visible',
  });
  expect(source.sent[4]!.method).toBe('DELETE');
  expect(source.sent[4]!.url).toBe(origin + votePath + '?expectedRevision=5');
  expect(source.sent[5]!.url).toBe(origin + votePath);
});

test('the public figure is already scaled. Exact population evidence retains stored means, thresholds and masked zero', async () => {
  const firstRealm = id();
  const otherRealm = id();
  const freshness = { asOf: null, updating: false };
  const figure = {
    questionId: standard,
    populationId: global,
    scale: question.scale,
    count: 7,
    state: 'ready',
    mean: 8.5,
    score: null,
  };
  const histogram = Array.from({ length: 21 }, (_, i) => (i === 17 ? 7 : 0));
  const figures = [
    { population: global, count: 7, freshness, mean: 17, histogram },
    { population: firstRealm, count: 3, remaining: 2, freshness: { asOf: at, updating: true } },
    { population: otherRealm, count: 0, freshness },
  ];
  const aggregate = { subject: targetId, question: standard, figures };
  const source = transport(
    json(200, { figure }),
    json(200, { populations: [], next: cursor }),
    json(200, aggregate),
    json(200, { ...aggregate, figures: [...figures].reverse() }),
  );
  const { call } = rezicsAgent({ origin, topics, fetch: source.fetch });
  await expect(call('rating_own_votes', {})).rejects.toThrow('disabled');
  expect(await call('rating_figure', { targetId })).toMatchObject({ figure: { mean: 8.5, score: null } });
  const pair = { targetId, questionId: standard };
  expect(await call('rating_populations', pair)).toMatchObject({ populations: [], next: cursor });
  const input = { ...pair, populationIds: [global, firstRealm, otherRealm] };
  expect(await call('rating_aggregate', input)).toMatchObject({
    measurement: 'stored_units',
    figures: [
      { mean: 17, state: 'measured' },
      { state: 'below_threshold', remaining: 2, freshness: { updating: true } },
      { state: 'zero_or_concealed' },
    ],
  });
  expect(new URL(source.sent[2]!.url).searchParams.getAll('population')).toEqual(input.populationIds);
  await expect(call('rating_aggregate', input)).rejects.toThrow('selection');
});
