import { expect, test } from 'bun:test';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Database } from 'bun:sqlite';
import { bundledDigest } from '@rezics/definitions/bundled';
import type { SourceVocabularyBindings } from '@rezics/conversion';
import type { BatchWriteRequest } from '@rezics/definitions/bulk';
import type { MediaImportRequest, MediaImportStatus } from '@rezics/definitions/media-import';
import {
  crossMediaAliases,
  emptyCrossMediaPlan,
  seedCrossMedia,
  type CrossMediaPlan,
  type CrossMediaPort,
} from '../src/dev-fixtures/seed/cross-media-seed.ts';
import { acquireBangumiCoverSources } from '../src/dev-fixtures/showcase/showcase-media.ts';
import { bangumiAppearanceSource } from '../src/dev-fixtures/seed/cross-media-bindings.ts';
import { createImportTransport, ImportTransportError } from '../src/api/import-client.ts';
import { failedCoverContinuation } from '../src/dev-fixtures/walk/imports-public-journey.ts';
import type { ReviewedCataloguePort } from '../src/ops/review/reviewed-catalogue.ts';
import { formatSeedError, SeedFinalization } from '../src/dev-fixtures/seed/seed-cli.ts';
import { captureShowcaseCommands, ShowcaseJournal } from '../src/dev-fixtures/showcase/showcase-publication.ts';
import { buildShowcaseManifest, type ShowcaseManifest } from '../src/dev-fixtures/showcase/showcase-manifest.ts';
import { createSelectedFamilySourceRegistration } from '../src/providers/source-registry.ts';

const sourceUrl = 'https://lain.bgm.tv/pic/cover/l/12/34/101.jpg';
const apiSubject = {
  id: 101,
  type: 2,
  name: 'STEINS;GATE',
  images: {
    large: sourceUrl,
    common: sourceUrl,
    medium: sourceUrl,
    small: sourceUrl,
    grid: sourceUrl,
  },
};

function selectedPlan(): CrossMediaPlan {
  const plan = emptyCrossMediaPlan();
  plan.records.bangumi.push({
    source: 'bangumi',
    key: '101',
    revision: null,
    payload: { id: 101, type: 2, name: 'STEINS;GATE' },
  });
  plan.members.push({ source: 'bangumi', key: '101', kind: 'work', membership: 'family', franchise: 'steins-gate' });
  plan.franchises['steins-gate'].bangumi.push('101');
  return plan;
}

test('selected work source responses refresh only after the current media outcome is terminal', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'showcase-work-refresh-'));
  const journalPath = join(directory, 'showcase.sqlite');
  const journal = new ShowcaseJournal(journalPath);
  const plan = selectedPlan();
  const changedUrl = 'https://lain.bgm.tv/pic/cover/l/12/34/101-v2.jpg';
  let version = 1;
  let sourceReads = 0;
  const fetch = (async (input: RequestInfo | URL) => {
    expect(String(input)).toBe('https://api.bgm.tv/v0/subjects/101');
    sourceReads += 1;
    const image = version === 1 ? sourceUrl : changedUrl;
    return new Response(
      JSON.stringify({
        ...apiSubject,
        images: { large: image, common: image, medium: image, small: image, grid: image },
      }),
      { status: 200, headers: { etag: `"subject-101-v${version}"`, 'content-type': 'application/json' } },
    );
  }) as typeof globalThis.fetch;
  const seal = (
    digest: string,
    status: 'pending' | 'available',
    source: NonNullable<CrossMediaPlan['coverSources']>[number],
  ) =>
    journal.sealIntent({
      version: 1,
      digest,
      records: [],
      vocabulary: [],
      media: [
        {
          sourceAlias: source.sourceAlias,
          sourceKey: source.externalId,
          sourceUri: source.endpoint,
          sourceRevision: source.sourceRevision,
          archiveDigest: source.archiveDigest,
          responseDigest: source.responseDigest,
          sourceUrl: source.sourceUrl,
          status,
          containerId: randomUUID(),
        },
      ],
      tagWeightObservations: [],
      tagWeightRefreshes: [],
      omissions: [],
    } as ShowcaseManifest);

  try {
    const first = await acquireBangumiCoverSources(plan, { journal, fetch, sleep: async () => {} });
    const original = first.coverSources![0]!;
    seal('a'.repeat(64), 'pending', original);
    version = 2;
    const pending = await acquireBangumiCoverSources(plan, { journal, fetch, sleep: async () => {} });
    expect(pending.coverSources).toEqual(first.coverSources);
    expect(sourceReads).toBe(1);

    seal('b'.repeat(64), 'available', original);
    const refreshed = await acquireBangumiCoverSources(plan, { journal, fetch, sleep: async () => {} });
    expect(refreshed.coverSources![0]).toMatchObject({ sourceUrl: changedUrl, archiveDigest: original.archiveDigest });
    expect(refreshed.coverSources![0]!.responseDigest).not.toBe(original.responseDigest);
    expect(sourceReads).toBe(2);

    const database = new Database(journalPath);
    try {
      expect(
        database
          .query<{ count: number }, []>("SELECT COUNT(*) AS count FROM showcase_cover_source WHERE external_id='101'")
          .get()!.count,
      ).toBe(2);
    } finally {
      database.close();
    }
  } finally {
    journal.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test(
  'default selected Bangumi media intent resumes its journalled reservation to actual availability',
  async () => {
    const directory = await mkdtemp(join(tmpdir(), 'showcase-media-'));
    const sourcePlan = selectedPlan();
    const statePath = join(directory, 'import.sqlite');
    const journalPath = join(directory, 'showcase.sqlite');
    const journal = new ShowcaseJournal(journalPath);
    const subjectId = randomUUID();
    const characterId = randomUUID();
    const vocab = (
      [
        ['bangumi.character.role', 'character-kinds'],
        ['bangumi.subject-characters.type', 'appearance-roles'],
      ] as const
    ).map(([taxonomy, name]) => ({
      taxonomy,
      uri: `https://rezics.com/schemes/bangumi/${name}`,
      schemeId: randomUUID(),
      conceptId: randomUUID(),
    }));
    const bindings: SourceVocabularyBindings = {
      releaseDigest: bundledDigest,
      schemes: vocab.map(({ taxonomy, uri, schemeId }) => ({
        taxonomy,
        uri,
        id: schemeId,
        type: 'skos:ConceptScheme',
        releaseDigest: bundledDigest,
      })),
      concepts: vocab.map(({ taxonomy, schemeId, conceptId }) => ({
        taxonomy,
        schemeId,
        id: conceptId,
        type: 'skos:Concept',
        code: '1',
        releaseDigest: bundledDigest,
      })),
    };
    const mediaId = randomUUID();
    let sourceReads = 0;
    let reservations = 0;
    let statusReads = 0;
    let terminal: 'reserved' | 'uploaded' | 'available' = 'reserved';
    let availableOnStatusRead = Infinity;
    let sealedBody = '';
    let sealedKey = '';
    let mediaRequest: MediaImportRequest | undefined;
    let refusal: ImportTransportError | undefined = new ImportTransportError(
      503,
      undefined,
      'dependency_unavailable',
      true,
    );
    try {
      const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        expect(String(input)).toBe('https://api.bgm.tv/v0/subjects/101');
        expect(init?.method).toBe('GET');
        expect(init?.redirect).toBe('error');
        expect(init?.credentials).toBe('omit');
        expect(new Headers(init?.headers).get('authorization')).toBeNull();
        sourceReads += 1;
        return new Response(JSON.stringify(apiSubject), {
          status: 200,
          headers: { etag: '"subject-101-v1"', 'content-type': 'application/json' },
        });
      }) as typeof globalThis.fetch;
      const firstPlan = await acquireBangumiCoverSources(sourcePlan, { journal, fetch, sleep: async () => {} });
      const resumedPlan = await acquireBangumiCoverSources(sourcePlan, { journal, fetch, sleep: async () => {} });
      const character = {
        source: 'bangumi' as const,
        key: 'character:11546',
        revision: null,
        payload: { id: 11546, role: 1, name: 'Character' },
      };
      firstPlan.entities.bangumi.push(character);
      resumedPlan.entities.bangumi.push(character);
      expect(firstPlan.records.bangumi[0]!.payload).toMatchObject({ images: { large: sourceUrl } });
      expect(resumedPlan.coverSources).toEqual(firstPlan.coverSources);
      expect(sourceReads).toBe(1);

      let now = Date.now();
      let throttle = true;
      let mediaRequests = 0;
      const mediaPosts: { bytes: string; key: string | null; authorization: string | null }[] = [];
      const mediaTransport = createImportTransport({
        origin: 'https://fixture.test',
        tokenProvider: async () => 'importer-account-token',
        now: () => now,
        fetch: Object.assign(
          async (input: RequestInfo | URL) => {
            const request = new Request(input);
            expect([request.method, new URL(request.url).pathname]).toEqual(['POST', '/v1/media:importFromUrl']);
            mediaPosts.push({
              bytes: await request.text(),
              key: request.headers.get('idempotency-key'),
              authorization: request.headers.get('authorization'),
            });
            if (throttle)
              return Response.json(
                {
                  status: 429,
                  type: 'https://rezics.com/problems/rate_limited',
                  code: 'rate_limited',
                  retryable: true,
                },
                { status: 429, headers: { 'Retry-After': '86400' } },
              );
            reservations++;
            return Response.json(
              { media: { id: mediaId, containerId: subjectId, purpose: 'cover', state: 'reserved' } },
              { status: 202 },
            );
          },
          { preconnect: globalThis.fetch.preconnect },
        ),
      });
      const fake = {
        async batch(request: BatchWriteRequest) {
          return {
            results: request.commands.map((command) => {
              if (command.op === 'create')
                return {
                  key: command.key,
                  status: 201 as const,
                  value: { id: command.source.external_id === character.key ? characterId : subjectId, revision: 1 },
                };
              if (command.op === 'propose')
                return { key: command.key, status: 201 as const, value: { candidate: randomUUID(), revision: 1 } };
              return { key: command.key, status: 200 as const, value: { revision: 1 } };
            }),
          };
        },
        async setSourceRecordMetadata(input: { command: { metadata: unknown } }) {
          return { effect: 'filled', metadata_revision: 1, record: input.command.metadata };
        },
        async fence() {
          return { fenced: false, securityRevision: null };
        },
        async writeSourceStatistic() {},
        async clearSourceStatistic() {},
        async readReviewedSubject(id: string) {
          const value = (content: string) => [{ rank: 'normal', value: { type: 'value', content } }];
          const scheme = vocab.find((binding) => binding.schemeId === id);
          const concept = vocab.find((binding) => binding.conceptId === id);
          if (scheme)
            return { subject: { id, type: 'skos:ConceptScheme', statements: { 'schema:url': value(scheme.uri) } } };
          if (concept)
            return {
              subject: {
                id,
                type: 'skos:Concept',
                statements: { 'schema:url': value(`${concept.uri}/1`), 'skos:inScheme': value(concept.schemeId) },
              },
            };
          if (id === characterId)
            return { subject: { id, type: 'wd:Q95074', statements: { 'wdt:P6296': value('11546') } } };
          return { subject: { id, type: 'schema:TVSeries', statements: { 'wdt:P5732': value('101') } } };
        },
        async requestMedia(bytes: string, key: string, signal: AbortSignal) {
          mediaRequests++;
          sealedBody = bytes;
          sealedKey = key;
          mediaRequest = JSON.parse(bytes) as MediaImportRequest;
          if (refusal) throw refusal;
          return mediaTransport.requestMedia(bytes, key, signal);
        },
        async mediaStatus(id: string) {
          statusReads += 1;
          if (statusReads === availableOnStatusRead) terminal = 'available';
          expect(id).toBe(mediaId);
          const request = mediaRequest!;
          const media: MediaImportStatus['media'] =
            terminal !== 'reserved'
              ? {
                  id,
                  containerId: subjectId,
                  purpose: 'cover',
                  state: terminal,
                  byteCount: 32,
                  mediaType: 'image/png',
                  sha256: 'a'.repeat(64),
                  credit: request.credit,
                  provenance: request.provenance,
                }
              : {
                  id,
                  containerId: subjectId,
                  purpose: 'cover',
                  state: 'reserved',
                  byteCount: null,
                  mediaType: null,
                  sha256: null,
                  credit: request.credit,
                  provenance: request.provenance,
                };
          const body: MediaImportStatus = { media };
          return { status: 200, body };
        },
      } as unknown as CrossMediaPort;
      const port = captureShowcaseCommands(fake, journal);
      const run = (mediaDeadlineMs = 0) =>
        seedCrossMedia(
          firstPlan,
          statePath,
          port,
          { origin: 'https://fixture.test' },
          {
            providers: ['bangumi'],
            mediaDeadlineMs,
          },
        );
      const unavailable = await run();
      expect(unavailable.mediaOutcomes[0]).toMatchObject({ status: 'pending', containerId: subjectId });
      expect(unavailable.runs.bangumi?.status).toBe('bulk-failed');
      expect(unavailable.mediaOutcomes[0]?.mediaId).toBeUndefined();
      expect(reservations).toBe(0);
      expect(statusReads).toBe(0);
      refusal = new ImportTransportError(403, undefined, 'forbidden');
      expect((await run()).mediaOutcomes[0]).toMatchObject({ status: 'refused' });
      refusal = undefined;
      const beforeThrottle = mediaRequests;
      const throttled = await run(1500);
      expect(throttled.mediaOutcomes[0]).toMatchObject({ status: 'pending', code: 'media-intent-not-delivered' });
      expect(mediaRequests - beforeThrottle).toBe(1);
      expect((await run()).runs.bangumi?.runId).toBe(throttled.runs.bangumi?.runId);
      expect(mediaPosts).toEqual([
        { bytes: sealedBody, key: JSON.stringify(sealedKey), authorization: 'Bearer importer-account-token' },
      ]);
      expect(reservations).toBe(0);
      throttle = false;
      now += 86_400_000;
      firstPlan.characterAppearances = [
        {
          subjectId: '101',
          characterId: 11546,
          sourceIndex: 0,
          roleCode: 1,
          order: 0,
          sourceRow: { subject_id: 101, character_id: 11546, type: 1, order: 0 },
        },
      ];
      resumedPlan.characterAppearances = firstPlan.characterAppearances;
      const initial = await seedCrossMedia(
        firstPlan,
        statePath,
        port,
        { origin: 'https://fixture.test' },
        {
          providers: ['bangumi'],
          mediaDeadlineMs: 0,
        },
      );
      expect(initial.mediaOutcomes[0]).toMatchObject({
        status: 'pending',
        mediaState: 'reserved',
        containerId: subjectId,
        sourceUrl,
      });
      expect(initial.runs.bangumi?.status).toBe('bulk-failed');
      expect(initial.runs.bangumiCharacterFidelity).toBeUndefined();
      expect(mediaRequest).toMatchObject({ containerId: subjectId, sourceUrl });
      expect(mediaRequest!.provenance).toMatchObject({
        source: crossMediaAliases.bangumi,
        external_id: '101',
        record_revision: 'unversioned',
        field_group: 'cover',
      });
      expect(statusReads).toBe(1);

      const pendingManifest = buildShowcaseManifest({
        plan: firstPlan,
        readings: initial.readings,
        acknowledgements: [],
        aliases: crossMediaAliases,
        mediaOutcomes: initial.mediaOutcomes,
      });
      expect(pendingManifest.media[0]).toMatchObject({ status: 'pending', mediaState: 'reserved' });
      journal.sealIntent(pendingManifest);
      const pendingIntentDb = new Database(journalPath);
      try {
        const stored = pendingIntentDb
          .query<{ intent_json: string }, [string]>('SELECT intent_json FROM showcase_intent WHERE intent_digest=?')
          .get(pendingManifest.digest)!;
        expect(JSON.parse(stored.intent_json).media[0]).toMatchObject({ status: 'pending', mediaState: 'reserved' });
      } finally {
        pendingIntentDb.close();
      }

      terminal = 'uploaded';
      const uploading = await seedCrossMedia(
        firstPlan,
        statePath,
        port,
        { origin: 'https://fixture.test' },
        { providers: ['bangumi'], mediaDeadlineMs: 0 },
      );
      expect(uploading.mediaOutcomes[0]).toMatchObject({ status: 'pending', mediaState: 'uploaded' });
      expect(uploading.runs.bangumi?.runId).toBe(initial.runs.bangumi?.runId);
      expect(uploading.runs.bangumiCharacterFidelity).toBeUndefined();
      expect(reservations).toBe(1);
      expect(statusReads).toBe(2);

      const transitions: string[] = [];
      const progress = new SeedFinalization('record-import', (line) => transitions.push(line));
      const reseed = () =>
        seedCrossMedia(
          resumedPlan,
          statePath,
          port,
          { origin: 'https://fixture.test' },
          {
            providers: ['bangumi'],
            recordConcurrency: 1,
            mediaDeadlineMs: 0,
            bangumiGenrePort: port as unknown as ReviewedCataloguePort,
            recordImportProgress: progress,
          },
          bindings,
        );
      const beforeReseed = journal.acknowledgedCommands();
      const pendingFailure = await reseed().catch((error: unknown) => error);
      progress.failed(pendingFailure);
      const recordDigest = createHash('sha256').update('101').digest('hex');
      const failure = formatSeedError(pendingFailure);
      const generation = initial.runs.bangumi?.runId;
      if (typeof generation !== 'string') throw new Error('Expected a Bangumi run ID for the cover continuation');
      const identity = { generation, keyDigest: recordDigest };
      expect(failedCoverContinuation(failure)).toEqual({ ...identity, mediaState: 'uploaded' });
      expect(failedCoverContinuation(failure.replace('mediaState=uploaded', 'mediaState=reserved'))).toEqual({
        ...identity,
        mediaState: 'reserved',
      });
      expect(
        failedCoverContinuation(failure.replace('phase=bangumi-cover-continuation', 'phase=bangumi-records')),
      ).toBeUndefined();
      expect(transitions.at(-1)).toContain('phase=bangumi-cover-continuation');
      expect(journal.acknowledgedCommands()).toEqual(beforeReseed);
      expect(statusReads).toBe(4);

      availableOnStatusRead = statusReads + 2;
      const resumed = await reseed();
      expect(resumed.mediaOutcomes[0]).toMatchObject({
        status: 'available',
        mediaState: 'available',
        containerId: subjectId,
        mediaId,
      });
      expect(resumed.runs.bangumi).toMatchObject({ status: 'committed', runId: initial.runs.bangumi?.runId });
      expect(resumed.runs.bangumiCharacterFidelity?.status).toBe('committed');
      expect(resumed.runs.bangumiCharacterFidelity?.runId).not.toBe(resumed.runs.bangumi?.runId);
      const afterReseed = journal.acknowledgedCommands();
      expect(afterReseed).toEqual(expect.arrayContaining(beforeReseed));
      const additions = afterReseed.filter(
        ({ command }) =>
          command.op === 'propose' &&
          (command.statement.property.id === 'schema:keywords' || command.statement.property.id === 'schema:character'),
      );
      const appearanceEvidence = bangumiAppearanceSource(crossMediaAliases.bangumi, firstPlan.characterAppearances[0]!);
      expect(additions.map(({ command }) => command)).toMatchObject([
        {
          source: { ...appearanceEvidence, external_id: '101' },
          statement: {
            property: { id: 'schema:character' },
            value: { type: 'value', content: characterId },
            qualifiers: [
              { property: { id: 'wdt:P3831' }, value: { type: 'value', content: vocab[1]!.conceptId } },
              { property: { id: 'schema:position' }, value: { type: 'value', content: '1' } },
            ],
          },
        },
        {
          source: { external_id: character.key },
          statement: { property: { id: 'schema:keywords' }, value: { type: 'value', content: vocab[0]!.conceptId } },
        },
      ]);
      const manifest = buildShowcaseManifest({
        plan: resumedPlan,
        readings: resumed.readings,
        acknowledgements: afterReseed,
        aliases: crossMediaAliases,
        mediaOutcomes: resumed.mediaOutcomes,
      });
      expect(manifest.records.find((record) => record.sourceKey === '101')?.assertions).toContainEqual(
        expect.objectContaining({
          property: 'schema:character',
          source: { ...appearanceEvidence, external_id: '101' },
          citations: expect.arrayContaining(['https://bgm.tv/subject/101#/subject-characters/0/type']),
        }),
      );
      expect(reservations).toBe(1);
      expect(statusReads).toBe(6);
      expect(mediaPosts).toEqual([mediaPosts[0]!, mediaPosts[0]!]);
      expect(sealedBody).toBe(JSON.stringify(mediaRequest));
      expect(sealedKey).toBeTruthy();
    } finally {
      journal.close();
      await rm(directory, { recursive: true, force: true });
    }
  },
  { timeout: 15_000 },
);

test('selected creator details distinguish source states and refresh without changing identities', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'showcase-creator-media-'));
  const journalPath = join(directory, 'showcase.sqlite');
  const journal = new ShowcaseJournal(journalPath);
  const plan = emptyCrossMediaPlan();
  const rows = [
    ['person:29', 1, '鶴岡陽太'],
    ['person:27', 2, 'TBS'],
    ['person:30', 1, 'Absent image'],
    ['person:31', 1, 'Invalid image'],
    ['person:32', 1, 'Type mismatch'],
    ['person:33', 1, 'Unavailable detail'],
  ] as const;
  for (const [key, type, name] of rows)
    plan.entities.bangumi.push({
      source: 'bangumi',
      key,
      revision: null,
      payload: { id: Number(key.slice('person:'.length)), type, name, career: [{ name: 'retained' }] },
    });
  plan.creatorImageKeys = rows.map(([key]) => key);
  const initialUrl = (id: number) => `https://lain.bgm.tv/pic/crt/l/${id}.jpg`;
  const changedUrl = 'https://lain.bgm.tv/pic/crt/l/29-v2.jpg';
  let version = 1;
  let sourceReads = 0;
  const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const id = Number(url.pathname.split('/').at(-1));
    expect(url.origin).toBe('https://api.bgm.tv');
    expect(url.pathname).toBe(`/v0/persons/${id}`);
    expect(init?.method).toBe('GET');
    expect(init?.redirect).toBe('error');
    expect(init?.credentials).toBe('omit');
    expect(new Headers(init?.headers).get('authorization')).toBeNull();
    sourceReads += 1;
    if (id === 33) return new Response('unavailable', { status: 503 });
    const type = id === 32 ? 2 : id === 27 ? 2 : 1;
    const image = id === 29 && version === 2 ? changedUrl : initialUrl(id);
    const images =
      id === 30
        ? null
        : {
            large: id === 31 ? 'https://untrusted.example/person.jpg' : image,
            medium: image,
            small: image,
            grid: image,
          };
    return new Response(JSON.stringify({ id, type, name: `creator-${id}`, images }), {
      status: 200,
      headers: { etag: `"creator-${id}-v${version}"`, 'content-type': 'application/json' },
    });
  }) as typeof globalThis.fetch;
  const asManifest = (
    digest: string,
    sources: NonNullable<CrossMediaPlan['creatorImageSources']>,
    statusOverrides: Record<string, string> = {},
  ): ShowcaseManifest =>
    ({
      version: 1,
      digest,
      records: [],
      vocabulary: [],
      media: sources.map((source) => ({
        sourceAlias: source.sourceAlias,
        sourceKey: source.externalId,
        sourceUri: source.endpoint,
        sourceRevision: source.sourceRevision,
        archiveDigest: source.archiveDigest,
        ...(source.responseDigest ? { responseDigest: source.responseDigest } : {}),
        ...(source.sourceUrl ? { sourceUrl: source.sourceUrl } : {}),
        status: (statusOverrides[source.externalId] ??
          source.sourceStatus) as ShowcaseManifest['media'][number]['status'],
        containerId: null,
      })),
      tagWeightObservations: [],
      tagWeightRefreshes: [],
      omissions: [],
    }) as ShowcaseManifest;
  try {
    const first = await acquireBangumiCoverSources(plan, { journal, fetch, sleep: async () => {} });
    const byKey = new Map(first.creatorImageSources?.map((source) => [source.externalId, source]));
    expect(Object.fromEntries([...byKey].map(([key, source]) => [key, source.sourceStatus]))).toEqual({
      'person:29': 'available',
      'person:27': 'available',
      'person:30': 'absent',
      'person:31': 'invalid',
      'person:32': 'invalid',
      'person:33': 'unavailable',
    });
    expect(first.entities.bangumi.find((row) => row.key === 'person:29')?.payload).toMatchObject({
      images: { large: initialUrl(29) },
      career: [{ name: 'retained' }],
    });
    expect(first.entities.bangumi.find((row) => row.key === 'person:31')?.payload).not.toHaveProperty('images');

    const registration = createSelectedFamilySourceRegistration('bangumi', crossMediaAliases.bangumi);
    for (const [key, nativeType] of [
      ['person:29', 'schema:Person'],
      ['person:27', 'schema:Organization'],
    ] as const) {
      const row = first.entities.bangumi.find((candidate) => candidate.key === key)!;
      const image = key === 'person:29' ? initialUrl(29) : initialUrl(27);
      const converted = registration.convert(
        { external_id: key, record_revision: 'unversioned', record: row.payload },
        { source: crossMediaAliases.bangumi, subjectId: randomUUID(), mediaIds: { [image]: randomUUID() } },
      );
      const properties = converted.proposals
        .filter((command) => command.op === 'propose')
        .map((command) => command.statement.property.id);
      expect(properties).toContain('schema:image');
      expect(properties.includes('wdt:P6298')).toBe(nativeType === 'schema:Person');
      expect(converted.mediaImportIntents?.[0]?.credit).toMatchObject({
        rightsHolder: '(c) rights holder',
        via: { name: 'Bangumi', url: `https://bgm.tv/person/${key.slice('person:'.length)}` },
        license: 'LicenseRef-unknown',
      });
    }

    journal.sealIntent(asManifest('a'.repeat(64), first.creatorImageSources!));
    const firstPerson = byKey.get('person:29')!;
    version = 2;
    const refreshed = await acquireBangumiCoverSources(plan, { journal, fetch, sleep: async () => {} });
    const refreshedPerson = refreshed.creatorImageSources!.find((source) => source.externalId === 'person:29')!;
    expect(refreshedPerson).toMatchObject({ sourceUrl: changedUrl, archiveDigest: firstPerson.archiveDigest });
    expect(refreshedPerson.responseDigest).not.toBe(firstPerson.responseDigest);
    expect(sourceReads).toBe(20);

    journal.sealIntent(
      asManifest('b'.repeat(64), refreshed.creatorImageSources!, {
        'person:29': 'unknown',
        'person:27': 'pending',
        'person:30': 'pending',
        'person:31': 'pending',
        'person:32': 'pending',
        'person:33': 'pending',
      }),
    );
    expect(journal.latestMediaStatus(crossMediaAliases.bangumi, 'person:29')).toBe('unknown');
    const resumed = await acquireBangumiCoverSources(plan, {
      journal,
      sleep: async () => {},
      fetch: (async (input: RequestInfo | URL) => {
        expect(new URL(String(input)).pathname).toBe('/v0/persons/33');
        sourceReads += 1;
        return new Response('unavailable', { status: 503 });
      }) as typeof globalThis.fetch,
    });
    expect(resumed.creatorImageSources!.find((source) => source.externalId === 'person:29')).toEqual(refreshedPerson);
    expect(sourceReads).toBe(25);

    const database = new Database(journalPath);
    try {
      const count = database
        .query<{ count: number }, []>(
          "SELECT COUNT(*) AS count FROM showcase_cover_source WHERE external_id='person:29'",
        )
        .get()!.count;
      expect(count).toBe(2);
    } finally {
      database.close();
    }
  } finally {
    journal.close();
    await rm(directory, { recursive: true, force: true });
  }
});
test('direct selected Character images use CharacterDetail evidence and preserve changed receipts', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'showcase-character-media-'));
  const plan = selectedPlan();
  const journal = new ShowcaseJournal(join(directory, 'showcase.sqlite'));
  const firstImage = 'https://lain.bgm.tv/pic/crt/l/46/52/11546_crt_FlzuU.jpg';
  const changedImage = `${firstImage}?r=2`;
  let characterReads = 0;
  plan.entities.bangumi.push(
    {
      source: 'bangumi',
      key: 'character:11546',
      revision: null,
      payload: { id: 11546, name: 'アルパカ', type: 1 },
    },
    {
      source: 'bangumi',
      key: 'character:99999',
      revision: null,
      payload: { id: 99999, name: 'unselected', type: 1, images: { large: 'https://lain.bgm.tv/unselected.jpg' } },
    },
  );
  plan.characterAppearances = [{ subjectId: '101', characterId: 11546, sourceIndex: 0, roleCode: 1 }];
  const sealOutcome = (receipt: NonNullable<CrossMediaPlan['coverSources']>[number], digest: string) =>
    journal.sealIntent({
      version: 1,
      digest,
      records: [],
      vocabulary: [],
      media: [
        {
          sourceAlias: receipt.sourceAlias,
          sourceKey: receipt.externalId,
          sourceUri: receipt.endpoint,
          sourceRevision: receipt.sourceRevision,
          archiveDigest: receipt.archiveDigest,
          ...(receipt.responseDigest ? { responseDigest: receipt.responseDigest } : {}),
          ...(receipt.sourceUrl ? { sourceUrl: receipt.sourceUrl } : {}),
          status: 'available',
          containerId: null,
        },
      ],
      tagWeightObservations: [],
      tagWeightRefreshes: [],
      omissions: [],
    } as ShowcaseManifest);
  try {
    const fetch = (async (input: RequestInfo | URL) => {
      const endpoint = String(input);
      if (endpoint === 'https://api.bgm.tv/v0/subjects/101')
        return new Response(JSON.stringify(apiSubject), { status: 200, headers: { etag: '"subject-101"' } });
      expect(endpoint).toBe('https://api.bgm.tv/v0/characters/11546');
      characterReads += 1;
      const image = characterReads === 1 ? firstImage : changedImage;
      const images =
        characterReads < 3
          ? { large: image, medium: image, small: image, grid: image }
          : characterReads === 3
            ? { large: image, medium: image, small: image }
            : {
                large: 'https://lain.bgm.tv/img/no_icon_subject.png',
                medium: 'https://lain.bgm.tv/img/no_icon_subject.png',
                small: 'https://lain.bgm.tv/img/no_icon_subject.png',
                grid: 'https://lain.bgm.tv/img/no_icon_subject.png',
              };
      return new Response(JSON.stringify({ id: 11546, name: 'アルパカ', type: 1, images }), {
        status: 200,
        headers: { etag: `"character-11546-${characterReads}"` },
      });
    }) as typeof globalThis.fetch;
    const first = await acquireBangumiCoverSources(plan, { journal, fetch, sleep: async () => {} });
    const firstReceipt = first.coverSources!.find((source) => source.externalId === 'character:11546')!;
    expect(firstReceipt).toMatchObject({
      endpoint: 'https://api.bgm.tv/v0/characters/11546',
      sourceStatus: 'available',
      sourceUrl: firstImage,
    });
    expect(first.entities.bangumi.find((row) => row.key === 'character:11546')?.payload).toMatchObject({
      images: { large: firstImage },
    });
    expect(first.entities.bangumi.find((row) => row.key === 'character:99999')?.payload).not.toHaveProperty('images');

    sealOutcome(firstReceipt, 'a'.repeat(64));
    const changed = await acquireBangumiCoverSources(plan, { journal, fetch, sleep: async () => {} });
    const changedReceipt = changed.coverSources!.find((source) => source.externalId === 'character:11546')!;
    expect(changedReceipt).toMatchObject({ sourceStatus: 'available', sourceUrl: changedImage });
    expect(journal.sealCoverSource(firstReceipt)).toEqual(firstReceipt);

    sealOutcome(changedReceipt, 'b'.repeat(64));
    const malformed = await acquireBangumiCoverSources(plan, { journal, fetch, sleep: async () => {} });
    const malformedReceipt = malformed.coverSources!.find((source) => source.externalId === 'character:11546')!;
    expect(malformedReceipt).toMatchObject({
      endpoint: 'https://api.bgm.tv/v0/characters/11546',
      sourceStatus: 'invalid',
      code: 'source-payload-invalid',
      responseDigest: expect.stringMatching(/^[0-9a-f]{64}$/u),
    });
    expect(malformed.entities.bangumi.find((row) => row.key === 'character:11546')?.payload).not.toHaveProperty(
      'images',
    );
    expect(journal.coverSource('bangumi_cross_media', 'character:11546', firstReceipt.archiveDigest)).toEqual(
      malformedReceipt,
    );
    expect(journal.sealCoverSource(changedReceipt)).toEqual(changedReceipt);
    sealOutcome(malformedReceipt, 'c'.repeat(64));
    const placeholder = await acquireBangumiCoverSources(plan, { journal, fetch, sleep: async () => {} });
    const placeholderReceipt = placeholder.coverSources!.find((source) => source.externalId === 'character:11546')!;
    expect(placeholderReceipt).toMatchObject({ sourceStatus: 'absent', responseDigest: expect.any(String) });
    expect(placeholderReceipt.sourceUrl).toBeUndefined();
    expect(placeholder.entities.bangumi.find((row) => row.key === 'character:11546')?.payload).not.toHaveProperty(
      'images',
    );
    expect(characterReads).toBe(4);
  } finally {
    journal.close();
    await rm(directory, { recursive: true, force: true });
  }
});
