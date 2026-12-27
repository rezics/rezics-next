/** Canonical Source sweep/repair. NativeCollectionWork lives on the leaf public entry. */
export {
  CollectionSourceLedger,
  NativeCollectionWork,
  bindNativeCollectionWorkLifetime,
  instrumentNativeCollectionWork,
  requireNativeCollectionFootprint,
  withNativeCollectionWorkAllowance,
} from './collection-native-work.ts';
export type { WorkAllowance, WorkDimensions, WorkReceipt } from './contract/work-dimensions.ts';

import { DBOS } from '@dbos-inc/dbos-sdk';
import { randomUUID } from 'node:crypto';
import { withConnection } from '../database/pool.ts';
import { PARTITIONS, partitionOf, routeOf } from '../route/route.ts';
import type { WorkContext } from '../work/registry.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import {
  activeIdentitySourceConsumerMaintenance,
  withIdentitySourceConsumerMaintenance,
} from '../semantic/identity-source-consumer-maintenance.ts';
import { createIdentityScopedObservations } from '../semantic/identity-scoped-observations.ts';
import {
  bindCanonicalSourceWork,
  advanceCanonicalSourceCapture,
  readCanonicalSourceState,
  beginCanonicalSourceRepair,
  repairCanonicalSourceStep,
  publishCanonicalSourceRepair,
  publishForeignIdentityCanonicalSource,
  CANONICAL_SOURCE_WORKFLOW,
  type CanonicalAllowance,
} from './canonical-source-store.ts';
import {
  CANONICAL_SOURCE_IDENTITY_PUBLICATION_STEP,
  CANONICAL_SOURCE_REPAIR_STEP,
  canonicalSourceCallAllowance,
} from './canonical-source-bounds.ts';
import { runSourceSegment, type RegistrationAdvance, type SourceTurn } from './canonical-source-registration.ts';
import {
  continueSourceSweep,
  discoverSharedHeads,
  runSharedSegment,
  sharedSweep,
  wakeSharedHead,
  type SharedSweep,
} from './canonical-shared-heads.ts';
import { builtinCollectionId } from './builtin-identity.ts';
import { advanceScheduledLibraryIdentityOwnerPublication } from './identity-owner-canonical-publication.ts';
import { releaseForeignLibrarySourceWriterGuard } from './identity-foreign-source-writer-guard-release.ts';
import { ownerPublicationCandidateSQL } from './identity-native-planner-statements.ts';
import { librarySemanticObservations } from './semantic-observation.ts';
import { COLLECTION_PUBLICATION_WORKFLOW } from './contract/index.ts';
import publicationRecoverySQL from './collection-publication-recovery.sql';
import publicationSupersededSQL from './collection-publication-superseded.sql';
import { collectionPublicationOutputProducer } from './collection-publication-output.ts';
import { reclaimSupersededCollectionOutput } from './collection-publication-reclaim.ts';
import { reinspectFrozenCollection } from './collection-retention.ts';
import frozenCaptureSQL from './collection-publication-frozen-capture.sql';
import {
  publicOutputFreezeWork,
  publicOutputFrozenCaptureWork,
  publicOutputRetireWork,
} from '../semantic/identity-public-output-work.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import { reclaimCuratedSourcePage } from './canonical-source-reclamation.ts';
import { workStepDeadline } from './collection-command-work.ts';

const sourceStepAllowance = (observations = librarySemanticObservations()): CanonicalAllowance => ({
  reservationId: randomUUID(),
  ...canonicalSourceCallAllowance(CANONICAL_SOURCE_REPAIR_STEP(observations)),
});
type SourceLocator = { accounts: [string]; collectionId: string };
type SourceSweep = {
  root: string;
  sequence: number;
  partition: number;
  route: number | null;
  collection: string | null;
};
export async function advanceCollectionSourceWork(
  context: WorkContext,
  input: SourceLocator,
): Promise<'ready' | 'more' | 'unavailable'> {
  const result = await advanceCollectionSourceTurn(context, input, true);
  return typeof result === 'string' ? result : 'more';
}
async function advanceCollectionSourceTurn(
  context: WorkContext,
  input: SourceLocator,
  continueRegistration: boolean,
  previous?: RegistrationAdvance,
): Promise<SourceTurn> {
  const active = activeIdentitySourceConsumerMaintenance(context.pool);
  const deadline = Math.min(Date.now() + 30000, active?.deadline ?? Infinity);
  const run = () => advanceSourceStep(context, input, deadline, continueRegistration, previous);
  return active
    ? run()
    : withIdentitySourceConsumerMaintenance({ pool: context.pool, env: context.env }, { deadline }, run);
}
async function advanceSourceStep(
  context: WorkContext,
  input: SourceLocator,
  deadline: number,
  continueRegistration: boolean,
  previous?: RegistrationAdvance,
): Promise<SourceTurn> {
  const route = routeOf(input.collectionId);
  if (
    route === null ||
    input.accounts.length !== 1 ||
    routeOf(input.accounts[0]) === null ||
    partitionOf(routeOf(input.accounts[0])!) !== partitionOf(route) ||
    Buffer.byteLength(JSON.stringify(input)) > 4096
  )
    throw new TypeError('Invalid native Source work locator');
  const semanticObservations = librarySemanticObservations();
  const call = {
    route,
    collectionId: input.collectionId,
    ownerAccountId: input.accounts[0],
    deadline,
    semanticObservations,
    allowance: sourceStepAllowance(semanticObservations),
  };
  const observed = await advanceCanonicalSourceCapture(context.pool, call, continueRegistration, previous);
  if (observed.state !== 'admitted') {
    if (observed.reason === 'registration_pending') return observed.registration ?? 'more';
    if (observed.reason === 'source' && (await reclaimCuratedSourcePage(context, input, deadline))) return 'more';
    return observed.reason === 'incomplete' ? 'more' : 'unavailable';
  }
  const ready = await readCanonicalSourceState(context.pool, call);
  if (ready.state === 'ready') return 'ready';
  if (
    input.collectionId === builtinCollectionId(input.accounts[0], { kind: 'everything' }) &&
    (await publishForeignIdentityCanonicalSource(context.pool, {
      ...call,
      basis: observed.basis,
      allowance: {
        reservationId: randomUUID(),
        ...canonicalSourceCallAllowance(CANONICAL_SOURCE_IDENTITY_PUBLICATION_STEP()),
      },
    }))
  ) {
    const installed = await readCanonicalSourceState(context.pool, call);
    return installed.state === 'ready' ? 'ready' : 'more';
  }
  const started = await beginCanonicalSourceRepair(context.pool, { ...call, basis: observed.basis });
  if (started.state !== 'working') {
    if (started.reason === 'source' && (await reclaimCuratedSourcePage(context, input, deadline, observed.basis)))
      return 'more';
    return 'unavailable';
  }
  const next = await repairCanonicalSourceStep(context.pool, {
    ...call,
    basis: observed.basis,
    repair: started.repair,
  });
  if (next.state !== 'complete') return next.state === 'working' ? 'more' : 'unavailable';
  const published = await publishCanonicalSourceRepair(context.pool, {
    ...call,
    basis: observed.basis,
    repair: next.repair,
  });
  // The new cut can be published long after the edited header left the recent sweep.
  // A fresh fenced attempt seeds its title order. Cold recovery covers an interrupted step.
  if (published.state === 'published' && observed.basis.authority.kind === 'curated')
    await wakeSharedHead(context, input.collectionId, deadline);
  return published.state === 'published' ? 'ready' : 'unavailable';
}
/** Advance one committed custody or cleanup step for the retained generation. */
export async function advanceFrozenCollection(
  context: WorkContext,
  row: { route: number; collection: string },
  terminalAccountId?: string,
): Promise<'progress' | 'purged' | 'waiting'> {
  const deadline = workStepDeadline();
  const capture = await withCollectionReadConnection(
    context.pool,
    deadline,
    async (tx) =>
      (
        await tx.query<{
          generation: string;
          transactionId: string;
          position: string;
          sourceGeneration: string;
          accountId: string | null;
          incarnation: string;
          epoch: number;
          releaseDigest: string | null;
          sealedBindingDigest: string | null;
          cleanupAccountId: string | null;
        }>(frozenCaptureSQL.sql, [row.route, row.collection, terminalAccountId ?? null])
      ).rows[0],
  );
  if (!capture) return 'waiting';
  // A committed cleanup may have won the race with the graph page or its DBOS checkpoint.
  if (capture.accountId === null) return terminalAccountId === undefined ? 'waiting' : 'purged';
  if (terminalAccountId !== undefined && capture.accountId !== terminalAccountId) return 'waiting';
  if (capture.cleanupAccountId) {
    const advanced = await createIdentityScopedObservations(context.pool).advanceFrozenLibrarySourceRetirement({
      route: row.route,
      collectionId: row.collection,
      generation: capture.generation,
      accountId: capture.cleanupAccountId,
      incarnation: capture.incarnation,
      ownerEpoch: capture.epoch,
      deadline,
    });
    if (advanced) return 'progress';
    const page = await reinspectFrozenCollection(
      context.pool,
      { accountId: capture.cleanupAccountId, collectionId: row.collection, retainedGeneration: capture.generation },
      deadline,
    );
    if (page.status === 'stale') return terminalAccountId === undefined ? 'waiting' : 'purged';
    return page.status === 'purged' || page.status === 'progress' ? page.status : 'waiting';
  }
  const producer = collectionPublicationOutputProducer(context);
  if (capture.sealedBindingDigest) {
    const result = await producer.retainFrozen(
      {
        kind: 'public-output',
        partition: partitionOf(row.route),
        captureId: capture.generation,
        bindingDigest: capture.sealedBindingDigest,
      },
      { deadline, allowance: { reservationId: capture.generation, remaining: publicOutputFreezeWork() } },
    );
    return result.status === 'applied' ? 'progress' : 'waiting';
  }
  const { generation, transactionId, position, sourceGeneration } = capture;
  const result = await producer.advanceFrozenPublication(
    {
      route: row.route,
      collectionId: row.collection,
      generation,
      activation: { transactionId, position, sourceGeneration },
    },
    capture.releaseDigest,
    { deadline, allowance: { reservationId: generation, remaining: publicOutputFrozenCaptureWork() } },
  );
  return result.status === 'more' || result.status === 'sealed' ? 'progress' : 'waiting';
}

async function retireSupersededPublication(context: WorkContext, row: { route: number; collection: string }) {
  const deadline = workStepDeadline();
  const retired = await withCollectionReadConnection(
    context.pool,
    deadline,
    async (tx) =>
      (
        await tx.query<{ captureId: string; bindingDigest: string; disposed: boolean }>(publicationSupersededSQL.sql, [
          row.route,
          row.collection,
        ])
      ).rows[0],
  );
  if (!retired) return;
  const { captureId, bindingDigest } = retired;
  if (retired.disposed) {
    await reclaimSupersededCollectionOutput(
      context.pool,
      { route: row.route, collectionId: row.collection, generation: captureId },
      deadline,
    );
    return;
  }
  // Both cancellation and reclamation resume in bounded pages from the existing sweep.
  await collectionPublicationOutputProducer(context).retireSuperseded(
    { kind: 'public-output', partition: partitionOf(row.route), captureId, bindingDigest },
    { deadline, allowance: { reservationId: captureId, remaining: publicOutputRetireWork() } },
  );
}

async function recoverCollectionPublication(
  context: WorkContext,
  input: { route: number; collection: string; owner: string },
  sweep: string,
): Promise<void> {
  const { route, collection, owner } = input;
  const publication = await withCollectionReadConnection(
    context.pool,
    workStepDeadline(),
    async (tx) =>
      (await tx.query<{ publicationId: string }>(publicationRecoverySQL.sql, [route, collection, owner])).rows[0],
  );
  if (!publication) return;
  await context.client.enqueue(
    {
      queueName: 'workflows',
      workflowName: COLLECTION_PUBLICATION_WORKFLOW,
      workflowID: `${publication.publicationId}:recovery:${sweep}:output:0`,
      workflowIDReusePolicy: 'return-existing',
    },
    {
      route,
      publicationId: publication.publicationId,
      collectionId: collection,
      ownerAccountId: owner,
      accounts: [owner],
    },
    0,
  );
}

/** The existing Library worker owns native checkpoints. No Source GET writes, scheduler or new participant. */
export async function registerCollectionSourceWork(context: WorkContext): Promise<void> {
  bindCanonicalSourceWork(context);
  const page = (input: SourceLocator) => advanceCollectionSourceWork(context, input);
  const step = DBOS.registerStep(
    (input: SourceLocator, last: boolean, previous?: RegistrationAdvance) =>
      advanceCollectionSourceTurn(context, input, last, previous),
    {
      name: 'library.canonicalSourcePage',
      ...COMMAND_STEP_RETRIES,
    },
  );
  DBOS.registerWorkflow((input: SourceLocator) => runSourceSegment((last, previous) => step(input, last, previous)), {
    name: CANONICAL_SOURCE_WORKFLOW,
  });
  const sweepPage = DBOS.registerStep(
    async (input: SourceSweep): Promise<SourceSweep> => {
      // Without a row cursor, seek past the greatest key of the preceding route.
      const afterRoute = input.route ?? input.partition * 16 - 1;
      const { rows } = await withConnection(context.pool, (client) =>
        client.query<{
          route: number;
          collection: string;
          owner: string | null;
          builtin: string | null;
          saved_publication: boolean;
          owner_publication: boolean;
          writer_guard: boolean;
        }>(
          `SELECT c.route,c.collection_id::text AS collection,a.account_id::text AS owner,c.builtin_kind AS builtin,
                  c.saved_publication,COALESCE(publication.pending,false) AS owner_publication,
                  writer.identity_writer_guard IS NOT NULL AS writer_guard
       FROM (
         (SELECT route,collection_id,curator_account_id,builtin_kind,0 AS priority,
                 builtin_kind IS NULL AND membership_kind='dynamic' AND state='active'
                   AND visibility IN ('public','unlisted') AS saved_publication
          FROM library.collection
          WHERE (route,collection_id)>($1,COALESCE($2::uuid,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
          ORDER BY route,collection_id LIMIT 1)
         UNION ALL
         (SELECT route,everything_id,account_id,'logical_everything',1,false FROM library.owner_index_control
          WHERE (route,everything_id)>($1,COALESCE($2::uuid,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid))
          ORDER BY route,everything_id LIMIT 1)
         ORDER BY route,collection_id,priority LIMIT 1
       ) c
       LEFT JOIN LATERAL (
         SELECT true AS pending WHERE c.builtin_kind='logical_everything' AND EXISTS (
           ${ownerPublicationCandidateSQL('c.route', 'c.collection_id', 'c.curator_account_id')}
         )
       ) publication ON true
       LEFT JOIN library.native_source_fence writer
         ON c.builtin_kind='logical_everything'
         AND (writer.route,writer.kind,writer.owner_id)=(c.route,'account',c.curator_account_id)
       LEFT JOIN access.account a ON (a.route,a.account_id)=(c.route,c.curator_account_id)
         AND a.state='active' AND NOT a.authn_fenced
         AND (c.builtin_kind IS DISTINCT FROM 'logical_everything' OR writer.identity_writer_guard IS NOT NULL
           OR publication.pending OR EXISTS (
           SELECT 1 FROM library.canonical_source_generation serving
           WHERE (serving.route,serving.collection_id,serving.logical_owner_id)=
             (c.route,c.collection_id,c.curator_account_id) AND serving.state='working'
             AND serving.source_exhausted AND serving.driver='done' AND serving.basis ? 'identityPlan'
         ) OR EXISTS (
           -- The native writer head stays dirty even after the last positive support disappears.
           SELECT 1
           FROM library.canonical_source_head head
           JOIN library.canonical_source_generation published
             ON (published.route,published.collection_id,published.generation)=(head.route,head.collection_id,head.generation)
           JOIN library.canonical_source_scope previous
             ON (previous.route,previous.collection_id,previous.source_fence)=
               (head.route,head.collection_id,COALESCE(published.serving_basis,published.basis)->>'sourceFence')
             AND (previous.capture_id,previous.committed_revision)=(published.query_capture_id,published.query_capture_revision)
           JOIN library.fact_source_head writer
             ON (writer.route,writer.account_id)=(head.route,previous.logical_owner_id)
           WHERE (head.route,head.collection_id)=(c.route,c.collection_id)
             AND previous.logical_owner_id=c.curator_account_id
             AND published.logical_owner_id=c.curator_account_id
             AND published.state='complete' AND published.source_exhausted AND published.driver='done'
             AND CASE WHEN previous.identity->>'generation' ~ '^(0|[1-9][0-9]{0,18})$'
               THEN (previous.identity->>'generation')::numeric < writer.generation END
         ) OR EXISTS (
           SELECT 1 FROM library.owner_member_support support
           WHERE support.route=c.route AND support.account_id=c.curator_account_id))`,
          [afterRoute, input.collection],
        ),
      );
      const row = rows[0];
      if (!row) return { ...input, partition: PARTITIONS, route: null, collection: null };
      const builtin = row.builtin === 'everything' || row.builtin === 'state';
      if (row.owner && (builtin || row.saved_publication))
        await recoverCollectionPublication(context, { ...row, owner: row.owner }, input.root);
      if (builtin) {
        // Revisit after capture, transfer or terminal cleanup progresses.
        if ((await advanceFrozenCollection(context, row)) !== 'waiting') return input;
        await retireSupersededPublication(context, row);
      }
      const next = { ...input, partition: partitionOf(row.route), route: row.route, collection: row.collection };
      if (row.owner) {
        if (
          row.writer_guard &&
          (await releaseForeignLibrarySourceWriterGuard(context, row.owner, 'source')) === 'waiting'
        )
          return next;
        const advanced =
          row.owner_publication &&
          (await advanceScheduledLibraryIdentityOwnerPublication(context, {
            route: row.route,
            collectionId: row.collection,
            accountId: row.owner,
          }));
        if (!advanced) await page({ accounts: [row.owner], collectionId: row.collection });
      }
      return next;
    },
    { name: 'library.canonicalSourceSweepPage', ...COMMAND_STEP_RETRIES },
  );
  const discover = DBOS.registerStep((input: SharedSweep) => discoverSharedHeads(context, input), {
    name: 'library.canonicalSourceSharedPage',
    ...COMMAND_STEP_RETRIES,
  });
  const wake = DBOS.registerStep((collectionId: string) => wakeSharedHead(context, collectionId), {
    name: 'library.canonicalSourceSharedWake',
    ...COMMAND_STEP_RETRIES,
  });
  const continuation = DBOS.registerStep((input: SourceSweep | SharedSweep) => continueSourceSweep(input, context), {
    name: 'library.canonicalSourceSweepContinue',
    ...COMMAND_STEP_RETRIES,
  });
  async function segment(input: SourceSweep | SharedSweep) {
    if ('after' in input) return runSharedSegment(input, discover, wake, continuation);
    let next = input;
    for (let n = 0; n < 100 && next.partition < PARTITIONS; n++) next = await sweepPage(next);
    if (next.partition < PARTITIONS) await continuation({ ...next, sequence: next.sequence + 1 });
  }
  DBOS.registerWorkflow(segment, { name: 'library.canonicalSourceSweepSegment' });
  DBOS.registerWorkflow(
    (at: Date, lane: unknown) =>
      lane === 'recent' || lane === 'recovery'
        ? segment(sharedSweep(DBOS.workflowID!, at, lane))
        : segment({ root: DBOS.workflowID!, sequence: 0, partition: 0, route: null, collection: null }),
    { name: 'library.canonicalSourceSweep' },
  );
  await context.client.applySchedules([
    {
      scheduleName: 'library.canonicalSource.shared.every-minute',
      workflowName: 'library.canonicalSourceSweep',
      context: 'recent',
      schedule: '* * * * *',
      cronTimezone: 'UTC',
      automaticBackfill: false,
      queueName: 'maintenance',
    },
    {
      scheduleName: 'library.canonicalSource.shared.recovery',
      workflowName: 'library.canonicalSourceSweep',
      context: 'recovery',
      schedule: '3,13,23,33,43,53 * * * *',
      cronTimezone: 'UTC',
      automaticBackfill: false,
      queueName: 'maintenance',
    },
    {
      scheduleName: 'library.canonicalSource.every-10-minutes',
      workflowName: 'library.canonicalSourceSweep',
      schedule: '*/10 * * * *',
      cronTimezone: 'UTC',
      automaticBackfill: false,
      queueName: 'maintenance',
    },
  ]);
}

// Library-owned declaration region. Components never grant or refill work. A whole
// installed declaration covers only the enforced selected Library schedule.
export {
  IDENTITY_HISTORY_ORIGINAL_LIBRARY_DECLARATION,
  declareLibraryIdentityStatement,
  assembleLibraryIdentityOriginalComponents,
  LIBRARY_IDENTITY_CHECKOUT_WORK,
  LIBRARY_IDENTITY_ORIGINAL_MISSING_OPERANDS,
  assembleLibraryIdentitySelectedBodies,
  LIBRARY_IDENTITY_SELECTED_MULTIPLICITIES,
  LIBRARY_IDENTITY_SELECTED_MISSING_OPERANDS,
} from './identity-original-work.ts';
