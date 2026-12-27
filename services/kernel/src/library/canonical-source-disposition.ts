import { isDeepStrictEqual } from 'node:util';
import { hasOperationalAdmission, type OperationalTransaction } from '../command/operational.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import type { NativeCollectionWork } from './collection-native-work.ts';
import inventory from './canonical-source-reclaim-inventory.sql';
import firstCapture from './canonical-source-reclaim-capture.sql';
import type { NativeAccountSourceIdentity } from './contract/index.ts';
import { accountSourceIdentity } from './native-source-fence.ts';

export type CuratedOwner = {
  route: number;
  collectionId: string;
  accountId: string;
  incarnation: string;
  generation: string;
  epoch: number;
  accountRoute: number;
  retainNative: boolean;
};

export type DetachedSlot = {
  fence: string;
  identity: unknown;
  frontier: unknown;
  anchor: string | null;
  capture: string | null;
  revision: string | null;
  generation: string | null;
  version: string | null;
  digest: string | null;
  retained: boolean;
  replaced: boolean;
  current: boolean;
  selected: boolean;
};

/** Called only with the owner's locked, plan-free inventory. A registration
 * on the same source can outlive a prior unselected identity revision. */
function curatedSlotIdentity(owner: CuratedOwner, row: DetachedSlot): NativeAccountSourceIdentity | null {
  const generation = (row.identity as { generation?: unknown } | null)?.generation;
  if (typeof generation !== 'string' || !/^(0|[1-9][0-9]{0,18})$/.test(generation)) return null;
  const identity = accountSourceIdentity({
    route: owner.route,
    collectionId: owner.collectionId,
    curatorAccountId: owner.accountId,
    incarnation: owner.incarnation,
    stamp: { epoch: owner.epoch },
    sourceGeneration: generation,
    authority: 'curated',
    factFence: null,
    outputGeneration: null,
  });
  if (identity.effectKey !== `collection-source:${row.fence}` || !isDeepStrictEqual(row.identity, identity))
    return null;
  if ((row.capture === null) !== (row.revision === null) || (row.capture !== null && row.anchor !== row.capture))
    return null;
  if (generation === owner.generation) return row.current && !row.selected && row.anchor ? identity : null;
  if (row.retained || (row.selected && !row.replaced) || BigInt(generation) >= BigInt(owner.generation)) return null;
  return identity;
}

// Native retirement consumes one exact decision under the same locked inventory.
// A copied ledger, identity, transaction or workflow name cannot authorize it.
const decisions = new WeakMap<
  NativeAccountSourceIdentity,
  { tx: OperationalTransaction; work: NativeCollectionWork; capture: string }
>();
export function consumeCuratedDisposition(
  tx: Pick<OperationalTransaction, 'query'>,
  identity: NativeAccountSourceIdentity,
  capture: string,
): boolean {
  const decision = decisions.get(identity);
  if (!decision || decision.tx !== tx || decision.capture !== capture || !hasOperationalAdmission(tx, decision.work))
    return false;
  decisions.delete(identity);
  return true;
}

export async function* curatedDispositions(
  tx: OperationalTransaction,
  work: NativeCollectionWork,
  owner: CuratedOwner,
  source: string,
  needScope: boolean,
) {
  if (!hasOperationalAdmission(tx, work)) throw new Error('Missing curated work admission');
  const { route, collectionId, accountId, epoch, incarnation } = owner;
  const rows = await tx.query<DetachedSlot>(
    inventory.sql,
    nativeQueryValues(inventory, {
      route,
      collection_id: collectionId,
      incarnation,
      source,
      need_scope: needScope,
      retain_native: owner.retainNative,
      account_route: owner.accountRoute,
      account_id: accountId,
    }),
  );
  for (const row of rows.rows) {
    const identity = curatedSlotIdentity(owner, row);
    if (!identity || (!needScope && !row.generation)) continue;
    Object.freeze(identity);
    const capture =
      owner.retainNative || identity.generation === owner.generation
        ? null
        : await firstCapture.run(tx, {
            route,
            collection_id: collectionId,
            account_id: accountId,
            incarnation,
            epoch,
            generation: identity.generation,
            effect_key: identity.effectKey,
          });
    if (capture) decisions.set(identity, { tx, work, capture: capture.id });
    try {
      yield { row, identity, capture };
    } finally {
      decisions.delete(identity);
    }
  }
}
