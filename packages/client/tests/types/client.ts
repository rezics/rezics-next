import { expectTypeOf } from 'bun:test';
import type {
  Kernel,
  KernelClient,
  KernelSubjectsClient,
  HostedPublicationActivationProgress,
  BangumiChoice,
  BangumiScoreSelection,
  BangumiTag,
} from '../../src/index.ts';

const ID = '019a1b2c-3d4e-7f00-8a00-000000000001';

export async function subjectRoutes(client: KernelClient) {
  const subjects: KernelSubjectsClient = client.subjects;
  const counts = await subjects({ id: ID }).counts.get();
  const body = { type: 'schema:Book', labels: { en: '1984' } };
  const search = client.subjects.$search;
  const releases = { representation: 'release-groups-v1', filter: { type: { in: ['bf:Instance'] } } } as const;
  await search.post({ ...releases, cursor: 'group' });
  await search.post({ ...releases, work: ID, childCursor: 'child' });
  // @ts-expect-error Child continuations require a work.
  await search.post({ ...releases, childCursor: 'child' });
  // @ts-expect-error A work cannot also advance the group cursor.
  await search.post({ ...releases, work: ID, cursor: 'group' });
  // @ts-expect-error Discovery has its own kind directory, separate from the Subject cursor.
  await search.post({ representation: 'discovery-v1', kindCursor: 'other' });

  const chapters = subjects({ id: ID }).chapters.$search;
  const hosted = {
    context: ID,
    scope: { kind: 'hosted' as const, catalogueId: ID, revisionId: ID, sourceRevisionId: ID },
    languages: ['en'],
    spoilerThreshold: 0 as const,
  };
  const reading = { occurrenceId: ID, targetRevisionId: ID, targetSha256: 'a'.repeat(64) };
  await chapters.post({ ...hosted, exactReading: { ...reading, targetPostId: ID, language: 'fr' } });
  await chapters.post({ ...hosted, exactReading: { ...reading, targetDocumentId: ID }, cursor: 'resume' });
  // @ts-expect-error A digest and revision cannot identify the body without its Post or manuscript document.
  await chapters.post({ ...hosted, exactReading: reading });

  // @ts-expect-error a create needs its idempotency key
  await client.subjects.post(body);
  // @ts-expect-error an item needs labels
  await client.subjects.post({}, { headers: { 'idempotency-key': '"k-2"' } });
  // @ts-expect-error there is no such route
  await client.things.get();
  // Every mounted root group remains present in the client representation.
  const complete: Record<keyof Kernel['~Routes']['v1'], object> = client;
  const noExtraGroups: Exclude<keyof KernelClient, keyof Kernel['~Routes']['v1'] | '~path'> extends never
    ? true
    : false = true;
  const path: string = client['~path'];
  await subjects({ id: ID }).reaction.get();
  await subjects({ id: ID }).ratings({ questionId: ID }).vote.get();
  await client.libraryImports.anilist({ importId: ID }).get();
  await client.libraryImports.mal({ id: ID }).get();
  await client.libraryImports.bangumi({ uploadId: ID }).get();
  const reviewed = await client.libraryImports.vndb({ uploadId: ID }).$review.post(
    {
      ordinal: 0,
      action: 'progress',
      progress: { occurrence: { kind: 'existing', sessionId: ID }, measures: [{ field: 'time', action: 'adopt' }] },
    },
    { headers: { 'idempotency-key': '"review-1"' } },
  );
  type Review = NonNullable<typeof reviewed.data>;
  expectTypeOf<Extract<Review, { nativeAdmission: 'conditional' }>['action']>().toEqualTypeOf<'vote' | 'clear'>();
  const following = await client.follows.get({ query: { view: 'FULL', targetType: 'subject', accountKind: 'actor' } });
  type Target = NonNullable<typeof following.data>['follows'][number]['target'];
  expectTypeOf<Extract<Target, { kind: string }>['kind']>().toEqualTypeOf<'actor' | 'organization'>();
  const bangumiChoice: BangumiChoice = { ordinal: 0, reviewToken: ID, state: 'omit', skip: true };
  const bangumiScore: BangumiScoreSelection = { action: 'preserve' };
  const bangumiTag: BangumiTag = { index: 0, value: 'tag', status: 'supported', proposedName: null };
  void bangumiChoice;
  void bangumiScore;
  void bangumiTag;
  // @ts-expect-error a subject parameter is required
  subjects({});
  // @ts-expect-error omitted public aggregates are optional
  const _properties: Record<string, { out?: number; in?: number }> = counts.data!.properties;
  // @ts-expect-error relation counts do not expose an invented total
  counts.data!.total;
  return { complete, noExtraGroups, path };
}

export async function collectionMemberEdits(client: KernelClient) {
  const member = client.collections({ collectionId: ID }).members({ memberId: ID });
  const guarded = { headers: { 'idempotency-key': '"destination"', 'if-match': '"7"' } };
  await member.patch({ note: null }, { headers: { 'idempotency-key': '"note"' } });
  await member.patch({ destination: null }, guarded);
  const choice = { readingRevision: 4, choice: 'done' as const };
  await member.patch(choice, { headers: { ...guarded.headers, 'idempotency-key': '"choice"' } });
  const mixed = { note: 'stale', destination: null };
  // @ts-expect-error A destination command cannot carry a stale note, even through a variable.
  await member.patch(mixed, guarded);
  // @ts-expect-error Reading choices have a separate revision and cannot change notes.
  await member.patch({ ...choice, note: null }, guarded);
}

export async function publicationPreparations(client: KernelClient) {
  const book = client.hostedCatalogues({ id: ID });
  await book.children.get({ query: { kind: 'publication', revisionId: ID, limit: '20', outlineWindow: 'last' } });
  const stage = book.publicationPreparations({ stageId: ID });
  const options = { headers: { 'idempotency-key': '"prepare-1"' } };

  await book.$prepareRelease.post(
    {
      stageId: ID,
      expectedRevisionId: ID,
      expectedPublicationId: null,
      mode: 'whole',
    },
    options,
  );
  await stage.$appendSelectionBatch.post({ batchId: ID, occurrenceIds: [ID] }, options);
  await stage.$progress.post({ checkOccurrenceIds: [ID] }, options);
  await stage.$freezeSelection.post({ expectedInputCount: '1' }, options);
  await stage.$advance.post({ stepId: ID }, options);
  await stage.$progress.post({}, options);
  await stage.$cancel.post({}, options);
  await stage.$seal.post({}, options);

  const activation = [
    await stage.$startActivation.post({}, options),
    await stage.$advanceActivation.post({}, options),
    await stage.$activate.post({}, options),
  ];
  for (const result of activation) {
    if (result.error) {
      expectTypeOf(result.status).toEqualTypeOf<number>();
      expectTypeOf(result.error.status).toEqualTypeOf<400 | 401 | 403 | 404 | 412 | 413 | 422 | 429 | 500 | 503>();
    } else {
      expectTypeOf(result.data).toEqualTypeOf<HostedPublicationActivationProgress>();
      expectTypeOf(result.data.state).toEqualTypeOf<'checking' | 'ready' | 'restart' | 'activated'>();
      expectTypeOf(result.data.checkedTargetCount).toEqualTypeOf<string>();
      expectTypeOf(result.data.totalTargetCount).toEqualTypeOf<string>();
      expectTypeOf(result.data.publicationId).toEqualTypeOf<string | null>();
    }
  }

  // @ts-expect-error startActivation requires an idempotency key
  await stage.$startActivation.post({});
  // @ts-expect-error advanceActivation requires an idempotency key
  await stage.$advanceActivation.post({});
  // @ts-expect-error activate requires an idempotency key
  await stage.$activate.post({});
  // @ts-expect-error activation commands take an empty object
  await stage.$startActivation.post({ passId: ID }, options);
  // @ts-expect-error activation commands take an empty object
  await stage.$advanceActivation.post({ stepId: ID }, options);
  // @ts-expect-error activation commands take an empty object
  await stage.$activate.post({ publicationId: ID }, options);
  // @ts-expect-error start requires the expected source and publication heads
  await book.$prepareRelease.post({ stageId: ID, mode: 'whole' }, options);
  // @ts-expect-error selection batches require an array of occurrence IDs
  await stage.$appendSelectionBatch.post({ batchId: ID, occurrenceIds: [1] }, options);
  // @ts-expect-error advance requires a step ID
  await stage.$advance.post({}, options);
}

// These are the mounted response types that determine actual recovery decisions.
export async function recoverCheckpoint(client: KernelClient) {
  type Save = Parameters<KernelClient['libraryHostedReading']['put']>[0];
  expectTypeOf<Save['expectedRevision']>().toEqualTypeOf<string>();
  type Resume = NonNullable<Awaited<ReturnType<KernelClient['libraryHostedReading']['get']>>['data']>;
  expectTypeOf<Resume['revision']>().toEqualTypeOf<string>();
  const read = await client.libraryHostedReading.metadata.get({ query: { subjectId: ID } });
  if (read.error) {
    expectTypeOf(read.error.status).toEqualTypeOf<400 | 401 | 403 | 500 | 503>();
    if (read.error.status === 403) expectTypeOf(read.error.value.code).toEqualTypeOf<'forbidden' | 'platform_closed'>();
  } else expectTypeOf(read.data.revision).toEqualTypeOf<string>();
  type Clear = NonNullable<Awaited<ReturnType<KernelClient['libraryHostedReading']['$clear']['post']>>['error']>;
  expectTypeOf<Extract<Clear, { status: 410 }>['value']['effect_status']>().toEqualTypeOf<'applied'>();
  expectTypeOf<Extract<Clear, { status: 422 }>['value']['code']>().toEqualTypeOf<'idempotency_conflict'>();
  expectTypeOf<Extract<Clear, { status: 429 }>['value']['code']>().toEqualTypeOf<'rate_limited'>();
  type Reply = NonNullable<Awaited<ReturnType<ReturnType<KernelClient['threads']>['posts']['post']>>['error']>;
  type Throttled = Extract<Reply, { status: 429 }>['value'];
  expectTypeOf<Throttled['code']>().toEqualTypeOf<'board_slow_mode' | 'rate_limited'>();
  expectTypeOf<Extract<Throttled, { code: 'board_slow_mode' }>['retryAt']>().toEqualTypeOf<string>();
  expectTypeOf<Extract<Throttled, { code: 'board_slow_mode' }>['intervalSeconds']>().toEqualTypeOf<number>();
  expectTypeOf<
    'retryAt' extends keyof Extract<Throttled, { code: 'rate_limited' }> ? true : false
  >().toEqualTypeOf<false>();
}
