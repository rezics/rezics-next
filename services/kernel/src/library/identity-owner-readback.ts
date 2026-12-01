import type { Pool } from 'pg';
import { isPrepaidIdentitySourceConsumerMaintenance } from '../semantic/identity-source-consumer-maintenance.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { NativeCollectionWork } from './collection-source-work.ts';
import { newestEntryState, type EntryStateCandidate } from './entry-clear-state.ts';
import {
  currentLibraryIdentityPlan,
  libraryIdentityCommand,
  readLibraryIdentityPlan,
} from './identity-native-planner.ts';
import { libraryIdentitySQL } from './identity-native-planner-statements.ts';
import sealSql from './identity-scope-effects-seal.sql';
import type { LibraryScopeEffectsKey } from './identity-scope-effects.ts';
import type { WorkReceipt } from './contract/work-dimensions.ts';
import { noEffect } from '../command/command.ts';

export type LibraryIdentityOwnerStateCursor = Readonly<{ generation: string; canonical: string; original: string }>;
type StateLocator = Readonly<{ original: string; sequence: string; kind: 'entry' | 'clear' }>;
type OwnerStatePageResult =
  | { state: 'original'; after: LibraryIdentityOwnerStateCursor; candidate: StateLocator | null }
  | { state: 'exhausted'; generation: string }
  | { state: 'unready'; reason: 'unsequenced' | 'unpinned' }
  | { state: 'unavailable' };
export type LibraryIdentityOwnerStatePage = Readonly<OwnerStatePageResult & { work: WorkReceipt }>;

/** Read one complete original from the sealed private Source generation, including unchanged
 * originals and clear-only evidence. Only a caller with its own exhaustive proof can fold the
 * returned candidates across a canonical group. Neither this read nor EOF changes publication.
 */
export async function readLibraryIdentityOwnerStatePage(
  pool: Pool,
  key: LibraryScopeEffectsKey,
  canonical: string,
  after: LibraryIdentityOwnerStateCursor | null,
  work: NativeCollectionWork,
): Promise<LibraryIdentityOwnerStatePage> {
  const source = key.sourceIdentity;
  const home = partitionOf(source.route);
  const canonicalRoute = routeOf(canonical);
  if (
    isPrepaidIdentitySourceConsumerMaintenance(pool) ||
    source.scope !== 'private_builtin' ||
    source.incarnation !== `${source.collectionId}:everything` ||
    key.scope !== 'collection-source' ||
    routeOf(source.accountId) !== source.route ||
    canonicalRoute === null ||
    partitionOf(canonicalRoute) !== home ||
    (after && (after.canonical !== canonical || routeOf(after.original) === null)) ||
    work.available('candidateKeys') < 1
  )
    return { state: 'unavailable', work: work.receipt() };
  const result = await libraryIdentityCommand<OwnerStatePageResult>(pool, work, home, async (tx) => {
    const plan = await readLibraryIdentityPlan(tx, key, true);
    if (
      !plan ||
      plan.state !== 'sealed' ||
      (after && after.generation !== plan.generation) ||
      !(await currentLibraryIdentityPlan(tx, key, plan, work)) ||
      (await tx.query(sealSql.sql, [source.route, source.collectionId, plan.plan_key])).rowCount !== 1
    )
      return noEffect({ state: 'unavailable' });

    const row = (
      await tx.query<{
        original: string;
        live: boolean;
        sequence: string | null;
        pinned: boolean;
        clear_sequence: string | null;
      }>(libraryIdentitySQL.ownerStatePage, [
        source.route,
        source.collectionId,
        plan.generation,
        canonical,
        after?.original ?? null,
        source.accountId,
      ])
    ).rows[0];
    if (!row) return noEffect({ state: 'exhausted', generation: plan.generation });

    const candidates: (EntryStateCandidate & { state: 'entry' | null })[] = [];
    if (row.live)
      candidates.push({
        subjectId: row.original,
        state: 'entry',
        ownerWriteSeq: row.sequence === null ? null : BigInt(row.sequence),
      });
    if (row.clear_sequence !== null)
      candidates.push({ subjectId: row.original, state: null, ownerWriteSeq: BigInt(row.clear_sequence) });
    const winner = newestEntryState(candidates);
    if (winner === 'not_proven') return noEffect({ state: 'unready', reason: 'unsequenced' });
    if (winner?.state === 'entry' && !row.pinned) return noEffect({ state: 'unready', reason: 'unpinned' });
    return noEffect({
      state: 'original',
      after: { generation: plan.generation, canonical, original: row.original },
      candidate: winner
        ? { original: row.original, sequence: winner.ownerWriteSeq!.toString(), kind: winner.state ?? 'clear' }
        : null,
    });
  });
  return { ...result, work: work.receipt() };
}
