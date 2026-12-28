import { collectionBatchProfile } from '../access/collection-reader-cut.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { COLLECTION_CHANGE_SUFFIX_POINTS } from '../semantic/collection-changes.ts';
import { accessRoot } from './access-port.ts';
import type { CollectionSourceLedger } from './collection-native-work.ts';
import type { NativeCollectionMetadata } from './collection-source-native.ts';
import { ORDINARY_COLLECTION_PAGE_LIMIT } from './contract/collection-page-limits.ts';
import type {
  CollectionTitleIndex,
  OrderedCollectionReader,
  VisitorCollectionSource,
  WorkAllowance,
} from './contract/index.ts';
import type { GuestCollection } from './direct-collection-guest.ts';
import { collectionPoints } from './direct-collection-groups.ts';
import { openCuratedReferences } from './direct-collection-ordered.ts';
import { openPublishedReferences } from './direct-collection-output.ts';
import { unavailable } from './direct-collection-proof.ts';
import {
  type CollectionInput,
  visitCollection,
  visitCollectionClock,
  withCollectionLedger,
} from './direct-collection-read.ts';
import { openTitleOrder, titleHeadCost } from './direct-collection-title.ts';
import { observeVisitorPairs } from './direct-collection-visitor.ts';

type Check = (ledger: CollectionSourceLedger, at: AuthoritativeTime) => Promise<void>;
type PacketTime = AuthoritativeTime | number;

/** One independently authorized turn. A missing structural head cannot create work
 * for the curator. Even an empty result or a change-only turn requires a fresh close. */
export async function openVisitorSource(
  input: CollectionInput,
  metadata: NativeCollectionMetadata,
  opening: CollectionSourceLedger,
  count: number,
  reauthorize: Check | GuestCollection,
): Promise<VisitorCollectionSource> {
  const { actor, pool, access } = input;
  const sealed = metadata.authority === 'activated_output';
  if (
    !input.visitorOrder ||
    metadata.visibility === 'private' ||
    (!sealed && actor.kind === 'account' && actor.accountId === metadata.curatorAccountId)
  )
    unavailable();
  const guest = typeof reauthorize === 'function' ? undefined : reauthorize;
  if (guest && (actor.kind !== 'anonymous' || guest.metadata !== metadata || guest.count !== count)) unavailable();
  const curated = sealed
    ? null
    : ((await openCuratedReferences(input, metadata, opening, guest?.pinned)) ?? unavailable());
  const references = curated ?? (await openPublishedReferences(input, metadata, opening, count));
  const initial = opening.receipt();
  let closed = false;
  let titleState: 'unused' | 'busy' | 'open' | 'done' = 'unused';

  function current(allowance: WorkAllowance) {
    if (closed || allowance.reservationId !== initial.reservationId) unavailable();
    return allowance;
  }

  function visit<T>(
    kind: 'structure' | 'packet',
    allowance: WorkAllowance,
    operation: (ledger: CollectionSourceLedger, at: PacketTime) => Promise<T>,
  ) {
    const read = async (ledger: CollectionSourceLedger, at: PacketTime) => {
      const result = await operation(ledger, at);
      return { result, work: ledger.receipt() };
    };
    return kind === 'structure' || actor.kind === 'anonymous'
      ? visitCollectionClock(input, current(allowance), read)
      : visitCollection(input, current(allowance), read);
  }

  function profile(reader: OrderedCollectionReader, at: PacketTime) {
    const roles = collectionBatchProfile(
      reader,
      source,
      accessRoot(access),
      actor,
      pool,
      typeof at === 'number' ? at : Date.parse(authoritativeTimeValue(at)),
    );
    if (roles === undefined) unavailable();
    return roles;
  }

  function width(
    requested: number,
    reader: OrderedCollectionReader,
    at: PacketTime,
    ledger: CollectionSourceLedger,
    title = false,
  ) {
    if (!Number.isSafeInteger(requested) || requested < 1 || requested > ORDINARY_COLLECTION_PAGE_LIMIT) unavailable();
    const roles = profile(reader, at);
    // Leave room for a late 100-key intersection, the second source and viewer cuts,
    // store and both disclosure packets. Dispatch still pays actual work on every axis.
    const rolePoints = roles?.work.nativePoints ?? 0;
    const closingReader = actor.kind === 'anonymous' ? 0 : 9 + 3 + rolePoints + 3 * (roles?.active.length ?? 0);
    const lateChanges = COLLECTION_CHANGE_SUFFIX_POINTS + 8 + (sealed ? 3 : 2) * ORDINARY_COLLECTION_PAGE_LIMIT;
    const observations = 2 * (actor.kind === 'anonymous' ? 1 : 7 + rolePoints);
    // A title turn may have to reserve one private spill slot. Each raw step
    // needs four seeks instead of a reference plus an order insertion.
    // Reserve both title seeds (including the lookahead batch), the closing
    // header and the worst-case private slot claim.
    const titlePoints = title ? 2 * 6 + titleHeadCost.nativePoints + 264 : 0;
    // The opening receipt already paid a paired header, including a miss.
    // Only the parent part estimates the later source close.
    const parent = initial.used.nativePoints - (guest?.title ? titleHeadCost.nativePoints : 0);
    const fixed = parent + closingReader + lateChanges + observations + 32 + titlePoints;
    const perPair = (title ? 4 : 1 + 7) + 2 + 4 * (6 + (roles?.probeCount ?? 0));
    const limit = Math.min(requested, Math.floor((ledger.allowance().remaining.nativePoints - fixed) / perPair));
    if (limit < 1) unavailable();
    return limit;
  }

  async function titles(format: string, allowance: WorkAllowance, installation?: string) {
    if (!curated || titleState !== 'unused') unavailable();
    titleState = 'busy';
    const { result: order, work } = await visit('structure', allowance, (ledger) =>
      openTitleOrder(input, metadata, curated.pinned, format, ledger, installation, guest?.title),
    );
    if (!order) {
      titleState = 'done';
      return { index: null, work };
    }
    titleState = 'open';
    const index: CollectionTitleIndex = {
      build: order.build,
      installation: order.installation,
      digest: order.digest,
      lineage: order.lineage,
      stamp: order.stamp,
      async advance(start, requested, allowance, reader) {
        if (titleState !== 'open') unavailable();
        titleState = 'busy';
        const { result, work } = await visit('packet', allowance, async (ledger, at) => {
          const page = await order.range(ledger, start, width(requested, reader, at, ledger, true));
          const readable = await observeVisitorPairs(input, ledger, at, page.pairs, source, reader);
          return page.settle(readable);
        });
        titleState = 'open';
        return { ...result, work };
      },
      async hydrate(witnesses, allowance, reader) {
        if (titleState !== 'open') unavailable();
        titleState = 'busy';
        const { result, work } = await visit('packet', allowance, async (ledger, at) => {
          const keys = collectionPoints(witnesses, metadata.route);
          profile(reader, at);
          const settle = await order.hydrate(ledger, keys);
          const readable = await observeVisitorPairs(input, ledger, at, keys, source, reader);
          return settle(readable);
        });
        titleState = 'open';
        return { witnesses: result, work };
      },
      ...(guest?.title && {
        closeWithSource(owner: VisitorCollectionSource, allowance: WorkAllowance) {
          if (owner !== source || titleState !== 'open') unavailable();
          const { remaining } = current(allowance);
          const close = guest.jointClose((axis) => remaining[axis], order.verify);
          if (!close) return;
          titleState = 'busy';
          closed = true;
          return visitCollectionClock(input, allowance, async (ledger) => {
            await close(ledger);
            titleState = 'done';
            return ledger.receipt();
          });
        },
      }),
      async close(allowance) {
        if (titleState !== 'open') unavailable();
        titleState = 'busy';
        const { work } = await visit('structure', allowance, order.close);
        titleState = 'done';
        return work;
      },
    };
    return { index: Object.freeze(index), work };
  }

  const source: VisitorCollectionSource = {
    digest: references.pinned.digest,
    work: initial,
    ...(curated && { titles }),
    async advance(after, requested, allowance, reader) {
      const { result, work } = await visit('packet', allowance, async (ledger, at) => {
        const page = await references.range(ledger, after, width(requested, reader, at, ledger));
        const readable = await observeVisitorPairs(input, ledger, at, page.rows, source, reader);
        return page.settle(readable);
      });
      return { ...result, work };
    },
    async prove(witnesses, allowance, reader) {
      const { work } = await visit('packet', allowance, async (ledger, at) => {
        const keys = collectionPoints(witnesses, sealed ? null : metadata.route);
        profile(reader, at);
        if (keys.length) await references.prove(ledger, keys);
        const readable = await observeVisitorPairs(input, ledger, at, keys, source, reader);
        if (readable.length !== keys.length || !readable.every((value) => value === true))
          throw new ProblemError('stale_cursor');
      });
      return work;
    },
    async affected(ids, allowance) {
      const { result, work } = await visit('structure', allowance, async (ledger) => {
        if (!Array.isArray(ids) || ids.length > 100 || ids.some((id) => routeOf(id) === null)) unavailable();
        return ids.length ? references.affected(ledger, [...new Set(ids)]) : false;
      });
      return { affected: result, work };
    },
    async close(allowance) {
      if (titleState === 'open' || titleState === 'busy') unavailable();
      const remaining = current(allowance);
      closed = true;
      if (typeof reauthorize !== 'function')
        return withCollectionLedger(input, remaining, async (ledger) => {
          await reauthorize.close(ledger);
          return ledger.receipt();
        });
      return visitCollection(input, remaining, async (ledger, at) => {
        await reauthorize(ledger, at);
        const head = await references.head(ledger);
        if (!head) unavailable();
        if (head.digest !== references.pinned.digest) throw new ProblemError('stale_cursor');
        return ledger.receipt();
      });
    },
  };
  guest?.bind(source);
  return Object.freeze(source);
}
