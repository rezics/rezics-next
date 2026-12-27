/** Request-local access to the committed curated population. The episode retains keys only.
 * Search fences changes to off-page disclosure and predicate/order inputs across requests. */
import { isDeepStrictEqual } from 'node:util';
import type { PoolClient } from 'pg';
import { ApprovalIdentityDeniedError, verifiedBearerExpiry } from '../access/approved-identity.ts';
import { privateSubjectReader } from '../access/private-subject-reader.ts';
import { commandTime, type AuthoritativeTime } from '../command/command.ts';
import { currentOperationalResources, type OperationalTransaction } from '../command/operational.ts';
import { jsonParameter } from '../database/json.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { identityScopeAddress } from '../semantic/identity-scoped-observations.ts';
import { observePrivateSubjectDisclosure } from '../semantic/private-subject-disclosure.ts';
import { accessRoot } from './access-port.ts';
import { nativeSourceIdentity, observedBasis } from './canonical-source-store.ts';
import { unbuiltCollectionSource, type UnbuiltCollectionSource } from './canonical-source-wake.ts';
import { type CollectionSourceLedger, NativeCollectionWork } from './collection-native-work.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import { authorizeNativeCollectionMetadata, type NativeCollectionMetadata } from './collection-source-native.ts';
import type { LibraryAccountActor, WorkAllowance } from './contract/index.ts';
import type { CollectionWitness, OrderedCollectionSource } from './contract/ordered-collection.ts';
import affected from './direct-collection-affected.sql';
import cut from './direct-collection-cut.sql';
import { collectionPoints, resumeCollection, settleCollection } from './direct-collection-groups.ts';
import points from './direct-collection-points.sql';
import { digest, readableSupport, unavailable } from './direct-collection-proof.ts';
import range from './direct-collection-range.sql';
import { type CollectionInput, observeAnchors, visitCollection } from './direct-collection-read.ts';
import { nativeSourceFence } from './native-source-fence.ts';

type Owner = CollectionInput & { actor: LibraryAccountActor };
type Guard = (tx: OperationalTransaction, actor: LibraryAccountActor, collectionId: string) => Promise<void>;
const guards = new WeakMap<OrderedCollectionSource, Guard>();

/** The request transaction already holds command authorization and fences the owner.
 * Its caller accounts for the one locked cut statement in the same write budget. */
export async function guardOrderedCollectionSource(
  source: OrderedCollectionSource,
  tx: OperationalTransaction,
  actor: LibraryAccountActor,
  collectionId: string,
): Promise<void> {
  const guard = guards.get(source);
  if (!guard) unavailable();
  await guard(tx, actor, collectionId);
}

function requireReader({ pool, actor, access, deadline }: Owner) {
  if (Date.now() >= deadline) unavailable();
  try {
    verifiedBearerExpiry(accessRoot(access), actor, { pool, deadline });
  } catch (error) {
    if (error instanceof ApprovalIdentityDeniedError) throw new ProblemError('not_found');
    throw error;
  }
}

type Head = {
  generation: string;
  basis: unknown;
  captureId: string;
  committedRevision: string;
  emptyInverse: boolean;
};
const cutCost = { nativePoints: 9, nativeRows: 32, emptySeeks: 2, statements: 1, bytes: 12288 };
const lockCut = cut.sql.trimEnd().replace(/;$/, '') + ' FOR SHARE OF c,p,a,h,g,s,i';

async function readHead(
  client: Pick<PoolClient, 'query'>,
  metadata: NativeCollectionMetadata,
  actor: LibraryAccountActor,
  lock: boolean,
) {
  const identity = nativeSourceIdentity(metadata);
  const key = { source: { kind: 'library', identity }, scopeId: 'collection-source' } as const;
  const address = identityScopeAddress(key);
  const values = nativeQueryValues(cut, {
    route: metadata.route,
    collection_id: metadata.collectionId,
    owner_id: actor.accountId,
    visibility: metadata.visibility,
    source_generation: metadata.sourceGeneration,
    revision: metadata.revision,
    incarnation: metadata.incarnation,
    epoch: metadata.stamp.epoch,
    source_fence: nativeSourceFence(metadata),
    source_key: address.source,
    scope_id: address.scope,
    identity: jsonParameter(identity),
  });
  const row = (await client.query<Head>(lock ? lockCut : cut.sql, values)).rows[0];
  if (!row) return null;
  if (!row.captureId || !row.committedRevision || !row.generation) unavailable();
  const basis = observedBasis(metadata, {
    key,
    captureId: row.captureId,
    committedRevision: BigInt(row.committedRevision),
  });
  if (!isDeepStrictEqual(row.basis, basis)) return null;
  return {
    generation: row.generation,
    emptyInverse: row.emptyInverse,
    digest: digest([
      metadata.collectionId,
      metadata.stamp.epoch,
      metadata.revision,
      metadata.visibility,
      row.generation,
      basis.digest,
      actor.accountId,
      actor.clientId,
      actor.requestedBy,
      actor.authnEpoch,
      actor.scopes,
    ]),
  };
}

async function disclosure(
  input: Owner,
  ledger: CollectionSourceLedger,
  at: AuthoritativeTime,
  rows: readonly CollectionWitness[],
  emptyInverse: boolean,
) {
  if (!rows.length) return [];
  const { pool, actor, deadline } = input;
  const access = accessRoot(input.access);
  if (emptyInverse && privateSubjectReader(access, actor, pool)) {
    const work = new NativeCollectionWork(ledger.allowance(), deadline);
    try {
      const result = await observePrivateSubjectDisclosure(
        { pool, actor, ownerId: actor.accountId, access, deadline, work },
        rows,
        at,
      );
      if (result.status !== 'complete' || result.decisions.length !== rows.length) unavailable();
      return result.decisions.map((decision) => decision.state === 'disclosed');
    } finally {
      ledger.take(work.receipt());
    }
  }
  const ids = [...new Set(rows.flatMap(({ original, terminal }) => [original, terminal]))];
  const anchors = await observeAnchors(input, ledger, at, ids);
  return rows.map((row) => readableSupport(row, anchors));
}

export async function openOrderedSource(
  input: Owner,
  metadata: NativeCollectionMetadata,
  opening: CollectionSourceLedger,
): Promise<OrderedCollectionSource | UnbuiltCollectionSource> {
  const { pool, actor, collectionId, deadline } = input;
  const route = metadata.route;
  if (
    metadata.authority !== 'curated' ||
    actor.accountId !== metadata.curatorAccountId ||
    metadata.collectionId !== collectionId ||
    routeOf(actor.accountId) !== route
  )
    unavailable();
  requireReader(input);
  const connection = <T>(read: (client: PoolClient) => Promise<T>) =>
    withCollectionReadConnection(pool, deadline, read);
  const head = (ledger: CollectionSourceLedger) =>
    ledger.bounded(cutCost, () => connection((client) => readHead(client, metadata, actor, false)));
  const pinned = await head(opening);
  if (!pinned) return unbuiltCollectionSource(input, metadata, opening.receipt(), () => requireReader(input));
  const ref = { route, collection_id: collectionId, generation: pinned.generation };
  const current = (observed: typeof pinned | null) => {
    requireReader(input);
    if (!observed) unavailable();
    if (observed.digest !== pinned.digest) throw new ProblemError('stale_cursor');
  };

  async function visit<T>(
    allowance: WorkAllowance,
    operation: (ledger: CollectionSourceLedger, at: AuthoritativeTime) => Promise<T>,
  ) {
    return visitCollection(input, allowance, async (ledger, at) => {
      requireReader(input);
      const { authorized } = await ledger.run((remaining) =>
        authorizeNativeCollectionMetadata(pool, metadata, {
          actor,
          access: input.access,
          at,
          deadline,
          allowance: remaining,
        }),
      );
      if (!authorized) throw new ProblemError('not_found');
      const result = await operation(ledger, at);
      current(await head(ledger));
      return { result, work: ledger.receipt() };
    });
  }

  const source: OrderedCollectionSource = {
    digest: pinned.digest,
    work: opening.receipt(),
    async advance(after, limit, allowance) {
      const { result, work } = await visit(allowance, async (ledger, at) => {
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) unavailable();
        const start = resumeCollection(after, pinned.digest, route);
        const rows = await ledger.bounded(
          {
            candidateKeys: limit,
            nativeRows: 8 + 8 * limit,
            nativePoints: 1 + limit,
            witnessKeys: limit,
            emptySeeks: 1,
            statements: 1,
            bytes: Buffer.byteLength(range.sql) + 512 + 512 * limit,
          },
          () =>
            connection((client) =>
              nativeSourceQuery(client, range, {
                ...ref,
                limit,
                terminal: start?.terminal ?? null,
                original: start?.original ?? null,
                occurrence: start?.occurrence ?? null,
              }),
            ),
          (page) => ({ candidateKeys: page.length, witnessKeys: page.length, emptySeeks: Number(!page.length) }),
        );
        const readable = await disclosure(input, ledger, at, rows, pinned.emptyInverse);
        return settleCollection(pinned.digest, route, start, limit, rows, readable);
      });
      return { ...result, work };
    },
    async prove(witnesses, allowance) {
      const { work } = await visit(allowance, async (ledger, at) => {
        const keys = collectionPoints(witnesses, route);
        if (!keys.length) return;
        const n = keys.length;
        const present = await ledger.bounded(
          {
            nativeRows: 8 + 8 * n,
            nativePoints: 2 * n,
            witnessKeys: n,
            emptySeeks: 1,
            statements: 1,
            bytes: Buffer.byteLength(points.sql) + 512 + 384 * n,
          },
          () =>
            connection((client) =>
              nativeSourceQuery(client, points, {
                ...ref,
                terminals: keys.map((k) => k.terminal),
                originals: keys.map((k) => k.original),
                occurrences: keys.map((k) => k.occurrence),
              }),
            ),
        );
        const supported = new Set(present.map((point) => point.terminal));
        if (supported.size !== n || keys.some((key) => !supported.has(key.terminal)))
          throw new ProblemError('stale_cursor');
        const readable = await disclosure(input, ledger, at, keys, pinned.emptyInverse);
        if (!readable.every(Boolean)) throw new ProblemError('stale_cursor');
      });
      return work;
    },
    async affected(ids, allowance) {
      const { result, work } = await visit(allowance, async (ledger) => {
        if (!Array.isArray(ids) || ids.length > 100 || ids.some((id) => routeOf(id) === null)) unavailable();
        const keys = [...new Set(ids)];
        if (!keys.length) return false;
        const n = keys.length;
        const match = await ledger.bounded(
          {
            nativeRows: 8 + 8 * n,
            nativePoints: 2 * n,
            witnessKeys: n,
            emptySeeks: 1,
            statements: 1,
            bytes: Buffer.byteLength(affected.sql) + 512 + 64 * n,
          },
          () => connection((client) => nativeSourceQuery(client, affected, { ...ref, ids: keys })),
        );
        if (typeof match?.affected !== 'boolean') unavailable();
        return match.affected;
      });
      return { affected: result, work };
    },
  };
  guards.set(source, async (tx, reader, id) => {
    const live = currentOperationalResources(tx);
    if (
      reader !== actor ||
      id !== collectionId ||
      live.pool !== pool ||
      live.mode !== 'request' ||
      live.partition !== partitionOf(route) ||
      !live.accounts.includes(actor.accountId) ||
      !commandTime(tx)
    )
      unavailable();
    requireReader(input);
    current(await readHead(tx, metadata, actor, true));
  });
  return Object.freeze(source);
}
