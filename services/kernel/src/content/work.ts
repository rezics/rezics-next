import { registerReviewDiscoveryWork } from './review-discovery-work.ts';
import { registerReviewCensusWork, REVIEW_CENSUS_SCHEDULE, REVIEW_CENSUS_WORKFLOW } from './review-census-work.ts';
import { createDiscoveryMutationEffect, recoverDiscoveryMutations } from './discovery-mutation.ts';
import type { Pool } from 'pg';
import type { CurrentConsentReader } from '../access/auth-consent.ts';
import type { Access } from '../request/access.ts';
import { runAuthorErasure, type NativeDurableStep } from './erasure-workflow.ts';
import { processImportedMedia } from './media-import-job.ts';
import type { MediaImportFetchConfig } from './media-import.ts';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { registerContentPage } from './scheduled-page.ts';
import { Value } from 'typebox/value';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import { startPageService, type WorkContext, type WorkModule } from '../work/registry.ts';
import { advanceHostedRetentionSegment, advanceRetentionPage } from './retention-routes.ts';
import { clearErasedPostRevisions } from './erased-post-cleanup.ts';
import type { Effect } from '../events/effects.ts';
import { coordinateContentEffect } from './effect-source.ts';
import { CONTENT_EVENTS } from './events.ts';
import {
  CONTENT_RANK_HOME_WINDOW,
  CONTENT_WORKER_STEP_MS,
  type RealmSubjectIdentityMapping,
} from './contract/index.ts';
import { createImageJob } from './image-job.ts';
import { createCollectionJob } from './collection-job.ts';
import {
  advanceHostedPublicationRetention,
  HOSTED_PUBLICATION_RETENTION_SWEEP_STEP_BUDGET,
} from './hosted-publication-retention.ts';
import { tryContentApplication } from './adapters/bind.ts';
import { pendingBoardRankHomes, refreshBoardRankBatch } from './board-rank.ts';
import {
  CONVERSATION_ACTIVITY_HOME_WINDOW,
  pendingConversationActivityHomes,
  repairConversationActivityPage,
} from './conversation-activity-repair.ts';
import { createErasureJob } from './erasure-job.ts';
import { createReactionCountEffect } from './reaction-projection.ts';
import { createPartyLocatorEffect } from './party-locator.ts';
import { createAuthorItemEffect } from './author-item-index.ts';
import { CLASSIFICATION_REPAIR_WORKFLOW, repairDiscussionClassificationPage } from './classification-maintenance.ts';
import { OWN_DRAFT_REPAIR_WORKFLOW, repairOwnDraftPage } from './own-drafts-index.ts';
import { createReportLocatorEffect } from './report-locator.ts';
import { createCommunityPollBallotLocatorEffect } from './community-poll-erasure.ts';
import { createCreatorEditionIndexEffect } from './edition-index.ts';
import { createAccountUploadIndexEffect } from './account-erasure-uploads.ts';
import { registerAccountErasureWork } from './account-erasure.ts';
import { createMediaEffects, createUrlImportEffect } from './relays.ts';
import { createSubjectThreadEffect } from './subject-thread-index.ts';
import { createManuscriptDiscoveryEffect } from './manuscript-discovery-index.ts';
import { createHostedCatalogueSubjectEffect } from './hosted-catalogue-subject-index.ts';
import { processSubjectReactionMergePage, runSubjectReactionMerge } from './subject-reaction-merge.ts';
import { deleteExpiredNoticesPage, NOTICE_PAGE_SIZE, NOTICE_RETENTION_MS } from './notices.ts';
import {
  BOARD_SLOW_RECOVERY_PAGE_SIZE,
  BOARD_SLOW_RETENTION_MS,
  pruneBoardSlowModeHistoryPage,
  recoverBoardSlowModePage,
} from './board-slow.ts';
import {
  createRealmSubjectLifecycle,
  REALM_SUBJECT_CENSUS_PAGE,
  REALM_SUBJECT_CENSUS_SCHEDULE,
  REALM_SUBJECT_CENSUS_WORKFLOW,
} from './realm-subject-lifecycle.ts';
import type { MediaStorage } from './media-storage.ts';
import {
  CONTENT_OPERATION_PROGRESS,
  CONTENT_QUEUES,
  CONTENT_WORKFLOWS,
  contentWorkWorkflowId,
  type ContentWorkInput,
  type AuthorEraseWorkInput,
  type SubjectReactionMergeWorkInput,
} from './work-contract.ts';
import { validateInput } from './work-input.ts';

export const CONTENT_COLLECTION_SCHEDULE = 'content.collection.hourly';
export const CONTENT_BOARD_RANK_SCHEDULE = 'content.board-rank.every-10-minutes';
export const CONTENT_CONVERSATION_ACTIVITY_REPAIR_SCHEDULE = 'content.conversation-activity.repair.each-minute';
export const CONTENT_NOTICE_RETENTION_SCHEDULE = 'content.notice-retention.hourly';
export const BOARD_SLOW_RECOVERY_SCHEDULE = 'content.board-slow.recovery.each-minute';
export const BOARD_SLOW_RETENTION_SCHEDULE = 'content.board-slow.retention.daily';
const BOARD_RANK_WORKFLOW = 'content.board-rank.refresh';
const CONVERSATION_ACTIVITY_REPAIR_WORKFLOW = 'content.conversation-activity.repair';
const NOTICE_RETENTION_WORKFLOW = 'content.notice-retention';
const BOARD_SLOW_RECOVERY_WORKFLOW = 'content.board-slow.recovery';
const BOARD_SLOW_RETENTION_WORKFLOW = 'content.board-slow.retention';
const BATCH_SIZE = 100;
const PARTITION_CONCURRENCY = 8;
const STEP_RETRY_DELAY_SECONDS = 1;

/** DBOS retries count attempts, so eleven attempts provide ten exponentially growing waits. */
export function contentStepRetryOptions(intervalSeconds = STEP_RETRY_DELAY_SECONDS) {
  return {
    retriesAllowed: true,
    intervalSeconds,
    backoffRate: 2,
    maxAttempts: 11,
  } as const;
}

type ContentWorkOptions = Readonly<{
  storage: MediaStorage;
  access: Access;
  readConsent: CurrentConsentReader;
  readIdentityMappings: (pool: Pool, originals: readonly string[]) => Promise<readonly RealmSubjectIdentityMapping[]>;
  routeKey: Uint8Array;
  fetchConfig: MediaImportFetchConfig;
  /** Wall-clock budgets for durable steps. Composition supplies this; tests may freeze it. */
  now?: () => number;
  /** Trusted operational fixture only. Production always enumerates all fixed partition numbers. */
  collectionPartitions?: readonly number[];
  /** Delay between attempts of a failed durable step. Production keeps one second; a test may pass a shorter one. */
  stepRetryDelaySeconds?: number;
  /** Test-only switch for phase tests that exercise the bounded page without its event-driven coordinator. */
  registerErasureParticipant?: boolean;
}>;

/** Use the original queue and receipt for automatic image work. Rejection
 * commits its cleanup fence and event before the idempotent prefix delete. */
export function createMediaWorkEffects(pool: Pool, storage: MediaStorage): Effect[] {
  return createMediaEffects(pool, {
    async image(mediaId) {
      await createImageJob(pool, storage).process(mediaId);
    },
    async purge(mediaId) {
      await createErasureJob(pool, storage).purgeObject(mediaId);
    },
  }).map((effect) => coordinateContentEffect(pool, effect));
}

/** Registers into the shared kernel runtime; owns neither queues nor process resources. */
export function createContentWork(options: ContentWorkOptions): WorkModule {
  const partitions =
    options.collectionPartitions === undefined
      ? Array.from({ length: PARTITIONS }, (_, partition) => partition)
      : [...options.collectionPartitions];
  if (
    partitions.length === 0 ||
    new Set(partitions).size !== partitions.length ||
    partitions.some((partition) => !Number.isInteger(partition) || partition < 0 || partition >= PARTITIONS)
  )
    throw new RangeError('Invalid content collection partitions');
  const retryDelay = options.stepRetryDelaySeconds ?? STEP_RETRY_DELAY_SECONDS;
  if (!Number.isFinite(retryDelay) || retryDelay <= 0 || retryDelay > STEP_RETRY_DELAY_SECONDS)
    throw new RangeError('Invalid content step retry delay');
  return { name: 'content', register: (context) => registerWork(context, options, partitions) };
}

async function registerWork(
  context: WorkContext,
  options: ContentWorkOptions,
  partitions: readonly number[],
): Promise<void> {
  const { storage } = options;
  const now = options.now ?? tryContentApplication()?.ambient.now;
  if (!now) throw new Error('Content worker now is not supplied');
  registerReviewDiscoveryWork(context);
  registerReviewCensusWork(context, options.access, partitions);
  const realmSubject = createRealmSubjectLifecycle({
    pool: context.pool,
    readIdentityMappings: options.readIdentityMappings,
  });
  if (options.registerErasureParticipant !== false) registerAccountErasureWork(context, storage, options.routeKey);
  const retry = contentStepRetryOptions(options.stepRetryDelaySeconds);
  const repairClassifications = registerContentPage(
    async () => {
      // Never serialize an owner pass. The native reservation advances the
      // frontier, and a concurrent wrap stops this turn.
      let pass: string | null = null;
      let failures = 0;
      for (let page = 0; page < 16; page++) {
        const turn = await repairDiscussionClassificationPage(context.pool, now() + 30_000, undefined, pass);
        failures += turn.failures;
        pass = turn.continuation;
        if (!pass) break;
      }
      if (failures) console.warn('Discussion classification repairs deferred', failures);
    },
    { name: 'content.discussion-classification.repair.page', retriesAllowed: false },
  );
  DBOS.registerWorkflow(async () => repairClassifications(), { name: CLASSIFICATION_REPAIR_WORKFLOW });
  const repairDrafts = registerContentPage(async () => (await repairOwnDraftPage(context.pool)).complete, {
    name: 'content.ownDrafts.repair.page',
    ...retry,
  });
  DBOS.registerWorkflow(
    async () => {
      for (let page = 0; page < 16; page++) if (await repairDrafts()) return;
    },
    { name: OWN_DRAFT_REPAIR_WORKFLOW },
  );
  for (const queue of Object.values(CONTENT_QUEUES)) {
    if (!(queue in context.queues)) throw new Error('Content requires shared kernel queues');
  }
  context.addService(() =>
    startPageService(
      context.pool,
      { consumer: 'content_realm_subject_identity', activeMs: 0, idleMs: 500, retryMs: 1_000 },
      () => realmSubject.repairIdentityPage(now() + 30_000),
    ),
  );
  const repairRealmSubjects = registerContentPage(
    async () => {
      const { failures } = await realmSubject.repairPage(now() + 30_000);
      if (failures) console.warn('Realm Subject repairs deferred', failures);
    },
    {
      name: 'content.realmSubject.repair.page',
      retriesAllowed: false,
    },
  );
  const realmSubjectCensusPage = registerContentPage(
    async () => {
      const cursor = await realmSubject.sweepCursor(now() + 30_000);
      return (
        cursor.complete ||
        (await realmSubject.sweep(cursor.route, REALM_SUBJECT_CENSUS_PAGE, now() + 30_000)).state === 'complete'
      );
    },
    { name: 'content.realmSubject.census.page', ...retry },
  );
  DBOS.registerWorkflow(
    async () => {
      // Native handoff can fail before relay admission, including after the initial census.
      await repairRealmSubjects();
      // Sixteen route pages per invocation keep the scheduled source walk finite.
      for (let page = 0; page < 16; page++) {
        if (await realmSubjectCensusPage()) return;
      }
    },
    { name: REALM_SUBJECT_CENSUS_WORKFLOW },
  );
  context.addEffects(createMediaWorkEffects(context.pool, storage));
  const purge = DBOS.registerStep(
    async (input: ContentWorkInput) => {
      validateInput(input);
      return createErasureJob(context.pool, storage).purgeObject(input.mediaId);
    },
    { name: 'content.purge.step', ...retry },
  );
  DBOS.registerWorkflow(async (input: ContentWorkInput) => purge(input), { name: CONTENT_WORKFLOWS.purge });

  const image = DBOS.registerStep(
    async (input: ContentWorkInput) => {
      validateInput(input);
      return createImageJob(context.pool, storage).process(input.mediaId);
    },
    { name: 'content.image.step', ...retry },
  );
  DBOS.registerWorkflow(async (input: ContentWorkInput) => image(input), { name: CONTENT_WORKFLOWS.image });

  const imported = DBOS.registerStep(
    async (input: ContentWorkInput) => {
      validateInput(input);
      return processImportedMedia(
        {
          pool: context.pool,
          access: options.access,
          routeKey: options.routeKey,
          clock: context.clock,
          fetchConfig: options.fetchConfig,
          storage,
        },
        input.mediaId,
      );
    },
    { name: 'content.import.step', ...retry },
  );
  DBOS.registerWorkflow(async (input: ContentWorkInput) => imported(input), { name: CONTENT_WORKFLOWS.importFromUrl });
  if (!context.addNativeEffects) throw new Error('Content URL import requires native effects admission');
  context.addNativeEffects([createUrlImportEffect(context.pool, context.client)]);

  // The registered drivers retry stalled Content turns independently.
  // Never multiply that allowance or reserve durable retry/sleep outputs.
  const authorStep = DBOS.registerStep(async (_name: string, action: () => Promise<unknown>) => action(), {
    name: 'content.authorErase.step',
    retriesAllowed: false,
  });
  const durableStep: NativeDurableStep = <T>(name: string, action: () => Promise<T>) =>
    authorStep(name, action) as Promise<T>;
  DBOS.registerWorkflow(
    async (input: AuthorEraseWorkInput) => {
      validateInput({ mediaId: input.operationId, source: input.source });
      const source = { ...input.source, position: BigInt(input.source.position) };
      if (contentWorkWorkflowId(source, source.eventIndex, 'authorErase', input.operationId) !== DBOS.workflowID)
        throw new Error('Author erasure does not match its bound source');
      return runAuthorErasure(
        {
          pool: context.pool,
          access: options.access,
          readConsent: options.readConsent,
          currentTime: context.clock,
          durableStep,
          retry,
          checkpoint: {
            write: (_id, progress) => DBOS.setEvent(CONTENT_OPERATION_PROGRESS, progress),
          },
        },
        input.operationId,
      );
    },
    { name: CONTENT_WORKFLOWS.authorErase },
  );

  const subjectReactionMergePage = DBOS.registerStep(
    async (input: SubjectReactionMergeWorkInput, cursor: string | null) => {
      validateInput({ mediaId: input.id, source: input.source });
      if (routeOf(input.survivor) === null || input.id === input.survivor)
        throw new TypeError('Invalid subject reaction merge work input');
      return processSubjectReactionMergePage(
        { pool: context.pool, access: options.access },
        { id: input.id, survivor: input.survivor, cursor },
      );
    },
    { name: 'content.subjectReactionMerge.page', ...retry },
  );
  DBOS.registerWorkflow(
    async (input: SubjectReactionMergeWorkInput) => {
      validateInput({ mediaId: input.id, source: input.source });
      if (routeOf(input.survivor) === null || input.id === input.survivor)
        throw new TypeError('Invalid subject reaction merge work input');
      return runSubjectReactionMerge(input, (cursor) => subjectReactionMergePage(input, cursor));
    },
    { name: CONTENT_WORKFLOWS.subjectReactionMerge },
  );

  const selected = new Set(partitions);
  const collect = registerContentPage(
    async () =>
      advanceRetentionPage(
        context.pool,
        'collect',
        context.clock(),
        selected,
        PARTITION_CONCURRENCY,
        async ({ partition, media }) => {
          if (!media) return true;
          await recoverDiscoveryMutations(context.pool, partition);
          const outcome = await createCollectionJob(context.pool, storage, { clock: context.clock }).collectPartition(
            partition,
            BATCH_SIZE,
          );
          if (!outcome.complete && outcome.examined === 0) throw new Error('Content collection has pending work');
          return outcome.complete;
        },
      ),
    { name: 'content.collect.page', ...retry },
  );
  const hostedPublicationRetention = registerContentPage(
    async (passId: string, last: boolean) =>
      advanceHostedRetentionSegment(
        context.pool,
        new Date(now()),
        last,
        async (cutoff) => (await advanceHostedPublicationRetention(context.pool, passId, cutoff)).hasMoreWork,
      ),
    { name: 'content.hosted-publication-retention.page', ...retry },
  );
  DBOS.registerWorkflow(
    async () => {
      const sweep = DBOS.workflowID!;
      const budget = HOSTED_PUBLICATION_RETENTION_SWEEP_STEP_BUDGET;
      for (let segment = 0; segment < budget; segment++) {
        if (!(await hostedPublicationRetention(`${sweep}:retention:${segment}`, segment + 1 === budget))) break;
      }
      while (!(await collect())) {
        // The native pass retains the cutoff and advances only drained witnesses.
      }
    },
    { name: CONTENT_WORKFLOWS.collect },
  );
  const refreshRanks = registerContentPage(
    async (homes: readonly number[]) => {
      const application = tryContentApplication();
      const deadline = now() + CONTENT_WORKER_STEP_MS;
      const due = application
        ? await application.pendingRankHomes(context.pool, homes, deadline)
        : await pendingBoardRankHomes(context.pool, context.clock(), homes, deadline);
      for (let index = 0; index < due.length; index += PARTITION_CONCURRENCY) {
        const chunk = due.slice(index, index + PARTITION_CONCURRENCY);
        if (application)
          await Promise.all(chunk.map((partition) => application.refreshRanks(context.pool, [partition])));
        else {
          const at = context.clock();
          await Promise.all(chunk.map((partition) => refreshBoardRankBatch(context.pool, at, [partition])));
        }
      }
    },
    { name: 'content.board-rank.refresh.step', ...retry },
  );
  DBOS.registerWorkflow(
    async () => {
      for (let offset = 0; offset < partitions.length; offset += CONTENT_RANK_HOME_WINDOW)
        await refreshRanks(partitions.slice(offset, offset + CONTENT_RANK_HOME_WINDOW));
    },
    { name: BOARD_RANK_WORKFLOW },
  );
  const conversationActivityRepairPage = registerContentPage(
    async (homes: readonly number[]) => {
      const due = await pendingConversationActivityHomes(context.pool, homes, now() + 30_000);
      for (let index = 0; index < due.length; index += PARTITION_CONCURRENCY)
        await Promise.all(
          due
            .slice(index, index + PARTITION_CONCURRENCY)
            .map((partition) => repairConversationActivityPage(context.pool, partition, now() + 30_000)),
        );
    },
    { name: 'content.conversation-activity.repair.page', ...retry },
  );
  DBOS.registerWorkflow(
    async () => {
      for (let offset = 0; offset < partitions.length; offset += CONVERSATION_ACTIVITY_HOME_WINDOW)
        await conversationActivityRepairPage(partitions.slice(offset, offset + CONVERSATION_ACTIVITY_HOME_WINDOW));
    },
    { name: CONVERSATION_ACTIVITY_REPAIR_WORKFLOW },
  );
  const noticeRetentionPage = registerContentPage(
    async () =>
      advanceRetentionPage(
        context.pool,
        'notice',
        new Date(context.clock().getTime() - NOTICE_RETENTION_MS),
        selected,
        PARTITION_CONCURRENCY,
        async ({ partition, routes }, cutoff) => {
          let drained = true;
          for (const route of routes) {
            if (partitionOf(route) !== partition) throw new RangeError('Invalid notice retention route');
            if ((await deleteExpiredNoticesPage(context.pool, route, cutoff)) === NOTICE_PAGE_SIZE) drained = false;
          }
          return drained;
        },
      ),
    { name: 'content.notice-retention.page', ...retry },
  );
  DBOS.registerWorkflow(
    async () => {
      while (!(await noticeRetentionPage())) {
        // Re-elect the remaining due keys from committed index progress.
      }
    },
    { name: NOTICE_RETENTION_WORKFLOW },
  );
  const boardSlowRecoveryPage = registerContentPage(
    async () =>
      (await recoverBoardSlowModePage(context.pool, BOARD_SLOW_RECOVERY_PAGE_SIZE, context.clock(), now() + 120_000)) >=
      BOARD_SLOW_RECOVERY_PAGE_SIZE,
    { name: 'content.board-slow.recovery.page', ...retry },
  );
  DBOS.registerWorkflow(
    async (_scheduledDate: Date, _context: unknown) => {
      for (let page = 0; page < 16; page++) {
        if (!(await boardSlowRecoveryPage())) return;
      }
    },
    { name: BOARD_SLOW_RECOVERY_WORKFLOW },
  );
  const boardSlowRetentionPage = registerContentPage(
    async (cutoff: string) =>
      (await pruneBoardSlowModeHistoryPage(context.pool, BOARD_SLOW_RECOVERY_PAGE_SIZE, cutoff, now() + 120_000)) >=
      BOARD_SLOW_RECOVERY_PAGE_SIZE,
    { name: 'content.board-slow.retention.page', ...retry },
  );
  DBOS.registerWorkflow(
    async (_scheduledDate: Date, _context: unknown) => {
      const cutoff = new Date(context.clock().getTime() - BOARD_SLOW_RETENTION_MS).toISOString();
      for (let page = 0; page < 16; page++) {
        if (!(await boardSlowRetentionPage(cutoff))) return;
      }
    },
    { name: BOARD_SLOW_RETENTION_WORKFLOW },
  );
  // Client schedule provisioning works before launch. SDK applySchedules upserts
  // this stable name and preserves a single persistent schedule across restarts.
  await context.client.applySchedules([
    {
      scheduleName: REVIEW_CENSUS_SCHEDULE,
      workflowName: REVIEW_CENSUS_WORKFLOW,
      schedule: '0 * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
    {
      scheduleName: 'content.discussion-classification.every-minute',
      workflowName: CLASSIFICATION_REPAIR_WORKFLOW,
      schedule: '* * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
    {
      scheduleName: 'content.ownDrafts.every-minute',
      workflowName: OWN_DRAFT_REPAIR_WORKFLOW,
      schedule: '* * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
    {
      scheduleName: REALM_SUBJECT_CENSUS_SCHEDULE,
      workflowName: REALM_SUBJECT_CENSUS_WORKFLOW,
      schedule: '* * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
    {
      scheduleName: CONTENT_COLLECTION_SCHEDULE,
      workflowName: CONTENT_WORKFLOWS.collect,
      schedule: '0 * * * *',
      queueName: CONTENT_QUEUES.collect,
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
    {
      scheduleName: CONTENT_BOARD_RANK_SCHEDULE,
      workflowName: BOARD_RANK_WORKFLOW,
      schedule: '*/10 * * * *',
      queueName: CONTENT_QUEUES.collect,
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
    {
      scheduleName: CONTENT_CONVERSATION_ACTIVITY_REPAIR_SCHEDULE,
      workflowName: CONVERSATION_ACTIVITY_REPAIR_WORKFLOW,
      schedule: '* * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
    {
      scheduleName: CONTENT_NOTICE_RETENTION_SCHEDULE,
      workflowName: NOTICE_RETENTION_WORKFLOW,
      schedule: '0 * * * *',
      queueName: CONTENT_QUEUES.collect,
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
    {
      scheduleName: BOARD_SLOW_RECOVERY_SCHEDULE,
      workflowName: BOARD_SLOW_RECOVERY_WORKFLOW,
      schedule: '* * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
    {
      scheduleName: BOARD_SLOW_RETENTION_SCHEDULE,
      workflowName: BOARD_SLOW_RETENTION_WORKFLOW,
      schedule: '0 2 * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
  ]);

  // The erased-post event carries only identity. The committed tombstone is the
  // authority, so a retry or a new event id reads it again and leaves erased rows unchanged.
  const erasedPostEvent = 'com.rezics.content.post.erased.v1' as const;
  const postErased: Effect = {
    name: 'content_post_erased',
    queue: 'governance',
    types: [erasedPostEvent],
    async run(event) {
      if (event.type !== erasedPostEvent || !Value.Check(CONTENT_EVENTS()[erasedPostEvent], event.data))
        throw new TypeError('Invalid erased post event');
      const data = event.data as { postId: string; accountErasure?: true };
      if (data.accountErasure !== true) return;
      await clearErasedPostRevisions(
        context.pool,
        { postId: data.postId, accountErasure: true, collectPageSizes: false },
        () => now() + 120_000,
        context.clock,
        undefined,
        createErasureJob(context.pool, storage),
      );
    },
  };
  context.addEffects([coordinateContentEffect(context.pool, postErased)]);
  // Projections consume the source events after the source read has been released.
  context.addEffects(
    [
      createDiscoveryMutationEffect(context.pool),
      createReactionCountEffect(context.pool),
      createSubjectThreadEffect(context.pool),
      createHostedCatalogueSubjectEffect(context.pool),
      createManuscriptDiscoveryEffect(context.pool),
      createAuthorItemEffect(context.pool),
      createReportLocatorEffect(context.pool),
      createCommunityPollBallotLocatorEffect(context.pool),
      createCreatorEditionIndexEffect(context.pool, context.clock),
      createPartyLocatorEffect(context.pool),
      createAccountUploadIndexEffect(context.pool, storage),
    ].map((effect) => coordinateContentEffect(context.pool, effect)),
  );
}
