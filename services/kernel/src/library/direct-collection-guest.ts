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
import { ORDINARY_COLLECTION_PAGE_LIMIT } from './contract/collection-page-limits.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import key from './direct-collection-guest-key.sql';
import decision from './direct-collection-guest.sql';
import {
  guestDecisionCost,
  pairGuestTitle,
  type Available,
  type GuestQuery,
  type GuestTitlePair,
} from './direct-collection-guest-title.ts';
import { curatedHeadPoint, cutCost } from './direct-collection-head.ts';
import { pinCuratedHead } from './direct-collection-ordered.ts';
import { admitPopulation, unavailable, visitorWindow } from './direct-collection-proof.ts';
import type { CollectionInput } from './direct-collection-read.ts';
import { titleHeadCost, type TitleHead } from './direct-collection-title.ts';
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
      read(client, { charge, settle, available: (axis) => work.available(axis) }),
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
  available: Available;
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
  pair?: GuestTitlePair,
) {
  const point = curatedHeadPoint(metadata);
  const { decisionBytes, decisionPoints, decisionRows } = guestDecisionCost();
  // The opening title and Global handoff are mutually exclusive. Closing
  // always pays for the independent title check before the parent decision.
  const fixed = decisionBytes + (pair?.closing ? titleHeadCost.bytes : 0);
  const limit = Math.max(0, Math.min(2147483647, Math.floor((work.available('bytes') - fixed) / 6)));
  work.charge({
    statements: 1,
    nativePoints: pair?.points ?? decisionPoints,
    nativeRows: pair?.rows ?? decisionRows,
    emptySeeks: pair?.misses ?? decisionPoints,
    bytes: Math.max(fixed + 6 * limit, decisionBytes + (pair ? titleHeadCost.bytes : 0)),
  });
  const query: GuestQuery = pair?.query ?? decision;
  const parameters: Omit<(typeof decision)['~reylo']['input'], 'at'> = { ...point.input, locator_bytes: limit };
  return withNativeReadTime(
    client,
    query,
    parameters,
    { clock: input.clock ?? systemClock, name: pair?.name ?? 'library_guest_collection_v1' },
    async (row, time) => {
      const complete = !!row.generation && row.matched && row.opened;
      const probed = pair && (pair.closing || (complete && row.eligible));
      const bytes = decisionBytes + 6 * Buffer.byteLength(row.movedTo ?? '') + (probed ? titleHeadCost.bytes : 0);
      const emptySeeks = (complete ? cutCost.emptySeeks : decisionPoints) + (probed ? titleHeadCost.emptySeeks : 0);
      work.settle({ bytes, emptySeeks });
      // Standalone close checked this pin before any parent rejection.
      const readTitle = row.readTitle ?? unavailable;
      if (pair?.closing) pair.closing.verify(readTitle());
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
      const pinned = pinCuratedHead(metadata, input.actor, point.verify(row)) ?? unavailable();
      const title = pair && !pair.closing ? { format: pair.format, row: readTitle() } : undefined;
      return { pinned, title };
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
    const format = input.visitorTitleFormat?.();
    const pair = format ? pairGuestTitle(work.available, format) : undefined;
    const { pinned, title } = await observe(client, input, work, admission, metadata, memberCount, pair);
    const population = admitPopulation(metadata, { memberCount, lostCurator: false }, input.limit, false, window, true);
    if (!population.visitor) unavailable();
    const current = () => accessRoot(access) === root && actor.kind === 'anonymous';
    const close = async (closing: CollectionSourceLedger, joint?: GuestTitlePair) => {
      if (!current()) unavailable();
      const fresh = authority.prepare();
      const head = await lease(input, closing, fresh, (connection, next) =>
        observe(connection, input, next, fresh, metadata, memberCount, joint),
      );
      if (head.pinned.digest !== pinned.digest) throw new ProblemError('stale_cursor');
    };
    return {
      metadata,
      count: population.count,
      pinned,
      title,
      bind: authority.bind,
      close: (ledger: CollectionSourceLedger) => close(ledger),
      jointClose(available: Available, verify: (row: TitleHead) => void) {
        if (!title || !current()) return;
        const { generation, basis } = pinned;
        const joint = pairGuestTitle(available, title.format, { generation, basis, verify });
        if (joint) return (ledger: CollectionSourceLedger) => close(ledger, joint);
      },
    };
  });
}
export type GuestCollection = NonNullable<Awaited<ReturnType<typeof openGuestCollection>>>;
