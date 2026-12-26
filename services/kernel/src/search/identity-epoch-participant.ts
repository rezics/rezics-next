import { ConfigError } from '../commerce/config.ts';
import { isDeepStrictEqual } from 'node:util';
import type { Pool } from 'pg';
import { currentCommand, registerCommandCallback, runCommand } from '../command/command.ts';
import type { KernelClock } from '../clock.ts';
import type { Access } from '../request/access.ts';
import type { IdentitySourceSupportReaderFactory } from '../semantic/index.ts';
import type {
  IdentityEpochStep,
  IdentityStepProgress,
  IdentityNativeReceipt,
} from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { bindSearchIdentityJobRoles, identityErasureRoles } from '../semantic/erasure-producer.ts';
import { identityEpochStore } from '../semantic/identity-adapters/index.ts';
import { identityJobPartition } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import { IdentityEpochStoreError } from '../semantic/contract/identity-errors.ts';
import { recordIdentityEpochNativeCommit } from '../semantic/identity-adapters/identity-epoch-binding.ts';
import { serializeIdentityValue as json } from '../semantic/identity-core/encoding.ts';
import {
  installSearchIdentityReceivingNative,
  prepareSearchIdentityReceivingEffect,
  reconcileIdentityReceivingEffect,
  type SearchReceivingWorkDeclaration,
} from '../semantic/identity-receiving-effects.ts';
import { withReadTransaction } from '../semantic/read.ts';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import { subjectAlias, subjectIndexName } from './indices.ts';
import { subjectConsumer } from './consumer-name.ts';
import type { OpenSearch } from './opensearch.ts';
import type { SearchReceivingConfiguration } from './identity-receiving-native.ts';
import { searchIdentityWriterChanged } from './identity-epoch-participant-events.ts';
import stepSql from './identity-epoch-participant-step.sql';
import replaySql from './identity-epoch-participant-replay.sql';
import completeSql from './identity-epoch-participant-complete.sql';
import { validSearchIdentityReceivingFrontier } from './identity-receiving-native-contract.ts';
import {
  readRetainedWriterCopySql,
  searchIdentityWriterAdmissionSql,
  searchIdentityWriterSettlementSql,
} from './writer-guard.ts';
import {
  advanceWriterPublicationAdmissionSql,
  lockPublicationFence,
  insertWriterPublicationWitness,
  lockPublicationAdmission,
  readPublicationFence,
  readWriterPublicationWitness,
} from './publication-admission.ts';
import {
  locateSearchIdentityOriginalPlan,
  readSearchIdentityOriginalPlan,
  searchIdentityWriterEffectKey,
} from './identity-search-receiving-source.ts';
import { subjectPartition } from './source.ts';
import { searchIdentityWorkContext, searchIdentityWorkUsed } from './identity-search-receiving-work.ts';
import {
  advanceSearchIdentityDirectory,
  readSearchIdentityDirectory,
  readSearchIdentityDirectoryOriginal,
  requireCurrentSearchIdentityDirectory,
  requestSearchIdentityWriter,
  type SearchWriterPlanRequest,
} from './identity-search-receiving-directory.ts';
import {
  advanceSearchIdentityOriginalSql,
  locateSearchIdentityOriginalPlanSql,
  readSearchIdentityDirectorySql,
  readSearchIdentityMaterializedOriginalSql,
  readSearchIdentityOriginalPlanSql,
  searchIdentityOriginalPlanPresentSql,
  readSearchIdentityWriterAdmissionSql,
  recheckSearchIdentityWriterAdmissionSql,
  readSearchIdentityWriterSupportSql,
} from './identity-search-receiving-directory-sql.ts';

import {
  lockSearchIdentityOriginalSql,
  readSearchIdentityPlanComponentSql,
  revalidateSearchIdentityPlanFenceSql,
  readSearchIdentityPredecessorSql,
} from './identity-search-writer-plan-sql.ts';

import {
  dispatchSearchIdentityOriginalSql,
  readSearchIdentityBulkResponseSql,
  readSearchIdentityPlanBodySizeSql,
  readSearchIdentityDispatchBasisSql,
  retainSearchIdentityBulkResponseSql,
} from './identity-search-writer-dispatch-sql.ts';
import { applySearchIdentityWriterStep, readSearchIdentityDispatchBasis } from './identity-search-writer-dispatch.ts';
import { searchNativeOriginalOperationSql, searchNativeReleaseAppliedSql } from './identity-receiving-native-work.ts';
import { readTypeCollectionRankAdmissionSql } from './type-collection-rank-intake.ts';
export type { SearchReceivingConfiguration };

const participantStatementWork = (
  nativeRows: number,
  nativePoints: number,
  statements: number,
  bytes: number,
  emptySeeks: number,
): WorkDimensions =>
  Object.freeze({
    candidateKeys: 0,
    identityMetadataRows: 0,
    nativeRows,
    nativePoints,
    witnessKeys: 0,
    statements,
    bytes,
    emptySeeks,
  });

function searchIdentityParticipantStatementCosts(): SearchReceivingWorkDeclaration['statements'] {
  const writer = searchIdentityWriterAdmissionSql();
  return Object.freeze([
    Object.freeze({ sql: completeSql.sql, work: participantStatementWork(6, 6, 6, 4096, 0) }),
    Object.freeze({ sql: readSearchIdentityDirectorySql, work: participantStatementWork(4, 4, 1, 4096, 1) }),
    Object.freeze({ sql: readSearchIdentityMaterializedOriginalSql, work: participantStatementWork(1, 1, 1, 1024, 1) }),
    Object.freeze({ sql: locateSearchIdentityOriginalPlanSql, work: participantStatementWork(4, 4, 1, 1024, 4) }),
    Object.freeze({ sql: readSearchIdentityOriginalPlanSql, work: participantStatementWork(16, 12, 1, 20480, 1) }),
    Object.freeze({ sql: searchIdentityOriginalPlanPresentSql, work: participantStatementWork(4, 4, 1, 1024, 4) }),
    Object.freeze({ sql: advanceSearchIdentityOriginalSql, work: participantStatementWork(10, 10, 1, 16384, 1) }),
    Object.freeze({ sql: readRetainedWriterCopySql, work: participantStatementWork(3, 3, 1, 1024, 1) }),
    ...(
      [
        [readSearchIdentityWriterAdmissionSql, 3, 3, 4096],
        [recheckSearchIdentityWriterAdmissionSql, 1, 1, 2048],
        [readSearchIdentityWriterSupportSql, 3, 3, 4096],
        [lockSearchIdentityOriginalSql, 1, 1, 2048],
        [readSearchIdentityPlanComponentSql, 1, 1, 512],
        [revalidateSearchIdentityPlanFenceSql, 5, 5, 2048],
        [searchNativeOriginalOperationSql(), 4, 4, 4096],
        [searchNativeReleaseAppliedSql(), 4, 4, 2048],
        [readSearchIdentityPredecessorSql, 6, 6, 4096],
        [readSearchIdentityDispatchBasisSql, 9, 9, 20480],
        [dispatchSearchIdentityOriginalSql, 1, 1, 1024],
        [retainSearchIdentityBulkResponseSql, 3, 3, 12288],
        [readSearchIdentityBulkResponseSql, 5, 5, 12288],
        [readSearchIdentityPlanBodySizeSql, 1, 1, 512],
        [searchIdentityWriterSettlementSql(), 1, 1, 2048],
        [readTypeCollectionRankAdmissionSql, 1, 1, 512],
        [lockPublicationAdmission, 1, 1, 512],
        [lockPublicationFence, 1, 1, 512],
        [advanceWriterPublicationAdmissionSql, 1, 1, 512],
        [readWriterPublicationWitness, 1, 1, 512],
        [insertWriterPublicationWitness, 1, 1, 512],
        [readPublicationFence, 1, 1, 512],
        [writer.gate, 1, 1, 1024],
        [writer.insertGate, 1, 1, 1024],
        [writer.original, 1, 1, 1024],
      ] as const
    ).map(([sql, rows, points, bytes]) =>
      Object.freeze({
        sql,
        work: participantStatementWork(rows, points, 1, bytes, 1),
      }),
    ),
  ]);
}

/** Trusted Search receiving binding for the composition root: same-Pool Access, clock, generation-1
 * consumer/index and the six-operation production declaration plus this participant's SQL costs.
 */
export function searchIdentityReceivingComposition(options: {
  pool: Pool;
  search: OpenSearch;
  prefix: string;
  routeKey: Uint8Array;
  access: Access;
  clock: KernelClock;
  identitySourceSupportReaderFactory: IdentitySourceSupportReaderFactory;
  work: SearchReceivingWorkDeclaration;
}): {
  configuration: SearchReceivingConfiguration;
  work: SearchReceivingWorkDeclaration;
} {
  subjectAlias(options.prefix);
  if (!(options.routeKey instanceof Uint8Array) || options.routeKey.byteLength !== 32)
    throw new ConfigError('KERNEL_ROUTE_KEY');
  return Object.freeze({
    configuration: Object.freeze({
      pool: options.pool,
      routeKey: Uint8Array.from(options.routeKey),
      access: options.access,
      clock: options.clock,
      identitySourceSupportReaderFactory: options.identitySourceSupportReaderFactory,
      search: options.search,
      consumer: subjectConsumer(options.prefix, 1),
      index: subjectIndexName(options.prefix, 1),
    }),
    work: Object.freeze({
      statements: Object.freeze([...options.work.statements, ...searchIdentityParticipantStatementCosts()]),
      native: options.work.native,
    }),
  });
}

const unavailable = (detail: string) => new IdentityEpochStoreError('identity_epoch_unavailable', detail);

/** Trusted constructor and exact adopted callable. Source supplies the installed dependencies and
 * its transitive SQL declarations; neither a request nor a saved native plan can configure them.
 */
export function createSearchIdentityEpochParticipant(options: {
  search: OpenSearch;
  prefix: string;
  routeKey: Uint8Array;
  receiving?: Readonly<{
    configuration: SearchReceivingConfiguration;
    work: SearchReceivingWorkDeclaration;
  }>;
}): IdentityEpochStep {
  subjectAlias(options.prefix);
  if (!(options.routeKey instanceof Uint8Array) || options.routeKey.byteLength !== 32)
    throw new ConfigError('KERNEL_ROUTE_KEY');
  const configured =
    options.receiving &&
    Object.freeze({
      configuration: Object.freeze({
        ...options.receiving.configuration,
        routeKey: Uint8Array.from(options.receiving.configuration.routeKey),
      }),
      work: options.receiving.work,
    });
  if (
    configured &&
    (configured.configuration.search !== options.search ||
      !Buffer.from(configured.configuration.routeKey).equals(Buffer.from(options.routeKey)))
  )
    throw new TypeError('Search receiving composition differs from its trusted participant');
  const installed =
    configured &&
    installSearchIdentityReceivingNative(configured.configuration.pool, configured.work, configured.configuration);
  return async (pool, job) => {
    const ref = { jobId: job.jobId, epoch: job.epoch };
    if (typeof ref.epoch !== 'bigint' || ref.epoch <= 0n) throw new TypeError('Invalid native identity epoch');
    if (!configured || !installed || configured.configuration.pool !== pool)
      throw unavailable(
        'Source has not installed the same-Pool receiving Access, clock, physical owner and transitive work declaration',
      );
    const context = searchIdentityWorkContext(pool);
    const { deadline } = context;
    return (
      await (
        await installed
      ).run(context, async () => {
        const { saved, directory } = await withReadTransaction(
          pool,
          async (tx) => {
            const saved = await identityEpochStore().readJob(tx, ref);
            if (!saved) throw unavailable('Search requires an exact admitted native job');
            const pending =
              saved.state === 'pending' &&
              saved.mapping?.state === 'complete' &&
              saved.participants['search-canonical-index']?.state !== 'complete';
            return { saved, directory: pending ? await readSearchIdentityDirectory(tx, ref) : null };
          },
          deadline,
        );
        const completed = saved.participants['search-canonical-index'];
        if (completed?.state === 'complete') {
          const r = completed.receipt;
          if (
            r.step !== 'search-canonical-index' ||
            r.version !== 1 ||
            r.job.jobId !== ref.jobId ||
            r.job.epoch !== ref.epoch
          )
            throw unavailable('Search completion differs from the exact admitted job');
          const native = r.native;
          const retained = await withReadTransaction(
            pool,
            async (tx) =>
              (
                await tx.query(replaySql.sql, [
                  native.partition,
                  native.transactionId,
                  native.epoch,
                  String(native.position),
                  ref.jobId,
                  String(ref.epoch),
                  identityJobPartition(ref),
                ])
              ).rows[0],
            deadline,
          );
          if (
            !retained ||
            !validSearchIdentityReceivingFrontier(retained.frontier) ||
            !isDeepStrictEqual(retained.frontier, completed.frontier)
          )
            throw unavailable('Search completion lost its committed native frontier or current owner');
          // Reuse the original committed completion, never mint one from an empty local queue.
          // This path neither releases a hold nor conveys native release observation authority.
          return {
            ...completed,
            frontier: retained.frontier,
            work: searchIdentityWorkUsed(pool, context),
          };
        }
        if (saved.state !== 'pending')
          throw unavailable('Unfinished Search cancellation requires the original Source writer disposition');
        if (saved.mapping?.state !== 'complete')
          throw unavailable('Search requires authoritative native mapping custody');
        if (!directory) throw unavailable('Search requires the pending directory');
        const configuration = configured.configuration;
        const { writerRequest: request } = directory;
        if (!request) {
          const roles = await identityErasureRoles(pool, ref.jobId);
          const staged = await runCommand(
            pool,
            { maintenance: true, partition: identityJobPartition(ref), deadline, clock: configuration.clock },
            async (tx) => {
              await requireCurrentSearchIdentityDirectory(tx, ref, directory);
              const change = await readSearchIdentityDirectoryOriginal(tx, ref, directory);
              if (!change && directory.count < 1)
                throw unavailable('Search receiving has no completed original to seal');
              // Select under the same control command that retains the cursor. The writer owns
              // plan discovery, including replay of an already prepared original.
              const frontier = change
                ? requestSearchIdentityWriter(directory, change.original, change.terminal)
                : { after: ['directory', directory.count], segment: 0 };
              const state = change ? ('more' as const) : ('complete' as const);
              bindSearchIdentityJobRoles(tx, ref, roles);
              recordIdentityEpochNativeCommit(tx, 'search-canonical-index');
              registerCommandCallback(tx, async (id) => {
                const inserted = await tx.query(change ? stepSql.sql : completeSql.sql, [
                  currentCommand(tx).partition,
                  id,
                  ref.jobId,
                  String(ref.epoch),
                  directory.scope,
                  json(frontier),
                  json(searchIdentityWorkUsed(pool, context)),
                ]);
                if (inserted.rowCount !== 1) throw unavailable('Search directory lost its native step');
              });
              return { value: { frontier, state }, events: searchIdentityWriterChanged() };
            },
          );
          return {
            job: ref,
            ...staged.value,
            receipt: {
              job: ref,
              step: 'search-canonical-index',
              version: 1,
              native: {
                partition: staged.partition,
                transactionId: staged.transactionId,
                epoch: staged.epoch,
                position: staged.position,
              },
            },
            work: searchIdentityWorkUsed(pool, context),
          } satisfies IdentityStepProgress;
        }
        const change = { original: request.original, terminal: request.terminal };
        const stageWriter = async (wanted?: SearchWriterPlanRequest) => {
          if (
            request?.plan &&
            (!wanted ||
              request.plan.planId !== wanted.planId ||
              (request.plan.holdId && request.plan.holdId !== wanted.holdId))
          )
            throw unavailable('Retained writer request no longer matches the original plan and hold');
          const replay =
            request &&
            Boolean(request.plan) === Boolean(wanted) &&
            Boolean(request.plan?.holdId) === Boolean(wanted?.holdId)
              ? request
              : undefined;
          const frontier =
            replay?.frontier ?? requestSearchIdentityWriter(directory, change.original, change.terminal, wanted);
          let native = replay?.native;
          if (!native) {
            const roles = await identityErasureRoles(pool, ref.jobId);
            const staged = await runCommand(
              pool,
              { maintenance: true, partition: identityJobPartition(ref), deadline, clock: configuration.clock },
              async (tx) => {
                await requireCurrentSearchIdentityDirectory(tx, ref, directory);
                bindSearchIdentityJobRoles(tx, ref, roles);
                recordIdentityEpochNativeCommit(tx, 'search-canonical-index');
                registerCommandCallback(tx, async (id) => {
                  const inserted = await tx.query(stepSql.sql, [
                    currentCommand(tx).partition,
                    id,
                    ref.jobId,
                    String(ref.epoch),
                    directory.scope,
                    json(frontier),
                    json(searchIdentityWorkUsed(pool, context)),
                  ]);
                  if (inserted.rowCount !== 1) throw unavailable('Search writer request lost its native step');
                });
                return { value: null, events: searchIdentityWriterChanged() };
              },
            );
            native = {
              partition: staged.partition,
              transactionId: staged.transactionId,
              epoch: staged.epoch,
              position: staged.position,
            };
          }
          return {
            job: ref,
            frontier,
            state: 'more',
            receipt: { job: ref, step: 'search-canonical-index', version: 1, native },
            work: searchIdentityWorkUsed(pool, context),
          } satisfies IdentityStepProgress;
        };
        if (!request.plan) {
          const located = await locateSearchIdentityOriginalPlan(pool, ref, change.original, configuration, deadline);
          if (!located) return stageWriter();
          if (located.original_barrier) return stageWriter({ planId: located.plan_id });
        }
        const dispatch = request.plan
          ? await readSearchIdentityDispatchBasis(
              pool,
              ref,
              { ...change, native: { partition: subjectPartition(change.original), planId: request.plan.planId } },
              directory.scope,
              configuration.index,
              deadline,
            )
          : null;
        if (request.plan && !dispatch) return stageWriter({ planId: request.plan.planId });
        if (dispatch) {
          const effectKey = searchIdentityWriterEffectKey(
            configuration.consumer,
            change.original,
            dispatch.source.disposition,
          );
          if (
            dispatch.source.consumer !== configuration.consumer ||
            dispatch.effect_key !== effectKey ||
            (request.plan?.holdId && request.plan.holdId !== dispatch.hold_id)
          )
            throw unavailable('Retained dispatch differs from the selected original plan');
          if (!dispatch.released)
            return stageWriter({ planId: dispatch.source.locator.planId, holdId: dispatch.hold_id });
        }
        const selection = dispatch
          ? {
              job: ref,
              original: dispatch.source.original,
              effectKey: dispatch.effect_key,
              owner: dispatch.source.owner,
              sourceId: dispatch.source.sourceId,
              scope: dispatch.source.scope,
              disposition: dispatch.source.disposition,
              native: dispatch.source.locator,
            }
          : (await readSearchIdentityOriginalPlan(pool, ref, change, configuration, deadline))?.selection;
        if (!selection) throw unavailable('Retained Search plan disappeared');
        let applied: IdentityNativeReceipt;
        if (dispatch) {
          if (!dispatch.applied) throw unavailable('Released scope lost its applied receipt');
          applied = dispatch.applied;
        } else {
          const roles = await identityErasureRoles(pool, ref.jobId, { preferSingleRole: true });
          const effect = await prepareSearchIdentityReceivingEffect(pool, selection);
          await applySearchIdentityWriterStep(
            configuration,
            effect,
            selection.native.planId,
            directory.scope,
            context,
            roles,
          );
          applied = await reconcileIdentityReceivingEffect(pool, effect);
        }
        const frontier = advanceSearchIdentityDirectory(directory, change.original);
        // Releasing custody and retiring its pending key comes before moving past this original.
        // A lost response reuses the still-selected original or reads the committed checkpoint.
        const progress = await runCommand(
          pool,
          { maintenance: true, partition: identityJobPartition(ref), deadline, clock: configured.configuration.clock },
          async (tx) => {
            await requireCurrentSearchIdentityDirectory(tx, ref, directory);
            const retired = await tx.query(advanceSearchIdentityOriginalSql, [
              identityJobPartition(ref),
              ref.jobId,
              String(ref.epoch),
              selection.effectKey,
              change.original,
              configuration.consumer,
              configuration.index,
              selection.native.planId,
              applied.partition,
              applied.epoch,
              String(applied.position),
              applied.transactionId,
              directory.scope,
            ]);
            if (retired.rowCount !== 1) throw unavailable('Search scope progress lost exact committed control custody');
            // Only the job-home step is captured here. Its trigger uses the original job admission.
            recordIdentityEpochNativeCommit(tx, 'search-canonical-index');
            registerCommandCallback(tx, async (id) => {
              const inserted = await tx.query(stepSql.sql, [
                currentCommand(tx).partition,
                id,
                ref.jobId,
                String(ref.epoch),
                directory.scope,
                json(frontier),
                json(searchIdentityWorkUsed(pool, context)),
              ]);
              if (inserted.rowCount !== 1)
                throw unavailable('Search scope progress and its native step must commit together');
            });
            return { value: null, events: searchIdentityWriterChanged() };
          },
        );
        return {
          job: ref,
          frontier,
          state: 'more',
          receipt: {
            job: ref,
            step: 'search-canonical-index',
            version: 1,
            native: {
              partition: progress.partition,
              transactionId: progress.transactionId,
              epoch: progress.epoch,
              position: progress.position,
            },
          },
          work: searchIdentityWorkUsed(pool, context),
        } satisfies IdentityStepProgress;
      })
    ).value;
  };
}
