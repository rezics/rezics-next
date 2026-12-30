import { createIdentityScopedObservations } from '../semantic/identity-scoped-observations.ts';
import { withIdentitySourceConsumerMaintenance } from '../semantic/identity-source-consumer-maintenance.ts';
import type { WorkContext } from '../work/registry.ts';
import { requireRoute, workStepDeadline } from './collection-command-work.ts';
import { purgeOwnedGraphPage, type OwnedGraphInput } from './erasure-owned-graph.ts';
import { advanceFrozenCollection } from './collection-source-work.ts';
import { builtinCollectionId } from './builtin-identity.ts';

export async function advanceErasureGraphPage(
  context: Pick<WorkContext, 'pool' | 'env' | 'clock' | 'getAuthorization'>,
  input: OwnedGraphInput,
) {
  const { pool } = context;
  const page = await purgeOwnedGraphPage(pool, input);
  if (
    input.kind === 'native_source_capture' &&
    page.blocked &&
    page.nativeHoldBlocked !== false &&
    page.parent !== null &&
    page.pendingCollection === builtinCollectionId(input.accountId, { kind: 'everything' })
  ) {
    const deadline = workStepDeadline();
    const { parent: captureId, pendingCollection: collectionId } = page;
    const retirement = await withIdentitySourceConsumerMaintenance({ pool, env: context.env }, { deadline }, () =>
      createIdentityScopedObservations(pool).advanceTerminalEverythingRetirement({
        route: requireRoute(input.accountId),
        accountId: input.accountId,
        collectionId,
        captureId,
        deadline,
      }),
    );
    if (retirement === 'progress') return { ...page, blocked: false, nativeDone: false };
    // Reinspect only the same capture. Release can happen between the two terminal commands.
    return purgeOwnedGraphPage(pool, input, captureId);
  }
  if (input.kind === 'collectionLocal' && page.blocked && page.parent !== null) {
    const frozen = await advanceFrozenCollection(
      context,
      { route: requireRoute(page.parent), collection: page.parent },
      input.accountId,
    );
    if (frozen === 'progress') return { ...page, retryCollection: true };
    if (frozen === 'purged') return { ...page, blocked: false, collectionDone: true };
  }
  return page;
}
