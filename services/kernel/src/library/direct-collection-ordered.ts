/** Request-local access to the committed curated population. The episode retains keys only.
 * Search fences changes to off-page disclosure and predicate/order inputs across requests. */
import { isDeepStrictEqual } from 'node:util';
import type { PoolClient } from 'pg';
import { ApprovalIdentityDeniedError, verifiedBearerExpiry } from '../access/adapters/collection-reader.ts';
import { collectionBatchProfile, collectionViewerPoint } from '../access/collection-reader-cut.ts';
import { systemClock } from '../clock.ts';
import { authoritativeTimeValue, commandTime, type AuthoritativeTime } from '../command/command.ts';
import { currentOperationalResources, type OperationalTransaction } from '../command/operational.ts';
import { jsonParameter } from '../database/json.ts';
import { nativeQueryValues, nativeSourceQuery } from '../database/native-source-query.ts';
import { ProblemError } from '../http/problem-error.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { identityScopeAddress } from '../semantic/identity-scoped-observations.ts';
import { observePrivateSubjectDisclosure } from '../semantic/private-subject-disclosure.ts';
import { accessRoot } from './access-port.ts';
import { nativeSourceIdentity, observedBasis } from './canonical-source-store.ts';
import { unbuiltCollectionSource } from './canonical-source-wake.ts';
import { type CollectionSourceLedger, NativeCollectionWork } from './collection-native-work.ts';
import { withCollectionReadConnection } from './collection-read-connection.ts';
import { authorizeNativeCollectionMetadata, type NativeCollectionMetadata } from './collection-source-native.ts';
import {
  ORDINARY_COLLECTION_PAGE_LIMIT,
  type CollectionWitness,
  type LibraryAccountActor,
  type OrderedCollectionReader,
  type OrderedCollectionSource,
  type WorkAllowance,
} from './contract/index.ts';
import affected from './direct-collection-affected.sql';
import cut from './direct-collection-cut.sql';
import { collectionPoints, resumeCollection, settleCollection } from './direct-collection-groups.ts';
import points from './direct-collection-points.sql';
import { digest, unavailable } from './direct-collection-proof.ts';
import range from './direct-collection-range.sql';
import { type CollectionInput, visitCollection } from './direct-collection-read.ts';
import { nativeSourceFence } from './native-source-fence.ts';

type Owner = CollectionInput & { actor: LibraryAccountActor };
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
};
const cutCost = { nativePoints: 8, nativeRows: 32, emptySeeks: 1, statements: 1, bytes: 12288 };
const lockCut = cut.sql.trimEnd().replace(/;$/, '') + ' FOR SHARE OF c,p,a,h,g,s,i';

async function readHead(
  client: Pick<PoolClient, 'query'>,
  metadata: NativeCollectionMetadata,
  actor: CollectionInput['actor'],
  lock: boolean,
) {
  const identity = nativeSourceIdentity(metadata);
  const key = { source: { kind: 'library', identity }, scopeId: 'collection-source' } as const;
  const address = identityScopeAddress(key);
  const values = nativeQueryValues(cut, {
    route: metadata.route,
    collection_id: metadata.collectionId,
    owner_id: metadata.curatorAccountId ?? unavailable(),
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
    values,
    basis,
    captureId: row.captureId,
    committedRevision: row.committedRevision,
    generation: row.generation,
    digest: digest([
      metadata.collectionId,
      metadata.stamp.epoch,
      metadata.revision,
      metadata.visibility,
      row.generation,
      basis.digest,
      ...(actor.kind === 'account'
        ? [actor.accountId, actor.clientId, actor.requestedBy, actor.authnEpoch, [...new Set(actor.scopes)].sort()]
        : [null]),
    ]),
  };
}

async function disclosure(
  input: Owner,
  ledger: CollectionSourceLedger,
  at: AuthoritativeTime,
  rows: readonly CollectionWitness[],
  reader: OrderedCollectionReader,
  source: OrderedCollectionSource,
) {
  if (!rows.length) return [];
  const { pool, actor, deadline } = input;
  const access = accessRoot(input.access);
  if (!reader) unavailable();
  const work = new NativeCollectionWork(ledger.allowance(), deadline);
  try {
    const result = await observePrivateSubjectDisclosure(
      { pool, actor, ownerId: actor.accountId, access, deadline, work, ordered: { reader, source } },
      rows,
      at,
    );
    if (result.status !== 'complete' || result.decisions.length !== rows.length) unavailable();
    return result.decisions.map((decision) => decision.state === 'disclosed');
  } finally {
    ledger.take(work.receipt());
  }
}

/** The curator selects structural custody only. Both readers use the same complete
 * cut, live occurrence probes and change indexes. No owner opening is issued here. */
export async function openCuratedReferences(
  input: CollectionInput,
  metadata: NativeCollectionMetadata,
  opening: CollectionSourceLedger,
) {
  const { pool, actor, collectionId, deadline } = input;
  const route = metadata.route;
  if (
    metadata.authority !== 'curated' ||
    metadata.collectionId !== collectionId ||
    routeOf(collectionId) !== route ||
    !metadata.curatorAccountId ||
    routeOf(metadata.curatorAccountId) !== route
  )
    unavailable();
  const connection = <T>(read: (client: PoolClient) => Promise<T>) =>
    withCollectionReadConnection(pool, deadline, read);
  const head = (ledger: CollectionSourceLedger) =>
    ledger.bounded(cutCost, () => connection((client) => readHead(client, metadata, actor, false)));
  const pinned = await head(opening);
  if (!pinned) return null;
  const ref = { route, collection_id: collectionId, generation: pinned.generation };
  return {
    pinned,
    head,
    async range(ledger: CollectionSourceLedger, after: string | null, limit: number) {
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
      return {
        rows,
        settle: (readable: readonly boolean[]) => settleCollection(pinned.digest, route, start, limit, rows, readable),
      };
    },
    async prove(ledger: CollectionSourceLedger, keys: readonly CollectionWitness[]) {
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
    },
    async affected(ledger: CollectionSourceLedger, keys: string[]) {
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
    },
  };
}

export async function openOrderedSource(
  input: Owner,
  metadata: NativeCollectionMetadata,
  opening: CollectionSourceLedger,
) {
  const { pool, actor, collectionId, deadline } = input;
  const route = metadata.route;
  if (
    metadata.authority !== 'curated' ||
    actor.accountId !== metadata.curatorAccountId ||
    metadata.collectionId !== collectionId ||
    routeOf(collectionId) !== route ||
    routeOf(actor.accountId) !== route
  )
    unavailable();
  requireReader(input);
  const references = await openCuratedReferences(input, metadata, opening);
  if (!references) return unbuiltCollectionSource(input, metadata, opening.receipt(), () => requireReader(input));
  const { pinned, head } = references;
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

  function profile(reader: OrderedCollectionReader, at: AuthoritativeTime) {
    const roles = collectionBatchProfile(
      reader,
      source,
      accessRoot(input.access),
      actor,
      pool,
      Date.parse(authoritativeTimeValue(at)),
    );
    if (roles === undefined) unavailable();
    return roles;
  }

  const source: OrderedCollectionSource = {
    digest: pinned.digest,
    work: opening.receipt(),
    async advance(after, requested, allowance, reader) {
      const { result, work } = await visit(allowance, async (ledger, at) => {
        if (!Number.isSafeInteger(requested) || requested < 1 || requested > ORDINARY_COLLECTION_PAGE_LIMIT)
          unavailable();
        const roles = profile(reader, at);
        let limit = requested;
        if (roles) {
          // Size only the raw advance. Budget for prove and a late intersection at the
          // observed authority price, two disclosures, closing coverage and owner commit.
          // Every operation still charges actual work. A full funded range is never EOF.
          const visitPoints = ledger.receipt().used.nativePoints + cutCost.nativePoints;
          const closingReader = 9 + 3 + roles.work.nativePoints + 3 * roles.active.length;
          const lateChanges = 12 + 8 + visitPoints + 2 * ORDINARY_COLLECTION_PAGE_LIMIT;
          const commit = 13 + 12;
          const observations = 2 * (7 + roles.work.nativePoints);
          const fixed = 1 + cutCost.nativePoints + visitPoints + observations + closingReader + lateChanges + commit;
          // Range, two support points, store and two endpoints in both observations.
          const perPair = 1 + 2 + 7 + 4 * (6 + roles.probeCount);
          limit = Math.min(requested, Math.floor((ledger.allowance().remaining.nativePoints - fixed) / perPair));
          if (limit < 1) unavailable();
        }
        const page = await references.range(ledger, after, limit);
        const readable = await disclosure(input, ledger, at, page.rows, reader, source);
        return page.settle(readable);
      });
      return { ...result, work };
    },
    async prove(witnesses, allowance, reader) {
      const { work } = await visit(allowance, async (ledger, at) => {
        const keys = collectionPoints(witnesses, route);
        profile(reader, at);
        if (!keys.length) return;
        await references.prove(ledger, keys);
        const readable = await disclosure(input, ledger, at, keys, reader, source);
        if (!readable.every(Boolean)) throw new ProblemError('stale_cursor');
      });
      return work;
    },
    async affected(ids, allowance) {
      const { result, work } = await visit(allowance, async (ledger) => {
        if (!Array.isArray(ids) || ids.length > 100 || ids.some((id) => routeOf(id) === null)) unavailable();
        const keys = [...new Set(ids)];
        if (!keys.length) return false;
        return references.affected(ledger, keys);
      });
      return { affected: result, work };
    },
  };
  const collection = { incarnation: metadata.incarnation, generation: metadata.sourceGeneration };
  async function lock(tx: OperationalTransaction, missing: () => Promise<void>) {
    const live = currentOperationalResources(tx);
    if (
      live.pool !== pool ||
      live.mode !== 'request' ||
      live.partition !== partitionOf(route) ||
      !live.accounts.includes(actor.accountId) ||
      !commandTime(tx)
    )
      unavailable();
    requireReader(input);
    const locked = await readHead(tx, metadata, actor, true);
    if (!locked) await missing();
    current(locked);
    return collection;
  }

  // This is an operand for a new native observation. Never lend the opening snapshot.
  function cursorReader(cut?: OrderedCollectionReader) {
    requireReader(input);
    const now = (input.clock ?? systemClock)().getTime();
    return collectionViewerPoint(accessRoot(input.access), actor, pool, source, now, cut) ?? unavailable();
  }
  return { source: Object.freeze(source), lock, cursorReader, pinned, collection };
}

export type OrderedOpening = Exclude<Awaited<ReturnType<typeof openOrderedSource>>, { kind: 'unbuilt' }>;
