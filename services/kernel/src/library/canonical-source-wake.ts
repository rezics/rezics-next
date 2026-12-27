import { isDeepStrictEqual } from 'node:util';
import { sumBounds } from '@rezics/bounds';
import { systemClock } from '../clock.ts';
import { commandTime, principalCommandIdentity, type CommandAuthorization } from '../command/command.ts';
import { enqueueIntent, runOperationalTransaction } from '../command/operational.ts';
import { jsonParameter } from '../database/json.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { OPERATIONAL_WORK_COST } from '../history/core/operational-work-budget.ts';
import { ProblemError } from '../http/problem-error.ts';
import { identityScopeAddress } from '../semantic/identity-scoped-observations.ts';
import type { WorkClient } from '../work/client.ts';
import { selectedCost, SELECTED_COST } from '../work/selected-runtime-cost.ts';
import { CANONICAL_SOURCE_WORKFLOW, nativeSourceIdentity, observedBasis } from './canonical-source-store.ts';
import probe from './canonical-source-wake.sql';
import { CollectionSourceLedger } from './collection-native-work.ts';
import { collectionReadEligibility } from './collection-read-eligibility.ts';
import type { NativeCollectionMetadata } from './collection-source-native.ts';
import type { LibraryAccountActor, WorkAllowance, WorkReceipt } from './contract/index.ts';
import { digest, unavailable } from './direct-collection-proof.ts';
import type { CollectionInput } from './direct-collection-read.ts';
import { requireLibraryDomain } from './domain-binding.ts';
import { nativeSourceFence } from './native-source-fence.ts';

export type UnbuiltCollectionSource = Readonly<{
  kind: 'unbuilt';
  work: WorkReceipt;
  requireLive(): void;
  wake(client: WorkClient, allowance: WorkAllowance): Promise<WorkReceipt>;
}>;

/** Only returned at owner overflow. No locator, grant or Search parameters leave this request. */
export function unbuiltCollectionSource(
  input: CollectionInput & { actor: LibraryAccountActor },
  metadata: NativeCollectionMetadata,
  work: WorkReceipt,
  requireLive: () => void,
): UnbuiltCollectionSource {
  const { actor, access, pool, deadline, collectionId, clock = systemClock, limit } = input;
  const owner = metadata.curatorAccountId;
  const { route } = metadata;
  let consumed = false;
  return Object.freeze({
    kind: 'unbuilt',
    work,
    requireLive,
    async wake(workClient: WorkClient, allowance: WorkAllowance) {
      if (consumed || allowance.reservationId !== work.reservationId) unavailable();
      consumed = true;
      requireLive();
      const principal = principalCommandIdentity(actor);
      if (!owner || principal.principal.kind !== 'account' || principal.principal.id !== owner) unavailable();
      const identity = nativeSourceIdentity(metadata);
      const key = { source: { kind: 'library', identity }, scopeId: 'collection-source' } as const;
      const address = identityScopeAddress(key);
      const fence = nativeSourceFence(metadata);
      const ledger = new CollectionSourceLedger(allowance, deadline);
      // One attempt, including abort and SDK reuse. The probe visits six points
      // and three two-key ranges. Access reserves its own checks on the remainder.
      const used = sumBounds(
        OPERATIONAL_WORK_COST().attempt,
        SELECTED_COST().rollback,
        SELECTED_COST().enqueue,
        selectedCost(48, 16, 1, Buffer.byteLength(probe.sql) + 12288),
      );
      try {
        await ledger.authorize(async (accounting) => {
          const authorization = (await requireLibraryDomain().authorization.commandAuthorization(
            access,
            actor,
            'collection:read',
            { route, id: collectionId, eligibility: collectionReadEligibility({ route, id: collectionId }) },
            { pool, deadline, work: accounting },
            () => new ProblemError('not_found'),
          )) as CommandAuthorization;
          await runOperationalTransaction(
            pool,
            {
              mode: 'request',
              ...principal,
              kind: 'library.canonicalSource.wake',
              partition: address.partition,
              accounts: [owner],
              workClient,
              authorization,
              deadline,
              clock,
              attemptLimit: 1,
            },
            async (tx) => {
              if (!commandTime(tx)) unavailable();
              requireLive();
              const row = await nativeSourceQuery(tx, probe, {
                route,
                collection_id: collectionId,
                owner_id: owner,
                visibility: metadata.visibility,
                raw_limit: limit,
                source_generation: metadata.sourceGeneration,
                revision: metadata.revision,
                incarnation: metadata.incarnation,
                epoch: metadata.stamp.epoch,
                source_fence: fence,
                source_key: address.source,
                scope_id: address.scope,
                identity: jsonParameter(identity),
              });
              if (!row) return;
              // Initial capture/enrollment must not mint a different wake on every
              // registration advance. Only an old head for this same fence needs
              // an additional identity-specific locator.
              const prior = row.published as { sourceFence?: string } | null;
              let target = fence;
              if (prior?.sourceFence === fence) {
                if (!row.captureId || !row.revision || !row.committed) return;
                const next = observedBasis(metadata, {
                  key,
                  captureId: row.captureId,
                  committedRevision: BigInt(row.revision),
                });
                if (row.committed === row.revision && isDeepStrictEqual(prior, next)) return;
                target = digest([fence, row.captureId, row.revision]);
              }
              requireLive();
              await enqueueIntent(tx, {
                queue: 'maintenance',
                workflowName: CANONICAL_SOURCE_WORKFLOW,
                workflowId: `${CANONICAL_SOURCE_WORKFLOW}:${collectionId}:wake:${target}`,
                input: { accounts: [owner], collectionId },
              }).catch(unavailable);
            },
          );
        }, used);
        return ledger.receipt();
      } catch (error) {
        if (error instanceof Error)
          Object.defineProperty(error, 'work', { value: ledger.receipt(), configurable: true });
        throw error;
      }
    },
  });
}
