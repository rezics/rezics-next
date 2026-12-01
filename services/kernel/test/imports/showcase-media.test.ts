import { expect, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import type { BatchCommand, BatchWriteRequest } from '@rezics/definitions/bulk';
import { createPublicBulkClient } from '../../../importer/src/api/public-bulk-client.ts';
import {
  crossMediaAliases,
  emptyCrossMediaPlan,
  planCrossMediaSeed,
  seedCrossMedia,
  type CrossMediaPort,
  type CrossMediaTables,
} from '../../../importer/src/dev-fixtures/seed/cross-media-seed.ts';
import { acquireBangumiCoverSources } from '../../../importer/src/dev-fixtures/showcase/showcase-media.ts';
import {
  captureShowcaseCommands,
  publishShowcase,
  publishShowcaseVocabulary,
  ShowcaseJournal,
} from '../../../importer/src/dev-fixtures/showcase/showcase-publication.ts';
import {
  prepareShowcaseBangumiSelectedCharacterVocabulary,
  readShowcaseBangumiSelectedCharacterVocabulary,
} from '../../../importer/src/dev-fixtures/showcase/bangumi/showcase-bangumi-game-characters.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { developmentShowcaseSelection } from '../../../../scripts/datasets/cross-media-seed.ts';
import { openApiObserver } from './api-observer.ts';
import { openApiRuntime } from './api-runtime.ts';
import { fixtureFetch } from './type-helpers.ts';

const sourceUrl = 'https://lain.bgm.tv/pic/cover/l/12/34/native-101.png';
const personImageUrl = 'https://lain.bgm.tv/pic/crt/l/native-29.png';
const organizationImageUrl = 'https://lain.bgm.tv/pic/crt/l/native-27.png';

test('synthetic selected Person and Organization images use the common authorized media and publication path', async () => {
  const runtime = await openApiRuntime({ batchRecords: 8, maxFields: 64, maxRecordBytes: 65_536 });
  const directory = await mkdtemp(join(tmpdir(), 'showcase-media-native-'));
  const statePath = join(directory, 'import.sqlite');
  const journalPath = join(directory, 'showcase.sqlite');
  let journal = new ShowcaseJournal(journalPath);
  const mediaIds = new Map<string, string>();
  const requireMediaId = (key: string): string => {
    const mediaId = mediaIds.get(key);
    if (mediaId === undefined) throw new Error(`Missing media receipt for ${key}`);
    return mediaId;
  };
  let mediaRequests = 0;
  let statusReads = 0;
  const batchCalls: string[][] = [];
  const signal = new AbortController().signal;
  try {
    const rawPlan = emptyCrossMediaPlan();
    rawPlan.records.bangumi.push({
      source: 'bangumi',
      key: '101',
      revision: null,
      payload: { id: 101, name: 'STEINS;GATE', type: 2 },
    });
    rawPlan.members.push({
      source: 'bangumi',
      key: '101',
      kind: 'work',
      membership: 'family',
      franchise: 'steins-gate',
    });
    // Synthetic detail derivative: the selected source keys are real finite-closure observations,
    // while this native fixture does not claim to reproduce their upstream selection.
    rawPlan.entities.bangumi.push(
      {
        source: 'bangumi',
        key: 'person:29',
        revision: null,
        payload: { id: 29, type: 1, name: '鶴岡陽太', career: [{ name: 'retained career' }] },
      },
      {
        source: 'bangumi',
        key: 'person:27',
        revision: null,
        payload: { id: 27, type: 2, name: 'TBS', career: [{ name: 'retained career' }] },
      },
    );
    rawPlan.creatorImageKeys = ['person:29', 'person:27'];
    rawPlan.members.push(
      { source: 'bangumi', key: 'person:29', kind: 'person', membership: 'family' },
      { source: 'bangumi', key: 'person:27', kind: 'organization', membership: 'family' },
    );
    const bytes = new Uint8Array(
      await sharp({ create: { width: 40, height: 56, channels: 3, background: '#176aa0' } })
        .png()
        .toBuffer(),
    );
    await runtime.mediaBoundary.source(sourceUrl, undefined, bytes);
    await runtime.mediaBoundary.source(personImageUrl, undefined, bytes);
    await runtime.mediaBoundary.source(organizationImageUrl, undefined, bytes);
    const sourcePlan = await acquireBangumiCoverSources(rawPlan, {
      journal,
      sleep: async () => {},
      fetch: fixtureFetch(async (input) => {
        const url = new URL(String(input));
        if (url.pathname.startsWith('/v0/persons/')) {
          const id = Number(url.pathname.split('/').at(-1));
          const creator =
            id === 29
              ? { name: '鶴岡陽太', type: 1, image: personImageUrl }
              : { name: 'TBS', type: 2, image: organizationImageUrl };
          return new Response(
            JSON.stringify({
              id,
              type: creator.type,
              name: creator.name,
              career: [{ name: 'retained career' }],
              images: { large: creator.image, medium: creator.image, small: creator.image, grid: creator.image },
            }),
            { status: 200, headers: { etag: `"native-person-${id}"`, 'content-type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            id: 101,
            type: 2,
            name: 'STEINS;GATE',
            images: { large: sourceUrl, common: sourceUrl, medium: sourceUrl, small: sourceUrl, grid: sourceUrl },
          }),
          { status: 200, headers: { etag: '"native-subject-101"', 'content-type': 'application/json' } },
        );
      }),
    });
    const batch = runtime.importTransport.batch.bind(runtime.importTransport);
    const mediaPort: CrossMediaPort = {
      ...runtime.importTransport,
      async batch(request: BatchWriteRequest, requestSignal?: AbortSignal) {
        batchCalls.push(request.commands.map((command: BatchCommand) => command.key));
        return batch(request, requestSignal);
      },
      async requestMedia(body: string, key: string, requestSignal?: AbortSignal) {
        mediaRequests += 1;
        const receipt = await runtime.importTransport.requestMedia(body, key, requestSignal);
        const request = JSON.parse(body) as { provenance: { external_id: string } };
        mediaIds.set(request.provenance.external_id, receipt.body.media.id);
        return receipt;
      },
      async mediaStatus(id: string, requestSignal?: AbortSignal) {
        statusReads += 1;
        return runtime.importTransport.mediaStatus(id, requestSignal);
      },
    };
    const firstPort = captureShowcaseCommands(mediaPort, journal);
    const initial = await seedCrossMedia(
      sourcePlan,
      statePath,
      firstPort,
      { origin: runtime.origin },
      {
        providers: ['bangumi'],
        mediaDeadlineMs: 0,
      },
    );
    expect(initial.mediaOutcomes.map((outcome) => [outcome.externalId, outcome.status])).toEqual([
      ['101', 'pending'],
      ['person:29', 'pending'],
      ['person:27', 'pending'],
    ]);
    expect(mediaRequests).toBe(3);
    expect(statusReads).toBe(0);
    const initialSubjects = new Map(initial.mediaOutcomes.map((outcome) => [outcome.externalId, outcome.containerId]));

    await runtime.mediaBoundary.drain({ mediaIds: [...mediaIds.values()], maxJobs: 16, signal });
    journal.close();
    journal = new ShowcaseJournal(journalPath);
    const resumed = await seedCrossMedia(
      sourcePlan,
      statePath,
      captureShowcaseCommands(mediaPort, journal),
      { origin: runtime.origin },
      { providers: ['bangumi'], mediaDeadlineMs: 0 },
    );
    const outcomes = new Map(resumed.mediaOutcomes.map((outcome) => [outcome.externalId, outcome]));
    expect(outcomes.get('101')).toMatchObject({ status: 'available', sourceUrl, mediaId: requireMediaId('101') });
    expect(outcomes.get('person:29')).toMatchObject({
      status: 'available',
      sourceUrl: personImageUrl,
      mediaId: requireMediaId('person:29'),
    });
    expect(outcomes.get('person:27')).toMatchObject({
      status: 'available',
      sourceUrl: organizationImageUrl,
      mediaId: requireMediaId('person:27'),
    });
    for (const [key, outcome] of outcomes) {
      const initialSubject = initialSubjects.get(key);
      if (initialSubject === undefined) throw new Error(`Missing initial subject binding for ${key}`);
      expect(outcome.containerId).toBe(initialSubject);
    }
    expect(mediaRequests).toBe(3);
    expect(statusReads).toBe(3);
    const subjects = new Map([...outcomes].map(([key, outcome]) => [key, outcome.containerId!]));
    const storedMedia = new Map<string, Awaited<ReturnType<typeof runtime.mediaBoundary.observe>>>();
    for (const [key, outcome] of outcomes) {
      const stored = await runtime.mediaBoundary.observe(outcome.mediaId!);
      expect(stored.variants.length).toBeGreaterThan(0);
      storedMedia.set(key, stored);
    }

    const editor = await openApiObserver(runtime);
    const grant = await editor.http('/v1/grants', {
      resource: { route: 0, id: GLOBAL_CONTEXT },
      subject: { kind: 'account', id: runtime.identity.bulk.accountId },
      actions: ['context:accept', 'context:adopt'],
      valid: '(,)',
    });
    expect(grant.status).toBe(201);
    const publicClient = createPublicBulkClient({
      origin: runtime.origin,
      fetch: fixtureFetch(async (input) => {
        const url = new URL(String(input));
        return runtime.request(`${url.pathname}${url.search}`);
      }),
    });
    const publication = await publishShowcase({
      plan: sourcePlan,
      result: resumed,
      aliases: crossMediaAliases,
      journal,
      review: runtime.importTransport,
      publicClient,
    });
    expect(publication.status).toBe('published');
    const mediaRecords = new Map(publication.manifest.media.map((record) => [record.sourceKey, record]));
    for (const key of ['101', 'person:29', 'person:27']) {
      const mediaRecord = mediaRecords.get(key)!;
      const mediaId = requireMediaId(key);
      const subjectId = subjects.get(key)!;
      expect(mediaRecord).toMatchObject({
        status: 'available',
        mediaId,
        containerId: subjectId,
        readHandoff: { subjectId, property: 'schema:image', value: mediaId },
      });
      expect(mediaRecord.candidateId).toMatch(/^[0-9a-f-]{36}$/iu);
      expect(publication.published.find((record) => record.subjectId === subjectId)?.assertions).toContainEqual(
        expect.objectContaining({ property: 'schema:image', candidateId: mediaRecord.candidateId }),
      );
      const imagePage = await runtime.importTransport.reviewedCandidates(subjectId, {
        property: 'schema:image',
        context: GLOBAL_CONTEXT,
        limit: 100,
      });
      expect(imagePage.adoption?.mode).toBe('replace');
      const publicRead = await publicClient.readSubject(subjectId);
      const statements = (publicRead.subject as { statements: Record<string, { value: { content: unknown } }[]> })
        .statements;
      expect(statements['schema:image']?.some((row) => row.value.content === mediaId)).toBe(true);
      expect((publicRead as { summary?: { cover?: unknown } }).summary?.cover).toBeTruthy();
      const variant = storedMedia.get(key)!.variants[0]!;
      expect(
        (await runtime.request(`/v1/media/${mediaId}:authorizeDownload?variant=${variant.format}-${variant.width}`))
          .status,
      ).toBe(200);
    }
    const organizationRead = await publicClient.readSubject(subjects.get('person:27')!);
    const organizationStatements = (
      organizationRead.subject as {
        statements: Record<string, unknown[]>;
      }
    ).statements;
    expect(organizationStatements['wdt:P6298']).toBeUndefined();

    const takedown = await editor.http('/v1/sourceFences:takedown', {
      source: crossMediaAliases.bangumi,
      externalId: 'person:29',
      fieldGroup: 'cover',
      reason: 'Cover rights complaint',
    });
    expect(takedown.status).toBe(200);
    const personSubjectId = subjects.get('person:29')!;
    const personMediaId = requireMediaId('person:29');
    const personVariant = storedMedia.get('person:29')!.variants[0]!;
    const suppressed = await publicClient.readSubject(personSubjectId);
    expect((suppressed as { summary?: { cover?: unknown } }).summary?.cover).toBeNull();
    expect(
      (
        await runtime.request(
          `/v1/media/${personMediaId}:authorizeDownload?variant=${personVariant.format}-${personVariant.width}`,
        )
      ).status,
    ).toBe(404);

    batchCalls.length = 0;
    journal.close();
    journal = new ShowcaseJournal(journalPath);
    const unchanged = await seedCrossMedia(
      sourcePlan,
      statePath,
      captureShowcaseCommands(mediaPort, journal),
      { origin: runtime.origin },
      { providers: ['bangumi'], mediaDeadlineMs: 0 },
    );
    expect(unchanged.mediaOutcomes.find((outcome) => outcome.externalId === 'person:29')?.status).toBe('fenced');
    expect(unchanged.mediaOutcomes.find((outcome) => outcome.externalId === '101')?.status).toBe('available');
    expect(unchanged.mediaOutcomes.find((outcome) => outcome.externalId === 'person:27')?.status).toBe('available');
    expect(batchCalls).toEqual([]);
    expect(mediaRequests).toBe(3);
    expect(statusReads).toBe(3);
    const replay = await publishShowcase({
      plan: sourcePlan,
      result: unchanged,
      aliases: crossMediaAliases,
      journal,
      review: runtime.importTransport,
      publicClient,
    });
    expect(replay.manifest.media.find((record) => record.sourceKey === 'person:29')).toMatchObject({
      status: 'fenced',
      gap: 'cover-fenced',
    });
    expect(replay.manifest.media.find((record) => record.sourceKey === 'person:29')?.mediaId).toBeUndefined();
  } finally {
    journal.close();
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 180_000);

const characterWorkCoverSourceUrl = 'https://lain.bgm.tv/pic/cover/l/12/34/native-10380.png';
const characterSourceUrl = 'https://lain.bgm.tv/pic/crt/l/46/52/11546_crt_FlzuU.jpg';

test('Bangumi work retains exact Character facts and native cover across catalogue reopen', async () => {
  const runtime = await openApiRuntime({ batchRecords: 8, maxFields: 64, maxRecordBytes: 65_536 });
  const directory = await mkdtemp(join(tmpdir(), 'showcase-catalogue-reopen-'));
  const statePath = join(directory, 'state.sqlite');
  const journalPath = join(directory, 'showcase.sqlite');
  let journal = new ShowcaseJournal(journalPath);
  try {
    const raw = emptyCrossMediaPlan();
    const payload = { id: 51, type: 2, name: 'CLANNAD', name_cn: '团子大家族' };
    raw.records.bangumi.push({ source: 'bangumi', key: '51', revision: null, payload });
    raw.members.push({ source: 'bangumi', key: '51', kind: 'work', membership: 'family', franchise: 'clannad' });
    raw.entities.bangumi.push({
      source: 'bangumi',
      key: 'character:11546',
      revision: null,
      payload: { id: 11546, type: 1, name: 'Fixture Character' },
    });
    raw.characterAppearances!.push({
      subjectId: '51',
      characterId: 11546,
      roleCode: 1,
      order: 0,
      sourceIndex: 0,
      sourceRow: { subject_id: 51, character_id: 11546, type: 1, order: 0 },
    });
    const bytes = await sharp({ create: { width: 40, height: 56, channels: 3, background: '#176aa0' } })
      .png()
      .toBuffer();
    await runtime.mediaBoundary.source(sourceUrl, undefined, bytes);
    const acquire = () =>
      acquireBangumiCoverSources(raw, {
        journal,
        sleep: async () => {},
        fetch: fixtureFetch(async (input) =>
          String(input).endsWith('/characters/11546')
            ? Response.json({ id: 11546, type: 1, name: 'Fixture Character', images: null })
            : Response.json({
                ...payload,
                images: { large: sourceUrl, common: sourceUrl, medium: sourceUrl, small: sourceUrl, grid: sourceUrl },
              }),
        ),
      });
    const review = runtime.importTransport;
    const publicClient = createPublicBulkClient({
      origin: runtime.origin,
      fetch: fixtureFetch(async (input) => {
        const url = new URL(String(input));
        return runtime.request(url.pathname + url.search);
      }),
    });
    const editor = await openApiObserver(runtime);
    expect(
      (
        await editor.http('/v1/grants', {
          resource: { route: 0, id: GLOBAL_CONTEXT },
          subject: { kind: 'account', id: runtime.identity.bulk.accountId },
          actions: ['context:accept', 'context:adopt'],
          valid: '(,)',
        })
      ).status,
    ).toBe(201);
    const mediaRequests: string[] = [];
    const port = () =>
      captureShowcaseCommands(
        {
          ...review,
          async requestMedia(...args: Parameters<typeof review.requestMedia>) {
            const receipt = await review.requestMedia(...args);
            mediaRequests.push(receipt.body.media.id);
            return receipt;
          },
        },
        journal,
      );
    const seed = async (plan: typeof raw, bound = false) => {
      const transport = port();
      const bindings = bound
        ? await readShowcaseBangumiSelectedCharacterVocabulary({ plan, port: transport, journal })
        : undefined;
      return seedCrossMedia(
        plan,
        statePath,
        transport,
        { origin: runtime.origin },
        { providers: ['bangumi'], entitiesFirst: true, mediaDeadlineMs: 0, recordConcurrency: 1 },
        bindings,
      );
    };
    const plan = await acquire();
    const firstImport = await seed(plan);
    expect(mediaRequests).toHaveLength(1);
    await runtime.mediaBoundary.drain({ mediaIds: mediaRequests, maxJobs: 16, signal: new AbortController().signal });
    const publication = { plan, result: firstImport, aliases: crossMediaAliases, journal, review, publicClient };
    const baselinePlan = { ...plan, characterAppearances: [] };
    const baseline = await publishShowcase({ ...publication, plan: baselinePlan, result: await seed(baselinePlan) });
    expect(baseline.status, JSON.stringify(baseline.omissions)).toBe('published');
    let vocabularyRequirements: Awaited<
      ReturnType<typeof prepareShowcaseBangumiSelectedCharacterVocabulary>
    >['requirements'] = [];
    for (const stage of ['schemes', 'concepts'] as const) {
      const vocabulary = await prepareShowcaseBangumiSelectedCharacterVocabulary({
        plan,
        port: port(),
        journal,
        stage,
      });
      vocabularyRequirements = vocabulary.requirements;
      const report = await publishShowcaseVocabulary({ ...publication, vocabularyRequirements });
      expect(report.published.map(({ sourceKey }) => sourceKey).sort(), JSON.stringify(report.omissions)).toEqual(
        vocabularyRequirements.map(({ sourceKey }) => sourceKey).sort(),
      );
    }
    const publish = (plan: typeof raw, result: typeof firstImport) =>
      publishShowcase({ ...publication, plan, result, journal, vocabularyRequirements });
    const firstBound = await seed(plan, true);
    expect(firstBound.characterDiagnostics).toEqual([]);
    const first = await publish(plan, firstBound);
    expect(first.status, JSON.stringify(first.omissions)).toBe('published');
    const work = first.published.find(({ sourceKey }) => sourceKey === '51')!;
    expect(work.assertions).toContainEqual(
      expect.objectContaining({
        property: 'schema:character',
        citations: ['https://bgm.tv/subject/51#/subject-characters/0/type'],
        qualifiers: expect.arrayContaining([expect.objectContaining({ property: { id: 'wdt:P3831' } })]),
      }),
    );
    const cover = first.manifest.media.find(({ sourceKey }) => sourceKey === '51')!;
    expect(cover).toMatchObject({
      mediaId: mediaRequests[0],
      sourceUrl,
      provenance: { external_id: '51', field_group: 'cover' },
      readHandoff: { subjectId: work.subjectId, property: 'schema:image', value: mediaRequests[0] },
    });
    const sealed = journal.acknowledgedCommands();

    journal.close();
    journal = new ShowcaseJournal(journalPath);
    const reopenedPlan = await acquire();
    await expect(seed(reopenedPlan)).resolves.toBeDefined();
    const reopenedBound = await seed(reopenedPlan, true);
    expect(reopenedBound.characterDiagnostics).toEqual([]);
    const reopened = await publish(reopenedPlan, reopenedBound);
    expect(reopened.status, JSON.stringify(reopened.omissions)).toBe('published');
    expect(reopened.published.find(({ sourceKey }) => sourceKey === '51')).toEqual(work);
    expect(reopened.manifest.media.find(({ sourceKey }) => sourceKey === '51')).toEqual(cover);
    expect(journal.acknowledgedCommands()).toEqual(sealed);
    expect(mediaRequests).toHaveLength(1);
  } finally {
    journal.close();
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 180_000);

test('default finite Bangumi selection imports a direct Character image through native review and fencing', async () => {
  const runtime = await openApiRuntime({ batchRecords: 8, maxFields: 64, maxRecordBytes: 65_536 });
  const directory = await mkdtemp(join(tmpdir(), 'showcase-media-native-'));
  const statePath = join(directory, 'import.sqlite');
  const journalPath = join(directory, 'showcase.sqlite');
  let journal = new ShowcaseJournal(journalPath);
  const mediaIds = new Map<string, string>();
  const requireMediaId = (key: string): string => {
    const mediaId = mediaIds.get(key);
    if (mediaId === undefined) throw new Error(`Missing media receipt for ${key}`);
    return mediaId;
  };
  const requestBodies = new Map<string, string>();
  const requestKeys = new Map<string, string>();
  const characterAttempts: { body: string; key: string; mediaId: string }[] = [];
  let mediaRequests = 0;
  let statusReads = 0;
  let loseCharacterResponse = true;
  const batchCalls: string[][] = [];
  const signal = new AbortController().signal;
  const tables: CrossMediaTables = {
    async *rows(provider, table) {
      if (provider === 'vndb') {
        for (const id of developmentShowcaseSelection.vndb) {
          if (table === 'vn_titles') yield { id, lang: 'en', official: 't', title: `Selected ${id}`, latin: null };
          if (table === 'vn') yield { id, olang: 'ja', alias: null };
          if (table === 'entry_meta') yield { id, revision: '1', lastmod: '2026-10-25 00:00:00+00' };
        }
        return;
      }
      if (provider !== 'bangumi') return;
      if (table === 'subject') {
        yield { id: 10380, name: 'STEINS;GATE', name_cn: '命运石之门', type: 2 };
        yield { id: 84148, name: 'STEINS;GATE', name_cn: '命运石之门', type: 1 };
        yield { id: 51, name: 'CLANNAD -クラナド-', name_cn: 'CLANNAD', type: 2 };
      }
      if (table === 'subject-characters') yield { subject_id: 10380, character_id: 11546, type: 1, order: 0 };
      if (table === 'character') yield { id: 11546, name: 'アルパカ', type: 1 };
    },
  };
  try {
    const rawPlan = await planCrossMediaSeed(tables, { selection: developmentShowcaseSelection });
    expect(
      rawPlan.members
        .filter((member) => member.source === 'bangumi' && member.kind === 'work' && member.membership === 'family')
        .map((member) => member.key)
        .sort(),
    ).toEqual(developmentShowcaseSelection.bangumi.map(String).sort());
    expect(rawPlan.characterAppearances).toHaveLength(1);
    expect(rawPlan.characterAppearances![0]).toMatchObject({ subjectId: '10380', characterId: 11546 });
    const bytes = new Uint8Array(
      await sharp({ create: { width: 40, height: 56, channels: 3, background: '#176aa0' } })
        .png()
        .toBuffer(),
    );
    await runtime.mediaBoundary.source(characterWorkCoverSourceUrl, undefined, bytes);
    await runtime.mediaBoundary.source(characterSourceUrl, undefined, bytes);
    const apiReads: string[] = [];
    const sourceFetch = fixtureFetch(async (input) => {
      const endpoint = String(input);
      apiReads.push(endpoint);
      if (endpoint === 'https://api.bgm.tv/v0/characters/11546')
        return new Response(
          JSON.stringify({
            id: 11546,
            name: 'アルパカ',
            type: 1,
            images: {
              large: characterSourceUrl,
              medium: 'https://lain.bgm.tv/r/400/pic/crt/l/46/52/11546_crt_FlzuU.jpg',
              small: 'https://lain.bgm.tv/r/100/pic/crt/l/46/52/11546_crt_FlzuU.jpg',
              grid: 'https://lain.bgm.tv/pic/crt/g/46/52/11546_crt_FlzuU.jpg',
            },
          }),
          { status: 200, headers: { etag: '"native-character-11546"' } },
        );
      const subjectId = Number(endpoint.slice('https://api.bgm.tv/v0/subjects/'.length));
      const row = rawPlan.records.bangumi.find((candidate) => candidate.key === String(subjectId))!;
      const images =
        subjectId === 10380
          ? {
              large: characterWorkCoverSourceUrl,
              common: characterWorkCoverSourceUrl,
              medium: characterWorkCoverSourceUrl,
              small: characterWorkCoverSourceUrl,
              grid: characterWorkCoverSourceUrl,
            }
          : null;
      return new Response(JSON.stringify({ id: subjectId, type: row.payload.type, name: row.payload.name, images }), {
        status: 200,
        headers: { etag: `"native-subject-${subjectId}"` },
      });
    });
    const sourcePlan = await acquireBangumiCoverSources(rawPlan, {
      journal,
      sleep: async () => {},
      fetch: sourceFetch,
    });
    expect(apiReads).toContain('https://api.bgm.tv/v0/characters/11546');
    expect(sourcePlan.coverSources?.find((source) => source.externalId === 'character:11546')).toMatchObject({
      endpoint: 'https://api.bgm.tv/v0/characters/11546',
      sourceStatus: 'available',
      sourceUrl: characterSourceUrl,
    });
    const batch = runtime.importTransport.batch.bind(runtime.importTransport);
    const mediaPort: CrossMediaPort = {
      ...runtime.importTransport,
      async batch(request: BatchWriteRequest, requestSignal?: AbortSignal) {
        batchCalls.push(request.commands.map((command: BatchCommand) => command.key));
        return batch(request, requestSignal);
      },
      async requestMedia(body: string, key: string, requestSignal?: AbortSignal) {
        mediaRequests += 1;
        const receipt = await runtime.importTransport.requestMedia(body, key, requestSignal);
        const request = JSON.parse(body) as { provenance: { external_id: string } };
        mediaIds.set(request.provenance.external_id, receipt.body.media.id);
        requestBodies.set(request.provenance.external_id, body);
        requestKeys.set(request.provenance.external_id, key);
        if (request.provenance.external_id === 'character:11546') {
          characterAttempts.push({ body, key, mediaId: receipt.body.media.id });
          if (loseCharacterResponse) {
            loseCharacterResponse = false;
            throw new Error('simulated lost media import response');
          }
        }
        return receipt;
      },
      async mediaStatus(id: string, requestSignal?: AbortSignal) {
        statusReads += 1;
        return runtime.importTransport.mediaStatus(id, requestSignal);
      },
    };
    const firstPort = captureShowcaseCommands(mediaPort, journal);
    await expect(
      seedCrossMedia(
        sourcePlan,
        statePath,
        firstPort,
        { origin: runtime.origin },
        { providers: ['bangumi'], mediaDeadlineMs: 0 },
      ),
    ).rejects.toThrow('simulated lost media import response');
    expect(mediaRequests).toBe(2);
    const characterId = requireMediaId('character:11546');
    const characterRequest = JSON.parse(requestBodies.get('character:11546')!) as {
      sourceUrl: string;
      credit: { rightsHolder: string; via: { name: string; url: string }; license: string };
      provenance: { source: string; external_id: string; field_group: string };
    };
    expect(characterRequest).toMatchObject({
      sourceUrl: characterSourceUrl,
      credit: {
        rightsHolder: '(c) rights holder',
        via: { name: 'Bangumi', url: 'https://bgm.tv/character/11546' },
        license: 'LicenseRef-unknown',
      },
      provenance: {
        source: crossMediaAliases.bangumi,
        external_id: 'character:11546',
        field_group: 'cover',
      },
    });
    const originalCharacterBody = requestBodies.get('character:11546');
    const originalCharacterKey = requestKeys.get('character:11546');
    if (originalCharacterBody === undefined || originalCharacterKey === undefined)
      throw new Error('Missing persisted Character media request');
    expect(statusReads).toBe(0);

    journal.close();
    journal = new ShowcaseJournal(journalPath);
    const recoveredPlan = await acquireBangumiCoverSources(rawPlan, {
      journal,
      fetch: sourceFetch,
      sleep: async () => {},
    });
    const recovered = await seedCrossMedia(
      recoveredPlan,
      statePath,
      captureShowcaseCommands(mediaPort, journal),
      { origin: runtime.origin },
      { providers: ['bangumi'], mediaDeadlineMs: 0 },
    );
    expect(recovered.mediaOutcomes.find((outcome) => outcome.externalId === '10380')?.status).toBe('pending');
    expect(recovered.mediaOutcomes.find((outcome) => outcome.externalId === 'character:11546')?.status).toBe('pending');
    expect(characterAttempts).toHaveLength(2);
    const retriedCharacter = characterAttempts[1];
    if (!retriedCharacter) throw new Error('Missing retried Character media request');
    expect(retriedCharacter).toEqual({
      body: originalCharacterBody,
      key: originalCharacterKey,
      mediaId: characterId,
    });
    expect(mediaRequests).toBe(3);
    expect(statusReads).toBe(1);

    await runtime.mediaBoundary.drain({ mediaIds: [...mediaIds.values()], maxJobs: 16, signal });
    journal.close();
    journal = new ShowcaseJournal(journalPath);
    const resumedPlan = await acquireBangumiCoverSources(rawPlan, {
      journal,
      fetch: sourceFetch,
      sleep: async () => {},
    });
    const resumed = await seedCrossMedia(
      resumedPlan,
      statePath,
      captureShowcaseCommands(mediaPort, journal),
      { origin: runtime.origin },
      { providers: ['bangumi'], mediaDeadlineMs: 0 },
    );
    const workOutcome = resumed.mediaOutcomes.find((outcome) => outcome.externalId === '10380')!;
    const characterOutcome = resumed.mediaOutcomes.find((outcome) => outcome.externalId === 'character:11546')!;
    expect(workOutcome).toMatchObject({
      status: 'available',
      sourceUrl: characterWorkCoverSourceUrl,
      mediaId: requireMediaId('10380'),
    });
    expect(characterOutcome).toMatchObject({
      status: 'available',
      sourceUrl: characterSourceUrl,
      mediaId: characterId,
      containerId: expect.any(String),
    });
    expect(mediaRequests).toBe(3);
    expect(statusReads).toBe(3);
    expect(requestBodies.get('character:11546')).toBe(originalCharacterBody);
    expect(requestKeys.get('character:11546')).toBe(originalCharacterKey);
    const workSubjectId = workOutcome.containerId!;
    const characterSubjectId = characterOutcome.containerId!;
    const storedMedia = new Map<string, Awaited<ReturnType<typeof runtime.mediaBoundary.observe>>>();
    for (const [externalId, id] of mediaIds) {
      const stored = await runtime.mediaBoundary.observe(id);
      expect(stored.row.id).toBe(id);
      expect(stored.variants.length).toBeGreaterThan(0);
      storedMedia.set(externalId, stored);
    }

    const editor = await openApiObserver(runtime);
    const grant = await editor.http('/v1/grants', {
      resource: { route: 0, id: GLOBAL_CONTEXT },
      subject: { kind: 'account', id: runtime.identity.bulk.accountId },
      actions: ['context:accept', 'context:adopt'],
      valid: '(,)',
    });
    expect(grant.status).toBe(201);
    const publicClient = createPublicBulkClient({
      origin: runtime.origin,
      fetch: fixtureFetch(async (input) => {
        const url = new URL(String(input));
        return runtime.request(`${url.pathname}${url.search}`);
      }),
    });
    const publication = await publishShowcase({
      plan: resumedPlan,
      result: resumed,
      aliases: crossMediaAliases,
      journal,
      review: runtime.importTransport,
      publicClient,
    });
    expect(publication.status).toBe('published');
    const workMediaRecord = publication.manifest.media.find((record) => record.sourceKey === '10380')!;
    const characterMediaRecord = publication.manifest.media.find((record) => record.sourceKey === 'character:11546')!;
    expect(workMediaRecord).toMatchObject({
      status: 'available',
      mediaId: requireMediaId('10380'),
      containerId: workSubjectId,
      readHandoff: { subjectId: workSubjectId, property: 'schema:image', value: requireMediaId('10380') },
    });
    expect(characterMediaRecord).toMatchObject({
      status: 'available',
      mediaId: characterId,
      containerId: characterSubjectId,
      readHandoff: { subjectId: characterSubjectId, property: 'schema:image', value: characterId },
    });
    expect(workMediaRecord.candidateId).toMatch(/^[0-9a-f-]{36}$/iu);
    expect(characterMediaRecord.candidateId).toMatch(/^[0-9a-f-]{36}$/iu);
    expect(publication.published.find((record) => record.subjectId === characterSubjectId)?.assertions).toContainEqual(
      expect.objectContaining({ property: 'schema:image', candidateId: characterMediaRecord.candidateId }),
    );
    const imagePage = await runtime.importTransport.reviewedCandidates(characterSubjectId, {
      property: 'schema:image',
      context: GLOBAL_CONTEXT,
      limit: 100,
    });
    expect(imagePage.adoption?.mode).toBe('replace');
    for (const [subjectId, externalId] of [
      [workSubjectId, '10380'],
      [characterSubjectId, 'character:11546'],
    ] as const) {
      const publicRead = await publicClient.readSubject(subjectId);
      const statements = (publicRead.subject as { statements: Record<string, { value: { content: unknown } }[]> })
        .statements;
      expect(statements['schema:image']?.some((row) => row.value.content === requireMediaId(externalId))).toBe(true);
      expect((publicRead as { summary?: { cover?: unknown } }).summary?.cover).toBeTruthy();
      if (externalId === 'character:11546') expect(JSON.stringify(statements['schema:name'])).toContain('アルパカ');
      if (subjectId === workSubjectId)
        expect(statements['schema:character']?.some((row) => row.value.content === characterSubjectId)).toBe(true);
      const variant = storedMedia.get(externalId)!.variants[0]!;
      expect(
        (
          await runtime.request(
            `/v1/media/${requireMediaId(externalId)}:authorizeDownload?variant=${variant.format}-${variant.width}`,
          )
        ).status,
      ).toBe(200);
    }

    const takedown = await editor.http('/v1/sourceFences:takedown', {
      source: crossMediaAliases.bangumi,
      externalId: 'character:11546',
      fieldGroup: 'cover',
      reason: 'Cover rights complaint',
    });
    expect(takedown.status).toBe(200);
    const suppressed = await publicClient.readSubject(characterSubjectId);
    expect((suppressed as { summary?: { cover?: unknown } }).summary?.cover).toBeNull();
    expect(
      (
        await runtime.request(
          `/v1/media/${characterId}:authorizeDownload?variant=${storedMedia.get('character:11546')!.variants[0]!.format}-${storedMedia.get('character:11546')!.variants[0]!.width}`,
        )
      ).status,
    ).toBe(404);

    batchCalls.length = 0;
    journal.close();
    journal = new ShowcaseJournal(journalPath);
    const fencedPlan = await acquireBangumiCoverSources(rawPlan, {
      journal,
      fetch: sourceFetch,
      sleep: async () => {},
    });
    const unchanged = await seedCrossMedia(
      fencedPlan,
      statePath,
      captureShowcaseCommands(mediaPort, journal),
      { origin: runtime.origin },
      { providers: ['bangumi'], mediaDeadlineMs: 0 },
    );
    expect(unchanged.mediaOutcomes.find((outcome) => outcome.externalId === 'character:11546')?.status).toBe('fenced');
    expect(batchCalls).toEqual([]);
    expect(mediaRequests).toBe(3);
    expect(statusReads).toBe(3);
    const replay = await publishShowcase({
      plan: fencedPlan,
      result: unchanged,
      aliases: crossMediaAliases,
      journal,
      review: runtime.importTransport,
      publicClient,
    });
    expect(replay.manifest.media.find((record) => record.sourceKey === 'character:11546')).toMatchObject({
      status: 'fenced',
      gap: 'cover-fenced',
    });
    expect(replay.manifest.media.find((record) => record.sourceKey === 'character:11546')?.mediaId).toBeUndefined();
    expect(replay.manifest.media.find((record) => record.sourceKey === '10380')?.status).toBe('available');
  } finally {
    journal.close();
    await runtime.close();
    await rm(directory, { recursive: true, force: true });
  }
}, 180_000);
