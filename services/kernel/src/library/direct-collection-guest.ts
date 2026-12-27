import type { PoolClient } from 'pg';
import { guestCollectionAuthority } from '../access/collection-reader-cut.ts';
import { systemClock } from '../clock.ts';
import { withNativeReadTime } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { accessRoot } from './access-port.ts';
import { NativeCollectionWork, type CollectionSourceLedger } from './collection-native-work.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import type { NativeCollectionMetadata } from './collection-source-native.ts';
import { ORDINARY_COLLECTION_PAGE_LIMIT, type WorkDimensions } from './contract/index.ts';
import key from './direct-collection-guest-key.sql';
import decision from './direct-collection-guest.sql';
import { curatedHeadPoint, cutCost } from './direct-collection-head.ts';
import { pinCuratedHead } from './direct-collection-ordered.ts';
import { admitPopulation, unavailable, visitorWindow } from './direct-collection-proof.ts';
import type { CollectionInput } from './direct-collection-read.ts';
import { admittedOwnerWorkingSource } from './owner-filter-working-source.ts';

type Authority = NonNullable<ReturnType<typeof guestCollectionAuthority>>;
type Admission = ReturnType<Authority['prepare']>;

/** One lease for one or two consecutive autocommit statements. The lease
 * alarm can win before its callback drains. Settle the dispatched statement
 * here too, so even that failure returns a complete receipt. */
async function lease<T>(
  input: CollectionInput,
  ledger: CollectionSourceLedger,
  admission: Admission,
  read: (client: PoolClient, work: Visit) => Promise<T>,
) {
  const work = new NativeCollectionWork(ledger.allowance(), admission.expires);
  const zero = work.receipt().used;
  let pending: ReturnType<NativeCollectionWork['reserve']> | undefined;
  function settle(actual?: Partial<WorkDimensions>) {
    pending?.settle(actual);
    pending = undefined;
  }
  function charge(cost: Partial<WorkDimensions>) {
    const held = work.reserve({ ...zero, ...cost });
    held.dispatch();
    pending = held;
  }
  try {
    charge({ nativePoints: 1 });
    settle();
    return await withCollectionReadConnection(input.pool, admission.expires, (client) =>
      read(client, { charge, settle, bytes: () => work.available('bytes') }),
    );
  } finally {
    settle();
    work.close();
    ledger.take(work.receipt());
  }
}

type Visit = {
  charge(cost: Partial<WorkDimensions>): void;
  settle(actual?: Partial<WorkDimensions>): void;
  bytes(): number;
};

/** The arbitrary Global handoff address is fetched only within a prepaid
 * bound, with six bytes per possible escaped byte. */
async function observe(
  client: PoolClient,
  input: CollectionInput,
  work: Visit,
  admission: Admission,
  metadata: NativeCollectionMetadata,
  count: number,
) {
  const point = curatedHeadPoint(metadata);
  const fixed = statementBytes(decision) + cutCost.bytes;
  const limit = Math.max(0, Math.min(2147483647, Math.floor((work.bytes() - fixed) / 6)));
  work.charge({
    statements: 1,
    nativePoints: cutCost.nativePoints + 2,
    nativeRows: cutCost.nativeRows + 24,
    emptySeeks: cutCost.nativePoints + 2,
    bytes: fixed + 6 * limit,
  });
  return withNativeReadTime(
    client,
    decision,
    { ...point.input, locator_bytes: limit },
    { clock: input.clock ?? systemClock, name: 'library_guest_collection_v1' },
    async (row, time) => {
      const bytes = fixed + 6 * Buffer.byteLength(row.movedTo ?? '');
      const complete = !!row.generation && row.matched && row.opened;
      work.settle({ bytes, ...(complete && { emptySeeks: 1 }) });
      if (row.present && (!row.homeState || row.homeState === 'moved')) throw new ProblemError('partition_unavailable');
      const allowed = admission.decide(client, time, row);
      if (
        !allowed ||
        !row.present ||
        row.visibility === 'private' ||
        (row.visibility !== 'public' && (!row.curator || !row.curatorState || row.curatorState === 'deleted'))
      )
        throw new ProblemError('not_found');
      if (!row.matched || row.memberCount !== count) throw new ProblemError('stale_cursor');
      return pinCuratedHead(metadata, input.actor, point.verify(row)) ?? unavailable();
    },
  );
}

/** A visitor link is the only input to discovery. An inapplicable locator
 * leaves the ordinary path available. A failed authority never does. */
export async function openGuestCollection(input: CollectionInput, ledger: CollectionSourceLedger) {
  const { actor, pool, access, deadline, collectionId, clock = systemClock } = input;
  if (
    actor.kind !== 'anonymous' ||
    !input.visitorOrder ||
    !Number.isSafeInteger(input.limit) ||
    input.limit < 1 ||
    input.limit > ORDINARY_COLLECTION_PAGE_LIMIT ||
    admittedOwnerWorkingSource(pool, collectionId)
  )
    return;
  const route = routeOf(collectionId);
  if (route === null) throw new ProblemError('not_found');
  const root = accessRoot(access);
  const authority = guestCollectionAuthority({ root, actor, pool }, collectionId, clock, deadline);
  if (!authority) return;
  const window = visitorWindow(input.visitorLimit, input.allowance.remaining.candidateKeys, false);
  const admission = authority.prepare();
  return lease(input, ledger, admission, async (client, work) => {
    work.charge({ statements: 1, nativePoints: 2, nativeRows: 8, emptySeeks: 2, bytes: statementBytes(key) + 512 });
    const hint = await nativeSourceQuery(client, key, {
      route,
      collection_id: collectionId,
      minimum: Math.max(input.limit, window),
    });
    work.settle({ emptySeeks: hint ? 0 : 2 });
    if (hint?.homeState === 'moved') throw new ProblemError('partition_unavailable');
    if (!hint || !hint.curatorAccountId || routeOf(hint.curatorAccountId) !== route) return;
    const { curatorAccountId, revision, sourceGeneration, createdAt, epoch, position, memberCount } = hint;
    if (!createdAt || !sourceGeneration || !position || !epoch) unavailable();
    const metadata: NativeCollectionMetadata = Object.freeze({
      route,
      collectionId,
      curatorAccountId,
      revision,
      sourceGeneration,
      createdAt,
      incarnation: collectionId + ':' + createdAt,
      state: 'active',
      visibility: 'unlisted',
      membershipKind: 'curated',
      authority: 'curated',
      stamp: { partition: partitionOf(route), epoch, position: BigInt(position) },
      builtinKind: null,
      releaseDigest: null,
      profileId: null,
      stateSetId: null,
      stateId: null,
      outputGeneration: null,
      outputPublication: null,
      factFence: null,
    });
    const pinned = await observe(client, input, work, admission, metadata, memberCount);
    const population = admitPopulation(metadata, { memberCount, lostCurator: false }, input.limit, false, window, true);
    if (!population.visitor) unavailable();
    return {
      metadata,
      count: population.count,
      pinned,
      bind: authority.bind,
      async close(closing: CollectionSourceLedger) {
        if (accessRoot(access) !== root || actor.kind !== 'anonymous') unavailable();
        const fresh = authority.prepare();
        const head = await lease(input, closing, fresh, (connection, next) =>
          observe(connection, input, next, fresh, metadata, memberCount),
        );
        if (head.digest !== pinned.digest) throw new ProblemError('stale_cursor');
      },
    };
  });
}
export type GuestCollection = NonNullable<Awaited<ReturnType<typeof openGuestCollection>>>;
