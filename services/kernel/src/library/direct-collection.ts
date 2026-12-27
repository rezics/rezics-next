/** Both paths start with the same current Collection authority. Direct reads repeat the complete
 * observation at close. Only owner overflow can open an ordered request. */
import type { AuthoritativeTime } from '../command/command.ts';
import { visitorDisclosure } from './direct-collection-visitor.ts';
import type { UnbuiltCollectionSource } from './canonical-source-wake.ts';
import { openOrderedSource, type OrderedOpening } from './direct-collection-ordered.ts';
import { observeAnchors, visitCollection, type CollectionInput as Input } from './direct-collection-read.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { readSelectedPublicIdentityOutput } from '../semantic/identity-public-output-capture.ts';
import { CollectionSourceLedger, NativeCollectionWork } from './collection-native-work.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import { requireCanonicalGeneration } from './collection-source.ts';
import {
  authorizeNativeCollectionMetadata,
  readNativeCollectionMetadata,
  type NativeCollectionMetadata,
} from './collection-source-native.ts';
import type { CollectionPopulation, CompleteCollectionPopulation, WorkAllowance } from './contract/index.ts';
import admission from './direct-collection-admission.sql';
import supports from './direct-collection-supports.sql';
import { requireLibraryDomain } from './domain-binding.ts';
import { readPublicDisclosureRows } from './public-collection-members.ts';
import {
  admitPopulation,
  completeCollection,
  curatedSupports,
  digest,
  eligiblePopulation,
  publishedSupports,
  unavailable,
  visitorWindow,
} from './direct-collection-proof.ts';

// Only the authorized owner branch below may issue a turn. The Source constructor,
// a copied actor or an equal digest cannot transfer that admission to another request.
type Reader = Pick<Input, 'pool' | 'access' | 'clock' | 'actor' | 'collectionId' | 'deadline'>;
const openings = new WeakMap<OrderedOpening['source'], { reader: Reader; opening: OrderedOpening }>();

export function takeOrderedOpening(request: Reader & { source: OrderedOpening['source']; reservationId: string }) {
  const bound = openings.get(request.source);
  if (!bound) unavailable();
  const { reader } = bound;
  if (
    !request.reservationId ||
    bound.opening.source.work.reservationId !== request.reservationId ||
    reader.actor !== request.actor ||
    reader.pool !== request.pool ||
    reader.access !== request.access ||
    reader.clock !== request.clock ||
    reader.deadline !== request.deadline ||
    reader.collectionId !== request.collectionId ||
    Date.now() >= reader.deadline
  )
    unavailable();
  openings.delete(request.source);
  return bound.opening;
}

async function curated(
  input: Input,
  ledger: CollectionSourceLedger,
  metadata: NativeCollectionMetadata,
  count: number,
) {
  const { pool, deadline, collectionId } = input;
  const state = await requireCanonicalGeneration(pool, metadata, deadline, ledger);
  const limit = count + 1;
  const rows = await ledger.bounded(
    {
      candidateKeys: limit,
      nativeRows: 16 + 10 * limit,
      nativePoints: 4 + limit,
      witnessKeys: limit,
      emptySeeks: 2 + limit,
      statements: 1,
      bytes: Buffer.byteLength(supports.sql) + 512 + 512 * limit,
    },
    () =>
      withCollectionReadConnection(pool, deadline, (client) =>
        nativeSourceQuery(client, supports, {
          route: metadata.route,
          collection_id: collectionId,
          revision: metadata.revision,
          generation: state.generation,
          source_generation: metadata.sourceGeneration,
          limit,
        }),
      ),
    (rows) => ({
      candidateKeys: rows[0]?.occurrence === null ? 0 : Math.min(limit, rows.length),
      // A non-Subject bypasses the reference lookup. An empty ordinal seek still counts.
      emptySeeks:
        2 +
        Math.min(
          limit,
          rows.filter((row) => row.occurrence === null || (row.original !== null && row.terminal === null)).length,
        ),
    }),
  );
  return {
    source: digest([state.generation, state.basis.digest, metadata.revision]),
    supports: curatedSupports(rows, state.generation, count),
  };
}

async function published(
  input: Input,
  ledger: CollectionSourceLedger,
  metadata: NativeCollectionMetadata,
  count: number,
  expanded: boolean,
) {
  const { pool, deadline, collectionId } = input;
  const native = requireLibraryDomain().nativePublicOutput;
  if (!native) unavailable();
  const page = await ledger.run((allowance) =>
    readSelectedPublicIdentityOutput(
      pool,
      {
        collectionId,
        sourceGeneration: metadata.sourceGeneration,
        accountFree: metadata.curatorAccountId === null,
        after: null,
        limit: count,
        ...(expanded && { visitorLimit: count + 1 }),
      },
      { deadline, allowance },
      native,
    ),
  );
  if (page.status === 'changed') throw new ProblemError('stale_cursor');
  if (page.status !== 'ready' || page.more || page.rows.length !== count) unavailable();
  if (page.generation !== metadata.outputGeneration || page.epoch !== metadata.stamp.epoch)
    throw new ProblemError('stale_cursor');
  const work = new NativeCollectionWork(ledger.allowance(), deadline);
  try {
    const rows = await readPublicDisclosureRows(pool, deadline, metadata.route, collectionId, page, work);
    return {
      source: digest([page.generation, page.digest, page.epoch, metadata.outputPublication]),
      supports: publishedSupports(page.rows, rows),
    };
  } finally {
    ledger.take(work.receipt());
  }
}

async function observeSource(
  input: Input,
  ledger: CollectionSourceLedger,
  at: AuthoritativeTime,
  allowOrdered: boolean,
) {
  const { pool, deadline, access, actor, collectionId, limit } = input;
  const route = routeOf(collectionId);
  if (route === null) throw new ProblemError('not_found');
  const { metadata } = await ledger.run((allowance) =>
    readNativeCollectionMetadata(pool, { route, collectionId }, { deadline, allowance }),
  );
  if (!metadata || metadata.state !== 'active') throw new ProblemError('not_found');
  const { authorized } = await ledger.run((allowance) =>
    authorizeNativeCollectionMetadata(pool, metadata, { actor, access, at, deadline, allowance }),
  );
  if (!authorized) throw new ProblemError('not_found');
  if (metadata.createdAt === null) throw new ProblemError('unsupported_query');
  const curator = metadata.curatorAccountId;
  // A published selection has no private-owner shortcut. Even its curator reads the
  // same selected output and must authorize every restored supporting original.
  const sealed = metadata.authority === 'activated_output';
  const visitorLimit =
    metadata.visibility !== 'private' &&
    (sealed || (metadata.authority === 'curated' && (actor.kind === 'anonymous' || actor.accountId !== curator)))
      ? visitorWindow(input.visitorLimit, input.allowance.remaining.candidateKeys, sealed)
      : 0;
  const viewer = visitorLimit && actor.kind === 'account' ? actor.accountId : null;
  const current = await ledger.bounded(
    {
      nativePoints: viewer ? 5 : 3,
      nativeRows: viewer ? 16 : 8,
      emptySeeks: viewer ? 4 : 2,
      statements: 1,
      bytes: Buffer.byteLength(admission.sql) + 512,
    },
    () =>
      withCollectionReadConnection(pool, deadline, (client) =>
        nativeSourceQuery(client, admission, {
          route,
          collection_id: collectionId,
          source_generation: metadata.sourceGeneration,
          revision: metadata.revision,
          incarnation: metadata.incarnation,
          viewer_id: viewer,
          viewer_route: viewer ? routeOf(viewer) : null,
          curator_id: curator,
          curator_route: curator ? routeOf(curator) : null,
        }),
      ),
  );
  if (!current) throw new ProblemError('stale_cursor');
  const owner = actor.kind === 'account' && actor.accountId === curator && routeOf(actor.accountId) === route;
  const { manual, count, overflow, expanded } = admitPopulation(
    metadata,
    current,
    limit,
    allowOrdered && owner,
    visitorLimit,
  );
  const disclosure = count < visitorLimit ? visitorDisclosure(input, current.emptyInverse) : undefined;
  if (expanded && !disclosure) throw new ProblemError('unsupported_query');
  if (disclosure && count * 2 + Number(sealed) > ledger.allowance().remaining.candidateKeys)
    throw new ProblemError('unsupported_query');
  if (overflow && actor.kind === 'account') {
    const reader = { ...input, actor };
    const opening = await openOrderedSource(reader, metadata, ledger);
    if ('kind' in opening) return { ordered: opening };
    openings.set(opening.source, { reader, opening });
    return { ordered: opening.source };
  }
  const population = manual
    ? await curated(input, ledger, metadata, count)
    : await published(input, ledger, metadata, count, !!expanded);
  return {
    source: digest([
      collectionId,
      actor.kind === 'account'
        ? [actor.accountId, actor.clientId, actor.requestedBy, actor.authnEpoch, [...new Set(actor.scopes)].sort()]
        : null,
      metadata.incarnation,
      metadata.stamp.epoch,
      metadata.sourceGeneration,
      metadata.visibility,
      metadata.authority,
      population.source,
    ]),
    supports: population.supports,
    disclosure,
    expanded,
  };
}

async function observe(input: Input, allowance: WorkAllowance, allowOrdered: boolean) {
  return visitCollection(input, allowance, async (ledger, at) => {
    const observation = await observeSource(input, ledger, at, allowOrdered);
    if (observation.ordered) return observation;
    const population = observation.disclosure
      ? await observation.disclosure(observation, ledger, at)
      : eligiblePopulation(
          observation,
          await observeAnchors(input, ledger, at, [
            ...new Set(observation.supports.flatMap(({ original, terminal }) => [original, terminal])),
          ]),
        );
    return {
      direct: {
        ...population,
        ...(observation.expanded && { expanded: observation.expanded }),
        work: ledger.receipt(),
      },
    };
  });
}

function repeat(input: Input) {
  return async (allowance: WorkAllowance) => {
    const result = await observe(input, allowance, false);
    return 'direct' in result ? result.direct : unavailable();
  };
}

export function readCompleteCollection(input: Input): Promise<CompleteCollectionPopulation> {
  return completeCollection(input.allowance, repeat(input));
}

/** Only a count overflow on the authorized owner path can select derived work. */
export async function readCollectionPopulation(
  request: Input,
): Promise<CollectionPopulation | UnbuiltCollectionSource> {
  const input = { ...request };
  const sample = await observe(input, input.allowance, true);
  if ('ordered' in sample) {
    if ('kind' in sample.ordered) return sample.ordered;
    return { kind: 'ordered', source: sample.ordered };
  }
  return { kind: 'direct', population: await completeCollection(input.allowance, repeat(input), sample.direct) };
}
