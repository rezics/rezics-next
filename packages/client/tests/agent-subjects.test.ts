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
function tools(access: 'read' | 'draft' | 'publish', replies: Response[]) {
  const sent: Request[] = [];
  const agent = rezicsAgent({
    origin: 'https://kernel.test',
    accountId: crypto.randomUUID(),
    token: 'test-only',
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
