import { expect, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { valueSchema } from '@rezics/definitions/contract';
import { rezicsAgent } from '../src/agent/index.ts';
import { agentAccount } from './agent-token.ts';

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
function tools(access: 'read' | 'draft' | 'publish', replies: Response[], anonymous = false, allowDiscard = false) {
  const sent: Request[] = [];
  const account = agentAccount();
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    ...(anonymous ? {} : account),
    access,
    allowDiscard,
    fetch: (async (input, init) => {
      sent.push(new Request(input, init));
      const next = replies.shift();
      if (!next) throw new Error('Unexpected extra request.');
      return next;
    }) as typeof fetch,
  });
  return { sent, agent, account };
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

test('agent creation binds the story work and progress to the duplicate review without promoting a qualifier', async () => {
  const typeId = 'schema:Event';
  const work = '019a1b2c-3d4e-7f00-8a00-5b0000000061';
  const definition = bundledRelease.types[typeId]!;
  const event = { ...descriptor, typeId, definition, properties: bundledRelease.properties };
  const fact = {
    propertyId: 'rezics:storyWork',
    value: work,
    qualifiers: [{ propertyId: 'rezics:revealAt', value: { amount: '+19', unit: '1' } }],
    sourceUrl: 'https://example.org/episodes/19',
  };
  const identity = { typeId, language: 'en', label: 'The return', facts: [fact] };
  const { agent, sent } = tools('publish', [
    Response.json(event),
    Response.json(event),
    Response.json({
      previews: [{
        original: work,
        summary: { id: work, type: 'schema:Book', types: ['schema:CreativeWork'], label: { language: 'en', value: 'Water' } },
      }],
    }),
    Response.json({ subjects: [], next: null }),
    Response.json({ subject: { ...subject, type: typeId } }, { status: 201 }),
  ]);
  await expect(agent.call('subject_create_review', {
    identity: { ...identity, facts: [{ ...fact.qualifiers[0], sourceUrl: fact.sourceUrl }] },
  })).rejects.toThrow('unsupported');
  const review = (await agent.call('subject_create_review', { identity })) as { reviewSha256: string };
  expect(review).toMatchObject({ targets: [{ id: work, type: 'schema:Book' }] });
  const input = {
    duplicatesReviewed: true,
    permissionConfirmed: true,
    reviewSha256: review.reviewSha256,
    key: crypto.randomUUID(),
  };
  await expect(agent.call('subject_create', {
    ...input, identity: { ...identity, facts: [{ ...fact, qualifiers: [{ propertyId: 'rezics:revealAt', value: { amount: '+1', unit: '1' } }] }] },
  })).rejects.toThrow('Identity changed');
  await agent.call('subject_create', { ...input, identity });
  expect(await sent.at(-1)!.json()).toMatchObject({
    type: typeId,
    statements: {
      'rezics:storyWork': [{
        value: { type: 'value', content: work },
        qualifiers: [{ property: { id: 'rezics:revealAt' }, value: { content: { amount: '+19', unit: '1' } } }],
      }],
    },
  });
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
  const { sent, agent, account } = tools('publish', replies);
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
    expect(request.headers.get('authorization')).toBe('Bearer ' + account.token);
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
  const options = { origin: 'https://kernel.test', ...agentAccount() };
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

test('different Contexts separate unknown, absent and omitted evidence and scope each detail read to disclosed rows', async () => {
  const club = Bun.randomUUIDv7();
  const unknown = {
    ...credit,
    value: { type: 'somevalue' },
    references: Array.from({ length: 5 }, (_, i) => reference('https://publisher.test/' + i)),
  };
  const concealed = {
    ...otherCredit,
    qualifiers: [
      {
        property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
        value: { type: 'value', content: { amount: '+1', unit: '1' } },
      },
    ],
  };
  const left = Response.json(current([unknown, { ...credit, id: Bun.randomUUIDv7(), value: { type: 'novalue' } }]));
  const right = Response.json(current([concealed], { context: club, resolution: { [property]: 'suppressed' } }));
  const { agent } = tools('read', [
    left,
    right,
    Response.json(current([unknown])),
    Response.json(current([concealed])),
  ]);
  const input = { subjectId: edition, propertyId: property, revision: 12 };
  const result = await agent.call('subject_compare', {
    left: { subjectId: edition },
    right: { subjectId: edition, context: club },
    propertyId: property,
  });
  expect(result).toMatchObject({
    sameSubject: true,
    sameContext: false,
    sharedStatements: [],
    left: {
      statements: [
        { meaning: 'unknown', referenceCount: 5, attribution: { citations: 'unverified' } },
        { meaning: 'no_value' },
      ],
    },
    right: { propertyResolution: 'suppressed', state: 'omitted', statements: [] },
  });
  expect(JSON.stringify(result)).not.toContain('publisher.test/other');
  expect(
    await agent.call('subject_inspect', { ...input, detail: { statementId: candidate, reference: 4 } }),
  ).toMatchObject({
    detail: { reference: { index: 4, ...reference('https://publisher.test/4') }, next: null },
  });
  const hidden = await agent.call('subject_inspect', { ...input, detail: { statementId: concealed.id } });
  expect(hidden).toMatchObject({ statements: [], detail: { state: 'unavailable' } });
  expect(JSON.stringify(hidden)).not.toContain('publisher.test/other');
});

test('a prepared hosted chapter query keeps both occurrences of one Chapter and both volume membership IDs', async () => {
  const unique = () => Bun.randomUUIDv7();
  const scope = { kind: 'hosted', catalogueId: unique(), revisionId: unique(), sourceRevisionId: unique() };
  const label = { value: 'Night Train', language: 'en' };
  const chapter = { id: unique(), label };
  const items = [unique(), unique()].map((holder) => ({
    placement: { holder, statement: unique() },
    volume: { id: holder, statement: unique(), label },
    chapter,
    matched: { characters: [], tags: [] },
  }));
  const cursor = 'sealed/+?=';
  const { agent, sent } = tools('read', [
    Response.json({ preparing: true, next: cursor }, { status: 202 }),
    Response.json({ items, labels: [], basis: 'recordedFacts', next: null }),
  ]);
  const query = { scope, context, languages: ['en'], spoilerThreshold: 0, text: 'Night Train' };
  const started = (await agent.call('subject_chapters', { subjectId: edition, query })) as { next: object };
  expect(await agent.call('subject_chapters', started.next)).toMatchObject({ items, next: null });
  expect(await sent[1]!.json()).toEqual({ ...query, cursor });
});

const creditType = {
  typeId: 'bf:Instance',
  releaseDigest: 'latest',
  definition: { properties: [property] },
  properties: {
    [property]: {
      datatype: 'wikibase-item',
      labels: { en: 'Translator' },
      relation: { group: 'credit' },
      targets: ['schema:Person'],
      multivalued: true,
      qualifiers: ['rezics:spoilerLevel'],
      value: valueSchema('wikibase-item'),
    },
    'rezics:spoilerLevel': { datatype: 'quantity', qualifiers: [], value: valueSchema('quantity', { units: ['1'] }) },
  },
};
type Action = { tool: string; input: Record<string, unknown> };
const grant = (id: string, action: { action: string; operations: string[] }, subjectId?: string) =>
  Response.json({
    resources: [
      ...(subjectId
        ? [
            {
              id: subjectId,
              type: 'semantic.subject',
              viewerActions: [{ action: 'subject:read', operations: ['subject.list_candidates'] }],
            },
          ]
        : []),
      { id, type: 'semantic.context', viewerActions: [action] },
    ],
  });
const authorize = (action: Action) => ({ ...action.input, permissionConfirmed: true, key: Bun.randomUUIDv7() });

test('proposal review resolves targets in a batch and binds each qualified submission to the account and citations', async () => {
  const available = Bun.randomUUIDv7();
  const absent = Bun.randomUUIDv7();
  const sourceUrl = 'https://publisher.test/42';
  const extra = 'https://publisher.test/43';
  const { agent, sent } = tools('publish', [
    Response.json(current([])),
    Response.json(creditType),
    Response.json({
      previews: [{ original: available, summary: { id: available, type: 'schema:Person', types: [], label: null } }],
    }),
    grant(context, { action: 'statement:propose', operations: ['subject.propose'] }, edition),
    Response.json(current([])),
    Response.json({ candidate, revision: 13 }, { status: 201 }),
  ]);
  const level = { amount: '+0', unit: '1' };
  const row = {
    propertyId: property,
    value: available,
    sourceUrl,
    additionalSources: [extra],
    qualifiers: [{ propertyId: 'rezics:spoilerLevel', value: level }],
  };
  const review = (await agent.call('subject_proposal_review', {
    subjectId: edition,
    suggestions: [row, { ...row, value: absent }, { ...row, propertyId: 'schema:developer' }],
  })) as { items: { action: Action }[] };
  expect(review.items).toMatchObject([
    { state: 'review', competition: { input: { slot: { target: available } } } },
    { state: 'check_targets', action: null },
    { state: 'unsupported' },
  ]);
  expect(new URL(sent[2]!.url).searchParams.get('ids')).toBe(available + ',' + absent);
  const input = authorize(review.items[0]!.action);
  await expect(agent.call('subject_propose', { ...input, additionalSources: [sourceUrl + '/change'] })).rejects.toThrow(
    'review',
  );
  const other = tools('publish', []);
  await expect(other.agent.call('subject_propose', input)).rejects.toThrow('review');
  expect(other.sent).toHaveLength(0);
  expect(await agent.call('subject_propose', input)).toEqual({
    subjectId: edition,
    candidate,
    revision: 13,
    state: 'proposed',
  });
  expect(await sent[5]!.json()).toMatchObject({
    statement: {
      qualifiers: [{ property: { id: 'rezics:spoilerLevel' }, value: { type: 'value', content: level } }],
      references: [sourceUrl, extra].map((content) => ({ parts: [{ value: { content } }] })),
    },
  });
});

test('a sparse candidate review separates decision authority, slot authority and their independent heads', async () => {
  const club = Bun.randomUUIDv7();
  const scope = { subjectId: edition, context: club, propertyId: property, slot: { target: translator } };
  const cursor = 'more/+?=';
  const row = {
    id: candidate,
    statement: credit,
    revision: 7,
    release: 'original',
    decision: null,
    head: null,
    rank: null,
    retracted: null,
  };
  const accepted = { ...row, decision: 'accepted', head: 1 };
  const decide = { action: 'context:accept', operations: ['subject.accept_candidate', 'subject.adopt'] };
  const select = { action: 'context:adopt', operations: ['subject.adopt', 'subject.reject_candidate'] };
  const page = (candidates: unknown[], next: string | null, authority: typeof decide) => {
    const holder = () => Response.json(current([], { context: club, revision: authority === select ? 13 : 12 }));
    return [
      holder(),
      Response.json(creditType),
      Response.json({ candidates, next, adoption: { mode: 'inherit', head: 4 } }),
      Response.json({ context: { id: club, kind: 'community', labels: { en: 'Club' }, defaults: {} } }),
      grant(club, authority, edition),
      holder(),
    ];
  };
  const selection = [{ candidate, rank: 'normal' }];
  const { agent, sent } = tools('publish', [
    ...page([{ id: otherCredit.id, deleted: true }], cursor, decide),
    ...page([row], null, decide),
    Response.json({ acceptance: { context: club, candidate, head: 1, decision: 'accept' }, revision: 13 }),
    ...page([accepted], cursor, select),
    ...page([], null, select),
    Response.json({ adoption: { context: club, head: 5, property, mode: 'replace', selection }, revision: 14 }),
  ]);
  const first = (await agent.call('subject_candidates', scope)) as { next: object };
  expect(first).toMatchObject({ items: [], omitted: 1, next: { cursor } });
  expect(JSON.stringify(first)).not.toContain(otherCredit.id);
  const review = (await agent.call('subject_candidates', first.next)) as { items: { actions: Action[] }[] };
  expect(review).toMatchObject({ mayAdopt: false, policy: { adoptionHead: 4 }, items: [{ decisionHead: null }] });
  const actions = review.items[0]!.actions;
  expect(actions.map((entry) => entry.tool)).toEqual(['subject_accept']);
  const permission = authorize(actions[0]!);
  await expect(agent.call('subject_accept', { ...permission, context })).rejects.toThrow('review');
  expect(await agent.call('subject_accept', permission)).toMatchObject({ decision: 'accept', head: 1, revision: 13 });
  expect(await sent[12]!.json()).toEqual({ context: club, expected_head: null });
  expect(Object.fromEntries(new URL(sent[8]!.url).searchParams)).toMatchObject({
    target: translator,
    property,
    context: club,
    cursor,
  });
  const after = (await agent.call('subject_candidates', scope)) as { items: { forSelection: object }[]; next: object };
  expect(after).toMatchObject({ mayAdopt: true, items: [{ actions: [], decisionHead: 1, selected: false }] });
  const chosen = { ...after.items[0]!.forSelection, rank: 'normal' };
  const last = (await agent.call('subject_candidates', {
    ...after.next,
    reviewAdoption: { mode: 'replace', expectedHead: 4, selection: [chosen] },
  })) as { adoption: Action };
  const input = authorize(last.adoption);
  await expect(agent.call('subject_adopt', { ...input, selection: [] })).rejects.toThrow('review');
  await expect(agent.call('subject_adopt', { ...input, slot: { target: modelId } })).rejects.toThrow('review');
  expect(await agent.call('subject_adopt', input)).toMatchObject({ revision: 14, head: 5 });
  expect(await sent.at(-1)!.json()).toEqual({
    context: club,
    property,
    target: translator,
    selection,
    mode: 'replace',
    expected_head: 4,
  });
});

test('withdrawal needs publish and discard plus the original author action, then only a read after lost readback', async () => {
  const scope = { subjectId: edition, propertyId: property, candidate };
  const state = {
    subject: edition,
    property,
    candidate,
    viewer: 'account',
    state: 'available',
    selected: true,
    actions: { state: 'available', operations: ['delete'] },
  };
  for (const [level, allowDiscard] of [
    ['draft', true],
    ['publish', false],
  ] as const) {
    const restricted = tools(level, [Response.json(state)], false, allowDiscard);
    expect(await restricted.agent.call('subject_proposal_lifecycle', scope)).toMatchObject({ action: null });
    await expect(restricted.agent.call('subject_withdraw', {})).rejects.toThrow('disabled');
  }
  const { agent, sent } = tools(
    'publish',
    [
      Response.json({ ...state, actions: { state: 'unavailable' } }),
      Response.json(state),
      Response.json({ subject: edition, candidate, deleted: true }),
      Response.json({}, { status: 404 }),
      Response.json({ proposals: [], next: 'more/+?=' }),
      Response.json({
        proposals: [
          {
            subject: edition,
            candidate,
            property,
            subjectLabel: null,
            deletedAt: '2026-01-01T00:00:00Z',
            purgeAfter: '2026-02-01T00:00:00Z',
          },
        ],
        next: null,
      }),
      Response.json({
        ...state,
        state: 'deleted',
        selected: false,
        actions: { state: 'available', operations: ['restore'] },
      }),
      Response.json({ subject: edition, candidate, deleted: false }),
      Response.json({ ...state, selected: false }),
    ],
    false,
    true,
  );
  expect(await agent.call('subject_proposal_lifecycle', scope)).toMatchObject({
    authority: 'unavailable',
    action: null,
  });
  const current = (await agent.call('subject_proposal_lifecycle', scope)) as { action: Action };
  const input = authorize(current.action);
  await expect(agent.call('subject_withdraw', { ...input, candidate: otherCredit.id })).rejects.toThrow('review');
  const withdrawn = (await agent.call(current.action.tool, input)) as { retryRead: Action };
  expect(withdrawn).toMatchObject({ effect: 'applied', deleted: true, current: null, retryRead: { input: scope } });
  const empty = (await agent.call('subject_withdrawn', {})) as { next: object };
  const recovered = (await agent.call('subject_withdrawn', empty.next)) as { items: { inspect: Action }[] };
  expect(new URL(sent[5]!.url).searchParams.get('cursor')).toBe('more/+?=');
  const location = recovered.items[0]!.inspect;
  expect(location).toEqual(withdrawn.retryRead);
  const readback = (await agent.call(location.tool, location.input)) as { action: Action };
  expect(readback.action.tool).toBe('subject_restore');
  expect(await agent.call(readback.action.tool, authorize(readback.action))).toMatchObject({
    effect: 'applied',
    deleted: false,
    current: { globalSelected: false },
  });
  expect(sent.map(({ method }) => method)).toEqual(['GET', 'GET', 'DELETE', 'GET', 'GET', 'GET', 'GET', 'POST', 'GET']);
  expect(sent[2]!.headers.get('idempotency-key')).toBe(JSON.stringify(input.key));
});

test('a direct translation preserves omitted languages and cannot use a candidate grant or a changed revision', async () => {
  const edits = [{ language: 'ja', label: '夜行列車', aliases: null }];
  const holder = () =>
    Response.json(current([], { descriptions: {}, aliases: { ja: ['夜の列車'] } }), { headers: { etag: '"12"' } });
  const { agent, sent } = tools('publish', [
    holder(),
    grant(context, { action: 'statement:propose', operations: ['subject.propose'] }),
    holder(),
    grant(context, { action: 'statement:propose', operations: ['subject.terms'] }),
    Response.json({ subject: edition, revision: 13 }),
  ]);
  const read = () => agent.call('subject_terms_review', { subjectId: edition, edits });
  expect(await read()).toMatchObject({
    before: [{ language: 'ja', label: null, aliases: ['夜の列車'] }],
    action: null,
  });
  const ready = (await read()) as { action: Action };
  const input = authorize(ready.action);
  await expect(agent.call('subject_terms', { ...input, expectedRevision: 11 })).rejects.toThrow('review');
  expect(await agent.call('subject_terms', input)).toMatchObject({ changed: true, revision: 13 });
  expect(sent[4]!.headers.get('if-match')).toBe('"12"');
  expect(await sent[4]!.json()).toEqual({ labels: { ja: '夜行列車' }, aliases: { ja: null } });
});
