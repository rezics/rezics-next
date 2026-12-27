import { collectionBatchProfile } from '../access/collection-reader-cut.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { accessRoot } from './access-port.ts';
import type { CollectionSourceLedger } from './collection-native-work.ts';
import type { NativeCollectionMetadata } from './collection-source-native.ts';
import {
  ORDINARY_COLLECTION_PAGE_LIMIT,
  type CollectionTitleIndex,
  type OrderedCollectionReader,
  type VisitorCollectionSource,
  type WorkAllowance,
} from './contract/index.ts';
import { collectionPoints } from './direct-collection-groups.ts';
import { openCuratedReferences } from './direct-collection-ordered.ts';
import { openPublishedReferences } from './direct-collection-output.ts';
import { unavailable } from './direct-collection-proof.ts';
import { type CollectionInput, visitCollection } from './direct-collection-read.ts';
import { openTitleOrder } from './direct-collection-title.ts';
import { observeVisitorPairs } from './direct-collection-visitor.ts';

type Check = (ledger: CollectionSourceLedger, at: AuthoritativeTime) => Promise<void>;

/** One independently authorized turn. A missing structural head cannot create work
 * for the curator. Even an empty result or a change-only turn requires a fresh close. */
export async function openVisitorSource(
  input: CollectionInput,
  metadata: NativeCollectionMetadata,
  opening: CollectionSourceLedger,
  count: number,
  reauthorize: Check,
): Promise<VisitorCollectionSource> {
  const { actor, pool, access } = input;
  const sealed = metadata.authority === 'activated_output';
  if (
    !input.visitorOrder ||
    metadata.visibility === 'private' ||
    (!sealed && actor.kind === 'account' && actor.accountId === metadata.curatorAccountId)
  )
    unavailable();
  const curated = sealed ? null : ((await openCuratedReferences(input, metadata, opening)) ?? unavailable());
  const references = curated ?? (await openPublishedReferences(input, metadata, opening, count));
  const initial = opening.receipt();
  let closed = false;
  let titleState: 'unused' | 'busy' | 'open' | 'done' = 'unused';

  function visit<T>(
    allowance: WorkAllowance,
    operation: (ledger: CollectionSourceLedger, at: AuthoritativeTime) => Promise<T>,
  ) {
    if (closed || allowance.reservationId !== initial.reservationId) unavailable();
    return visitCollection(input, allowance, async (ledger, at) => {
      const result = await operation(ledger, at);
      return { result, work: ledger.receipt() };
    });
  }

  function profile(reader: OrderedCollectionReader, at: AuthoritativeTime) {
    const roles = collectionBatchProfile(
      reader,
      source,
      accessRoot(access),
      actor,
      pool,
      Date.parse(authoritativeTimeValue(at)),
    );
    if (roles === undefined) unavailable();
    return roles;
  }

  function width(
    requested: number,
    reader: OrderedCollectionReader,
    at: AuthoritativeTime,
    ledger: CollectionSourceLedger,
    title = false,
  ) {
    if (!Number.isSafeInteger(requested) || requested < 1 || requested > ORDINARY_COLLECTION_PAGE_LIMIT) unavailable();
    const roles = profile(reader, at);
    // Leave room for a late 100-key intersection, the second source and viewer cuts,
    // store and both disclosure packets. Dispatch still pays actual work on every axis.
    const rolePoints = roles?.work.nativePoints ?? 0;
    const closingReader = actor.kind === 'anonymous' ? 0 : 9 + 3 + rolePoints + 3 * (roles?.active.length ?? 0);
    const lateChanges = 12 + 8 + (sealed ? 3 : 2) * ORDINARY_COLLECTION_PAGE_LIMIT;
    const observations = 2 * (actor.kind === 'anonymous' ? 1 : 7 + rolePoints);
    // A title turn may have to reserve one private spill slot. Each raw step
    // needs four seeks instead of a reference plus an order insertion.
    const fixed = initial.used.nativePoints + closingReader + lateChanges + observations + 32 + (title ? 264 : 0);
    const perPair = (title ? 4 : 1 + 7) + 2 + 4 * (6 + (roles?.probeCount ?? 0));
    const limit = Math.min(requested, Math.floor((ledger.allowance().remaining.nativePoints - fixed) / perPair));
    if (limit < 1) unavailable();
    return limit;
  }

  async function titles(format: string, allowance: WorkAllowance) {
    if (!curated || titleState !== 'unused') unavailable();
    titleState = 'busy';
    const { result: order, work } = await visit(allowance, (ledger) =>
      openTitleOrder(input, metadata, curated.pinned, format, ledger),
    );
    if (!order) {
      titleState = 'done';
      return { index: null, work };
    }
    titleState = 'open';
    const index: CollectionTitleIndex = {
      digest: order.digest,
      lineage: order.lineage,
      stamp: order.stamp,
      async advance(start, requested, allowance, reader) {
        if (titleState !== 'open') unavailable();
        titleState = 'busy';
        const { result, work } = await visit(allowance, async (ledger, at) => {
          const page = await order.range(ledger, start, width(requested, reader, at, ledger, true));
          const readable = await observeVisitorPairs(input, ledger, at, page.rows, source, reader);
          return page.settle(readable);
        });
        titleState = 'open';
        return { ...result, work };
      },
      async close(allowance) {
        if (titleState !== 'open') unavailable();
        titleState = 'busy';
        const { work } = await visit(allowance, order.close);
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
      const { result, work } = await visit(allowance, async (ledger, at) => {
        const page = await references.range(ledger, after, width(requested, reader, at, ledger));
        const readable = await observeVisitorPairs(input, ledger, at, page.rows, source, reader);
        return page.settle(readable);
      });
      return { ...result, work };
    },
    async prove(witnesses, allowance, reader) {
      const { work } = await visit(allowance, async (ledger, at) => {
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
      const { result, work } = await visit(allowance, async (ledger) => {
        if (!Array.isArray(ids) || ids.length > 100 || ids.some((id) => routeOf(id) === null)) unavailable();
        return ids.length ? references.affected(ledger, [...new Set(ids)]) : false;
      });
      return { affected: result, work };
    },
    async close(allowance) {
      if (titleState === 'open' || titleState === 'busy') unavailable();
      const closing = visit(allowance, async (ledger, at) => {
        await reauthorize(ledger, at);
        const current = await references.head(ledger);
        if (!current) unavailable();
        if (current.digest !== references.pinned.digest) throw new ProblemError('stale_cursor');
      });
      closed = true;
      return (await closing).work;
    },
  };
  return Object.freeze(source);
}
