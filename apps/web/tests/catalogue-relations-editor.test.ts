import { expect, test } from 'bun:test';
import { relationFixture, relationProperty, relationActor, relationRole } from '../src/kernel/fake/catalogue-relations';
import { candidateContext } from '../src/subject/candidates';
import {
  candidateSlotForStatement,
  relationFields,
  relationDraftWithinBounds,
  validRelationSlot,
  type RelationConfirmation,
  type RelationTypeDescriptor,
} from '../src/subject/relation-candidates';

const confirmation = (
  fixture: ReturnType<typeof relationFixture>,
  candidate: string,
  operation: RelationConfirmation['operation'],
  head: number | null,
): RelationConfirmation => ({
  id: fixture.id,
  slot: fixture.slot,
  candidate,
  operation,
  head,
  key: crypto.randomUUID(),
  rank: 'preferred',
});

test('an edition correction keeps the proposed target on the statement and uses the shared parent head', async () => {
  const fixture = relationFixture('translators');
  const property = 'schema:exampleOfWork';
  const slot = { property, target: relationActor };
  const statement = {
    property: { id: property, data_type: 'wikibase-item' as const },
    value: { type: 'value' as const, content: relationActor },
    qualifiers: [],
    references: fixture.draft.references,
  };
  fixture.publicRead.subject.statements[property] = [
    { ...fixture.original, ...statement, value: { type: 'value', content: relationRole } },
  ];
  const submitted = await fixture.transport.propose({ id: fixture.id, slot, statement, key: crypto.randomUUID() });
  if (!submitted.ok) throw new Error('Expected an edition parent proposal');
  const read = await fixture.transport.read(slot);
  if (!read.ok || !read.page?.adoption) throw new Error('Missing the shared edition head');
  expect(read.fields.find((field) => field.id === property)?.singleParent).toBe(true);
  expect(read.page.candidates.map((candidate) => candidate.id)).toContain(submitted.candidate);
  for (const call of fixture.calls.filter((call) => call.path.endsWith('/candidates') && call.method === 'GET'))
    expect(call.query).not.toHaveProperty('target');
  const accepted = await fixture.transport.confirm({
    ...confirmation(fixture, submitted.candidate, 'accept', null), slot,
  });
  expect(accepted.ok).toBe(true);
  const adopted = await fixture.transport.confirm({
    ...confirmation(fixture, submitted.candidate, 'adopt', read.page.adoption.head), slot,
  });
  expect(adopted.ok).toBe(true);
  expect(fixture.calls.find((call) => call.path.endsWith(':adopt'))?.body).not.toHaveProperty('target');
  expect(fixture.publicRead.subject.statements[property]?.map((item) => item.id)).toEqual([submitted.candidate]);
});

test('one Story work head reviews a complete cited assertion and rejects a missing disclosure point', async () => {
  const fixture = relationFixture('story-event');
  const { id, slot, draft, transport } = fixture;
  const submit = () => transport.propose({ id, slot, statement: draft, key: crypto.randomUUID() });
  draft.qualifiers = draft.qualifiers.filter(({ property }) => property.id !== 'rezics:revealAt');
  expect((await submit()).ok).toBe(false);
  expect(fixture.calls.some((call) => call.method === 'POST' && call.path.endsWith('/candidates'))).toBe(false);
  draft.qualifiers.push({
    property: { id: 'rezics:revealAt', data_type: 'quantity' },
    value: { type: 'value', content: { amount: '+20', unit: '1' } },
  });
  const submitted = await submit();
  if (!submitted.ok) throw new Error('Missing story work proposal');
  const read = await transport.read(slot);
  if (!read.ok || !read.page?.adoption) throw new Error('Missing the Story work head');
  expect(read.fields.find((field) => field.id === slot.property)?.singleParent).toBe(true);
  for (const call of fixture.calls.filter((call) => call.path.endsWith('/candidates') && call.method === 'GET'))
    expect(call.query).not.toHaveProperty('target');
  expect((await transport.confirm(confirmation(fixture, submitted.candidate, 'accept', null))).ok).toBe(true);
  const adopted = await transport.confirm(confirmation(fixture, submitted.candidate, 'adopt', read.page.adoption.head));
  expect(adopted.ok).toBe(true);
  expect(fixture.calls.find((call) => call.path.endsWith(':adopt'))?.body).not.toHaveProperty('target');
  const selected = fixture.publicRead.subject.statements[slot.property]!;
  expect(selected).toHaveLength(1);
  expect(selected[0]?.qualifiers).toEqual(draft.qualifiers);
  expect(selected[0]?.references[0]?.parts).toEqual(draft.references[0]?.parts);
});

test('classification contribution and review use the released Concept target slot', () => {
  const fixture = relationFixture();
  const target = {
    property: { id: 'schema:genre' },
    value: { type: 'value' as const, content: relationActor },
    qualifiers: [],
    references: [],
  };

  expect(relationFields(fixture.descriptor, 'en').some((field) => field.id === 'schema:genre')).toBe(true);
  expect(candidateSlotForStatement({ ...target, property: { id: 'schema:keywords' } }, fixture.release)).toEqual({
    target: relationActor,
  });
  expect(candidateSlotForStatement(target, fixture.release)).toEqual({ target: relationActor });
  expect(
    candidateSlotForStatement({ ...target, property: { id: 'schema:gamePlatform' } }, fixture.release),
  ).toBeUndefined();
});

test('Public credit readback follows the exact role past twelve preview rows with no private credentials', async () => {
  const fixture = relationFixture();
  const { id, slot, transport } = fixture;
  fixture.publicRead.subject.statements[relationProperty] = [
    fixture.sibling,
    ...Array.from({ length: 11 }, () => ({
      ...fixture.neighbor,
      id: crypto.randomUUID(),
      value: { type: 'value' as const, content: crypto.randomUUID() },
    })),
    fixture.original,
  ];
  const read = await transport.read(slot);
  if (!read.ok) throw new Error('Missing late public credit');
  expect(read.public.subject.statements[relationProperty]?.[0]?.id).toBe(fixture.original.id);
  const proposed = await transport.propose({ id, slot, statement: fixture.draft, key: crypto.randomUUID() });
  if (!proposed.ok) throw new Error('Missing credit proposal');
  await transport.confirm({ ...confirmation(fixture, proposed.candidate, 'accept', null), credit: true });
  const adopted = await transport.confirm({ ...confirmation(fixture, proposed.candidate, 'adopt', 7), credit: true });
  expect(adopted).toMatchObject({ ok: true, kind: 'selected' });
  if (!adopted.ok || !adopted.public) throw new Error('Missing public readback');
  expect(adopted.public.subject.statements[relationProperty]?.[0]?.id).toBe(proposed.candidate);
  expect(fixture.calls.filter((call) => call.path.endsWith('/relations')).at(-1)).toMatchObject({
    query: { ...slot, limit: '32' }, authorization: null, session: 'relation-session',
  });
});

test('Contribute and review a relation or qualified credit in its exact slot through the existing API and reader with honest failure states', async () => {
  const fixture = relationFixture();
  const read = await fixture.transport.read(fixture.slot);
  if (!read.ok || !read.page) throw new Error('Expected exact-slot review');
  expect(read.page.candidates.map((item) => item.id)).toEqual([fixture.candidate.id]);
  expect(read.fields.find((field) => field.id === relationProperty)?.slotKey).toBe('wdt:P453');
  expect(fixture.calls.find((call) => call.path.endsWith('/candidates'))?.query).toMatchObject({
    property: relationProperty,
    target: relationActor,
    key: relationRole,
    context: candidateContext,
  });
  expect(fixture.calls.filter((call) => call.method === 'GET')).toHaveLength(2);
  expect(validRelationSlot({ ...fixture.slot, sameAs: 'https://example.org/actor' })).toBe(false);

  const proposal = {
    id: fixture.id,
    slot: fixture.slot,
    statement: structuredClone(fixture.draft),
    key: crypto.randomUUID(),
  };
  proposal.statement.qualifiers.push({
    property: { id: 'schema:position', data_type: 'string' },
    value: { type: 'value', content: '2' },
  });
  const proposed = await fixture.transport.propose(proposal);
  if (!proposed.ok) throw new Error('Expected proposal');
  const write = fixture.calls.find((call) => call.method === 'POST' && call.path.endsWith('/candidates'))!;
  expect(write.body).toEqual({
    statement: {
      property: { id: relationProperty },
      value: { type: 'value', content: relationActor },
      qualifiers: [
        { property: { id: 'wdt:P453' }, value: { type: 'value', content: relationRole } },
        { property: { id: 'wdt:P1932' }, value: { type: 'value', content: 'Original credit' } },
        { property: { id: 'schema:position' }, value: { type: 'value', content: '2' } },
      ],
      references: [
        {
          parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: 'https://example.org/credits' } }],
        },
      ],
    },
  });
  expect(write.key).toBe(`"${proposal.key}"`);
  expect(write.authorization).toBe('Bearer fixture');
  expect(write.session).toBe('relation-session');
  expect(fixture.publicRead.subject.statements[relationProperty]?.map((item) => item.id)).not.toContain(
    proposed.candidate,
  );
  const accepted = await fixture.transport.confirm(confirmation(fixture, proposed.candidate, 'accept', null));
  expect(accepted).toMatchObject({ ok: true, kind: 'accepted' });
  const refreshed = await fixture.transport.read(fixture.slot);
  if (!refreshed.ok || !refreshed.page) throw new Error('Expected current candidate heads');
  expect(refreshed.page.candidates.find((item) => item.id === proposed.candidate)?.head).toBe(1);
  const adopt = {
    ...confirmation(fixture, proposed.candidate, 'adopt', refreshed.page.adoption!.head),
    cursor: 'credit-continuation',
  };
  const result = await fixture.transport.confirm(adopt);
  if (!result.ok || !result.public) throw new Error('Expected public reader');
  expect(result.kind).toBe('selected');
  expect(
    fixture.calls.filter((call) => call.method === 'GET' && call.path.endsWith('/candidates')).at(-1)?.query.cursor,
  ).toBe('credit-continuation');
  expect(result.public.subject.statements[relationProperty]).toEqual([
    fixture.sibling,
    fixture.neighbor,
    expect.objectContaining({
      id: proposed.candidate,
      rank: 'preferred',
      qualifiers: proposal.statement.qualifiers,
      references: proposal.statement.references.map((reference) => ({ ...reference, hash: 'citation' })),
    }),
  ]);
  expect(fixture.calls.find((call) => call.path.endsWith(':adopt'))?.body).toEqual({
    context: candidateContext,
    ...fixture.slot,
    mode: 'replace',
    selection: [{ candidate: proposed.candidate, rank: 'preferred' }],
    expected_head: 7,
  });
  expect(fixture.calls.at(-1)).toMatchObject({ method: 'GET', authorization: null, session: 'relation-session' });

  const unresolved = relationFixture('unresolved');
  const external = await unresolved.transport.read({
    property: 'schema:author',
    sameAs: 'https://example.org/people/original',
  });
  if (!external.ok || !external.page) throw new Error('Expected unresolved source slot');
  expect(external.page.candidates[0]?.statement.value).toEqual({ type: 'somevalue' });
  const query = unresolved.calls.find((call) => call.path.endsWith('/candidates'))!.query;
  expect(query.sameAs).toBe('https://example.org/people/original');
  expect(query.target).toBeUndefined();
  expect(query.key).toBeUndefined();
});

test('an exact descriptor for another active release admits its localized relation and qualifier definitions', async () => {
  const fixture = relationFixture('ready', 'fr');
  const typeId = 'test:CrossReleaseWork';
  const propertyId = 'test:relatedWork';
  const qualifierId = 'test:workRole';
  const relation = structuredClone(fixture.release.properties[relationProperty]!);
  relation.labels = { en: 'related work', fr: 'œuvre liée' };
  relation.targets = ['schema:Book'];
  relation.qualifiers = [qualifierId];
  relation.relation = { group: 'association', slotKey: qualifierId };
  const qualifier = structuredClone(fixture.release.properties['wdt:P453']!);
  qualifier.labels = { en: 'work role', fr: 'rôle lié' };
  const descriptor: RelationTypeDescriptor = {
    typeId,
    releaseDigest: `sha256:${'d'.repeat(64)}`,
    definition: {
      ...structuredClone(fixture.release.types['schema:Movie']!),
      properties: [propertyId, 'schema:url'],
    },
    properties: {
      [propertyId]: relation,
      [qualifierId]: qualifier,
      'schema:url': fixture.release.properties['schema:url']!,
    },
  };
  fixture.publicRead.subject.type = typeId;
  fixture.setDescriptor(descriptor);

  const read = await fixture.transport.read();
  if (!read.ok) throw new Error('Expected the exact cross-release Type descriptor');
  expect(fixture.release.types[typeId]).toBeUndefined();
  expect(read.descriptor.releaseDigest).toBe(descriptor.releaseDigest);
  expect(read.fields).toEqual([
    expect.objectContaining({
      id: propertyId,
      label: 'œuvre liée',
      targets: ['schema:Book'],
      slotKey: qualifierId,
      qualifiers: [expect.objectContaining({ id: qualifierId, label: 'rôle lié', targets: ['wd:Q95074'] })],
    }),
  ]);
});

test('a missing descriptor is unavailable, then the same Type read recovers when its descriptor returns', async () => {
  const fixture = relationFixture();
  const complete = fixture.descriptor;
  fixture.setDescriptorAvailable(false);
  expect(await fixture.transport.read(fixture.slot)).toEqual({ ok: false, reason: 'unavailable' });

  fixture.setDescriptorAvailable(true);
  const incompleteProperties = { ...complete.properties };
  delete incompleteProperties['wdt:P453'];
  fixture.setDescriptor({ ...complete, properties: incompleteProperties });
  expect(await fixture.transport.read(fixture.slot)).toEqual({ ok: false, reason: 'unavailable' });

  fixture.setDescriptor(complete);
  const recovered = await fixture.transport.read(fixture.slot);
  if (!recovered.ok) throw new Error('Expected relation metadata recovery');
  expect(recovered.fields.some((field) => field.id === relationProperty)).toBe(true);
  expect(recovered.page?.candidates.map((candidate) => candidate.id)).toEqual([fixture.candidate.id]);
});

test('uncertain proposal replay keeps the exact native command when its current descriptor becomes unavailable', async () => {
  const fixture = relationFixture('lost-proposal-response');
  const proposal = {
    id: fixture.id,
    slot: fixture.slot,
    statement: structuredClone(fixture.draft),
    key: crypto.randomUUID(),
  };

  expect(await fixture.transport.propose(proposal)).toEqual({ ok: false, reason: 'unavailable', retry: true });
  const first = fixture.calls.find((call) => call.method === 'POST' && call.path.endsWith('/candidates'))!;
  fixture.setDescriptorAvailable(false);
  const beforeReplay = fixture.calls.length;
  const retried = await fixture.transport.propose({ ...proposal, retry: true });
  if (!retried.ok) throw new Error('Expected native idempotent replay');

  const replay = fixture.calls.slice(beforeReplay);
  expect(replay.filter((call) => call.method === 'GET')).toHaveLength(0);
  expect(replay.find((call) => call.method === 'POST')).toMatchObject({
    key: `"${proposal.key}"`,
    body: first.body,
  });
});

test('reject sends the original relation decision key as a structured string', async () => {
  const fixture = relationFixture();
  const reject = confirmation(fixture, fixture.candidate.id, 'reject', null);
  expect(await fixture.transport.confirm(reject)).toMatchObject({ ok: true, kind: 'rejected' });
  expect(fixture.calls.find((call) => call.path.endsWith(':reject'))?.key).toBe(`"${reject.key}"`);
});

test('stale exact-slot decisions retain the intended statement and require reread; uncertain retries retain keys and never substitute private JSON for public selection', async () => {
  const fixture = relationFixture();
  const intended = structuredClone(fixture.draft);
  const accept = confirmation(fixture, fixture.candidate.id, 'accept', null);
  expect(await fixture.transport.confirm(accept)).toMatchObject({ ok: true, kind: 'accepted' });
  const stale = confirmation(fixture, fixture.candidate.id, 'adopt', 6);
  expect(await fixture.transport.confirm(stale)).toEqual({ ok: false, reason: 'stale' });
  expect(fixture.adopted).toBe(false);
  expect(fixture.draft).toEqual(intended);
  const current = await fixture.transport.read(fixture.slot);
  if (!current.ok || !current.page) throw new Error('Expected refreshed slot');
  const explicit = confirmation(fixture, fixture.candidate.id, 'adopt', current.page.adoption!.head);
  expect(explicit.key).not.toBe(stale.key);
  fixture.setScenario('lost-response');
  expect(await fixture.transport.confirm(explicit)).toEqual({ ok: false, reason: 'unavailable' });
  expect(await fixture.transport.confirm(explicit)).toMatchObject({ ok: true, kind: 'selected' });
  const retries = fixture.calls.filter((call) => call.path.endsWith(':adopt')).slice(-2);
  expect(retries.map((call) => call.key)).toEqual([`"${explicit.key}"`, `"${explicit.key}"`]);
  expect(retries[0]?.body).toEqual(retries[1]?.body);

  const pending = relationFixture('pending');
  await pending.transport.confirm(confirmation(pending, pending.candidate.id, 'accept', null));
  expect(await pending.transport.confirm(confirmation(pending, pending.candidate.id, 'adopt', 7))).toMatchObject({
    ok: true,
    kind: 'pending',
  });
  expect(
    pending.publicRead.subject.statements[relationProperty]?.some((item) => item.id === pending.candidate.id),
  ).toBe(false);
  const denied = relationFixture('denied');
  expect(await denied.transport.read(denied.slot)).toEqual({ ok: false, reason: 'denied' });
  expect(denied.calls.some((call) => call.method === 'POST')).toBe(false);
  for (const state of ['retracted', 'ready'] as const) {
    const blocked = relationFixture(state);
    if (state === 'ready') {
      blocked.candidate.decision = 'accepted';
      blocked.candidate.rank = 'deprecated';
    }
    expect(await blocked.transport.confirm(confirmation(blocked, blocked.candidate.id, 'adopt', 7))).toEqual({
      ok: false,
      reason: 'invalid',
    });
    expect(blocked.calls.some((call) => call.path.endsWith(':adopt'))).toBe(false);
  }
});

test('relationship eligibility batches exact disclosure with separate mounted operations and unavailable components', async () => {
  const fixture = relationFixture();
  fixture.setActions(['subject.propose']);
  const read = await fixture.transport.read(fixture.slot);
  if (!read.ok) throw new Error('Expected readable relationship');
  expect(read.viewer).toBe('signed-in');
  expect(read.authority).toMatchObject({
    actions: { state: 'available', context: candidateContext, operations: ['subject.propose'] },
    disclosure: 'available',
  });
  expect(fixture.calls.filter((call) => call.path === '/v1/viewerActions')).toEqual([
    expect.objectContaining({
      body: {
        resources: [
          { type: 'semantic.context', id: candidateContext },
          ...[fixture.id, relationActor, relationRole].map((id) => ({ type: 'semantic.subject', id })),
        ],
      },
    }),
  ]);
  fixture.concealSubjects([relationActor]);
  const concealed = await fixture.transport.read(fixture.slot);
  expect(concealed.ok && concealed.authority?.disclosure).toBe('unreadable');
  fixture.setActions(null);
  const unavailable = await fixture.transport.read(fixture.slot);
  expect(unavailable.ok && unavailable.authority?.actions).toEqual({ state: 'unavailable' });
  fixture.setActions([]);
  const denied = await fixture.transport.read(fixture.slot);
  expect(denied.ok && denied.authority?.actions).toEqual({
    state: 'available',
    context: candidateContext,
    operations: [],
  });
});

test('relationship intent keeps native statement counts and byte caps before any current-authority hydration', async () => {
  const fixture = relationFixture();
  expect(relationDraftWithinBounds(fixture.draft)).toBe(true);
  const oversized = { ...fixture.draft, qualifiers: Array.from({ length: 17 }, () => fixture.draft.qualifiers[0]!) };
  expect(relationDraftWithinBounds(oversized)).toBe(false);
  expect(
    await fixture.transport.propose({
      id: fixture.id,
      slot: fixture.slot,
      key: crypto.randomUUID(),
      statement: oversized,
    }),
  ).toEqual({ ok: false, reason: 'invalid' });
  expect(fixture.calls).toHaveLength(0);
});
