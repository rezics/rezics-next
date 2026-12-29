import publication from './logical-everything-publication.sql';
import { registrationHandoff, type RegistrationAdvance } from './canonical-source-registration.ts';
import { nativeSourceFence, accountSourceIdentity } from './native-source-fence.ts';
export { nativeSourceFence } from './native-source-fence.ts';
/** Derived native access paths. References and ready pointers never grant membership or Access. */
import type { Pool } from 'pg';
import type { ListingStamp } from './listing-freshness-contract.ts';
import {
  CANONICAL_SOURCE_STATEMENTS,
  assertCanonicalSourceBound,
  assertCanonicalSourceStatement,
  canonicalSourceGroupStatement,
  canonicalSourceOwnerFactBound,
  canonicalSourceRawSplit,
  canonicalSourceWorkDimensions,
  type CanonicalSourceStatement,
} from './canonical-source-bounds.ts';
import { CANONICAL_SOURCE_RAW_KEY_LIMIT } from './contract/collection-page-limits.ts';
import {
  librarySemanticObservations,
  semanticObservationBound,
  semanticObservationReceipt,
} from './semantic-observation.ts';
import type {
  LibrarySemanticObservationCapability,
  LibrarySemanticScopeKey,
  LibrarySemanticScopeObservation,
} from './contract/semantic-observation.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
export { CANONICAL_SOURCE_RAW_KEY_LIMIT } from './contract/collection-page-limits.ts';

/**
 * Reserved by the caller BEFORE dispatch; raw keys hard <=CANONICAL_SOURCE_RAW_KEY_LIMIT, shared Zone aggregate <=256 including final use.
 * `nativeRows` maps directly to the shared Source `rows` allowance and is charged from plan-proved operation bounds.
 */
export interface CanonicalAllowance {
  readonly reservationId: string;
  readonly rawKeys: number;
  /** Charged plan-proved native row-work bound across all pools; reserve before dispatch, independently of raw keys. */
  readonly nativeRows: number;
  readonly nativePoints: number;
  readonly emptySeeks: number;
  readonly statements: number;
  readonly bytes: number;
  /** TWO released 4096-home sweeps per basis read; independently reserved before dispatch. */
  readonly identityMetadataRows: number;
}

export interface CanonicalWork {
  readonly reservationId: string;
  /** Disjoint categories; their sum <= allowance.rawKeys. Repeated encounters are charged again. */
  readonly candidateKeys: number;
  readonly aliasKeys: number;
  readonly duplicateKeys: number;
  readonly lookaheadKeys: number;
  readonly internalDriverKeys: number;
  /** Charged plan-proved native row-work bound, not result size, raw-key count or observed physical tuples. */
  readonly nativeRows: number;
  readonly nativePoints: number;
  readonly emptySeeks: number;
  readonly statements: number;
  readonly bytes: number;
  /** Actual metadata rows, including both sweeps; core-home observations also consume nativePoints. */
  readonly identityMetadataRows: number;
}

export type CanonicalAuthority =
  | { readonly kind: 'curated' }
  | { readonly kind: 'private_builtin'; readonly curatorAccountId: string }
  | { readonly kind: 'activated_output'; readonly generation: string }
  | { readonly kind: 'frozen_output'; readonly generation: string };

/**
 * References ACTUAL selected owner authority and Semantic structural digest, not partition position or readiness.
 * The digest is the SAME commitment admitted by collection-source.ts, never a store-local substitute.
 * Semantic readIdentityBasis returns {digest:string}; actual code remains an independent dependency.
 * Never derive identity digest from labels, observations, fabricated epochs, positions or a local hash of fake data.
 */
export interface CanonicalBasis {
  /** Commitment to ALL actual references below, also bound into trusted continuation. */
  readonly digest: string;
  readonly incarnation: string;
  readonly authority: CanonicalAuthority;
  /** Membership/authority fence changed atomically by source mutations; editorial-only writes do not change it. */
  readonly sourceFence: string;
  readonly identity: Readonly<{ digest: string }>;
  /** Actual admitted meaning/profile/projection commitment, null for curated. */
  readonly meaning: string | null;
  /** State generations predating independent native support preparation cannot prove owner closure. */
  readonly originalCoverage?: 'owner-facts-v1' | 'owner-facts-v2';
}

export interface CanonicalSourceRef {
  readonly route: number;
  readonly collectionId: string;
}
export interface CanonicalCall extends CanonicalSourceRef {
  readonly ownerAccountId?: string;
  readonly deadline: number;
  readonly allowance: CanonicalAllowance;
  /** The same installed Semantic owner capability is carried through nested reads. */
  readonly semanticObservations?: LibrarySemanticObservationCapability;
}
export interface CanonicalBoundCall extends CanonicalCall {
  readonly basis: CanonicalBasis;
}

/** One fixed-width driver and two UUID keys; never notes, permissions, predicates or a set of visited IDs. */
export interface CanonicalRawKey {
  readonly driver: 'member' | 'entry' | 'label' | 'session' | 'copy' | 'output';
  readonly storedSubjectId: string;
  readonly factId: string;
}
/**
 * Exact owner sourceAfter handoff, 77 ASCII bytes after validation of lowercase UUIDs.
 * Ordinals 0..5 are member, entry, label, session, copy, output. Decode before SQL: encoded lexical order is
 * NOT the native (stored subject, driver, fact) order. No new public codec or nested token is defined here.
 */
export type CanonicalSourceAfter = `1:${0 | 1 | 2 | 3 | 4 | 5}:${string}:${string}`;
export interface CanonicalDerivedRow {
  readonly canonicalSubjectId: string;
  readonly key: CanonicalRawKey;
}

/** Single pending group. The canonical settled floor remains BEFORE pendingSubjectId until terminally decided. */
export interface CanonicalGroupProgress {
  readonly pendingSubjectId: string;
  readonly after: CanonicalRawKey | null;
  /** Last actually settled Semantic original, ONLY when a native alias window was consumed; absent means none. */
  readonly aliasAfter?: string | null;
  readonly generation: string;
  readonly basis: CanonicalBasis;
}

export type CanonicalNotReady = {
  readonly registration?: RegistrationAdvance;
  readonly state: 'not_ready';
  readonly reason: 'source' | 'identity' | 'unbuilt' | 'incomplete' | 'registration_pending' | 'stale' | 'allowance';
  readonly work: CanonicalWork;
};
export type CanonicalAuthorityRead =
  | CanonicalNotReady
  | {
      readonly state: 'admitted';
      readonly basis: CanonicalBasis;
      readonly observation: ListingStamp;
      readonly work: CanonicalWork;
    };
export type CanonicalReadyRead =
  | CanonicalNotReady
  | {
      readonly state: 'ready';
      readonly queryCapture?: Readonly<{ id: string; revision: string }>;
      readonly basis: CanonicalBasis;
      readonly generation: string;
      readonly work: CanonicalWork;
    };

/** Raw indexed candidates, not an authorized positive, complete negative, or public DTO. */
export type CanonicalGroupWindow =
  | CanonicalNotReady
  | {
      readonly state: 'ready';
      readonly rows: readonly CanonicalDerivedRow[];
      readonly examinedThrough: CanonicalRawKey | null;
      readonly exhausted: boolean;
      readonly progress: CanonicalGroupProgress;
      readonly work: CanonicalWork;
    };
export type CanonicalCandidateSeek =
  | CanonicalNotReady
  | {
      readonly state: 'ready';
      readonly subjectId: string | null;
      /** Every candidate in (afterSubjectId, coveredThrough] represented; never the raw source floor. */
      readonly coveredThrough: string | null;
      readonly exhausted: boolean;
      readonly work: CanonicalWork;
    };

export interface CanonicalRepair {
  readonly generation: string;
  readonly basis: CanonicalBasis;
  /** Durable last EXAMINED source key, including pending/rejected rows, committed with derived rows. */
  readonly after: CanonicalRawKey | null;
  readonly sourceExhausted: boolean;
}
export type CanonicalRepairRead =
  | CanonicalNotReady
  | { readonly state: 'working'; readonly repair: CanonicalRepair; readonly work: CanonicalWork };
export type CanonicalRepairStep =
  | CanonicalNotReady
  | {
      readonly state: 'working' | 'complete' | 'basis_changed';
      readonly repair: CanonicalRepair;
      readonly examined: readonly CanonicalRawKey[];
      readonly work: CanonicalWork;
    };
export type CanonicalPublication =
  | CanonicalNotReady
  | { readonly state: 'published' | 'basis_changed' | 'incomplete'; readonly work: CanonicalWork };
import { createHash, randomUUID } from 'node:crypto';
import type { PoolClient, QueryResultRow } from 'pg';
import { withBoundedReadConnection } from '../database/pool.ts';
import { enqueueIntent, runOperationalTransaction, type OperationalTransaction } from '../command/operational.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { WorkContext } from '../work/registry.ts';
import { CollectionSourceLedger } from './collection-native-work.ts';
import {
  captureCanonicalEverythingFirstPage,
  createNativeLibrarySourceCustody,
  type NativeSourceIdentity,
  type NativeSourceFrontier,
} from './native-source-custody.ts';
import {
  readNativeCollectionWorkingMetadata,
  readNativeCollectionRawPage,
  type NativeCollectionMetadata,
  type NativeLogicalBuiltinBinding,
} from './collection-source-native.ts';
import type { WorkAllowance } from './contract/work-dimensions.ts';
import { readOwnerNativeFactPage, type OwnerNativeFactDriver } from './owner-index.ts';
import { creationDeclares } from './access-port.ts';
import { shareAccount } from './access-port.ts';
import { currentCommand, currentCommandResources, type CommandTransaction } from '../command/command.ts';
import { isDeepStrictEqual } from 'node:util';

const drivers = ['member', 'entry', 'label', 'session', 'copy', 'output'] as const;
const contexts = new WeakMap<Pool, WorkContext>();
export const CANONICAL_SOURCE_WORKFLOW = 'library.canonicalSource';
/** Bound once by the sole default Library WorkModule, using its real client and queues. */
export function bindCanonicalSourceWork(context: WorkContext): void {
  contexts.set(context.pool, context);
}
type ScopeRow = {
  identity: NativeSourceIdentity;
  frontier: NativeSourceFrontier | null;
  capture: string | null;
  revision: string | null;
};
type Generation = {
  generation: string;
  basis: CanonicalBasis;
  driver: CanonicalRawKey['driver'] | 'done';
  after_subject: string | null;
  after_fact: string | null;
  source_exhausted: boolean;
  state: 'working' | 'complete' | 'abandoned';
  version: string;
  query_capture_id?: string | null;
  query_capture_revision?: string | null;
};
type LockedGeneration = Generation & { identity_held: boolean };
type Client = Pick<PoolClient, 'query'>;
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Native identity allocation is shared by initial owner commands and the existing capture producer.
 * Allocation never certifies a capture, scoped observation, repair, exhaustion or output receipt.
 */
export function nativeSourceIdentity(metadata: NativeCollectionMetadata): NativeSourceIdentity {
  if (!metadata.curatorAccountId || (metadata.authority !== 'curated' && metadata.authority !== 'private_builtin'))
    throw new ProblemError('dependency_unavailable');
  return accountSourceIdentity({
    ...metadata,
    authority: metadata.authority,
    curatorAccountId: metadata.curatorAccountId,
  });
}
/** Original native command only. Uses its SAME pool/transaction and existing Source identity storage. */
export async function initializeCanonicalCollectionSource(
  tx: CommandTransaction,
  input: Readonly<{ pool: Pool; route: number; collectionId: string; deadline: number; allowance: WorkAllowance }>,
): Promise<NativeSourceIdentity | null> {
  const command = currentCommand(tx),
    resources = currentCommandResources(tx),
    resource = { route: input.route, id: input.collectionId };
  if (
    resources.pool !== input.pool ||
    command.partition !== partitionOf(input.route) ||
    command.authorization?.mode !== 'execute' ||
    !(
      command.authorization.action === 'collection:update' ||
      (command.authorization.action === 'collection:create' && creationDeclares(tx, resource))
    ) ||
    !(isDeepStrictEqual(command.authorization.resource, resource) || creationDeclares(tx, resource))
  )
    throw new TypeError('Source allocation requires the live original Collection update');
  const { metadata } = await readNativeCollectionWorkingMetadata(input.pool, input, {
    commandTx: tx,
    deadline: input.deadline,
    allowance: input.allowance,
  });
  if (
    !metadata ||
    metadata.createdAt === null ||
    !metadata.curatorAccountId ||
    metadata.state !== 'active' ||
    metadata.authority !== 'private_builtin' ||
    metadata.curatorAccountId !== command.basis?.actorAccountId
  )
    return null;
  await shareAccount(tx, metadata.curatorAccountId);
  const identity = nativeSourceIdentity(metadata),
    fence = nativeSourceFence(metadata);
  const current = await tx.query<{ identity: NativeSourceIdentity }>(
    'SELECT identity FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2 AND NOT detached AND source_fence=$3',
    [input.route, input.collectionId, fence],
  );
  if (current.rows[0]) return isDeepStrictEqual(current.rows[0].identity, identity) ? current.rows[0].identity : null;
  const retained = await tx.query(
    'SELECT source_fence FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2 AND NOT detached ORDER BY source_fence LIMIT 2',
    [input.route, input.collectionId],
  );
  if (retained.rows.length >= 2) return null;
  const created = await tx.query<{ identity: NativeSourceIdentity }>(
    'INSERT INTO library.canonical_source_scope(route,collection_id,source_fence,identity) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING RETURNING identity',
    [input.route, input.collectionId, fence, JSON.stringify(identity)],
  );
  return created.rows[0]?.identity ?? null;
}
function scopeKey(identity: NativeSourceIdentity): LibrarySemanticScopeKey {
  return { source: { kind: 'library', identity }, scopeId: 'collection-source' };
}
function semanticObservations(input: CanonicalCall): LibrarySemanticObservationCapability {
  return input.semanticObservations ?? librarySemanticObservations();
}
function bindSemanticObservations<T extends CanonicalCall>(
  input: T,
): T & {
  readonly semanticObservations: LibrarySemanticObservationCapability;
} {
  return input.semanticObservations
    ? (input as T & { semanticObservations: LibrarySemanticObservationCapability })
    : {
        ...input,
        semanticObservations: librarySemanticObservations(),
      };
}
function ledger(input: CanonicalCall): CollectionSourceLedger {
  const a = input.allowance;
  if (
    routeOf(input.collectionId) !== input.route ||
    !Number.isInteger(a.rawKeys) ||
    a.rawKeys < 0 ||
    a.rawKeys > CANONICAL_SOURCE_RAW_KEY_LIMIT
  )
    throw new TypeError('Invalid canonical Source reservation');
  return new CollectionSourceLedger(
    {
      reservationId: a.reservationId,
      remaining: {
        candidateKeys: a.rawKeys,
        nativeRows: a.nativeRows,
        nativePoints: a.nativePoints,
        emptySeeks: a.emptySeeks,
        statements: a.statements,
        bytes: a.bytes,
        identityMetadataRows: a.identityMetadataRows,
        witnessKeys: a.rawKeys,
      },
    },
    input.deadline,
  );
}
function work(l: CollectionSourceLedger, split?: ReturnType<typeof canonicalSourceRawSplit>): CanonicalWork {
  const r = l.receipt();
  return {
    ...r.used,
    reservationId: r.reservationId,
    candidateKeys: split?.candidateKeys ?? r.used.candidateKeys,
    aliasKeys: split?.aliasKeys ?? 0,
    duplicateKeys: split?.duplicateKeys ?? 0,
    lookaheadKeys: split?.lookaheadKeys ?? 0,
    internalDriverKeys: split?.internalDriverKeys ?? 0,
  };
}
function notReady(l: CollectionSourceLedger, reason: CanonicalNotReady['reason']): CanonicalNotReady {
  return { state: 'not_ready', reason, work: work(l) };
}
async function query<R extends QueryResultRow>(
  client: Client,
  l: CollectionSourceLedger,
  declared: CanonicalSourceStatement,
  values: readonly unknown[],
): Promise<R[]> {
  const bound = assertCanonicalSourceStatement(declared, values);
  const cost = canonicalSourceWorkDimensions(bound);
  return l.bounded(
    cost,
    async () => {
      const config = { text: declared.sql, values: [...values], query_timeout: Math.max(1, l.deadline - Date.now()) };
      const rows = (await client.query<R>(config)).rows;
      if (rows.length > declared.rows) throw new ProblemError('dependency_unavailable');
      const resultBytes = rows.length === 0 ? 0 : Buffer.byteLength(JSON.stringify(rows));
      if (resultBytes > declared.resultBytes) throw new ProblemError('dependency_unavailable');
      return rows;
    },
    (rows) => ({
      emptySeeks: rows.length === 0 ? cost.emptySeeks : 0,
      candidateKeys: declared.raw ? rows.length : 0,
    }),
  );
}
function takeScopeWork(l: CollectionSourceLedger, used: WorkDimensions): void {
  l.take(semanticObservationReceipt(used, l.allowance().reservationId));
}
async function scope(
  pool: Pool,
  metadata: NativeCollectionMetadata,
  l: CollectionSourceLedger,
  observations: LibrarySemanticObservationCapability,
) {
  const [row] = await withBoundedReadConnection(pool, l.deadline, (client) =>
    query<ScopeRow>(client, l, CANONICAL_SOURCE_STATEMENTS().scope, [
      metadata.route,
      metadata.collectionId,
      nativeSourceFence(metadata),
    ]),
  );
  if (!row?.capture || row.revision === null || !isDeepStrictEqual(row.identity, nativeSourceIdentity(metadata)))
    return null;
  const expected: LibrarySemanticScopeObservation = {
    key: scopeKey(row.identity),
    captureId: row.capture,
    committedRevision: BigInt(row.revision),
  };
  return revalidateCapture(pool, expected, l, observations);
}

async function revalidateCapture(
  pool: Pool,
  expected: LibrarySemanticScopeObservation,
  l: CollectionSourceLedger,
  observations: LibrarySemanticObservationCapability,
) {
  const result = await observations.canonical.revalidateScope(pool, {
    key: expected.key,
    expected,
    deadline: l.deadline,
  });
  takeScopeWork(l, result.work);
  if (
    result.status !== 'current' ||
    !result.observation ||
    !isDeepStrictEqual(result.observation.key, expected.key) ||
    result.observation.captureId !== expected.captureId ||
    result.observation.committedRevision !== expected.committedRevision
  )
    return null;
  return expected;
}
async function observe(pool: Pool, input: CanonicalCall, l: CollectionSourceLedger) {
  const { metadata } = await l.run((allowance) =>
    readNativeCollectionWorkingMetadata(pool, input, { deadline: input.deadline, allowance }),
  );
  if (!metadata || metadata.state !== 'active' || metadata.authority === 'unavailable_output') return null;
  // Public capture remains solely Semantic-owned. A Library capture is never substituted for public proof.
  if (metadata.authority === 'activated_output') return null;
  const observation = await scope(pool, metadata, l, semanticObservations(input));
  if (!observation) return null;
  return { metadata, basis: observedBasis(metadata, observation), capture: observation };
}

export function canonicalObservationDigest(captureId: string, revision: string) {
  return hash([captureId, revision]);
}

export function observedBasis(
  metadata: NativeCollectionMetadata,
  observation: LibrarySemanticScopeObservation,
): CanonicalBasis {
  const authority: CanonicalAuthority =
    metadata.authority === 'curated'
      ? { kind: 'curated' }
      : metadata.curatorAccountId
        ? { kind: 'private_builtin', curatorAccountId: metadata.curatorAccountId }
        : { kind: 'curated' };
  if (metadata.authority === 'private_builtin' && !metadata.curatorAccountId)
    throw new ProblemError('dependency_unavailable');
  const identity = {
    digest: canonicalObservationDigest(observation.captureId, observation.committedRevision.toString()),
  };
  const components = {
    incarnation: metadata.incarnation,
    authority,
    sourceFence: nativeSourceFence(metadata),
    identity,
    meaning:
      metadata.authority === 'private_builtin'
        ? hash([
            metadata.builtinKind,
            metadata.releaseDigest,
            metadata.profileId,
            metadata.stateSetId,
            metadata.stateId,
            ...(metadata.ruleReady ? [metadata.ruleRevision, metadata.ruleReleaseDigest] : []),
          ])
        : null,
    // Clear-only originals supply reduction evidence, including in private saved-query Sources.
    // Older generations cannot establish that complete original population.
    ...(metadata.authority === 'private_builtin' ? { originalCoverage: 'owner-facts-v2' as const } : {}),
  };
  return { ...components, digest: hash(components) };
}
function same(a: CanonicalBasis, b: CanonicalBasis) {
  return a.digest === b.digest && isDeepStrictEqual(a, b);
}
async function current(pool: Pool, input: CanonicalBoundCall, l: CollectionSourceLedger) {
  const observed = await observe(pool, input, l);
  return observed && same(observed.basis, input.basis) ? observed : null;
}
async function readGeneration(pool: Pool, input: CanonicalSourceRef, generation: string, l: CollectionSourceLedger) {
  return withBoundedReadConnection(
    pool,
    l.deadline,
    async (client) =>
      (
        await query<Generation>(client, l, CANONICAL_SOURCE_STATEMENTS().generation, [
          input.route,
          input.collectionId,
          generation,
        ])
      )[0] ?? null,
  );
}
function repair(row: Generation): CanonicalRepair {
  return {
    generation: row.generation,
    basis: row.basis,
    sourceExhausted: row.source_exhausted,
    after:
      row.after_subject && row.after_fact && row.driver !== 'done'
        ? { driver: row.driver, storedSubjectId: row.after_subject, factId: row.after_fact }
        : null,
  };
}
/** Source lock is held through every derived CAS; native writers advance this same source fence. */
async function mutate<T>(
  pool: Pool,
  input: CanonicalCall,
  l: CollectionSourceLedger,
  metadata: NativeCollectionMetadata,
  body: (tx: OperationalTransaction) => Promise<T>,
): Promise<T | null> {
  const context = contexts.get(pool);
  if (!context || !metadata.curatorAccountId) return null;
  return runOperationalTransaction(
    pool,
    {
      mode: 'work-step',
      partition: partitionOf(input.route),
      kind: CANONICAL_SOURCE_WORKFLOW,
      accounts: [metadata.curatorAccountId],
      workClient: context.client,
      deadline: input.deadline,
      clock: context.clock,
    },
    async (tx) => {
      const [row] = await query<{ generation: string }>(tx, l, CANONICAL_SOURCE_STATEMENTS().sourceLock, [
        input.route,
        input.collectionId,
        metadata.curatorAccountId,
        metadata.incarnation,
      ]);
      if (!row || row.generation !== metadata.sourceGeneration) return null;
      if (metadata.authority === 'private_builtin') {
        const [fact] = await query<{ generation: string }>(tx, l, CANONICAL_SOURCE_STATEMENTS().factLock, [
          metadata.route,
          metadata.curatorAccountId,
        ]);
        if (fact?.generation !== metadata.factFence) return null;
      }
      return body(tx);
    },
  );
}
export async function observeCanonicalSource(pool: Pool, input: CanonicalCall): Promise<CanonicalAuthorityRead> {
  input = bindSemanticObservations(input);
  const l = ledger(input);
  try {
    const observed = await observe(pool, input, l);
    return observed
      ? { state: 'admitted', basis: observed.basis, observation: observed.metadata.stamp, work: work(l) }
      : notReady(l, 'identity');
  } catch (error) {
    if (error instanceof Error) Object.defineProperty(error, 'work', { get: () => l.receipt(), configurable: true });
    throw error;
  }
}
/** The actor-bound logical lookup has admitted the account and gate. Join the worker's
 * publication to the current fact head, then repeat Semantic's actual scope revalidation. */
export async function readPublishedEverythingState(
  pool: Pool,
  binding: NativeLogicalBuiltinBinding,
  l: CollectionSourceLedger,
  observations: LibrarySemanticObservationCapability,
) {
  if (binding.key.kind !== 'everything' || !binding.ready || binding.sourceFence === null) return null;
  const values = [binding.route, binding.collectionId, binding.accountId, binding.sourceFence, binding.epoch];
  const rows = await l.bounded(
    {
      nativeRows: 64,
      nativePoints: 17,
      statements: 1,
      emptySeeks: 1,
      bytes: Buffer.byteLength(publication.sql) + Buffer.byteLength(JSON.stringify(values)) + 16 * 1024,
    },
    () =>
      withBoundedReadConnection(
        pool,
        l.deadline,
        async (client) =>
          (
            await client.query<{
              version: string;
              incarnation: string;
              generation: string;
              basis: CanonicalBasis;
              identity: NativeSourceIdentity;
              capture: string;
              revision: string;
            }>(publication.sql, values)
          ).rows,
      ),
    (rows) => ({ emptySeeks: rows.length ? 0 : 1 }),
  );
  if (!rows.length) return null;
  const [row] = rows;
  if (
    rows.length !== 1 ||
    !row ||
    row.incarnation !== binding.collectionId + ':everything' ||
    row.version !== binding.sourceFence
  )
    throw new ProblemError('semantic_not_ready');
  const metadata: NativeCollectionMetadata = {
    route: binding.route,
    collectionId: binding.collectionId,
    curatorAccountId: binding.accountId,
    incarnation: row.incarnation,
    createdAt: null,
    state: 'active',
    revision: 0,
    authority: 'private_builtin',
    visibility: 'private',
    membershipKind: 'dynamic',
    builtinKind: 'everything',
    releaseDigest: null,
    profileId: null,
    stateSetId: null,
    stateId: null,
    outputGeneration: null,
    outputPublication: null,
    sourceGeneration: row.version,
    factFence: row.version,
    stamp: { partition: binding.partition, epoch: binding.epoch, position: binding.position },
  };
  if (!isDeepStrictEqual(row.identity, nativeSourceIdentity(metadata))) throw new ProblemError('semantic_not_ready');
  const capture = await revalidateCapture(
    pool,
    { key: scopeKey(row.identity), captureId: row.capture, committedRevision: BigInt(row.revision) },
    l,
    observations,
  );
  if (!capture || !same(row.basis, observedBasis(metadata, capture))) throw new ProblemError('semantic_not_ready');
  return {
    metadata,
    basis: row.basis,
    generation: row.generation,
    queryCapture: { id: row.capture, revision: row.revision },
  };
}

export async function readCanonicalSourceState(pool: Pool, input: CanonicalCall): Promise<CanonicalReadyRead> {
  input = bindSemanticObservations(input);
  const l = ledger(input);
  try {
    const observed = await observe(pool, input, l);
    if (!observed) return notReady(l, 'identity');
    const [row] = await withBoundedReadConnection(pool, l.deadline, (client) =>
      query<
        Pick<
          Generation,
          'generation' | 'basis' | 'state' | 'source_exhausted' | 'query_capture_id' | 'query_capture_revision'
        >
      >(client, l, CANONICAL_SOURCE_STATEMENTS().headGeneration, [input.route, input.collectionId]),
    );
    if (!row) return notReady(l, 'unbuilt');
    if (row.state !== 'complete' || !row.source_exhausted || !same(row.basis, observed.basis))
      return notReady(l, 'stale');
    let queryCapture;
    if (observed.metadata.createdAt === null) {
      if (
        row.query_capture_id !== observed.capture.captureId ||
        row.query_capture_revision !== observed.capture.committedRevision.toString()
      )
        return notReady(l, 'stale');
      queryCapture = { id: observed.capture.captureId, revision: observed.capture.committedRevision.toString() };
    }
    return {
      state: 'ready',
      ...(queryCapture ? { queryCapture } : {}),
      basis: observed.basis,
      generation: row.generation,
      work: work(l),
    };
  } catch (error) {
    if (error instanceof Error) Object.defineProperty(error, 'work', { get: () => l.receipt(), configurable: true });
    throw error;
  }
}
export async function seekCanonicalSourceGroup(
  pool: Pool,
  input: CanonicalBoundCall & { generation: string; afterSubjectId: string | null; detectEnd?: true },
): Promise<CanonicalCandidateSeek> {
  input = bindSemanticObservations(input);
  const l = ledger(input);
  try {
    if (input.afterSubjectId !== null && routeOf(input.afterSubjectId) === null)
      throw new ProblemError('invalid_cursor');
    if (!(await current(pool, input, l))) return notReady(l, 'stale');
    const generation = await readGeneration(pool, input, input.generation, l);
    if (!generation || generation.state !== 'complete' || !same(generation.basis, input.basis))
      return notReady(l, 'unbuilt');
    const statements = CANONICAL_SOURCE_STATEMENTS();
    const detectEnd = input.detectEnd && l.allowance().remaining.candidateKeys >= 2;
    const [row, next] = await withBoundedReadConnection(pool, l.deadline, (client) =>
      query<{ subject: string }>(client, l, detectEnd ? statements.seekBoundary : statements.seek, [
        input.route,
        input.collectionId,
        input.generation,
        input.afterSubjectId,
      ]),
    );
    return {
      state: 'ready',
      subjectId: row?.subject ?? null,
      coveredThrough: row?.subject ?? input.afterSubjectId,
      exhausted: !row || (detectEnd === true && !next),
      work: work(l, {
        candidateKeys: row ? 1 : 0,
        lookaheadKeys: next ? 1 : 0,
        aliasKeys: 0,
        duplicateKeys: 0,
        internalDriverKeys: 0,
      }),
    };
  } catch (error) {
    if (error instanceof Error) Object.defineProperty(error, 'work', { get: () => l.receipt(), configurable: true });
    throw error;
  }
}
export async function readCanonicalSourceGroup(
  pool: Pool,
  input: CanonicalBoundCall & { progress: CanonicalGroupProgress; forContinue?: true },
): Promise<CanonicalGroupWindow> {
  input = bindSemanticObservations(input);
  const l = ledger(input);
  try {
    const p = input.progress;
    if (!same(p.basis, input.basis) || routeOf(p.pendingSubjectId) === null) throw new ProblemError('invalid_cursor');
    if (!(await current(pool, input, l))) return notReady(l, 'stale');
    const generation = await readGeneration(pool, input, p.generation, l);
    if (!generation || generation.state !== 'complete' || !same(generation.basis, input.basis))
      return notReady(l, 'unbuilt');
    const limit = Math.min(CANONICAL_SOURCE_RAW_KEY_LIMIT, l.allowance().remaining.candidateKeys);
    if (!limit) return notReady(l, 'allowance');
    if (input.forContinue && (p.after || input.basis.authority.kind !== 'private_builtin'))
      throw new ProblemError('invalid_cursor');
    const keys = [input.route, input.collectionId, p.generation, p.pendingSubjectId];
    const continuation = input.forContinue
      ? []
      : [p.after?.storedSubjectId ?? null, p.after ? drivers.indexOf(p.after.driver) : null, p.after?.factId ?? null];
    const statement = canonicalSourceGroupStatement(limit, input.forContinue);
    const rows = await withBoundedReadConnection(pool, l.deadline, (client) =>
      query<{ original: string; driver: number; fact: string; more?: boolean }>(client, l, statement, [
        ...keys,
        ...continuation,
        limit,
      ]),
    );
    const derived: CanonicalDerivedRow[] = rows.map((row) => {
      const driver = drivers[row.driver];
      if (!driver) throw new ProblemError('dependency_unavailable');
      return {
        canonicalSubjectId: p.pendingSubjectId,
        key: { driver, storedSubjectId: row.original, factId: row.fact },
      };
    });
    const after = derived.at(-1)?.key ?? p.after;
    return {
      state: 'ready',
      rows: derived,
      examinedThrough: after,
      exhausted: rows.length < limit || (input.forContinue === true && rows.at(-1)?.more === false),
      progress: { ...p, after },
      work: work(
        l,
        canonicalSourceRawSplit(
          derived.map((row) => row.key),
          p.pendingSubjectId,
        ),
      ),
    };
  } catch (error) {
    if (error instanceof Error) Object.defineProperty(error, 'work', { get: () => l.receipt(), configurable: true });
    throw error;
  }
}
export async function beginCanonicalSourceRepair(pool: Pool, input: CanonicalBoundCall): Promise<CanonicalRepairRead> {
  input = bindSemanticObservations(input);
  const l = ledger(input);
  try {
    const observed = await current(pool, input, l);
    if (!observed) return notReady(l, 'stale');
    const result = await mutate(pool, input, l, observed.metadata, async (tx) => {
      const [existing] = await query<LockedGeneration>(tx, l, CANONICAL_SOURCE_STATEMENTS().workingGeneration, [
        input.route,
        input.collectionId,
      ]);
      if (existing?.identity_held) return null;
      if (existing && same(existing.basis, input.basis)) return repair(existing);
      if (existing)
        await query(tx, l, CANONICAL_SOURCE_STATEMENTS().abandon, [
          input.route,
          input.collectionId,
          existing.generation,
        ]);
      // Old public/reader custody is retained. Missing disposition consumes capacity, never a fake release.
      const retained = await query(tx, l, CANONICAL_SOURCE_STATEMENTS().retainedGenerations, [
        input.route,
        input.collectionId,
      ]);
      if (retained.length === 2) return null;
      const generation = randomUUID(),
        driver = observed.metadata.authority === 'curated' ? 'member' : 'entry';
      await query(tx, l, CANONICAL_SOURCE_STATEMENTS().insertGeneration, [
        input.route,
        input.collectionId,
        generation,
        JSON.stringify(input.basis),
        driver,
        observed.metadata.createdAt === null ? observed.metadata.curatorAccountId : null,
      ]);
      await enqueueIntent(tx, {
        queue: 'maintenance',
        workflowName: CANONICAL_SOURCE_WORKFLOW,
        workflowId: `${CANONICAL_SOURCE_WORKFLOW}:${input.collectionId}:${generation}:0`,
        input: { accounts: [observed.metadata.curatorAccountId!], collectionId: input.collectionId },
      });
      return { generation, basis: input.basis, after: null, sourceExhausted: false };
    });
    return result ? { state: 'working', repair: result, work: work(l) } : notReady(l, 'source');
  } catch (error) {
    if (error instanceof Error) Object.defineProperty(error, 'work', { get: () => l.receipt(), configurable: true });
    throw error;
  }
}
export async function repairCanonicalSourceStep(
  pool: Pool,
  input: CanonicalBoundCall & { repair: CanonicalRepair },
): Promise<CanonicalRepairStep> {
  input = bindSemanticObservations(input);
  const l = ledger(input);
  try {
    const observed = await current(pool, input, l);
    if (!observed) return { state: 'basis_changed', repair: input.repair, examined: [], work: work(l) };
    const row = await readGeneration(pool, input, input.repair.generation, l);
    if (!row || row.state !== 'working' || !same(row.basis, input.basis)) return notReady(l, 'stale');
    if (row.source_exhausted) return { state: 'complete', repair: repair(row), examined: [], work: work(l) };
    if (!isDeepStrictEqual(repair(row), input.repair))
      return { state: 'working', repair: repair(row), examined: [], work: work(l) };
    if (row.driver === 'done') return notReady(l, 'incomplete');
    const limit = Math.min(100, l.allowance().remaining.candidateKeys);
    if (!limit) return notReady(l, 'allowance');
    const independentState =
      observed.metadata.authority === 'private_builtin' && observed.metadata.builtinKind === 'state';
    // Retained preparation closes the independent OWNER population, not the chosen state's entry slice.
    // The ordinary Source raw API deliberately keeps its entry-only state semantics. No Everything Source
    // or positive alias supplies permission/coverage here. Every range is a native indexed raw100 seek.
    const page = independentState
      ? await l.bounded(
          canonicalSourceWorkDimensions(canonicalSourceOwnerFactBound(limit)),
          () =>
            withBoundedReadConnection(pool, l.deadline, (client) =>
              readOwnerNativeFactPage(
                client,
                observed.metadata.curatorAccountId!,
                row.driver as OwnerNativeFactDriver,
                input.repair.after,
                limit,
              ),
            ),
          (page) => ({ candidateKeys: page.rows.length, emptySeeks: page.rows.length === 0 ? 1 : 0 }),
        )
      : await l.run((allowance) =>
          readNativeCollectionRawPage(pool, observed.metadata, {
            driver: row.driver === 'done' ? 'entry' : row.driver,
            after: input.repair.after,
            limit,
            deadline: input.deadline,
            allowance,
          }),
        );
    const originals = [...new Set(page.rows.map((r) => r.key.storedSubjectId))];
    const observations = semanticObservations(input);
    const mapped = await l.bounded(
      canonicalSourceWorkDimensions(semanticObservationBound(observations.canonical.mappingWork(originals))),
      () => observations.canonical.readMappings(pool, originals),
      (result) => result.work,
    );
    const mappings = mapped.value;
    // Mapping points supply identity for examined raw originals, never complete population evidence.
    if (
      mappings.length !== originals.length ||
      mappings.some(
        (mapping, index) =>
          mapping.state !== 'mapped' || mapping.original !== originals[index] || routeOf(mapping.terminal) === null,
      )
    )
      return notReady(l, 'identity');
    if (!(await current(pool, input, l)))
      return { state: 'basis_changed', repair: input.repair, examined: page.rows.map((r) => r.key), work: work(l) };
    const examined = page.rows.map((r) => r.key);
    const result = await mutate(pool, input, l, observed.metadata, async (tx) => {
      const [locked] = await query<LockedGeneration>(tx, l, CANONICAL_SOURCE_STATEMENTS().generationLock, [
        input.route,
        input.collectionId,
        row.generation,
      ]);
      if (!locked || locked.identity_held || locked.state === 'abandoned' || !same(locked.basis, input.basis))
        return null;
      // A sibling can commit the same page between our raw read and this lock.
      // Resume its durable checkpoint without writing our older page or publishing it twice.
      if (BigInt(locked.version) > BigInt(row.version)) return { advanced: false, repair: repair(locked) };
      if (locked.version !== row.version || locked.state !== 'working') return null;
      for (const item of page.rows) {
        const mapping = mappings[originals.indexOf(item.key.storedSubjectId)];
        if (!mapping || mapping.state !== 'mapped') throw new ProblemError('dependency_unavailable');
        await query(tx, l, CANONICAL_SOURCE_STATEMENTS().insertReference, [
          input.route,
          input.collectionId,
          row.generation,
          mapping.terminal,
          item.key.storedSubjectId,
          drivers.indexOf(item.key.driver),
          item.key.factId,
        ]);
      }
      const sequence: readonly CanonicalRawKey['driver'][] =
        observed.metadata.authority === 'curated' ? ['member'] : ['entry', 'label', 'session', 'copy'];
      const nextDriver = page.exhausted
        ? (sequence[sequence.indexOf(row.driver === 'done' ? 'entry' : row.driver) + 1] ?? 'done')
        : row.driver;
      const next: Generation = {
        ...row,
        driver: nextDriver,
        after_subject: page.exhausted ? null : (page.after?.storedSubjectId ?? null),
        after_fact: page.exhausted ? null : (page.after?.factId ?? null),
        source_exhausted: nextDriver === 'done',
      };
      await query(tx, l, CANONICAL_SOURCE_STATEMENTS().updateFrontier, [
        input.route,
        input.collectionId,
        row.generation,
        next.driver,
        next.after_subject,
        next.after_fact,
        next.source_exhausted,
      ]);
      await enqueueIntent(tx, {
        queue: 'maintenance',
        workflowName: CANONICAL_SOURCE_WORKFLOW,
        workflowId: `${CANONICAL_SOURCE_WORKFLOW}:${input.collectionId}:${row.generation}:${BigInt(row.version) + 1n}`,
        input: { accounts: [observed.metadata.curatorAccountId!], collectionId: input.collectionId },
      });
      return { advanced: true, repair: repair(next) };
    });
    if (!result) return notReady(l, 'stale');
    return {
      state: result.advanced && result.repair.sourceExhausted ? 'complete' : 'working',
      repair: result.repair,
      examined: result.advanced ? examined : [],
      work: work(l, canonicalSourceRawSplit(examined)),
    };
  } catch (error) {
    if (error instanceof Error) Object.defineProperty(error, 'work', { get: () => l.receipt(), configurable: true });
    throw error;
  }
}
export async function publishCanonicalSourceRepair(
  pool: Pool,
  input: CanonicalBoundCall & { repair: CanonicalRepair },
): Promise<CanonicalPublication> {
  input = bindSemanticObservations(input);
  const l = ledger(input);
  try {
    const observed = await current(pool, input, l);
    if (!observed) return { state: 'basis_changed', work: work(l) };
    const result = await mutate(pool, input, l, observed.metadata, async (tx) => {
      const [row] = await query<LockedGeneration>(tx, l, CANONICAL_SOURCE_STATEMENTS().generationLock, [
        input.route,
        input.collectionId,
        input.repair.generation,
      ]);
      if (!row || !same(row.basis, input.basis)) return 'basis_changed' as const;
      if (row.identity_held || !row.source_exhausted || row.state === 'abandoned') return 'incomplete' as const;
      if (observed.metadata.createdAt === null) {
        // The real Semantic summary stays locked through the query capture and ready-head publication.
        await commitObservedScope(tx, l, observed.metadata, observed.capture, semanticObservations(input));
      }
      await query(tx, l, CANONICAL_SOURCE_STATEMENTS().completeGeneration, [
        input.route,
        input.collectionId,
        row.generation,
        observed.metadata.createdAt === null ? observed.capture.captureId : null,
        observed.metadata.createdAt === null ? observed.capture.committedRevision.toString() : null,
      ]);
      await query(tx, l, CANONICAL_SOURCE_STATEMENTS().publishHead, [input.route, input.collectionId, row.generation]);
      return 'published' as const;
    });
    return result ? { state: result, work: work(l) } : notReady(l, 'source');
  } catch (error) {
    if (error instanceof Error) Object.defineProperty(error, 'work', { get: () => l.receipt(), configurable: true });
    throw error;
  }
}

type ForeignServingCut = {
  generation: string;
  plan_key: string;
  job_id: string;
  job_epoch: string;
  job_transaction_id: string;
  scope_digest: string;
  seal_transaction_id: string;
};

/** The job-home observation is released before this Source command. Published control
 * is terminal for that job. The Source rechecks its own current capture, finish and
 * sealed generation under lock before changing its real canonical serving pointer.
 */
export async function publishForeignIdentityCanonicalSource(pool: Pool, input: CanonicalBoundCall): Promise<boolean> {
  input = bindSemanticObservations(input);
  const l = ledger(input);
  const observed = await current(pool, input, l);
  if (
    !observed ||
    observed.metadata.createdAt !== null ||
    observed.metadata.builtinKind !== 'everything' ||
    !observed.metadata.curatorAccountId ||
    observed.metadata.curatorAccountId !== input.ownerAccountId
  )
    return false;

  const { metadata, capture } = observed;
  const revision = capture.committedRevision.toString();
  const scopeValues = [
    input.route,
    input.collectionId,
    metadata.curatorAccountId,
    JSON.stringify(nativeSourceIdentity(metadata)),
    capture.captureId,
    revision,
  ];
  const statements = CANONICAL_SOURCE_STATEMENTS();
  const readCut = async (client: Client) =>
    (await query<ForeignServingCut>(client, l, statements.foreignServingCut, scopeValues))[0];
  const expected = await withBoundedReadConnection(pool, l.deadline, readCut);
  if (!expected) return false;
  const jobRoute = routeOf(expected.job_id);
  if (jobRoute === null || partitionOf(jobRoute) === partitionOf(input.route)) return false;
  const published = await withBoundedReadConnection(pool, l.deadline, async (client) => {
    const point = statements.foreignServingPublishedJob;
    const read = point.prepare({
      home: partitionOf(jobRoute),
      jobId: expected.job_id,
      epoch: expected.job_epoch,
      scopeDigest: expected.scope_digest,
      transactionId: expected.job_transaction_id,
    });
    const cost = canonicalSourceWorkDimensions(assertCanonicalSourceBound(point.bound));
    return l.bounded(
      cost,
      () => read(client, l.deadline),
      (present) => ({ emptySeeks: present ? 0 : cost.emptySeeks, candidateKeys: 0 }),
    );
  });
  if (!published) return false;

  return (
    (await mutate(pool, input, l, metadata, async (tx) => {
      if (!isDeepStrictEqual(await readCut(tx), expected)) return false;
      const [seal] = await query<{ transactionId: string }>(tx, l, statements.foreignServingNativeSeal, [
        input.route,
        input.collectionId,
        expected.plan_key,
      ]);
      if (seal?.transactionId !== expected.seal_transaction_id) return false;
      await commitObservedScope(tx, l, metadata, capture, semanticObservations(input));
      const completed = await query(tx, l, statements.completeForeignServingCut, [
        input.route,
        input.collectionId,
        expected.generation,
        capture.captureId,
        revision,
        JSON.stringify(input.basis),
        expected.plan_key,
      ]);
      if (completed.length !== 1) return false;
      await query(tx, l, statements.publishHead, [input.route, input.collectionId, expected.generation]);
      return true;
    })) ?? false
  );
}

async function commitObservedScope(
  tx: OperationalTransaction,
  l: CollectionSourceLedger,
  metadata: NativeCollectionMetadata,
  observation: LibrarySemanticScopeObservation,
  observations: LibrarySemanticObservationCapability,
) {
  const commitInput = {
    route: metadata.route,
    collectionId: metadata.collectionId,
    sourceFence: nativeSourceFence(metadata),
    observation,
  };
  const declaration = observations.canonical.scopeCommitWork(commitInput);
  const committed = await l.bounded(
    semanticObservationBound(declaration),
    () => observations.canonical.commitScopeCapture(tx, commitInput),
    (result) => result.work,
  );
  if (committed.value !== undefined) throw new TypeError('Semantic capture commit returned an unexpected value');
}

async function restartUnpublishedCapture(
  pool: Pool,
  input: CanonicalCall,
  l: CollectionSourceLedger,
  metadata: NativeCollectionMetadata,
  saved: ScopeRow,
  fence: string,
): Promise<boolean> {
  const old = saved.frontier;
  if (!old || saved.capture !== null || saved.revision !== null) return false;
  return (await mutate(pool, input, l, metadata, async (tx) => {
    // Recheck the writer change. Public custody keeps even the interrupted native scan.
    const [reset] = await query(tx, l, CANONICAL_SOURCE_STATEMENTS().restartScopeCapture, [
      input.route,
      input.collectionId,
      fence,
      JSON.stringify(old),
      old.captureId,
      routeOf(metadata.curatorAccountId!),
    ]);
    if (!reset) return false;
    await enqueueIntent(tx, {
      queue: 'maintenance',
      workflowName: CANONICAL_SOURCE_WORKFLOW,
      workflowId: `${CANONICAL_SOURCE_WORKFLOW}:${input.collectionId}:${old.captureId}:restart`,
      input: { accounts: [metadata.curatorAccountId!], collectionId: input.collectionId },
    });
    return true;
  })) === true;
}

/** Bounded native population capture precedes canonical mapping; source originals include rejects/order inputs. */
export async function advanceCanonicalSourceCapture(
  pool: Pool,
  input: CanonicalCall,
  continueRegistration = false,
  previous?: RegistrationAdvance,
): Promise<CanonicalAuthorityRead> {
  input = bindSemanticObservations(input);
  const l = ledger(input);
  try {
    const context = contexts.get(pool);
    const { metadata } = await l.run((allowance) =>
      readNativeCollectionWorkingMetadata(pool, input, { deadline: input.deadline, allowance }),
    );
    if (
      !context ||
      !metadata ||
      !metadata.curatorAccountId ||
      (input.ownerAccountId !== undefined && input.ownerAccountId !== metadata.curatorAccountId) ||
      metadata.state !== 'active' ||
      (metadata.authority !== 'curated' && metadata.authority !== 'private_builtin')
    )
      return notReady(l, 'source');
    const fence = nativeSourceFence(metadata);
    let [row] = await withBoundedReadConnection(pool, l.deadline, (client) =>
      query<ScopeRow>(client, l, CANONICAL_SOURCE_STATEMENTS().scope, [input.route, input.collectionId, fence]),
    );
    if (!row) {
      const identity = nativeSourceIdentity(metadata);
      await mutate(pool, input, l, metadata, async (tx) => {
        const retained = await query<{ source_fence: string }>(tx, l, CANONICAL_SOURCE_STATEMENTS().retainedScopes, [
          input.route,
          input.collectionId,
        ]);
        if (retained.length === 2) {
          if (metadata.createdAt !== null || retained.some((scope) => scope.source_fence === fence)) return;
          // The worker holds the current logical Source and fact head. A superseded empty reservation
          // that never opened native custody can be dropped before admitting the new cut.
          const retired = await query(tx, l, CANONICAL_SOURCE_STATEMENTS().retireEmptyLogicalScope, [
            input.route,
            input.collectionId,
            retained.map((scope) => scope.source_fence),
            fence,
            metadata.curatorAccountId,
            metadata.sourceGeneration,
            metadata.stamp.epoch,
          ]);
          if (retired.length !== 1) return;
        }
        await query(tx, l, CANONICAL_SOURCE_STATEMENTS().insertScope, [
          input.route,
          input.collectionId,
          fence,
          JSON.stringify(identity),
          metadata.createdAt === null ? metadata.curatorAccountId : null,
        ]);
      });
      [row] = await withBoundedReadConnection(pool, l.deadline, (client) =>
        query<ScopeRow>(client, l, CANONICAL_SOURCE_STATEMENTS().scope, [input.route, input.collectionId, fence]),
      );
    }
    if (!row || !isDeepStrictEqual(row.identity, nativeSourceIdentity(metadata))) return notReady(l, 'source');
    if (
      row.capture &&
      row.revision !== null &&
      row.frontier?.driver === 'done' &&
      row.frontier.captureId === row.capture
    ) {
      const capture = await revalidateCapture(
        pool,
        {
          key: scopeKey(row.identity),
          captureId: row.capture,
          committedRevision: BigInt(row.revision),
        },
        l,
        semanticObservations(input),
      );
      if (capture)
        return {
          state: 'admitted',
          basis: observedBasis(metadata, capture),
          observation: metadata.stamp,
          work: work(l),
        };
    }
    const custody = createNativeLibrarySourceCustody({ pool });
    if (!row.frontier || row.frontier.driver !== 'done') {
      if (l.allowance().remaining.candidateKeys < 1) return notReady(l, 'allowance');
      const page = await l.run((allowance) => {
        const capture = { identity: row.identity, deadline: input.deadline, allowance };
        if (metadata.createdAt === null && row.frontier === null)
          return captureCanonicalEverythingFirstPage(pool, capture);
        return custody.capturePage({
          ...capture,
          frontier: row.frontier,
          limit: Math.min(100, allowance.remaining.candidateKeys),
          replayCommittedPage: true,
        });
      });
      if (page.status !== 'pending') {
        if (page.reason === 'writer' && (await restartUnpublishedCapture(pool, input, l, metadata, row, fence)))
          return notReady(l, 'incomplete');
        return notReady(l, 'identity');
      }
      await mutate(pool, input, l, metadata, async (tx) => {
        const changed = await query(tx, l, CANONICAL_SOURCE_STATEMENTS().updateScopeFrontier, [
          input.route,
          input.collectionId,
          fence,
          JSON.stringify(page.frontier),
          row!.frontier ? JSON.stringify(row!.frontier) : null,
        ]);
        if (changed.length)
          await enqueueIntent(tx, {
            queue: 'maintenance',
            workflowName: CANONICAL_SOURCE_WORKFLOW,
            workflowId: `${CANONICAL_SOURCE_WORKFLOW}:${input.collectionId}:${page.frontier.captureId}:${page.frontier.version}`,
            input: { accounts: [metadata.curatorAccountId!], collectionId: input.collectionId },
          });
      });
      return notReady(l, 'incomplete');
    }
    const completed = await l.run((allowance) =>
      custody.finishCapture({ identity: row.identity, frontier: row.frontier!, deadline: input.deadline, allowance }),
    );
    if (completed.status !== 'complete') {
      if (completed.reason === 'writer' && (await restartUnpublishedCapture(pool, input, l, metadata, row, fence)))
        return notReady(l, 'incomplete');
      return notReady(l, 'identity');
    }
    const [predecessor] = await withBoundedReadConnection(pool, l.deadline, (client) =>
      query<ScopeRow>(client, l, CANONICAL_SOURCE_STATEMENTS().predecessorScope, [
        input.route,
        input.collectionId,
        fence,
      ]),
    );
    const observations = semanticObservations(input);
    const key = scopeKey(row.identity);
    const frontier = row.frontier;
    const { registered } = await l.run(async (allowance) => {
      const registered = await observations.canonical.registerScope(pool, {
        key,
        ...(predecessor?.frontier
          ? {
              replaces: {
                key: scopeKey(predecessor.identity),
                captureId: predecessor.capture,
              },
            }
          : {}),
        deadline: input.deadline,
        capture: { kind: 'library', capture: completed.capture, frontier, allowance },
      });
      return { registered, work: semanticObservationReceipt(registered.work, allowance.reservationId) };
    });
    if (registered.status === 'pending') {
      const { step, successor } = registrationHandoff(
        fence,
        registered.progressTransaction,
        continueRegistration,
        previous,
      );
      if (step) return { ...notReady(l, 'registration_pending'), registration: step };
      if (successor && (metadata.createdAt === null || metadata.authority === 'curated')) {
        await mutate(pool, input, l, metadata, (tx) =>
          enqueueIntent(tx, {
            queue: 'maintenance',
            workflowName: CANONICAL_SOURCE_WORKFLOW,
            workflowId: `${CANONICAL_SOURCE_WORKFLOW}:${input.collectionId}:registration:${successor}`,
            input: { accounts: [metadata.curatorAccountId!], collectionId: input.collectionId },
          }),
        );
      }
      return notReady(l, 'registration_pending');
    }
    if (registered.status !== 'registered') return notReady(l, 'identity');
    const observation = registered.observation;
    if (!observation) return notReady(l, 'identity');
    await mutate(pool, input, l, metadata, async (tx) => {
      await commitObservedScope(tx, l, metadata, observation, observations);
    });
    const observed = await observe(pool, input, l);
    return observed
      ? { state: 'admitted', basis: observed.basis, observation: observed.metadata.stamp, work: work(l) }
      : notReady(l, 'identity');
  } catch (error) {
    if (error instanceof Error) Object.defineProperty(error, 'work', { get: () => l.receipt(), configurable: true });
    throw error;
  }
}
