import { memoizedValue } from '../memoized.ts';
import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { readGameGenreFilter, type FilterDocument, type GameGenreFilter } from '@rezics/filter';
import type { Pool } from 'pg';
import type { AuthoritativeTime } from '../command/command.ts';
import { ProblemError } from '../http/problem.ts';
import {
  createCollectionSource,
  type CollectionAliasProgress,
  type PreparedCollectionSource,
  type CollectionSourceEvidence,
} from '../library/collection-source.ts';
import type { WorkAllowance, WorkDimensions, WorkReceipt } from '../library/contract/work-dimensions.ts';
import {
  seekCanonicalSourceGroup,
  type CanonicalAllowance,
  type CanonicalWork,
} from '../library/canonical-source-store.ts';
import { createZoneCollectionWork, type ZoneCollectionWorkHost } from './collection-port.ts';
import { readNativeCollectionScopeIdentity } from '../library/collection-source-native.ts';
import type { Access, Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import { scopeAllowance } from '../search/scope-work.ts';
import { scopeWorkAxes, zeroScopeWork } from '../search/contract/index.ts';
import { createSearchScopeForService, type SearchService } from '../search/service-scope.ts';
import type {
  PreparedSearchScope,
  ScopeEvaluationProgress,
  ScopeNativeOrder,
  ScopeNameSortTuple,
  ScopeCollectionsSortTuple,
} from '../search/scope-source.ts';
import { resolvedGameGenreFilter } from '../search/game-genre.ts';
import { gameScopeBatch, gameScopeKind, gameScopeKinds, gameScopeType, openGameScope } from './game-scope.ts';

// Native observations contain bigint positions. Preserve their exact decimal value in commitments.
export const zoneDigest = (value: unknown) =>
  createHash('sha256')
    .update(
      canonicalize(
        JSON.parse(JSON.stringify(value, (_, item) => (typeof item === 'bigint' ? { bigint: item.toString() } : item))),
      )!,
    )
    .digest('hex');
export const zoneUnavailable = (): never => {
  throw new ProblemError('semantic_not_ready', { headers: { 'retry-after': '1' } });
};
export const zoneCursorFailure = (reason: 'expired' | 'invalid' | 'stale'): never => {
  throw new ProblemError(reason === 'invalid' ? 'invalid_cursor' : 'stale_cursor');
};
export type ZoneSources = {
  scopes: readonly string[];
  mounts: readonly string[];
  releaseDigest: string;
  revision: string;
};
export type ZoneOrder = 'id' | ScopeNativeOrder;
export type ZoneKey = readonly [string] | ScopeNameSortTuple | ScopeCollectionsSortTuple;
export type ZoneCandidate = { id: string; key: ZoneKey; source: number };
export type ZonePending = {
  subject: string;
  source: number;
  collection?: CollectionAliasProgress;
  scope?: ScopeEvaluationProgress;
  conjunct?: 'source' | 'zone';
  zoneSource?: number;
};
export type ZoneVerdict = { value: true | false | 'not_proven'; pending?: ZonePending; source?: number };
export type ZonePrefix = { rows: ZoneCandidate[]; covered: ZoneKey | null; exhausted: boolean };
export type ZoneStream = {
  basis: unknown;
  prefix(after: ZoneKey | null, quota: number): Promise<ZonePrefix>;
  member(id: string, pending?: ZonePending): Promise<ZoneVerdict>;
  /** One request-local batch. A closing batch is independent of every earlier verdict. */
  observe?(ids: readonly string[], closing: boolean): Promise<ZoneStream['member']>;
};

/** Bytewise native order. UTF-8 comparison agrees with the engine's scalar order, including astral text. */
export function compareZoneKeys(order: ZoneOrder, a: ZoneKey, b: ZoneKey): number {
  const string = (left: string, right: string) => Buffer.compare(Buffer.from(left), Buffer.from(right));
  if (order === 'id') return string(a[0] as string, b[0] as string);
  const nameAt = order === 'collections' ? 1 : 0;
  if (order === 'collections' && a[0] !== b[0]) return (b[0] as number) - (a[0] as number);
  const left = a[nameAt] as string | null,
    right = b[nameAt] as string | null;
  const names = left === right ? 0 : left === null ? 1 : right === null ? -1 : string(left, right);
  return names || string(a[nameAt + 1] as string, b[nameAt + 1] as string);
}

/** One request reservation, shared by discovery, aliases, rejected/lookahead/reread keys and final use.
 * Native metadata is an independent axis; public ordered cost is a breakdown of the same receipt.
 * The Library ledger is constructed through the Zone collection port at call time, never at module load.
 */
class ZoneWorkLedger {
  private selected = 'target';
  private structuralKeys = 0;
  private ordered = zeroScopeWork();
  private readonly reads = new Map<
    string,
    { limit: WorkDimensions; used: WorkDimensions; engine: number; structural: boolean }
  >();
  constructor(private readonly host: ZoneCollectionWorkHost) {}
  get initial(): WorkAllowance {
    return this.host.initial;
  }
  get deadline(): number {
    return this.host.deadline;
  }
  select(key: string, order: ZoneOrder, size: number): void {
    this.selected = key;
    if (this.reads.has(key)) return;
    const candidates = order === 'id' ? 256 : Math.min(600, 6 * size + 3);
    this.reads.set(key, {
      engine: 0,
      structural: order === 'id',
      used: zeroScopeWork(),
      limit:
        order === 'id'
          ? scopeAllowance(256, this.initial.reservationId).remaining
          : {
              ...this.initial.remaining,
              candidateKeys: candidates,
              nativePoints: 16 + 8 * candidates,
              nativeRows: 64 + 16 * candidates,
              bytes: 16 * 1024 + 4 * 1024 * candidates,
              statements: 12,
            },
    });
  }
  allowance(): WorkAllowance {
    let root = this.host.remaining();
    const read = this.reads.get(this.selected);
    if (!read) return root;
    if (read.structural)
      root = {
        ...root,
        remaining: {
          ...root.remaining,
          candidateKeys: Math.min(root.remaining.candidateKeys, 256 - this.structuralKeys),
        },
      };
    else
      root = {
        ...root,
        remaining: {
          ...root.remaining,
          nativeRows: Math.min(root.remaining.nativeRows, 14080 - this.ordered.nativeRows),
          nativePoints: Math.min(root.remaining.nativePoints, 6784 - this.ordered.nativePoints),
          statements: Math.min(root.remaining.statements, 72 - this.ordered.statements),
        },
      };
    return {
      ...root,
      remaining: Object.fromEntries(
        scopeWorkAxes.map((axis) => [axis, Math.min(root.remaining[axis], read.limit[axis] - read.used[axis])]),
      ) as unknown as WorkDimensions,
    };
  }
  take(receipt: WorkReceipt): void {
    const read = this.reads.get(this.selected);
    if (scopeWorkAxes.some((axis) => receipt.used[axis] > this.allowance().remaining[axis])) return zoneUnavailable();
    this.host.consume(receipt);
    if (read?.structural) this.structuralKeys += receipt.used.candidateKeys;
    else if (read)
      for (const axis of scopeWorkAxes)
        this.ordered = { ...this.ordered, [axis]: this.ordered[axis] + receipt.used[axis] };
    if (read)
      for (const axis of scopeWorkAxes) read.used = { ...read.used, [axis]: read.used[axis] + receipt.used[axis] };
  }
  async run<T extends { work: WorkReceipt }>(call: (allowance: WorkAllowance) => Promise<T>): Promise<T> {
    try {
      const result = await call(this.allowance());
      this.take(result.work);
      return result;
    } catch (error) {
      if (error instanceof Error && 'work' in error) {
        const receipt = error.work;
        if (this.host.isReceipt(receipt)) this.take(receipt);
      }
      throw error;
    }
  }
  bounded<T>(
    cost: Partial<WorkDimensions>,
    operation: () => Promise<T>,
    actual?: (result: T) => Partial<WorkDimensions>,
  ): Promise<T> {
    return this.host.bounded(this.allowance(), cost, operation, actual, (receipt) => this.take(receipt));
  }
  /** Linked genre evidence is structural work, shared by all lists in this request. */
  async structural<T>(operation: () => Promise<T>): Promise<T> {
    const saved = this.selected;
    this.select('game-genre', 'id', 1);
    try {
      return await operation();
    } finally {
      this.selected = saved;
    }
  }
  orderedAvailable(): boolean {
    return (this.reads.get(this.selected)?.engine ?? 0) <= 4;
  }
  orderedCost(engineSearches: number): void {
    const read = this.reads.get(this.selected);
    if (!read || !Number.isSafeInteger(engineSearches) || engineSearches < 0 || read.engine + engineSearches > 6)
      return zoneUnavailable();
    read.engine += engineSearches;
  }
}

export function ZoneWork() {
  return memoizedValue(ZoneWork, () => ZoneWorkLedger);
}
export type ZoneWork = InstanceType<ReturnType<typeof ZoneWork>>;
export function zoneWork(deadline: number, orderedSlots: readonly number[] = [], projection?: WorkDimensions) {
  // NAME/COUNT use their own direct-plan operation class, rather than the structural UUID ceiling.
  const candidates = orderedSlots.length
    ? Math.min(816, orderedSlots.reduce((sum, size) => sum + Math.min(600, 6 * size + 3), 0) + 256)
    : 256;
  const limit: WorkDimensions = {
    candidateKeys: candidates,
    nativeRows: 65536,
    identityMetadataRows: 16384,
    emptySeeks: 256,
    nativePoints: orderedSlots.length ? 6784 : 4096,
    witnessKeys: 8192,
    statements: 8192,
    bytes: 4 * 1024 * 1024,
  };
  // Reserve any bounded companion projection up front. Its allowance cannot enlarge a source stream.
  const budget = projection
    ? (Object.fromEntries(
        scopeWorkAxes.map((axis) => [axis, limit[axis] + projection[axis]]),
      ) as unknown as WorkDimensions)
    : limit;
  const host = createZoneCollectionWork(scopeAllowance(candidates, crypto.randomUUID(), budget), deadline);
  if (projection) host.consume({ reservationId: host.initial.reservationId, used: projection });
  const ledger = new (ZoneWork())(host);
  ledger.select('target', 'id', 1);
  return ledger;
}
function canonicalAllowance(allowance: WorkAllowance): CanonicalAllowance {
  const r = allowance.remaining;
  return {
    reservationId: allowance.reservationId,
    rawKeys: Math.min(100, r.candidateKeys),
    nativeRows: r.nativeRows,
    nativePoints: r.nativePoints,
    emptySeeks: r.emptySeeks,
    statements: r.statements,
    bytes: r.bytes,
    identityMetadataRows: r.identityMetadataRows,
  };
}
function canonicalReceipt(work: CanonicalWork): WorkReceipt {
  return {
    reservationId: work.reservationId,
    used: {
      ...zeroScopeWork(),
      candidateKeys:
        work.candidateKeys + work.aliasKeys + work.duplicateKeys + work.lookaheadKeys + work.internalDriverKeys,
      nativeRows: work.nativeRows,
      nativePoints: work.nativePoints,
      emptySeeks: work.emptySeeks,
      statements: work.statements,
      bytes: work.bytes,
      identityMetadataRows: work.identityMetadataRows,
    },
  };
}

export type ZoneSourceDependencies = {
  pool: Pool;
  access: Access;
  routeKey: Uint8Array;
  search?: SearchService;
  clock: () => Date;
};

/** A configured Book list intersects the whole saved-source union with its fixed predicate.
 * Keep the explicit Book type at the top of the conjunction for released facet admission.
 * The Zone source bound matches the native OR bound; mounts retain their own authorization.
 */
export function bookListScopeFilter(scopes: readonly string[], filter: FilterDocument): FilterDocument | null {
  if (!scopes.length) return null;
  const clauses = 'and' in filter ? filter.and : [filter];
  if (!clauses.some((node) => 'type' in node && node.type.in.length === 1 && node.type.in[0] === 'schema:Book'))
    return null;
  const sources = scopes.map((saved) => ({ saved }));
  return { and: [...clauses, sources.length === 1 ? sources[0]! : { or: sources }] };
}

/** Keep the operand type outside the saved union. A Package source cannot invalidate the
 * versionOfAsset predicate of a sibling Asset source, or admit its own unrelated rows.
 */
export function assetListScopeFilter(scopes: readonly string[], filter: FilterDocument): FilterDocument | null {
  if (!scopes.length) return null;
  const clauses = 'and' in filter ? filter.and : [filter];
  if (
    !clauses.some(
      (node) =>
        'type' in node &&
        node.type.in.length === 1 &&
        ['rezics:CreativeAsset', 'rezics:AssetVersion', 'rezics:Package', 'rezics:PackageRelease'].includes(
          node.type.in[0]!,
        ),
    )
  )
    return null;
  return { and: [...clauses, { or: scopes.map((saved) => ({ saved })) }] };
}

/** Native owners retain every predicate, current Source, original and terminal check. This adapter
 * only supplies locators, immutable saved pins, a shrinking root allowance and the canonical union.
 */
export async function createZoneMembership(
  deps: ZoneSourceDependencies,
  input: {
    actor: Actor;
    at: AuthoritativeTime;
    deadline: number;
    sources: ZoneSources;
    work: ZoneWork;
    order?: ZoneOrder;
    filter?: FilterDocument;
    pageSize?: number;
    collection?: string;
    /** A native producer supplies its own bounded ID windows in output order. */
    batchSavedScopes?: true;
  },
) {
  if (input.sources.scopes.length > 16 || input.sources.mounts.length > 16) throw new RangeError('Zone source bound');
  const order = input.order ?? 'id';
  const work = input.work;
  const context = { actor: input.actor, at: input.at, deadline: input.deadline };
  const collections = createCollectionSource(deps);
  let scope: ReturnType<typeof createSearchScopeForService> | undefined;
  function search() {
    if (!deps.search) return zoneUnavailable();
    return (scope ??= createSearchScopeForService(deps.search, {
      actor: input.actor,
      nativeT: input.at,
      access: deps.access,
      routeKey: deps.routeKey,
      deadline: input.deadline,
    }));
  }
  const streams: ZoneStream[] = [];
  async function prepareScope(filter: FilterDocument, releaseDigest?: string, collection?: PreparedCollectionSource) {
    const native = search();
    let nativeSource;
    if (collection) {
      const result = await work.run((allowance) =>
        readNativeCollectionScopeIdentity(deps.pool, {
          route: collection.observation.route,
          collectionId: collection.observation.collectionId,
          deadline: input.deadline,
          allowance,
        }),
      );
      if (!result.identity) return zoneUnavailable();
      nativeSource = result.identity;
    }
    const prepared = await native.prepare(filter, {
      ...(releaseDigest ? { releaseDigest } : {}),
      ...(nativeSource ? { order: { kind: 'id' as const, source: nativeSource } } : {}),
      ...(order === 'id' ? {} : { nativeOrder: order, pageSize: input.pageSize ?? 20 }),
      allowance: work.allowance(),
    });
    work.take(native.work(prepared));
    return prepared;
  }
  async function evaluateBatch(prepared: PreparedSearchScope, ids: readonly string[], pending?: ZonePending) {
    const native = search(),
      r = work.allowance().remaining;
    if (
      [r.candidateKeys, r.nativePoints, r.witnessKeys, r.nativeRows, r.bytes, r.emptySeeks].some((value) => value < 1)
    )
      return;
    const result = await native.evaluate(prepared, ids, {
      rawKeys: r.candidateKeys,
      native: {
        points: r.nativePoints,
        witnesses: r.witnessKeys,
        rows: r.nativeRows,
        bytes: r.bytes,
        emptySeeks: r.emptySeeks,
      },
      allowance: work.allowance(),
      ...(pending?.scope ? { progress: pending.scope } : {}),
    });
    work.take(native.work(result));
    return result;
  }
  async function evaluate(prepared: PreparedSearchScope, id: string, pending?: ZonePending): Promise<ZoneVerdict> {
    const result = await evaluateBatch(prepared, [id], pending);
    if (!result) return { value: 'not_proven' };
    return {
      value: result.values[0] ?? 'not_proven',
      ...(result.progress
        ? {
            pending: { subject: id, source: -1, scope: result.progress },
          }
        : {}),
    };
  }
  function scopeStream(prepared: PreparedSearchScope): ZoneStream {
    const observe: NonNullable<ZoneStream['observe']> = async (ids, closing) => {
      if (!ids.length && closing) await work.run((allowance) => search().confirmPublic(prepared, allowance));
      const result = ids.length ? await evaluateBatch(prepared, ids) : undefined;
      const matches = new Map(ids.map((id, index) => [id, result?.values[index]]));
      return async (id) => ({ value: matches.get(id) ?? 'not_proven' });
    };
    return {
      basis: prepared.basis,
      ...(input.batchSavedScopes ? { observe } : {}),
      member: (id, pending) => evaluate(prepared, id, pending),
      async prefix(after, quota) {
        const native = search();
        const budget = Math.min(order === 'id' ? 256 : 100, work.allowance().remaining.candidateKeys);
        quota = Math.min(quota, budget - 1, order === 'id' ? 100 : Math.min(99, input.pageSize ?? 20));
        if (quota < 1) return zoneUnavailable();
        if (order === 'id' && prepared.basis.nativeOwner) {
          const result = await native.sourcePrefix(prepared, {
            afterSubjectId: (after?.[0] as string) ?? null,
            allowance: work.allowance(),
          });
          work.take(result.work);
          return {
            rows: result.candidates.map((hit) => ({ id: hit.subjectId, key: [hit.subjectId] as const, source: -1 })),
            covered: result.coveredThrough ? [result.coveredThrough] : after,
            exhausted: result.exhausted,
          };
        }
        if (order === 'id') {
          const result = await native.prefix(prepared, {
            afterSubject: (after?.[0] as string) ?? null,
            quota,
            budget,
            allowance: work.allowance(),
          });
          if (!result.usage.work) return zoneUnavailable();
          work.take(result.usage.work);
          return {
            rows: result.hits.map((hit) => ({ id: hit.id, key: [hit.id] as const, source: -1 })),
            covered: result.coveredThrough ? [result.coveredThrough] : after,
            exhausted: result.exhausted,
          };
        }
        const request =
          order === 'name'
            ? { order, after: after as ScopeNameSortTuple | null, quota, budget, allowance: work.allowance() }
            : { order, after: after as ScopeCollectionsSortTuple | null, quota, budget, allowance: work.allowance() };
        const result = await native.orderedPrefix(prepared, request);
        work.take(result.usage.work);
        work.orderedCost(result.usage.public.engineSearches); // public cost is its breakdown, never a second charge.
        if (result.order !== order || zoneDigest(result.basis) !== zoneDigest(prepared.basis)) return zoneUnavailable();
        return {
          rows: result.hits.map((hit) => ({ id: hit.id, key: hit.sort, source: -1 })),
          covered: result.coveredThrough,
          exhausted: result.exhausted,
        };
      },
    };
  }
  const selected = input.filter && readGameGenreFilter(input.filter);
  const clauses = input.filter ? ('and' in input.filter ? input.filter.and : [input.filter]) : [];
  const kinds = gameScopeKinds(input.sources.scopes, selected).filter((kind) => {
    const type = gameScopeType(kind);
    return clauses.every((clause) => !('type' in clause) || clause.type.in.includes(type));
  });
  const ordinary = input.sources.scopes.filter((saved) => !gameScopeKind(saved));
  const game = kinds.length || selected ? await openGameScope(deps, input) : undefined;
  const list = selected && game?.genreId ? resolvedGameGenreFilter(selected, game.genreId) : input.filter;
  function gameStream(
    terms: readonly GameGenreFilter[],
    prepared?: PreparedSearchScope,
    restriction: 'genre' | 'predicate' | 'mount' = 'genre',
  ): ZoneStream {
    const native = prepared && scopeStream(prepared);
    const observe: NonNullable<ZoneStream['observe']> = async (ids, closing) => {
      const matches = await game!.matches(ids, terms, closing);
      if (prepared && restriction !== 'mount' && closing)
        await work.run((allowance) => search().confirmPublic(prepared, allowance));
      return async (id, pending) => {
        if (!matches.has(id)) return { value: false };
        return restriction !== 'genre' && native ? native.member(id, pending) : { value: true };
      };
    };
    return {
      basis: {
        release: input.sources.releaseDigest,
        native: native?.basis ?? null,
        genre: game!.genreId ?? null,
        terms,
      },
      async prefix(after, quota) {
        // Reserve the linked evidence and its closing reread under the existing structural root.
        return native
          ? native.prefix(after, Math.min(gameScopeBatch, quota))
          : { rows: [], covered: after, exhausted: true };
      },
      observe,
      async member(id, pending) {
        return (await observe([id], true))(id, pending);
      },
    };
  }
  if (game && !game.genreId) {
    // A missing reviewed binding cannot widen the predicate to every Game or Release.
    streams.push(gameStream(kinds));
  } else if (game && kinds.length) {
    const candidates = kinds.map((kind) => resolvedGameGenreFilter(kind, game.genreId!));
    const candidate = candidates.length === 1 ? candidates[0]! : { or: candidates };
    const additional = !selected && clauses.some((clause) => !('type' in clause));
    const filter = additional ? { and: [...clauses, candidate] } : candidate;
    streams.push(
      gameStream(kinds, await prepareScope(filter, input.sources.releaseDigest), additional ? 'predicate' : 'genre'),
    );
  }
  const catalogue = list && (bookListScopeFilter(ordinary, list) ?? assetListScopeFilter(ordinary, list));
  if (input.batchSavedScopes && !list && ordinary.length > 1) {
    // Evaluate the pinned disjunction once for a whole window, including its closing observation.
    const filter = { or: ordinary.map((saved) => ({ saved })) };
    streams.push(scopeStream(await prepareScope(filter, input.sources.releaseDigest)));
  } else if (catalogue) streams.push(scopeStream(await prepareScope(catalogue, input.sources.releaseDigest)));
  else
    for (const saved of ordinary) {
      if (selected && !game?.genreId) continue;
      const filter: FilterDocument = list ? { and: [{ saved }, list] } : { saved };
      const prepared = await prepareScope(filter, input.sources.releaseDigest);
      streams.push(selected ? gameStream([selected], prepared, 'predicate') : scopeStream(prepared));
    }
  const mounted = input.collection ? [input.collection] : input.sources.mounts;
  for (const id of mounted) {
    if (selected && !game?.genreId) continue;
    let prepared: PreparedCollectionSource;
    try {
      prepared = (await work.run((allowance) => collections.prepare({ ...context, collectionId: id, allowance })))
        .source;
    } catch (error) {
      // Only an actual native concealed Source is an omitted mount. Unavailability is never empty.
      if (error instanceof ProblemError && error.code === 'not_found') continue;
      throw error;
    }
    if (order !== 'id' || list) {
      // A Collection is the native population, not an owner predicate or a public Search result page.
      // The shared compiler admits the TypeList conjunct together with population and actual output order.
      if (!list) return zoneUnavailable();
      const mountedScope = await prepareScope(list, selected ? input.sources.releaseDigest : undefined, prepared);
      streams.push(selected ? gameStream([selected], mountedScope, 'mount') : scopeStream(mountedScope));
      continue;
    }
    const ref = { route: routeOf(id)!, collectionId: id, deadline: input.deadline };
    // Preparation has already established the Source frontier. Each prefix seek checks it again before use.
    const frontier = collections.canonicalFrontier(prepared);
    // Opaque evidence lives for this request only and is always checked by its native owner again.
    const witnesses = new Map<string, CollectionSourceEvidence>();
    streams.push({
      basis: prepared.observation,
      async prefix(after) {
        const seek = await seekCanonicalSourceGroup(deps.pool, {
          ...ref,
          ...frontier,
          afterSubjectId: (after?.[0] as string) ?? null,
          allowance: canonicalAllowance(work.allowance()),
          detectEnd: true,
        });
        work.take(canonicalReceipt(seek.work));
        if (seek.state !== 'ready') return zoneUnavailable();
        return {
          rows: seek.subjectId ? [{ id: seek.subjectId, key: [seek.subjectId], source: -1 }] : [],
          covered: seek.coveredThrough ? [seek.coveredThrough] : after,
          exhausted: seek.exhausted,
        };
      },
      async member(subjectId, pending) {
        const result = await work.run((allowance) =>
          collections.containsSubject({
            ...context,
            source: prepared,
            subjectId,
            allowance,
            ...(pending?.collection ? { progress: pending.collection } : {}),
            ...(witnesses.has(subjectId) ? { positiveEvidence: witnesses.get(subjectId)! } : {}),
          }),
        );
        if (result.result === true) witnesses.set(subjectId, result.positiveEvidence);
        return {
          value: result.result,
          ...(result.result === 'not_proven' && result.progress
            ? {
                pending: { subject: subjectId, source: -1, collection: result.progress },
              }
            : {}),
        };
      },
    });
  }
  const basis = zoneDigest({
    sources: input.sources,
    streams: streams.map((stream) => stream.basis),
    order,
    filter: input.filter ?? null,
    collection: input.collection ?? null,
  });
  return {
    streams,
    basis,
    order,
    prefixAvailable: () => order === 'id' || work.orderedAvailable(),
    contains: unionMembers(streams.map((stream) => stream.member)),
  };
}
export type ZoneMembership = Awaited<ReturnType<typeof createZoneMembership>>;

/** A native batch only lives for this union step. Neither its result nor its authority enters a continuation. */
export async function observeZoneMembers(membership: ZoneMembership, ids: readonly string[], closing: boolean) {
  if (!membership.streams.some((stream) => stream.observe)) return membership.contains;
  const members: ZoneStream['member'][] = [];
  for (const stream of membership.streams)
    members.push(stream.observe ? await stream.observe(ids, closing) : stream.member);
  return unionMembers(members);
}

/** Unknown sources can be bypassed only by an actual current true source. */
function unionMembers(members: ZoneStream['member'][]) {
  return async (id: string, pending?: ZonePending, preferred?: number): Promise<ZoneVerdict> => {
    let unresolved: ZonePending | undefined;
    let unknown = false;
    const indices = members.map((_, index) => index);
    if (preferred !== undefined && preferred >= 0 && preferred < indices.length)
      (indices.splice(indices.indexOf(preferred), 1), indices.unshift(preferred));
    for (const index of indices) {
      const result = await members[index]!(
        id,
        pending?.source === index && pending.subject === id ? pending : undefined,
      );
      if (result.value === true) return { value: true, source: index };
      if (result.value === 'not_proven') {
        unknown = true;
        if (!unresolved && result.pending) unresolved = { ...result.pending, source: index };
      }
    }
    return { value: unknown ? 'not_proven' : false, ...(unresolved ? { pending: unresolved } : {}) };
  };
}
