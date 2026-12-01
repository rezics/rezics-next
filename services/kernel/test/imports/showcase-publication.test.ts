import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BatchCommand, BatchStatement } from '@rezics/definitions/bulk';
import {
  seedCrossMedia,
  planCrossMediaSeed,
  crossMediaAliases,
  emptyCrossMediaPlan,
  type CrossMediaPort,
  type CrossMediaTables,
} from '../../../importer/src/dev-fixtures/seed/cross-media-seed.ts';
import { createPublicBulkClient } from '../../../importer/src/api/public-bulk-client.ts';
import {
  captureShowcaseCommands,
  publishShowcase,
  ShowcaseJournal,
} from '../../../importer/src/dev-fixtures/showcase/showcase-publication.ts';
import { bangumiAppearanceProposalSource } from '../../../importer/src/dev-fixtures/seed/cross-media-bindings.ts';
import { createSelectedFamilySourceRegistration } from '../../../importer/src/providers/source-registry.ts';
import { openApiObserver } from './api-observer.ts';
import { openApiRuntime } from './api-runtime.ts';
import { currentCandidates, fixtureFetch, valueContent } from './type-helpers.ts';

const globalContext = '00000000-0000-8000-8000-000000000000';

test('Bangumi 10380 publishes the current reproposal of its cited Character appearance', async () => {
  const runtime = await openApiRuntime({ batchRecords: 8, maxFields: 64, maxRecordBytes: 65_536 });
  const directory = await mkdtemp(join(tmpdir(), 'bangumi-appearance-'));
  const journal = new ShowcaseJournal(join(directory, 'showcase.sqlite'));
  try {
    const plan = emptyCrossMediaPlan();
    const port = captureShowcaseCommands(runtime.importTransport, journal);
    const result = await seedCrossMedia(
      plan,
      join(directory, 'import.sqlite'),
      port,
      { origin: runtime.origin },
      { providers: [] },
    );
    const key = '10380';
    const payload = { id: 10380, name: 'STEINS;GATE', type: 2 };
    plan.records.bangumi.push({ source: 'bangumi', key, revision: null, payload });
    plan.members.push({ source: 'bangumi', key, kind: 'work', membership: 'family', franchise: 'steins-gate' });
    const sourceRow = { subject_id: 10380, character_id: 55541, type: 3, order: 0 };
    const appearance = {
      subjectId: key,
      characterId: sourceRow.character_id,
      sourceIndex: 48839,
      roleCode: sourceRow.type,
      order: sourceRow.order,
      sourceRow,
    };
    plan.characterAppearances = [appearance];
    const alias = crossMediaAliases.bangumi;
    const source = bangumiAppearanceProposalSource(alias, appearance);
    const registration = createSelectedFamilySourceRegistration('bangumi', alias);
    const row = { external_id: key, record_revision: 'unversioned', record: payload };
    const create = registration.convert(row, { source: alias }).proposals.find((command) => command.op === 'create')!;
    const target = (id: string, type: string, label: string): BatchCommand => ({
      op: 'create',
      key: id,
      source: { ...source, external_id: id },
      subject: { type, labels: { und: label } },
    });
    const created = await port.batch({
      commands: [
        create,
        target('character:55541', 'wd:Q95074', '黒木'),
        target('role:3', 'skos:Concept', 'Guest character'),
      ],
    });
    const [work, character, role] = created.results.map((entry) => {
      if (entry.status !== 201 || !('value' in entry) || !('id' in entry.value))
        throw new Error('Missing appearance subject');
      return entry.value.id;
    });
    if (!work || !character || !role) throw new Error('Incomplete appearance subjects');
    const proposals = registration
      .convert(row, { source: alias, subjectId: work })
      .proposals.filter((item) => item.op === 'propose');
    const base = await port.batch({ commands: proposals });
    expect(base.results.every((entry) => entry.status === 201)).toBe(true);
    const snak = (property: string, content: string) => ({
      property: { id: property },
      value: { type: 'value' as const, content },
    });
    const references = [
      {
        parts: [
          snak('schema:url', 'https://bgm.tv/subject/10380#/subject-characters/48839/type'),
          snak('schema:version', 'unversioned'),
        ],
      },
    ];
    const proposal: Extract<BatchCommand, { op: 'propose' }> = {
      op: 'propose',
      key: 'original-appearance',
      subject: work,
      source,
      statement: {
        ...snak('schema:character', character),
        qualifiers: [snak('wdt:P3831', role), snak('schema:position', '1')],
        references,
      },
    };
    const propose = async (command: typeof proposal) => {
      const [entry] = (await port.batch({ commands: [command] })).results;
      if (entry?.status !== 201 || !('value' in entry) || !('candidate' in entry.value))
        throw new Error('Missing appearance candidate');
      return entry.value.candidate;
    };
    const old = await propose(proposal);
    const withdrawn = await port.batch({
      commands: [{ op: 'retract', key: 'withdraw-appearance', subject: work, source, candidate: old, references }],
    });
    expect(withdrawn.results[0]?.status).toBe(200);
    const current = await propose({ ...proposal, key: 'replace-appearance' });
    const editor = await openApiObserver(runtime);
    const grant = await editor.http('/v1/grants', {
      resource: { route: 0, id: globalContext },
      subject: { kind: 'account', id: runtime.identity.bulk.accountId },
      actions: ['context:accept', 'context:adopt'],
      valid: '(,)',
    });
    expect(grant.status).toBe(201);
    const publicClient = createPublicBulkClient({
      origin: runtime.origin,
      fetch: fixtureFetch(async (input) => {
        const url = new URL(String(input));
        return runtime.request(url.pathname + url.search);
      }),
    });
    const published = await publishShowcase({
      plan,
      result,
      aliases: crossMediaAliases,
      journal,
      review: runtime.importTransport,
      publicClient,
    });
    expect(published.status, JSON.stringify(published.omissions)).toBe('published');
    const appearances = published.published
      .find((record) => record.subjectId === work)
      ?.assertions.filter((a) => a.property === 'schema:character');
    expect(appearances).toMatchObject([
      { candidateId: current, adoption: { candidateId: current }, readback: { id: current, ...proposal.statement } },
    ]);
  } finally {
    journal.close();
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 180_000);

test('local publication accepts only its acknowledged plan after authorization and verifies it through an anonymous read', async () => {
  const runtime = await openApiRuntime({ batchRecords: 8, maxFields: 64, maxRecordBytes: 65_536 });
  const directory = await mkdtemp(join(tmpdir(), 'showcase-publication-native-'));
  let journal = new ShowcaseJournal(join(directory, 'showcase.sqlite'));
  try {
    const plan = emptyCrossMediaPlan();
    plan.records.bangumi.push({
      source: 'bangumi',
      key: '101',
      revision: null,
      payload: { id: 101, name: 'STEINS;GATE', type: 2 },
    });
    plan.members.push({
      source: 'bangumi',
      key: '101',
      kind: 'work',
      membership: 'family',
      franchise: 'steins-gate',
    });
    const result = await seedCrossMedia(
      plan,
      join(directory, 'import.sqlite'),
      captureShowcaseCommands(runtime.importTransport, journal),
      { origin: runtime.origin },
      { providers: ['bangumi'] },
    );
    const workId = journal
      .acknowledgedCommands()
      .find((entry) => entry.command.op === 'create' && entry.command.source.external_id === '101')!.subjectId!;
    expect(result.readings).toHaveLength(0);
    const editor = await openApiObserver(runtime);
    const selectedPage = await runtime.importTransport.reviewedCandidates(workId, {
      property: 'schema:name',
      context: globalContext,
      limit: 100,
    });
    const selectedName = currentCandidates(selectedPage.candidates).find(
      (candidate) => candidate.source && 'external_id' in candidate.source && candidate.source.external_id === '101',
    );
    if (!selectedName) throw new Error('Selected source name candidate is missing');
    const unrelated = await editor.http(`/v1/subjects/${workId}/candidates`, {
      statement: {
        property: { id: 'schema:name' },
        value: { type: 'value', content: { language: 'en', text: 'Unrelated title' } },
        references: [
          {
            parts: [
              {
                property: { id: 'schema:url' },
                value: { type: 'value', content: 'https://example.org/independent-review' },
              },
            ],
          },
        ],
      },
    });
    expect(unrelated.status, JSON.stringify(unrelated.body)).toBe(201);
    const unrelatedId = (unrelated.body as { candidate: string }).candidate;
    const publicClient = createPublicBulkClient({
      origin: runtime.origin,
      fetch: fixtureFetch(async (input) => {
        const url = new URL(String(input));
        return runtime.request(`${url.pathname}${url.search}`);
      }),
    });
    expect(
      (await publicClient.readSubject(workId).then((read) => read.subject as { statements: Record<string, unknown[]> }))
        .statements['schema:name'],
    ).toBeUndefined();

    const first = await publishShowcase({
      plan,
      result,
      aliases: crossMediaAliases,
      journal,
      review: runtime.importTransport,
      publicClient,
    });
    expect(first.status).toBe('incomplete');
    const acknowledged = journal.acknowledgedCommands().filter((entry) => entry.candidateId);
    expect(acknowledged.length).toBeGreaterThan(0);
    expect(
      await runtime.importTransport
        .reviewedCandidates(workId, {
          property: 'schema:name',
          context: globalContext,
          limit: 100,
        })
        .then((page) => page.adoption),
    ).toBeNull();

    journal.close();
    journal = new ShowcaseJournal(join(directory, 'showcase.sqlite'));
    const grant = await editor.http('/v1/grants', {
      resource: { route: 0, id: globalContext },
      subject: { kind: 'account', id: runtime.identity.bulk.accountId },
      actions: ['context:accept', 'context:adopt'],
      valid: '(,)',
    });
    expect(grant.status).toBe(201);
    expect(
      journal
        .acknowledgedCommands()
        .filter((entry) => entry.candidateId)
        .map((entry) => entry.candidateId),
    ).toEqual(acknowledged.map((entry) => entry.candidateId));

    const published = await publishShowcase({
      plan,
      result,
      aliases: crossMediaAliases,
      journal,
      review: runtime.importTransport,
      publicClient,
    });
    expect(published.status).toBe('published');
    const publishedWork = published.manifest.records[0];
    if (!publishedWork) throw new Error('Missing published work record');
    const publicRead = await publicClient.readSubject(workId);
    const subject = publicRead.subject as { id: string; type: string; statements: Record<string, BatchStatement[]> };
    expect(subject.id).toBe(workId);
    if (publishedWork.nativeType === null) throw new Error('Published work is missing its native type');
    expect(subject.type).toBe(publishedWork.nativeType);
    const expected = publishedWork.assertions.map(({ property, statement }) => ({
      property,
      value: valueContent(statement.value),
    }));
    const actual = expected.map(({ property }) => ({
      property,
      value: subject.statements[property]?.map((statement) => valueContent(statement.value)),
    }));
    for (const fact of expected)
      expect(actual.find((row) => row.property === fact.property)?.value).toContain(fact.value);
    const after = await runtime.importTransport.reviewedCandidates(workId, {
      property: 'schema:name',
      context: globalContext,
      limit: 100,
    });
    expect(after.adoption?.mode).toBe('replace');
    expect(
      subject.statements['schema:name']?.some(
        (statement) =>
          JSON.stringify(valueContent(statement.value)) === JSON.stringify({ language: 'en', text: 'Unrelated title' }),
      ),
    ).toBe(false);
    expect(runtime.captures.some((capture) => capture.request.url.endsWith(`/candidates/${unrelatedId}:accept`))).toBe(
      false,
    );
    expect(published.published.map((record) => record.subjectId)).toEqual([workId]);
  } finally {
    journal.close();
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 180_000);

test('selected VNDB prequel relation reopens exactly and reports publication only after current public readback', async () => {
  const runtime = await openApiRuntime({ batchRecords: 8, maxFields: 64, maxRecordBytes: 65_536 });
  const directory = await mkdtemp(join(tmpdir(), 'showcase-vndb-relations-native-'));
  let journal = new ShowcaseJournal(join(directory, 'showcase.sqlite'));
  const tables: CrossMediaTables = {
    async *rows(provider, table) {
      if (provider === 'bangumi' && table === 'subject') yield { id: 51, name: 'CLANNAD', type: 2 };
      if (provider !== 'vndb') return;
      if (table === 'vn_titles') {
        yield { id: 'v4', lang: 'en', official: 't', title: 'CLANNAD', latin: null };
        yield { id: 'v7983', lang: 'en', official: 't', title: 'Clannad -The Past Path-', latin: null };
      }
      if (table === 'vn') {
        for (const id of ['v4', 'v7983']) yield { id, olang: 'ja', alias: null };
      }
      if (table === 'entry_meta') {
        for (const id of ['v4', 'v7983']) yield { id, revision: '1', lastmod: '2026-10-25 00:00:00+00' };
      }
      if (table === 'vn_relations') yield { id: 'v4', vid: 'v7983', relation: 'preq', official: 't' };
    },
  };
  const plan = await planCrossMediaSeed(tables, {
    selection: { bangumi: [51], vndb: ['v4', 'v7983'], includeReleases: false },
  });
  const edge = plan.edges.find((draft) => draft.source === 'vndb' && draft.table === 'vn_relations')!;
  expect(edge).toMatchObject({ holder: 'v7983', target: 'v4', property: 'wdt:P155' });
  const importPath = join(directory, 'import.sqlite');
  const seed = (port: CrossMediaPort = runtime.importTransport) =>
    seedCrossMedia(
      plan,
      importPath,
      captureShowcaseCommands(port, journal),
      { origin: runtime.origin },
      { providers: ['vndb'] },
    );
  let loseRelationResponse = true;
  const uncertainDeliveryPort: CrossMediaPort = {
    ...runtime.importTransport,
    async batch(request) {
      const response = await runtime.importTransport.batch(request);
      if (
        loseRelationResponse &&
        request.commands.some((command) => command.op === 'propose' && command.statement.property.id === 'wdt:P155')
      ) {
        loseRelationResponse = false;
        throw new Error('Simulated lost VNDB relation response');
      }
      return response;
    },
  };
  const relationBodies = () =>
    runtime.captures.filter((capture) => capture.body.includes('wdt:P155')).map(({ body }) => body);
  const publicClient = createPublicBulkClient({
    origin: runtime.origin,
    fetch: fixtureFetch(async (input) => {
      const url = new URL(String(input));
      return runtime.request(`${url.pathname}${url.search}`);
    }),
  });

  try {
    await expect(seed(uncertainDeliveryPort)).rejects.toThrow('Simulated lost VNDB relation response');
    expect(relationBodies()).toHaveLength(1);
    const pendingBody = relationBodies()[0]!;
    journal.close();
    journal = new ShowcaseJournal(join(directory, 'showcase.sqlite'));
    const first = await seed();
    expect(relationBodies()).toHaveLength(2);
    expect(relationBodies()[1]).toBe(pendingBody);
    const relation = first.vndbWorkRelations[0]!;
    expect(relation).toMatchObject({
      sourceRecordKey: 'v4',
      relatedRecordKey: 'v7983',
      holderKey: 'v7983',
      targetKey: 'v4',
      property: 'wdt:P155',
      delivery: 'acknowledged',
      publication: 'pending',
      fields: expect.arrayContaining([
        'vn_relations.id',
        'vn_relations.vid',
        'vn_relations.relation',
        'vn_relations.official',
      ]),
      citation: 'https://vndb.org/v7983',
    });
    const candidate = journal
      .acknowledgedCommands()
      .find((entry) => entry.command.op === 'propose' && entry.command.statement.property.id === 'wdt:P155')!;
    if (candidate.command.op !== 'propose') throw new Error('Expected an acknowledged work relation candidate');
    expect(candidate.candidateId).toBe(relation.candidateId);
    expect(candidate.command).toMatchObject({
      subject: relation.holderSubjectId,
      statement: {
        value: { type: 'value', content: relation.targetSubjectId },
        references: [
          { parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: 'https://vndb.org/v7983' } }] },
        ],
      },
    });
    const relationSends = () =>
      runtime.captures.filter((capture) => capture.body.includes(candidate.command.key)).length;
    const sendsBeforeReopen = relationSends();
    expect(sendsBeforeReopen).toBeGreaterThan(0);

    const editor = await openApiObserver(runtime);
    const refused = await publishShowcase({
      plan,
      result: first,
      aliases: crossMediaAliases,
      journal,
      review: runtime.importTransport,
      publicClient,
    });
    expect(refused.status).toBe('incomplete');
    expect(refused.vndbWorkRelations[0]).toMatchObject({ delivery: 'acknowledged', publication: 'withheld' });

    const grant = await editor.http('/v1/grants', {
      resource: { route: 0, id: globalContext },
      subject: { kind: 'account', id: runtime.identity.bulk.accountId },
      actions: ['context:accept', 'context:adopt'],
      valid: '(,)',
    });
    expect(grant.status).toBe(201);

    const unavailableTargetClient = createPublicBulkClient({
      origin: runtime.origin,
      fetch: fixtureFetch(async (input) => {
        const url = new URL(String(input));
        if (url.pathname.endsWith(`/${relation.targetSubjectId}`))
          return Response.json({ title: 'Unavailable' }, { status: 503 });
        return runtime.request(`${url.pathname}${url.search}`);
      }),
    });
    const withheld = await publishShowcase({
      plan,
      result: first,
      aliases: crossMediaAliases,
      journal,
      review: runtime.importTransport,
      publicClient: unavailableTargetClient,
    });
    expect(withheld.status).toBe('incomplete');
    expect(withheld.vndbWorkRelations[0]).toMatchObject({ delivery: 'acknowledged', publication: 'withheld' });

    journal.close();
    journal = new ShowcaseJournal(join(directory, 'showcase.sqlite'));
    const reopened = await seed();
    expect(reopened.vndbWorkRelations).toEqual(first.vndbWorkRelations);
    expect(relationSends()).toBe(sendsBeforeReopen);
    const published = await publishShowcase({
      plan,
      result: reopened,
      aliases: crossMediaAliases,
      journal,
      review: runtime.importTransport,
      publicClient,
    });
    expect(published.status).toBe('published');
    expect(published.vndbWorkRelations[0]).toMatchObject({
      delivery: 'acknowledged',
      publication: 'published',
      candidateId: relation.candidateId,
      holderSubjectId: relation.holderSubjectId,
      targetSubjectId: relation.targetSubjectId,
    });
    const publicHolder = await publicClient.readSubject(relation.holderSubjectId!);
    const statement = (publicHolder.subject as { statements: Record<string, BatchStatement[]> }).statements[
      'wdt:P155'
    ]?.[0];
    expect(statement).toMatchObject({
      value: { type: 'value', content: relation.targetSubjectId },
      references: [
        { parts: [{ property: { id: 'schema:url' }, value: { type: 'value', content: 'https://vndb.org/v7983' } }] },
      ],
    });
  } finally {
    journal.close();
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 180_000);
