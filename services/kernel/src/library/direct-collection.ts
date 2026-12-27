/** All paths start with current Collection authority. Only a verified owner overflow
 * can open Members. A visitor range has no owner write or wake capability. */
import { isDeepStrictEqual } from 'node:util';
import type { AuthoritativeTime } from '../command/command.ts';
import { visitorDisclosure } from './direct-collection-visitor.ts';
import type { UnbuiltCollectionSource } from './canonical-source-wake.ts';
import { openOrderedSource, type OrderedOpening } from './direct-collection-ordered.ts';
import { openGuestCollection } from './direct-collection-guest.ts';
import {
  observeAnchors,
  withCollectionLedger,
  withCollectionTime,
  type CollectionInput as Input,
} from './direct-collection-read.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import type { CollectionSourceLedger } from './collection-native-work.ts';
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
import { published } from './direct-collection-output.ts';
import { openVisitorSource } from './direct-collection-ranges.ts';
import {
  admitPopulation,
  completeCollection,
  curatedSupports,
  digest,
  eligiblePopulation,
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

async function readAuthority(input: Input, ledger: CollectionSourceLedger, at: AuthoritativeTime) {
  const { pool, deadline, access, actor, collectionId } = input;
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
  return { metadata, current, visitorLimit, sealed };
}

async function observeSource(
  input: Input,
  ledger: CollectionSourceLedger,
  at: AuthoritativeTime,
  allowOrdered: boolean,
) {
  const { actor, collectionId, limit } = input;
  const { metadata, current, visitorLimit, sealed } = await readAuthority(input, ledger, at);
  const owner =
    actor.kind === 'account' &&
    actor.accountId === metadata.curatorAccountId &&
    routeOf(actor.accountId) === metadata.route;
  const visit =
    allowOrdered &&
    input.visitorOrder === true &&
    metadata.visibility !== 'private' &&
    (sealed || (metadata.authority === 'curated' && !owner && !current.lostCurator && !!metadata.curatorAccountId));
  const { manual, count, overflow, expanded, visitor } = admitPopulation(
    metadata,
    current,
    limit,
    allowOrdered && owner,
    visitorLimit,
    visit,
  );
  const disclosure = !visitor && count < visitorLimit ? visitorDisclosure(input, current.emptyInverse) : undefined;
  // Realm members may need a role-bound cut even when the raw count would fit a simple visitor packet.
  if (visitor || (visit && expanded && !disclosure)) {
    const source = await openVisitorSource(input, metadata, ledger, count, async (closing, fresh) => {
      const { metadata: currentSource, current: status } = await readAuthority(input, closing, fresh);
      if (currentSource.visibility === 'private' || (status.lostCurator && currentSource.visibility !== 'public'))
        throw new ProblemError('not_found');
      if (
        currentSource.incarnation !== metadata.incarnation ||
        currentSource.visibility !== metadata.visibility ||
        currentSource.authority !== metadata.authority ||
        currentSource.sourceGeneration !== metadata.sourceGeneration ||
        currentSource.curatorAccountId !== metadata.curatorAccountId ||
        currentSource.revision !== metadata.revision ||
        currentSource.stamp.epoch !== metadata.stamp.epoch ||
        currentSource.outputGeneration !== metadata.outputGeneration ||
        !isDeepStrictEqual(currentSource.outputPublication, metadata.outputPublication) ||
        current.lostCurator !== status.lostCurator ||
        (manual && status.memberCount !== count)
      )
        throw new ProblemError('stale_cursor');
    });
    return { visitor: source };
  }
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
  return withCollectionLedger(input, allowance, async (ledger) => {
    const guest = allowOrdered && (await openGuestCollection(input, ledger));
    if (guest) {
      const source = await openVisitorSource(input, guest.metadata, ledger, guest.count, guest);
      return { kind: 'visitor' as const, source };
    }
    return withCollectionTime(input, ledger, async (ledger, at) => {
      const observation = await observeSource(input, ledger, at, allowOrdered);
      if (observation.visitor) return { kind: 'visitor' as const, source: observation.visitor };
      if (observation.ordered) {
        if ('kind' in observation.ordered) return observation.ordered;
        return { kind: 'ordered' as const, source: observation.ordered };
      }
      const population = observation.disclosure
        ? await observation.disclosure(observation, ledger, at)
        : eligiblePopulation(
            observation,
            await observeAnchors(input, ledger, at, [
              ...new Set(observation.supports.flatMap(({ original, terminal }) => [original, terminal])),
            ]),
          );
      return {
        kind: 'direct' as const,
        direct: {
          ...population,
          ...(observation.expanded && { expanded: observation.expanded }),
          work: ledger.receipt(),
        },
      };
    });
  });
}

function repeat(input: Input) {
  return async (allowance: WorkAllowance) => {
    const result = await observe(input, allowance, false);
    return result.kind === 'direct' ? result.direct : unavailable();
  };
}

export function readCompleteCollection(input: Input): Promise<CompleteCollectionPopulation> {
  return completeCollection(input.allowance, repeat(input));
}

/** A request-local visitor source never enters the owner opening registry. */
export async function readCollectionPopulation(
  request: Input,
): Promise<CollectionPopulation | UnbuiltCollectionSource> {
  const input = { ...request };
  const sample = await observe(input, input.allowance, true);
  if (sample.kind !== 'direct') return sample;
  return { kind: 'direct', population: await completeCollection(input.allowance, repeat(input), sample.direct) };
}
