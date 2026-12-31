import { expect, test } from 'bun:test';
import { PERSONAL_AGENT_CLIENT_ID, personalAgentAllows } from '@rezics/auth-contract';
import { rezicsAgent } from '@rezics/client/agent';
import { PAGE_GLOBAL_CONTEXT as global } from '@rezics/composition';
import { valueSchema } from '@rezics/definitions/contract';
import { json } from './recording-client.ts';

const id = () => Bun.randomUUIDv7();
const subjectId = id();
const typeId = 'bf:Instance';
const propertyId = 'schema:translator';
const target = id();
const release = 'sha256:' + '1'.repeat(64);
const label = { language: 'en', value: 'Night Train' };
const subjects = ['agent_subjects:read'];

function paired(scopes: string[], ...responses: Response[]) {
  const sent: Request[] = [];
  const agent = rezicsAgent({
    topics: ['subjects', 'collections', 'library'],
    access: 'publish',
    host: { authorize: () => true },
    personalSession: {
      origin: 'https://kernel.test',
      accountId: id(),
      sessionId: id(),
      clientId: PERSONAL_AGENT_CLIENT_ID,
      expiresAt: Date.now() + 60_000,
      isActive: () => true,
      scopes,
      allows: (operation) => personalAgentAllows(scopes, operation),
      fetch: (async (input, init) => {
        sent.push(new Request(input, init));
        return responses.shift()!;
      }) as typeof fetch,
    },
  });
  return { agent, sent };
}

test('paired Context discovery continues through empty pages and discloses only active labels', async () => {
  const club = { id: id(), kind: 'community', labels: { en: 'Club' }, state: 'active' };
  const { agent, sent } = paired(
    subjects,
    json(200, { contexts: [], next: 'later' }),
    json(200, { contexts: [club], next: null }),
    json(200, { contexts: [{ ...club, state: 'deleted' }], next: null }),
  );
  const input = { query: 'Cl', language: 'en' };
  const first = (await agent.call('subject_contexts', input)) as { next: object };
  expect(await agent.call('subject_contexts', first.next)).toEqual({
    items: [{ id: club.id, kind: 'community', label: { text: 'Club', lang: 'en' } }],
    next: null,
  });
  expect(Object.fromEntries(new URL(sent[1]!.url).searchParams)).toEqual({ query: 'Cl', cursor: 'later', limit: '20' });
  await expect(agent.call('subject_contexts', input)).rejects.toThrow('Invalid editorial Context page');
});

test('paired evidence review retains an explicit adoption without reading Context policy or offering a write', async () => {
  const holder = (context: string) =>
    json(
      200,
      {
        subject: {
          id: subjectId,
          type: typeId,
          context,
          revision: 12,
          release,
          labels: { en: label.value },
          descriptions: {},
          aliases: {},
          statements: {},
        },
      },
      { etag: '"12"' },
    );
  const type = () =>
    json(200, {
      typeId,
      releaseDigest: release,
      definition: { properties: [propertyId] },
      properties: {
        [propertyId]: {
          datatype: 'wikibase-item',
          relation: { group: 'credit' },
          multivalued: true,
          targets: ['schema:Person'],
          qualifiers: [],
          value: valueSchema('wikibase-item'),
        },
      },
    });
  const candidate = id();
  const club = id();
  const statement = {
    id: candidate,
    rank: 'normal',
    property: { id: propertyId, data_type: 'wikibase-item' },
    value: { type: 'value', content: target },
    references: [],
    qualifiers: [],
    rezics: { release, revision: 7 },
  };
  const { agent, sent } = paired(
    subjects,
    holder(global),
    type(),
    json(200, {
      previews: [{ original: target, summary: { id: target, type: 'schema:Person', types: [], label: null } }],
    }),
    holder(global),
    holder(global),
    holder(club),
    type(),
    json(200, {
      adoption: { mode: 'replace', head: 3 },
      next: 'more',
      candidates: [
        {
          id: candidate,
          statement,
          release,
          revision: 7,
          decision: 'accepted',
          head: 1,
          retracted: null,
          rank: 'normal',
        },
      ],
    }),
    holder(club),
    holder(club),
    type(),
    json(200, { adoption: null, next: null, candidates: [] }),
    holder(club),
  );
  const authority = { state: 'unavailable', operations: [] };
  const schema = await agent.call('rezics_capabilities', { tool: 'subject_candidates' });
  expect(schema).toMatchObject({
    operations: ['subject.get', 'definition_types.read', 'subject.list_candidates'],
  });
  expect(schema).not.toHaveProperty('inputSchema.properties.reviewAdoption');
  const proposal = await agent.call('subject_proposal_review', {
    subjectId,
    suggestions: [{ propertyId, value: target, sourceUrl: 'https://publisher.test/edition' }],
  });
  expect(proposal).toMatchObject({
    authority,
    items: [
      {
        state: 'review',
        action: null,
        identities: [{ id: target, state: 'matched' }],
        competition: { tool: 'subject_candidates', input: { slot: { target } } },
      },
    ],
  });
  expect(
    await agent.call('subject_terms_review', { subjectId, edits: [{ language: 'en', label: 'New title' }] }),
  ).toMatchObject({ authority, before: [{ label: label.value }], action: null });
  const competition = (await agent.call('subject_candidates', {
    subjectId,
    context: club,
    propertyId,
    slot: { target },
  })) as { next: object };
  expect(competition).toMatchObject({
    authority,
    contextName: null,
    mayAdopt: false,
    adoption: null,
    policy: { state: 'unavailable', effective: null, explicit: 'replace', adoptionHead: 3 },
    items: [{ candidate, decisionHead: 1, evidence: { id: candidate }, actions: [], forSelection: null }],
  });
  expect(await agent.call('subject_candidates', competition.next)).toMatchObject({
    policy: { state: 'unavailable', effective: null, explicit: null, adoptionHead: null },
  });
  for (const name of ['subject_propose', 'subject_terms', 'subject_accept', 'subject_reject', 'subject_adopt'])
    await expect(agent.call(name, {})).rejects.toThrow('disabled');
  expect(sent).toHaveLength(13);
  expect(sent.every((request) => request.method === 'GET' && !request.url.includes('/contexts/'))).toBeTrue();
  expect(Object.fromEntries(new URL(sent[11]!.url).searchParams)).toMatchObject({
    context: club,
    target,
    cursor: 'more',
  });
});

test('prefix context stays on the matching hit and exact previews keep omissions, repeats and redirects separate', async () => {
  const alias = id();
  const missing = id();
  const summary = { id: subjectId, type: typeId, types: [typeId], label };
  const hit = { id: subjectId, type: typeId, labels: { en: label.value }, summary };
  const context = {
    subjectId,
    status: 'available',
    creator: { id: target, label, property: 'schema:author', role: label },
    relation: { kind: 'work', id: id(), label, date: { state: 'withheld', property: 'schema:datePublished' } },
  };
  const as_of = '2026-03-01T00:00:00.000Z';
  const { agent, sent } = paired(
    subjects,
    json(200, { as_of, subjects: [{ ...hit, workContext: context }] }),
    json(200, { as_of, subjects: [{ ...hit, workContext: { ...context, subjectId: alias } }] }),
    json(200, {
      previews: [
        { original: alias, summary },
        { original: subjectId, summary },
      ],
    }),
  );
  const prefix = { text: 'Night', typeId };
  await expect(agent.call('subject_suggest', { ...prefix, picker: 'work' })).rejects.toThrow();
  expect(await agent.call('subject_suggest', prefix)).toMatchObject({
    exhaustive: false,
    items: [{ subjectId, role: { kind: 'edition' }, workContext: context }],
  });
  const query = new URL(sent[0]!.url).searchParams;
  expect(query.has('picker')).toBeFalse();
  expect(JSON.parse(query.get('filter')!)).toEqual({ type: { in: [typeId] } });
  await expect(agent.call('subject_suggest', prefix)).rejects.toThrow('identity');
  expect(await agent.call('subject_previews', { subjectIds: [subjectId, missing, alias, subjectId] })).toMatchObject({
    items: [
      { state: 'exact', subjectId },
      { original: missing, state: 'unavailable' },
      { original: alias, state: 'redirected', subjectId },
      { state: 'exact', subjectId },
    ],
  });
  expect(new URL(sent[2]!.url).searchParams.get('ids')).toBe([subjectId, missing, alias].join(','));
});

test('undisclosed relation totals still lead to evidence and a reported source date remains unverified', async () => {
  const report = {
    id: id(),
    recordedAt: '2026-02-01T00:00:00.000Z',
    sourceModifiedOn: '2026-01-01',
    evidenceUrl: 'https://publisher.test/facts',
  };
  const { agent, sent } = paired(
    subjects,
    json(200, { content: null }),
    json(200, { reports: [report] }),
    json(200, { reports: [{ ...report, evidenceUrl: 'https://person@publisher.test/' }] }),
  );
  expect(await agent.call('subject_counts', { subjectId, propertyId })).toMatchObject({
    properties: [
      {
        propertyId,
        in: null,
        out: null,
        incoming: { tool: 'subject_links' },
        outgoing: { tool: 'subject_inspect', input: { relation: propertyId } },
      },
    ],
  });
  expect(await agent.call('subject_source_updates', { subjectId })).toMatchObject({
    scope: 'recent',
    evidence: 'unverified',
    items: [report],
    history: { tool: 'subject_history' },
  });
  await expect(agent.call('subject_source_updates', { subjectId })).rejects.toThrow('source report');
  await expect(agent.call('subject_collections', { subjectId })).rejects.toThrow('disabled');
  expect(sent).toHaveLength(3);
});

test('the Collection grant alone follows sparse membership pages without exposing the curator or inventing Subject access', async () => {
  const collectionId = id();
  const cursor = 'pairs/+?=';
  const count = { exact: true, value: 1 };
  const { agent, sent } = paired(
    ['agent_collections:read'],
    json(200, { collections: [], next: cursor, count }),
    json(200, {
      collections: [{ id: collectionId, title: 'Night', multiplicity: 3, curatorAccountId: id() }],
      next: null,
      count,
    }),
  );
  const first = (await agent.call('subject_collections', { subjectId })) as { next: object };
  const page = await agent.call('subject_collections', first.next);
  expect(page).toMatchObject({
    count,
    next: null,
    items: [{ collectionId, multiplicity: 3, members: { tool: 'collection_member_list' } }],
  });
  expect(JSON.stringify(page)).not.toContain('curatorAccountId');
  await expect(agent.call('subject_previews', { subjectIds: [subjectId] })).rejects.toThrow('disabled');
  expect(sent).toHaveLength(2);
  expect(Object.fromEntries(new URL(sent[1]!.url).searchParams)).toMatchObject({ limit: '20', view: 'BASIC', cursor });
});

test('managed Subject and Collection conditions need both existing reads while ordinary Subjects remain available', async () => {
  const query = { subjectId, subjectOwner: 'library' };
  const filter = { collection: { id: subjectId } };
  const subject = {
    id: subjectId,
    context: global,
    type: typeId,
    revision: 1,
    release,
    labels: { en: label.value },
    descriptions: {},
    statements: {},
  };
  const restricted = paired(subjects, json(200, { subject }));
  for (const name of ['subject_inspect', 'subject_members'])
    await expect(restricted.agent.call(name, query)).rejects.toThrow('Collection read');
  await expect(restricted.agent.call('subject_search', { filter })).rejects.toThrow('Collection read');
  await expect(restricted.agent.call('subject_suggest', { text: 'Night', filter })).rejects.toThrow('Collection read');
  await expect(restricted.agent.call('subject_facets', { filter, propertyId: 'type' })).rejects.toThrow(
    'Collection read',
  );
  expect(await restricted.agent.call('subject_inspect', { subjectId })).toMatchObject({ id: subjectId, type: typeId });
  expect(restricted.sent).toHaveLength(1);
  expect(new URL(restricted.sent[0]!.url).searchParams.has('subjectOwner')).toBeFalse();

  const collection = {
    id: subjectId,
    subjectOwner: 'library',
    type: 'rezics:Collection',
    revision: 1,
    property: 'rezics:member',
  };
  const admitted = paired(
    [...subjects, 'agent_collections:read'],
    json(200, { subject: { ...subject, type: collection.type }, collection }),
    json(200, { collection, members: [], next: 'continue' }),
    json(200, { as_of: '2026-03-01T00:00:00.000Z', subjects: [] }),
  );
  const inverse = { statement: { property: propertyId, inverse: true, in: [target] } };
  for (const condition of [{ and: [filter, inverse] }, { owner: { presence: true } }, inverse])
    await expect(admitted.agent.call('subject_suggest', { text: 'Night', filter: condition })).rejects.toThrow(
      'subject_search',
    );
  expect(await admitted.agent.call('subject_inspect', query)).toMatchObject({ collection });
  expect(await admitted.agent.call('subject_members', query)).toMatchObject({ collection, nextCursor: 'continue' });
  expect(admitted.sent.map((request) => new URL(request.url).searchParams.get('subjectOwner'))).toEqual([
    'library',
    'library',
  ]);
  const scoped = { and: [filter, { type: { in: [typeId] } }] };
  expect(await admitted.agent.call('subject_suggest', { text: 'Night', filter: scoped })).toMatchObject({ items: [] });
  const parameters = new URL(admitted.sent[2]!.url).searchParams;
  expect(JSON.parse(parameters.get('filter')!)).toEqual(scoped);
  expect(parameters.has('picker')).toBeFalse();
});

test('a changed active pin and an unrelated Type frame cannot reinterpret reviewed Chapter kinds', async () => {
  const concept = id();
  const { agent } = paired(
    subjects,
    json(200, { digest: release, head: 4 }),
    json(200, { typeId: 'schema:Book', label: 'Book', language: 'en' }),
    json(200, { items: [{ id: concept, member: 'main', labels: { en: 'Main' } }] }),
    json(200, { items: [{ id: concept, member: 'invented', labels: { en: 'Main' } }] }),
  );
  expect(await agent.call('subject_definitions', { expectedRelease: 'sha256:' + '2'.repeat(64) })).toMatchObject({
    state: 'changed',
    release,
    head: 4,
  });
  await expect(agent.call('subject_type_frame', { typeId })).rejects.toThrow('Type frame');
  expect(await agent.call('subject_chapter_kinds', {})).toMatchObject({
    property: 'rezics:chapterKind',
    items: [{ id: concept, member: 'main' }],
  });
  await expect(agent.call('subject_chapter_kinds', {})).rejects.toThrow('Chapter kind');
});

test('a game genre lookup cannot substitute another scheme member or a source tag', async () => {
  const concept = id();
  const { agent } = paired(
    subjects,
    json(200, { items: [{ id: concept, member: 'visual-novel', labels: { en: 'Visual novel' } }] }),
    json(200, { items: [{ id: concept, member: 'main', labels: { en: 'Visual novel' } }] }),
  );
  expect(await agent.call('subject_game_genres', {})).toMatchObject({
    property: 'schema:genre',
    items: [{ id: concept, member: 'visual-novel' }],
  });
  await expect(agent.call('subject_game_genres', {})).rejects.toThrow('Game genre');
});
