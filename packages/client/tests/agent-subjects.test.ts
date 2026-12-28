import { expect, test } from 'bun:test';
import { rezicsAgent } from '../src/agent/index.ts';

const identity = { typeId: 'rezics:AIModelRelease', language: 'en', label: 'Drift 2 February' };
const subject = {
  id: crypto.randomUUID(),
  type: identity.typeId,
  revision: 1,
  labels: { en: identity.label },
  descriptions: {},
  release: 'one',
};
const propertyId = 'rezics:releaseOfAIModel';
const modelId = crypto.randomUUID();
const descriptor = {
  typeId: identity.typeId,
  label: 'AI model release',
  releaseDigest: 'one',
  definition: { properties: [propertyId] },
  properties: {
    [propertyId]: { datatype: 'wikibase-item', labels: { en: 'Release of' }, targets: ['rezics:AIModel'] },
  },
};
function tools(access: 'read' | 'draft' | 'publish', replies: Response[], anonymous = false) {
  const sent: Request[] = [];
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    ...(anonymous ? {} : { accountId: crypto.randomUUID(), token: 'test-only' }),
    access,
    fetch: (async (input, init) => {
      sent.push(new Request(input, init));
      const next = replies.shift();
      if (!next) throw new Error('Unexpected extra request.');
      return next;
    }) as typeof fetch,
  });
  return { sent, agent };
}

test('a duplicate review spans multiple Types, detects an edited identity and replays only the exact creation', async () => {
  const other = { id: modelId, type: 'schema:SoftwareApplication', labels: { en: identity.label } };
  const { sent, agent } = tools('publish', [
    Response.json(descriptor),
    Response.json({ subjects: [other], next: null }),
    Response.json({ subject }, { status: 201 }),
    Response.json({ subject }, { status: 201 }),
  ]);
  const review = (await agent.call('subject_create_review', { identity })) as { reviewSha256: string };
  expect(review).toMatchObject({ identity, matches: { items: [other] } });
  expect(await sent[1]!.json()).toEqual({
    text: identity.label,
    languages: ['en'],
    limit: 10,
    descriptions: true,
    emptyRecovery: false,
  });
  const input = {
    identity,
    permissionConfirmed: true,
    duplicatesReviewed: true,
    reviewSha256: review.reviewSha256,
    key: crypto.randomUUID(),
  };
  await expect(
    agent.call('subject_create', { ...input, identity: { ...identity, description: 'Changed' } }),
  ).rejects.toThrow();
  await expect(agent.call('subject_create', { ...input, duplicatesReviewed: false })).rejects.toThrow();
  await expect(agent.call('subject_create', { ...input, permissionConfirmed: false })).rejects.toThrow();
  expect(sent).toHaveLength(2);
  for (let i = 0; i < 2; i++)
    expect(await agent.call('subject_create', input)).toEqual({ id: subject.id, type: identity.typeId, revision: 1 });
  expect(sent).toHaveLength(4);
  for (const request of sent.slice(2)) {
    expect(request.url).toBe('https://kernel.test/v1/subjects');
    expect(request.headers.get('idempotency-key')).toBe(JSON.stringify(input.key));
    expect(await request.json()).toEqual({ type: identity.typeId, labels: { en: identity.label } });
  }
});

test('failed duplicate discovery cannot produce the digest of a successful empty search', async () => {
  const { sent, agent } = tools('read', [Response.json(descriptor), Response.json({}, { status: 503 })]);
  await expect(agent.call('subject_create_review', { identity })).rejects.toThrow();
  expect(sent).toHaveLength(2);
});

test('a sourced proposal uses native candidate admission and cannot escalate a draft session to editorial review', async () => {
  const candidate = crypto.randomUUID();
  const input = {
    subjectId: subject.id,
    key: crypto.randomUUID(),
    propertyId,
    value: modelId,
    sourceUrl: 'https://drift.example/releases/february',
    permissionConfirmed: true,
  };
  const draft = tools('draft', []);
  await expect(draft.agent.call('subject_propose', input)).rejects.toThrow();
  expect(draft.sent).toHaveLength(0);
  const { sent, agent } = tools('publish', [Response.json({ candidate, revision: 2 }, { status: 201 })]);
  await expect(agent.call('subject_propose', { ...input, sourceUrl: 'https://person@example.com/' })).rejects.toThrow();
  await expect(agent.call('subject_propose', { ...input, value: 'https://person@example.com/' })).rejects.toThrow();
  await expect(agent.call('subject_propose', { ...input, rank: 'preferred' })).rejects.toThrow();
  await expect(agent.call('subject_propose', { ...input, permissionConfirmed: false })).rejects.toThrow();
  expect(await agent.call('subject_propose', input)).toEqual({
    subjectId: subject.id,
    candidate,
    revision: 2,
    state: 'proposed',
  });
  expect(sent).toHaveLength(1);
  expect(sent[0]!.url).toBe('https://kernel.test/v1/subjects/' + subject.id + '/candidates');
  expect(await sent[0]!.json()).toEqual({
    statement: {
      property: { id: propertyId },
      value: { type: 'value', content: modelId },
      rank: 'normal',
      references: [{ parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: input.sourceUrl } }] }],
    },
  });
});

test('an exact Subject inspection never takes the next ten statements from a changed revision or another Subject', async () => {
  const rows = Array.from({ length: 11 }, () => ({
    id: crypto.randomUUID(),
    property: { id: propertyId, data_type: 'wikibase-item' },
    rank: 'normal',
    value: { type: 'value', content: modelId },
    qualifiers: [],
    references: [],
  }));
  const current = { ...subject, statements: { [propertyId]: rows } };
  const { agent } = tools('read', [
    Response.json({ subject: current }),
    Response.json({ subject: { ...current, revision: 2 } }),
    Response.json({ subject: { ...current, id: modelId } }),
  ]);
  const input = { subjectId: subject.id, propertyId };
  const page = (await agent.call('subject_inspect', input)) as {
    statements: unknown[];
    nextOffset: number;
    revision: number;
  };
  expect(page.statements).toHaveLength(10);
  expect(page.nextOffset).toBe(10);
  await expect(
    agent.call('subject_inspect', { ...input, offset: page.nextOffset, revision: page.revision }),
  ).rejects.toThrow();
  await expect(agent.call('subject_inspect', input)).rejects.toThrow();
});

const context = '00000000-0000-8000-8000-000000000000';
const edition = crypto.randomUUID();
const translator = crypto.randomUUID();
const candidate = crypto.randomUUID();
const receipt = { subjectId: edition, candidate, revision: 7, state: 'proposed' };
const decision = { head: 1, revision: 8, verdict: 'accept' };
const property = 'schema:translator';
const reference = (url: string) => ({
  parts: [{ property: { id: 'schema:url', data_type: 'url' }, value: { type: 'value', content: url } }],
});
const credit = {
  id: candidate,
  property: { id: property, data_type: 'wikibase-item' },
  value: { type: 'value', content: translator },
  rank: 'normal',
  qualifiers: [],
  references: [reference('https://publisher.test/editions/42')],
  rezics: { revision: receipt.revision, release: 'original' },
};
const otherCredit = { ...credit, id: crypto.randomUUID(), references: [reference('https://publisher.test/other')] };
function proposal(reading: unknown, overrides = {}) {
  return {
    subject: edition,
    revision: { revision: receipt.revision, kind: 'propose', release: 'original' },
    change: { kind: 'candidate', context, candidate, property, reading, ...overrides },
  };
}
function current(rows: unknown[], overrides = {}) {
  return {
    subject: {
      id: edition,
      type: 'bf:Instance',
      labels: { en: 'Night Train' },
      context,
      revision: 12,
      release: 'latest',
      statements: { [property]: rows },
      ...overrides,
    },
    related: { [translator]: { labels: { en: 'M. Lee' } } },
  };
}
const selected = { decision, selected: true, rank: 'normal' };
const unselected = { decision, selected: false, rank: null };

test('Subject inspection reaches the thirteenth credit through a sparse native continuation', async () => {
  const credits = Array.from({ length: 13 }, () => ({
    ...credit,
    id: crypto.randomUUID(),
    value: { type: 'value', content: crypto.randomUUID() },
  }));
  const holder = () => Response.json(current(credits.slice(0, 12)));
  const page = (rows: typeof credits, next: string | null, caught_up = true) =>
    Response.json({
      relations: rows.map((statement) => ({ statement })),
      next,
      freshness: { consistency: 'eventual', target_seconds: 10, caught_up },
    });
  const { agent, sent } = tools('read', [
    holder(),
    holder(),
    page(credits.slice(0, 10), 'more'),
    holder(),
    holder(),
    page([], 'remaining', false),
    holder(),
    holder(),
    page(credits.slice(10), null),
    holder(),
    holder(),
    page(credits.slice(10), null),
    Response.json(current([], { revision: 13 })),
  ]);
  const target = { subjectId: edition, language: 'ja' };
  expect(
    await agent.call('subject_inspect', { ...target, propertyId: property, offset: 10, revision: 12 }),
  ).toMatchObject({
    scope: 'preview',
    nextOffset: null,
    statements: [{ id: credits[10]!.id }, { id: credits[11]!.id }],
  });
  const input = { ...target, relation: property };
  const read = (args: object) => agent.call('subject_inspect', { ...input, ...args });
  await expect(read({ cursor: 'more' })).rejects.toThrow('revision');
  await expect(read({ offset: 0 })).rejects.toThrow('separately');
  expect(await read({})).toMatchObject({ scope: 'relations', revision: 12, nextCursor: 'more' });
  expect(await read({ revision: 12, cursor: 'more' })).toMatchObject({
    statements: [],
    nextCursor: 'remaining',
    freshness: { caught_up: false },
  });
  const last = { revision: 12, cursor: 'remaining' };
  expect(await read(last)).toMatchObject({
    nextCursor: null,
    statements: credits.slice(10).map(({ id, value }) => ({ id, value, references: credit.references })),
  });
  const native = sent.map((request) => new URL(request.url)).filter((url) => url.pathname.endsWith('/relations'));
  expect(native.map((url) => url.searchParams.get('cursor'))).toEqual([null, 'more', 'remaining']);
  expect(native.at(-1)!.pathname).toBe('/v1/subjects/' + edition + '/relations');
  expect(Object.fromEntries(native.at(-1)!.searchParams)).toMatchObject({
    property,
    language: 'ja',
    limit: '10',
    cursor: 'remaining',
  });
  await expect(read(last)).rejects.toThrow('revision');
});

test('a saved receipt follows the same edition across acceptance, selection and a later loss of selection', async () => {
  const replies = [
    Response.json({ candidate, revision: receipt.revision }, { status: 201 }),
    Response.json(proposal(unselected)),
    Response.json(proposal(selected)),
    Response.json(current([otherCredit, credit])),
    Response.json(proposal(unselected)),
  ];
  const { sent, agent } = tools('publish', replies);
  const saved = await agent.call('subject_propose', {
    key: crypto.randomUUID(),
    permissionConfirmed: true,
    subjectId: edition,
    propertyId: property,
    value: translator,
    sourceUrl: 'https://publisher.test/editions/42',
  });
  const read = () => agent.call('subject_proposal_status', saved);
  expect(await read()).toMatchObject({ ...unselected, evidence: { kind: 'not-selected' } });
  const observed = await read();
  expect(observed).toMatchObject({
    kind: 'proposal-status',
    ...selected,
    evidence: { kind: 'current', subjectRevision: 12, statement: { id: candidate, references: credit.references } },
  });
  expect(JSON.stringify(observed)).not.toContain('publisher.test/other');
  expect(await read()).toMatchObject({ ...unselected, evidence: { kind: 'not-selected' } });
  const detail = '/v1/subjects/' + edition + '/revisions/7';
  expect(sent.slice(1).map((request) => new URL(request.url).pathname)).toEqual([
    detail,
    detail,
    '/v1/subjects/' + edition,
    detail,
  ]);
  for (const request of sent.slice(1)) {
    expect(request.method).toBe('GET');
    expect(request.headers.get('authorization')).toBe('Bearer test-only');
    expect(request.headers.has('idempotency-key')).toBe(false);
  }
});

test('another reader uses their own visibility and gets one bounded citation preview without private alternatives', async () => {
  const replies = [
    Response.json(proposal(selected)),
    Response.json(current([{ ...credit, references: [...Array(4).fill(credit.references[0]), reference('omitted')] }])),
    Response.json({ detail: 'private' }, { status: 404 }),
  ];
  const { sent, agent } = tools('read', replies, true);
  const read = (input: unknown) => agent.call('subject_proposal_status', input);
  for (const invalid of [
    { ...receipt, context },
    { ...receipt, authorization: 'another reader' },
    { ...receipt, revision: 2147483648 },
    { ...receipt, state: 'accepted' },
  ])
    await expect(read(invalid)).rejects.toThrow();
  expect(sent).toHaveLength(0);
  const result = await read(receipt);
  expect(result).toMatchObject({ evidence: { kind: 'current', statement: { id: candidate, referenceCount: 5 } } });
  expect(JSON.stringify(result)).not.toContain('omitted');
  expect(await read(receipt)).toEqual({ kind: 'unavailable' });
  expect(sent).toHaveLength(3);
  expect(sent.every((request) => request.method === 'GET' && !request.headers.has('authorization'))).toBe(true);
});

test('a different or incomplete revision supplies no verdict and cannot start a current evidence read', async () => {
  const detail = proposal(selected);
  for (const body of [
    { ...detail, subject: crypto.randomUUID() },
    { ...detail, revision: { ...detail.revision, kind: 'accept' } },
    { ...detail, revision: { ...detail.revision, revision: 8 } },
    { ...detail, change: { kind: 'record' } },
    proposal(selected, { context: crypto.randomUUID() }),
    proposal({ ...selected, rank: null }),
    proposal({ ...selected, decision: { ...decision, head: 0 } }),
  ]) {
    const { sent, agent } = tools('read', [Response.json(body)]);
    expect(await agent.call('subject_proposal_status', receipt)).toEqual({ kind: 'unavailable' });
    expect(sent).toHaveLength(1);
  }
});

test('native selection alone never promotes a different edition, an omitted row, a lower rank or a spoiler', async () => {
  const spoiler = {
    property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
    value: { type: 'value', content: { amount: '+1', unit: '1' } },
  };
  const hidden = { ...credit, qualifiers: [spoiler] };
  const deprecated = { ...selected, rank: 'deprecated' };
  for (const [reading, response] of [
    [selected, Response.json(current([credit], { id: crypto.randomUUID() }))],
    [selected, Response.json(current([credit], { context: crypto.randomUUID() }))],
    [selected, Response.json(current([otherCredit]))],
    [selected, Response.json(current([], { relationCounts: { [property]: 14 } }))],
    [selected, Response.json(current([{ ...credit, rezics: { ...credit.rezics, revision: 6 } }]))],
    [selected, Response.json(current([{ ...credit, rezics: { ...credit.rezics, release: 'other' } }]))],
    [selected, Response.json(current([credit, { ...otherCredit, rank: 'preferred' }]))],
    [deprecated, Response.json(current([{ ...credit, rank: 'deprecated' }]))],
    [selected, Response.json(current([hidden]))],
    [selected, Response.json({ ...current([credit]), related: {} })],
    [selected, Response.json({ private: 'withheld' }, { status: 503 })],
  ] as const) {
    const { agent, sent } = tools('read', [Response.json(proposal(reading)), response]);
    const result = await agent.call('subject_proposal_status', receipt);
    expect(result).toMatchObject({ ...reading, evidence: { kind: 'unavailable' } });
    expect(JSON.stringify(result)).not.toContain(translator);
    expect(sent).toHaveLength(2);
  }
});

test('managed Subject reads require an opted-in Library account and preserve repeated occurrences', async () => {
  const id = crypto.randomUUID();
  const options = { origin: 'https://kernel.test', token: 'test-only', accountId: crypto.randomUUID() };
  const query = { subjectId: id, subjectOwner: 'library' };
  const requests: URL[] = [];
  const collection = { id, subjectOwner: 'library', type: 'rezics:Collection', revision: 1, property: 'rezics:member' };
  const target = { family: 'subject', id: modelId };
  const members = ['Studio', 'Encore'].map((note) => ({ id: crypto.randomUUID(), target, holder: id, note }));
  const transport = (async (input) => {
    requests.push(new URL(input instanceof Request ? input.url : String(input)));
    return Response.json({ collection, members, next: 'continue' });
  }) as typeof fetch;
  const subjects = rezicsAgent({ ...options, fetch: transport, topics: ['subjects'] });
  await expect(subjects.call('subject_members', query)).rejects.toThrow();
  await expect(subjects.call('subject_inspect', query)).rejects.toThrow();
  expect(requests).toHaveLength(0);
  const agent = rezicsAgent({ ...options, fetch: transport, topics: ['subjects', 'library'] });
  const page = await agent.call('subject_members', query);
  expect(requests[0]?.pathname).toBe(`/v1/subjects/${id}/members`);
  expect(requests[0]?.searchParams.get('subjectOwner')).toBe('library');
  expect(page).toMatchObject({ collection, members, nextCursor: 'continue' });
});
