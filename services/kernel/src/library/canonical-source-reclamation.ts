import { createHash, randomUUID } from 'node:crypto';
import { sumBounds } from '@rezics/bounds';
import { LifecycleDeniedError } from '../access/contract/errors.ts';
import { commandTime } from '../command/command.ts';
import { enqueueIntent, runOperationalTransaction, type OperationalTransaction } from '../command/operational.ts';
import { jsonParameter } from '../database/json.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { isPrepaidIdentitySourceConsumerMaintenance } from '../semantic/identity-source-consumer-maintenance.ts';
import { libraryScopeSourceKey } from '../semantic/identity-scoped-observations.ts';
import type { WorkContext } from '../work/registry.ts';
import {
  CANONICAL_SOURCE_WORKFLOW,
  canonicalObservationDigest,
  type CanonicalBasis,
} from './canonical-source-store.ts';
import { curatedDispositions, type CuratedOwner, type DetachedSlot } from './canonical-source-disposition.ts';
import { workStepDeadline } from './collection-command-work.ts';
import { NativeCollectionWork } from './collection-native-work.ts';
import { createNativeLibrarySourceCustody } from './native-source-custody.ts';
import {
  NATIVE_SOURCE_CUSTODY_RETIREMENT_PAGE_BOUND,
  nativeSourceCustodyWorkDimensions,
} from './native-source-custody-bounds.ts';
import lock from './canonical-source-reclaim-lock.sql';
import unlink from './canonical-source-reclaim-unlink.sql';
import drain from './canonical-source-reclaim-generation.sql';
import empty from './canonical-source-reclaim-empty.sql';
import detach from './canonical-source-reclaim-detach.sql';
import dropScope from './canonical-source-reclaim-scope.sql';

// One serializable attempt, including owner reads, three capped prefixes,
// the 100-key reference drain, controls, rollback and one same-client intent.
// Capture retirement has its own closed native declaration within this page.
const local = Object.freeze({
  candidateKeys: 100,
  nativeRows: 1024,
  nativePoints: 1024,
  emptySeeks: 1024,
  identityMetadataRows: 32,
  witnessKeys: 0,
  statements: 48,
  bytes: 256 * 1024,
  engineRequests: 0,
});

async function drainGeneration(tx: OperationalTransaction, owner: CuratedOwner, row: DetachedSlot) {
  if (!row.generation || row.version === null) throw new Error('Missing detached generation');
  const fields = {
    route: owner.route,
    collection_id: owner.collectionId,
    generation: row.generation,
    version: row.version,
  };
  const result = await drain.run(tx, { ...fields, fence: row.fence });
  if (!result?.closed || result.detached !== row.selected) throw new Error('Detached generation changed');
  if (result.removed === 0 && (await tx.query(empty.sql, nativeQueryValues(empty, fields))).rowCount !== 1)
    throw new Error('Generation still has children');
  return ['generation', row.generation, row.version];
}

async function advance(
  context: WorkContext,
  tx: OperationalTransaction,
  work: NativeCollectionWork,
  key: { route: number; collection_id: string; account_id: string },
  accountRoute: number,
  basis?: CanonicalBasis,
) {
  const parent = await lock.run(tx, key);
  if (!parent || typeof parent.retainNative !== 'boolean') return null;
  const { route, collection_id: collectionId, account_id: accountId } = key;
  const owner = { route, collectionId, accountId, accountRoute, ...parent, retainNative: parent.retainNative };
  const { incarnation } = owner;
  const source = libraryScopeSourceKey({ route, collectionId, incarnation, scope: 'curated' }, { accountId });
  for await (const { row, identity, capture } of curatedDispositions(tx, work, owner, source, !basis)) {
    if (identity.generation === owner.generation) {
      // A new committed revision can supersede a non-head generation without
      // releasing the very same capture or its registration.
      if (
        basis &&
        row.digest &&
        row.digest !== basis.identity.digest &&
        row.fence === basis.sourceFence &&
        row.capture &&
        row.revision &&
        canonicalObservationDigest(row.capture, row.revision) === basis.identity.digest
      )
        return drainGeneration(tx, owner, row);
      continue;
    }
    const target = { route, collection_id: collectionId, fence: row.fence };
    if (owner.retainNative) {
      // The old key and native provenance remain independently addressable.
      if (row.generation) return drainGeneration(tx, owner, row);
      const values = nativeQueryValues(detach, {
        ...target,
        identity: jsonParameter(identity),
        frontier: jsonParameter(row.frontier),
        capture: row.capture,
        revision: row.revision,
      });
      if ((await tx.query(detach.sql, values)).rowCount !== 1) throw new Error('Retained scope changed');
      return ['detach', row.fence];
    }
    if (capture) {
      const at = commandTime(tx);
      if (!at) throw new Error('Missing native supersession time');
      const result = await work.compose((allowance) =>
        createNativeLibrarySourceCustody({ pool: context.pool }).retireCapture({
          client: tx,
          at,
          identity,
          captureId: capture.id,
          sourceGeneration: owner.generation,
          episode: { kind: 'superseded' },
          allowance,
          deadline: work.deadlineAt,
        }),
      );
      if (result.status === 'blocked') return null;
      if (result.status === 'unavailable' || !result.removed) throw new Error('Missing native capture disposition');
      if (
        result.status === 'retired' &&
        row.anchor === capture.id &&
        (await tx.query(unlink.sql, nativeQueryValues(unlink, { ...target, capture: capture.id }))).rowCount !== 1
      )
        throw new Error('Detached frontier changed');
      return ['capture', capture.id, capture.first];
    }
    // A missing native receipt/capture is not proof of disposal. Only our
    // final retirement transaction clears its matching frontier.
    if (row.anchor || row.capture || row.revision) continue;
    if (row.generation) return drainGeneration(tx, owner, row);
    if ((await tx.query(dropScope.sql, nativeQueryValues(dropScope, target))).rowCount === 1)
      return ['scope', row.fence];
  }
  return null;
}

/** Only a capacity refusal in the installed canonical worker can request a
 * page. The current owner, inventory and each dependency are read afresh. */
export async function reclaimCuratedSourcePage(
  context: WorkContext,
  input: { accounts: [string]; collectionId: string },
  deadline: number,
  basis?: CanonicalBasis,
): Promise<boolean> {
  const route = routeOf(input.collectionId);
  const account = input.accounts[0];
  const accountRoute = routeOf(account);
  if (
    isPrepaidIdentitySourceConsumerMaintenance(context.pool) ||
    route === null ||
    accountRoute === null ||
    partitionOf(accountRoute) !== partitionOf(route) ||
    (basis && basis.authority.kind !== 'curated')
  )
    return false;
  deadline = Math.min(deadline, workStepDeadline());
  const admission = NATIVE_SOURCE_CUSTODY_RETIREMENT_PAGE_BOUND();
  const work = new NativeCollectionWork(
    {
      reservationId: randomUUID(),
      remaining: nativeSourceCustodyWorkDimensions(sumBounds(local, admission)),
    },
    deadline,
  );
  const charge = work.reserve(nativeSourceCustodyWorkDimensions(local));
  charge.dispatch();
  charge.settle();
  try {
    return await runOperationalTransaction(
      context.pool,
      {
        mode: 'work-step',
        kind: 'library.canonicalSource.reclaim',
        partition: partitionOf(route),
        accounts: [account],
        workClient: context.client,
        clock: context.clock,
        deadline,
        attemptLimit: 1,
        admission: work,
      },
      async (tx) => {
        const progress = await advance(
          context,
          tx,
          work,
          { route, collection_id: input.collectionId, account_id: account },
          accountRoute,
          basis,
        );
        if (!progress) return false;
        const id = createHash('sha256').update(JSON.stringify(progress)).digest('hex');
        await enqueueIntent(tx, {
          queue: 'maintenance',
          workflowName: CANONICAL_SOURCE_WORKFLOW,
          workflowId: `${CANONICAL_SOURCE_WORKFLOW}:${input.collectionId}:reclaim:${id}`,
          input: { accounts: [account], collectionId: input.collectionId },
        });
        return true;
      },
    );
  } catch (error) {
    if (error instanceof LifecycleDeniedError) return false;
    throw error;
  } finally {
    work.close();
  }
}
