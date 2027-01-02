/** The sole Collection Source ABI and native runtime composition.
 * Ordinary owner-working calls use the registered server query context, never a caller purpose flag.
 * A selected public output and its curator's private working capture remain separate authorities.
 */
import type { Pool } from 'pg';
import type { KernelClock } from '../clock.ts';
import type { AuthoritativeTime } from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { Access, Actor } from '../request/access.ts';
import { SubjectRedirectError } from '../semantic/contract/subject-errors.ts';

import type { RawOrdinalCollectionPrefix, ReadRawOrdinalCollectionPrefix } from './collection-source-order.ts';
import type { ScopeWorkContext } from './adapters/preparation-work.ts';
import { isDeepStrictEqual } from 'node:util';
import {
  CANONICAL_SOURCE_RAW_KEY_LIMIT,
  COLLECTION_SOURCE_WORK_GROUP_LIMIT,
} from './contract/collection-page-limits.ts';
export { COLLECTION_SOURCE_DRIVER_COUNT } from './contract/collection-page-limits.ts';
import {
  readCollectionSourceWorkState,
  readCollectionSourceWorkGroup,
  seekCollectionSourceWorkGroup,
  type CollectionSourceWorkState,
} from './collection-source-work-native.ts';

import { peekLibraryDomain, requireLibraryPresentation } from './domain-binding.ts';
import { builtinCollectionId, type DynamicBuiltinCollectionKey } from './builtin-identity.ts';
import { librarySemanticObservations } from './semantic-observation.ts';
import type { LibrarySemanticObservationCapability } from './contract/semantic-observation.ts';
import type { WorkAllowance, WorkReceipt } from './contract/work-dimensions.ts';
export type { WorkAllowance, WorkDimensions, WorkReceipt } from './contract/work-dimensions.ts';
import {
  libraryActorOf,
  nativeEvidence,
  preparedSource,
  SubjectIdentityUnavailableError,
  type CanonicalCollectionCandidate,
  type CanonicalCollectionPrefix,
  type CollectionAliasProgress,
  type CollectionSourceAfter,
  type CollectionSourceAuthority,
  type CollectionSourceBasis,
  type CollectionSourceObservation,
  type CollectionSourceEvidence,
  type CollectionSubjectMembership,
  type NativeIdentityBasis,
  type PreparedCollectionSource,
  type RawStoredCollectionPrefix,
} from './contract/index.ts';

export {
  nativeEvidence,
  preparedSource,
  type CanonicalCollectionCandidate,
  type CanonicalCollectionPrefix,
  type CollectionAliasProgress,
  type CollectionSourceAfter,
  type CollectionSourceAuthority,
  type CollectionSourceBasis,
  type CollectionSourceObservation,
  type CollectionSubjectMembership,
  type NativeIdentityBasis,
  type PreparedCollectionSource,
  type RawStoredCollectionPrefix,
};
export type { CollectionSourceDriverOrdinal, CollectionSourceEvidence } from './contract/index.ts';

type SourceWorkContext<W extends ScopeWorkContext = ScopeWorkContext> = W extends ScopeWorkContext
  ? Readonly<{ actor?: never; at?: never; work: W }>
  : never;

export type CollectionSourceContext = Readonly<{ deadline: number }> &
  (Readonly<{ actor: Actor; at: AuthoritativeTime; work?: never }> | SourceWorkContext);

export type PrepareCollectionSource = CollectionSourceContext & {
  readonly collectionId: string;
  readonly allowance: WorkAllowance;
  readonly logical?: boolean;
};

export type CollectionSourceCall = CollectionSourceContext & {
  readonly source: PreparedCollectionSource;
  readonly allowance: WorkAllowance;
};

export type ContainsCollectionSubject = CollectionSourceCall & {
  readonly subjectId: string;
  readonly forContinue?: true;
  readonly progress?: CollectionAliasProgress;
  readonly positiveEvidence?: CollectionSourceEvidence;
};

export interface CollectionSource {
  prepare(input: PrepareCollectionSource): Promise<{ source: PreparedCollectionSource; work: WorkReceipt }>;
  canonicalFrontier(source: PreparedCollectionSource): { basis: CanonicalBasis; generation: string };
  prefix(
    input: CollectionSourceCall & { readonly afterSubjectId: string | null; readonly candidateLimit?: number },
  ): Promise<CanonicalCollectionPrefix>;
  containsSubject(input: ContainsCollectionSubject): Promise<CollectionSubjectMembership>;
  readRawStoredPrefix(
    input: CollectionSourceCall & { readonly afterStoredSubjectId: string | null },
  ): Promise<RawStoredCollectionPrefix>;
  readRawOrdinalPrefix(input: ReadRawOrdinalCollectionPrefix): Promise<RawOrdinalCollectionPrefix>;
}

import { routeOf } from '../route/route.ts';
import {
  readNativeCollectionMetadata,
  authorizeNativeCollectionMetadata,
  readNativeCollectionRawPage,
  readNativeCollectionRawOrdinalPage,
  probeNativeCollectionOriginal,
  readNativeCollectionStateGroup,
  readNativeLogicalBuiltinBinding,
  type NativeCollectionMetadata,
  type NativeLogicalBuiltinBinding,
} from './collection-source-native.ts';
import { CollectionSourceLedger } from './collection-native-work.ts';
import {
  readCanonicalSourceState,
  readCanonicalSourceGroup,
  seekCanonicalSourceGroup,
  nativeSourceIdentity,
  readPublishedEverythingState,
  type CanonicalAllowance,
  type CanonicalBasis,
  type CanonicalWork,
  type CanonicalRawKey,
} from './canonical-source-store.ts';
import { nativeSourceFence } from './native-source-fence.ts';
// Cursor driver ordinals; the order is part of the encoded cursor and matches COLLECTION_SOURCE_DRIVER_COUNT.
const sourceDrivers = ['member', 'entry', 'label', 'session', 'copy', 'output'] as const;

type Prepared = {
  metadata: NativeCollectionMetadata;
  basis: CanonicalBasis;
  generation: string;
  /** The capture-time producer binding is re-resolved through this exact Source on every operation. */
  logicalBinding?: NativeLogicalBuiltinBinding;
  /** Mechanical handles cannot be reused through a different episode or the ordinary reader branch. */
  workBinding?: Readonly<{ kind: string; locator: unknown }>;
};
function isCurrentLogicalBuiltin(metadata: NativeCollectionMetadata, actor: Actor): boolean {
  if (
    actor.kind !== 'account' ||
    metadata.authority !== 'private_builtin' ||
    metadata.membershipKind !== 'dynamic' ||
    metadata.visibility !== 'private' ||
    metadata.curatorAccountId !== actor.accountId
  )
    return false;
  let key: DynamicBuiltinCollectionKey;
  switch (metadata.builtinKind) {
    case 'everything':
      key = { kind: 'everything' };
      break;
    case 'liked':
      key = { kind: 'liked' };
      break;
    case 'state':
      if (!metadata.profileId || !metadata.stateSetId || !metadata.stateId) return false;
      key = {
        kind: 'state',
        profileId: metadata.profileId,
        stateSetId: metadata.stateSetId,
        stateId: metadata.stateId,
      };
      break;
    default:
      return false;
  }
  return builtinCollectionId(actor.accountId, key) === metadata.collectionId;
}
function canonicalAllowance(a: WorkAllowance, rawLimit = CANONICAL_SOURCE_RAW_KEY_LIMIT): CanonicalAllowance {
  return {
    reservationId: a.reservationId,
    rawKeys: Math.min(rawLimit, a.remaining.candidateKeys),
    nativeRows: a.remaining.nativeRows,
    nativePoints: a.remaining.nativePoints,
    emptySeeks: a.remaining.emptySeeks,
    statements: a.remaining.statements,
    bytes: a.remaining.bytes,
    identityMetadataRows: a.remaining.identityMetadataRows,
  };
}
function canonicalReceipt(w: CanonicalWork): WorkReceipt {
  return {
    reservationId: w.reservationId,
    used: {
      candidateKeys: w.candidateKeys + w.aliasKeys + w.duplicateKeys + w.lookaheadKeys + w.internalDriverKeys,
      nativeRows: w.nativeRows,
      nativePoints: w.nativePoints,
      emptySeeks: w.emptySeeks,
      statements: w.statements,
      bytes: w.bytes,
      identityMetadataRows: w.identityMetadataRows,
      witnessKeys: 0,
    },
  };
}
async function useCanonical<T extends { work: CanonicalWork }>(
  l: CollectionSourceLedger,
  operation: () => Promise<T>,
): Promise<T> {
  const settled = await l.run(async () => {
    const result = await operation();
    return { result, work: canonicalReceipt(result.work) };
  });
  return settled.result;
}
export async function requireCanonicalGeneration(
  pool: Pool,
  metadata: NativeCollectionMetadata,
  deadline: number,
  l: CollectionSourceLedger,
  semanticObservations?: LibrarySemanticObservationCapability,
) {
  // Liked has a separate Content source/version contract. Treating it as the Everything fact union would
  // produce an incorrect empty page, so keep it unavailable until that source is bound here.
  if (metadata.authority === 'private_builtin' && metadata.builtinKind === 'liked')
    throw new ProblemError('dependency_unavailable');
  // The private canonical producer below cannot certify a public/frozen output capture.
  if (metadata.authority !== 'curated' && metadata.authority !== 'private_builtin')
    throw new ProblemError('dependency_unavailable');
  const result = await useCanonical(l, () =>
    readCanonicalSourceState(pool, {
      route: metadata.route,
      collectionId: metadata.collectionId,
      deadline,
      ...(semanticObservations ? { semanticObservations } : {}),
      allowance: canonicalAllowance(l.allowance()),
    }),
  );
  if (result.state !== 'ready') throw new ProblemError('dependency_unavailable');
  if (result.basis.sourceFence !== nativeSourceFence(metadata)) throw new ProblemError('stale_cursor');
  return result;
}

function observation(metadata: NativeCollectionMetadata, basis: CanonicalBasis): CollectionSourceObservation {
  return {
    route: metadata.route,
    collectionId: metadata.collectionId,
    sourceIdentity: nativeSourceIdentity(metadata),
    incarnation: metadata.incarnation,
    revision: metadata.revision,
    authority: basis.authority,
    stamp: metadata.stamp,
    basis: {
      digest: basis.digest,
      identity: basis.identity,
      query: basis.meaning,
      profilePins: metadata.releaseDigest ? [metadata.releaseDigest] : [],
      projection: null,
    },
  };
}
function decodeSourceAfter(value: CollectionSourceAfter | null): CanonicalRawKey | null {
  if (value === null) return null;
  const parts = /^1:([0-5]):([0-9a-f-]{36}):([0-9a-f-]{36})$/.exec(value);
  if (!parts || routeOf(parts[2]!) === null || routeOf(parts[3]!) === null) throw new ProblemError('invalid_cursor');
  const driver = sourceDrivers[Number(parts[1])];
  if (!driver) throw new ProblemError('invalid_cursor');
  return { driver, storedSubjectId: parts[2]!, factId: parts[3]! };
}
function encodeSourceAfter(key: CanonicalRawKey | null): CollectionSourceAfter | null {
  if (!key) return null;
  const driver = sourceDrivers.indexOf(key.driver);
  if (driver === 0 || driver === 1 || driver === 2 || driver === 3 || driver === 4 || driver === 5)
    return `1:${driver}:${key.storedSubjectId}:${key.factId}`;
  throw new ProblemError('invalid_cursor');
}
/** Handles retain provenance, never Access. Every operation reauthorizes current source and identity scope. */
export function createCollectionSource(dependencies: {
  pool: Pool;
  access: Access;
  clock?: KernelClock;
  semanticObservations?: LibrarySemanticObservationCapability;
}): CollectionSource {
  return createCollectionSourceRuntime(dependencies, false);
}

/** Local bridge for one ordinary page: fixed structural limits drive Source work, receipts still admit it. */
export function createOrdinaryCollectionPageSource(
  dependencies: {
    pool: Pool;
    access: Access;
    clock?: KernelClock;
    semanticObservations?: LibrarySemanticObservationCapability;
  },
  publishedEverythingPage = false,
): CollectionSource {
  return createCollectionSourceRuntime(dependencies, true, publishedEverythingPage);
}

function createCollectionSourceRuntime(
  dependencies: {
    pool: Pool;
    access: Access;
    clock?: KernelClock;
    semanticObservations?: LibrarySemanticObservationCapability;
  },
  fixedPageWork: boolean,
  publishedEverythingPage = false,
): CollectionSource {
  let observations = dependencies.semanticObservations;
  const semanticObservations = () => (observations ??= librarySemanticObservations());
  const prepared = new WeakMap<PreparedCollectionSource, Prepared>();
  async function authorize(
    input: Extract<CollectionSourceContext, { actor: Actor }>,
    metadata: NativeCollectionMetadata,
    l: CollectionSourceLedger,
  ) {
    const allowed = await l.run((allowance) =>
      authorizeNativeCollectionMetadata(dependencies.pool, metadata, {
        ...input,
        access: dependencies.access,
        allowance,
      }),
    );
    if (!allowed.authorized) throw new ProblemError('not_found');
  }
  async function logicalBinding(input: PrepareCollectionSource | CollectionSourceCall, l: CollectionSourceLedger) {
    if (input.work || !('actor' in input)) throw new ProblemError('dependency_unavailable');
    const collectionId = 'collectionId' in input ? input.collectionId : input.source.observation.collectionId;
    const route = routeOf(collectionId);
    if (route === null) throw new ProblemError('not_found');
    const current = await l.run((allowance) =>
      readNativeLogicalBuiltinBinding(dependencies.pool, {
        collectionId,
        deadline: input.deadline,
        allowance,
        access: dependencies.access,
        actor: input.actor,
        at: input.at,
        // Every ordinary owner page can use the exact open-gate point. Published query capture is a separate choice.
        ordinaryPage: fixedPageWork,
      }),
    );
    if (!current.binding) throw new ProblemError('not_found');
    if (!current.binding.ready) throw new ProblemError('dependency_unavailable');
    return current.binding;
  }
  async function ready(input: CollectionSourceContext, metadata: NativeCollectionMetadata, l: CollectionSourceLedger) {
    return requireCanonicalGeneration(dependencies.pool, metadata, input.deadline, l, semanticObservations());
  }
  async function revalidate(
    input: CollectionSourceCall,
    l: CollectionSourceLedger,
    current?: CollectionSourceWorkState,
  ): Promise<Prepared> {
    const saved = prepared.get(input.source);
    if (!saved) throw new ProblemError('invalid_cursor');
    if (input.work) {
      if (
        !current ||
        !isDeepStrictEqual(saved.workBinding, { kind: input.work.kind, locator: input.work.locator }) ||
        saved.generation !== current.generation ||
        !isDeepStrictEqual(saved.basis, current.basis) ||
        !isDeepStrictEqual(input.source.observation, current.observation)
      )
        throw new ProblemError('semantic_not_ready');
      return saved;
    }
    if (saved.workBinding) throw new ProblemError('invalid_cursor');
    if (saved.logicalBinding) {
      const currentBinding = await logicalBinding(input, l);
      if (!isDeepStrictEqual(currentBinding, saved.logicalBinding)) throw new ProblemError('stale_cursor');
    }
    // The logical binding already performed this owner admission at the caller's native read time.
    if (!saved.logicalBinding || saved.metadata.createdAt !== null) await authorize(input, saved.metadata, l);
    const state = await ready(input, saved.metadata, l);
    if (state.basis.digest !== saved.basis.digest || state.generation !== saved.generation)
      throw new ProblemError('stale_cursor');
    return saved;
  }
  async function guarded<T>(
    input: PrepareCollectionSource | CollectionSourceCall,
    body: (l: CollectionSourceLedger, current?: CollectionSourceWorkState) => Promise<T>,
  ) {
    if (!Number.isFinite(input.deadline) || Date.now() >= input.deadline)
      throw new ProblemError('dependency_unavailable');
    const l = new CollectionSourceLedger(input.allowance, input.deadline);
    try {
      if (input.work) {
        const collectionId = 'collectionId' in input ? input.collectionId : input.source.observation.collectionId;
        if (collectionId !== input.work.locator.collectionId) throw new ProblemError('semantic_not_ready');
        const current = await readCollectionSourceWorkState(dependencies.pool, input.work, {
          access: dependencies.access,
          deadline: input.deadline,
        });
        if ('source' in input && !isDeepStrictEqual(input.source.observation, current.observation))
          throw new ProblemError('semantic_not_ready');
        const result = await body(l, current);
        // This is a fresh native admission on the SAME live Core client, not a cached getter verdict.
        const final = await readCollectionSourceWorkState(dependencies.pool, input.work, {
          access: dependencies.access,
          deadline: input.deadline,
        });
        if (
          !isDeepStrictEqual(current.definition, final.definition) ||
          current.generation !== final.generation ||
          !isDeepStrictEqual(current.basis, final.basis) ||
          !isDeepStrictEqual(current.metadata, final.metadata)
        )
          throw new ProblemError('semantic_not_ready');
        // Final comparisons consume the same reservation and are included in every successful receipt.
        return { ...result, work: l.receipt() };
      }
      return await body(l);
    } catch (error) {
      if (error instanceof Error) Object.defineProperty(error, 'work', { value: l.receipt(), configurable: true });
      throw error;
    }
  }
  /** The mapping locates the two current references. It cannot authorize either endpoint.
   * A self-mapping has just one endpoint. Every distinct read spends the same caller's ledger.
   */
  async function readableOriginal(
    input: Extract<ContainsCollectionSubject, { actor: Actor }>,
    originalId: string,
    l: CollectionSourceLedger,
  ) {
    const { canonical } = semanticObservations();
    const [mapping] = await l.bounded(canonical.mappingWork([originalId]), async () => {
      const result = await canonical.readMappings(dependencies.pool, [originalId]);
      return result.value;
    });
    // An in-flight identity change proves neither membership nor absence.
    if (!mapping || mapping.state === 'pending') throw new ProblemError('dependency_unavailable');
    if (mapping.state === 'unavailable') throw new SubjectIdentityUnavailableError(mapping.reason);
    if (mapping.state === 'absent') return false;
    if (mapping.original !== originalId) throw new ProblemError('dependency_unavailable');
    if (mapping.terminal !== input.subjectId) return false;
    const { actor, at, deadline } = input;
    const reference = (id: string) =>
      l.authorize((work) =>
        requireLibraryPresentation().readExactSubjectReference(
          { ...dependencies, actor, at, context: { pool: dependencies.pool, deadline, work } },
          id,
        ),
      );
    const source = await reference(originalId);
    if (originalId === input.subjectId) return source.state === 'present';
    if (source.state !== 'redirect' || source.from !== originalId || source.to !== input.subjectId) return false;
    const terminal = await reference(input.subjectId);
    if (terminal.state === 'redirect') throw new SubjectRedirectError(terminal.from, terminal.to);
    return terminal.state === 'present';
  }
  async function membership(
    input: ContainsCollectionSubject,
    saved: Prepared,
    l: CollectionSourceLedger,
    current?: CollectionSourceWorkState,
  ): Promise<CollectionSubjectMembership> {
    if (routeOf(input.subjectId) === null) throw new ProblemError('not_found');
    const progress = input.progress;
    if (progress && (progress.subjectId !== input.subjectId || progress.basisDigest !== saved.basis.digest))
      throw new ProblemError('invalid_cursor');
    let after = decodeSourceAfter(progress?.sourceAfter ?? null);
    const obs = current?.observation ?? observation(saved.metadata, saved.basis);
    const partial = (reason: 'allowance' | 'native_evidence'): CollectionSubjectMembership => ({
      subjectId: input.subjectId,
      result: 'not_proven',
      reason,
      observation: obs,
      progress: after
        ? {
            subjectId: input.subjectId,
            basisDigest: saved.basis.digest,
            aliasAfter: null,
            sourceAfter: encodeSourceAfter(after),
          }
        : null,
      work: l.receipt(),
    });
    const positive = (originalSubjectId: string): CollectionSubjectMembership => ({
      result: true,
      subjectId: input.subjectId,
      positiveEvidence: { [nativeEvidence]: true, originalSubjectId },
      observation: obs,
      work: l.receipt(),
    });
    async function checkOriginal(originalId: string, keyHint?: CanonicalRawKey) {
      const probe = await l.run((allowance) =>
        probeNativeCollectionOriginal(dependencies.pool, saved.metadata, {
          originalId,
          ...(keyHint ? { keyHint } : {}),
          ...(input.work ? { tx: input.work.tx } : {}),
          deadline: input.deadline,
          allowance,
        }),
      );
      if (probe.result !== 'present') return probe.result;
      // Work has a live owner transaction. Ordinary reads release the home before resolving both Subject anchors.
      if (input.work) return 'present';
      if (!(await readableOriginal(input, originalId, l))) return 'absent';
      await revalidate(input, l, current);
      // The exact fact and the source admission may move while the Subject anchors are read.
      const final = await l.run((allowance) =>
        probeNativeCollectionOriginal(dependencies.pool, saved.metadata, {
          originalId,
          keyHint: probe.key,
          deadline: input.deadline,
          allowance,
        }),
      );
      return final.result === 'present' ? 'present' : 'not_proven';
    }
    // A canonical Subject often remains its own original. A previous native locator can select a merged original.
    const hinted = input.positiveEvidence?.[nativeEvidence]
      ? (input.positiveEvidence.originalSubjectId ?? input.subjectId)
      : input.subjectId;
    if (
      !input.work &&
      !progress &&
      saved.metadata.authority === 'curated' &&
      routeOf(hinted) !== null &&
      (await checkOriginal(hinted)) === 'present'
    )
      return positive(hinted);
    const raw = fixedPageWork
      ? COLLECTION_SOURCE_WORK_GROUP_LIMIT
      : input.work && current
        ? COLLECTION_SOURCE_WORK_GROUP_LIMIT
        : Math.min(COLLECTION_SOURCE_WORK_GROUP_LIMIT, Math.floor(l.allowance().remaining.candidateKeys / 4));
    if (!raw) return partial('allowance');
    const window =
      input.work && current
        ? await readCollectionSourceWorkGroup(input.work, current, input.subjectId, after, raw, {
            deadline: input.deadline,
          })
        : await useCanonical(l, () =>
            readCanonicalSourceGroup(dependencies.pool, {
              route: obs.route,
              collectionId: obs.collectionId,
              deadline: input.deadline,
              semanticObservations: semanticObservations(),
              allowance: canonicalAllowance(l.allowance(), raw),
              basis: saved.basis,
              ...(input.forContinue && saved.metadata.builtinKind === 'everything' ? { forContinue: true } : {}),
              progress: { pendingSubjectId: input.subjectId, after, generation: saved.generation, basis: saved.basis },
            }),
          );
    if (!('rows' in window)) return partial('native_evidence');
    if (saved.metadata.authority === 'private_builtin' && saved.metadata.builtinKind === 'state') {
      // A positive alias cannot bypass a newer clear (or a different state) elsewhere in the fibre.
      // Partial windows carry no winner; the existing bounded preparation owns larger groups.
      if (after !== null || !window.exhausted) return partial('native_evidence');
      const originals = [...new Set(window.rows.map((row) => row.key.storedSubjectId))];
      const state = await l.run((allowance) =>
        readNativeCollectionStateGroup(dependencies.pool, saved.metadata, {
          originals,
          ...(input.work ? { tx: input.work.tx } : {}),
          deadline: input.deadline,
          allowance,
        }),
      );
      if (state.result === 'not_proven') return partial('native_evidence');
      if (!input.work)
        for (const original of originals)
          if (!(await readableOriginal(input, original, l))) return partial('native_evidence');
      await revalidate(input, l, current);
      return state.result === true
        ? {
            result: true,
            subjectId: input.subjectId,
            positiveEvidence: { [nativeEvidence]: true, originalSubjectId: state.originalSubjectId },
            observation: obs,
            work: l.receipt(),
          }
        : {
            result: false,
            subjectId: input.subjectId,
            negativeEvidence: { [nativeEvidence]: true },
            observation: obs,
            work: l.receipt(),
          };
    }
    for (const row of window.rows) {
      // A current original and its current Subject anchors must both support the selected canonical member.
      const result = await checkOriginal(row.key.storedSubjectId, row.key);
      if (result === 'not_proven') return partial('native_evidence');
      if (result === 'present') return positive(row.key.storedSubjectId);
      after = row.key;
    }
    if (!window.exhausted) return partial('allowance');
    await revalidate(input, l, current);
    return {
      result: false,
      subjectId: input.subjectId,
      negativeEvidence: { [nativeEvidence]: true },
      observation: obs,
      work: l.receipt(),
    };
  }
  return {
    canonicalFrontier(source) {
      const saved = prepared.get(source);
      if (!saved) throw new ProblemError('invalid_cursor');
      return { basis: saved.basis, generation: saved.generation };
    },
    prepare(input) {
      return guarded(input, async (l, current) => {
        const route = routeOf(input.collectionId);
        if (route === null) throw new ProblemError('not_found');
        const logical = input.logical ? await logicalBinding(input, l) : undefined;
        if (publishedEverythingPage && logical?.key.kind === 'everything') {
          const published = await readPublishedEverythingState(dependencies.pool, logical, l, semanticObservations());
          if (published) {
            const source: PreparedCollectionSource = {
              [preparedSource]: true,
              queryCapture: published.queryCapture,
              observation: observation(published.metadata, published.basis),
            };
            prepared.set(source, {
              metadata: published.metadata,
              basis: published.basis,
              generation: published.generation,
              logicalBinding: logical,
            });
            return { source, work: l.receipt() };
          }
        }
        const { metadata } =
          current ??
          (await l.run((allowance) =>
            readNativeCollectionMetadata(
              dependencies.pool,
              { route, collectionId: input.collectionId },
              { deadline: input.deadline, allowance },
            ),
          ));
        if (!metadata || metadata.state !== 'active') {
          if (logical)
            throw new ProblemError('dependency_unavailable', {
              detail: 'The current logical owner binding has no prepared canonical Collection Source scope.',
            });
          throw new ProblemError('not_found');
        }
        if (!input.work && (!logical || metadata.createdAt !== null)) await authorize(input, metadata, l);
        if (input.logical && (!logical || !('actor' in input) || !isCurrentLogicalBuiltin(metadata, input.actor)))
          throw new ProblemError('dependency_unavailable', {
            detail: 'The current native Collection Source does not bind this owner logical identity.',
          });
        if (
          logical &&
          (logical.accountId !== metadata.curatorAccountId ||
            logical.sourceFence !== metadata.factFence ||
            logical.key.kind !== metadata.builtinKind ||
            (logical.key.kind === 'state' &&
              (logical.key.profileId !== metadata.profileId ||
                logical.key.stateSetId !== metadata.stateSetId ||
                logical.key.stateId !== metadata.stateId)))
        )
          throw new ProblemError('dependency_unavailable');
        const state = current ?? (await ready(input, metadata, l));
        const source: PreparedCollectionSource = {
          [preparedSource]: true,
          ...('queryCapture' in state && state.queryCapture ? { queryCapture: state.queryCapture } : {}),
          observation: current?.observation ?? observation(metadata, state.basis),
        };
        prepared.set(source, {
          metadata,
          basis: state.basis,
          generation: state.generation,
          ...(logical ? { logicalBinding: logical } : {}),
          ...(input.work
            ? { workBinding: { kind: input.work.kind, locator: Object.freeze({ ...input.work.locator }) } }
            : {}),
        });
        return { source, work: l.receipt() };
      });
    },
    containsSubject(input) {
      return guarded(input, async (l, current) => membership(input, await revalidate(input, l, current), l, current));
    },
    prefix(input: CollectionSourceCall & { afterSubjectId: string | null; candidateLimit?: number }) {
      if (
        input.candidateLimit !== undefined &&
        (!Number.isSafeInteger(input.candidateLimit) ||
          input.candidateLimit < 1 ||
          input.candidateLimit > COLLECTION_SOURCE_WORK_GROUP_LIMIT)
      )
        throw new RangeError('Invalid Collection Source candidate limit');
      if (input.work && input.candidateLimit === undefined)
        throw new RangeError('Selected Collection Source candidate limit required');
      return guarded(input, async (l, current) => {
        const saved = await revalidate(input, l, current),
          obs = current?.observation ?? observation(saved.metadata, saved.basis);
        if (input.afterSubjectId !== null && routeOf(input.afterSubjectId) === null)
          throw new ProblemError('invalid_cursor');
        const candidates: CanonicalCollectionCandidate[] = [];
        let coveredThrough = input.afterSubjectId,
          exhausted = false,
          groups = 0;
        if (fixedPageWork && input.candidateLimit === undefined)
          throw new RangeError('Ordinary Collection page candidate limit required');
        const selectedLimit = input.candidateLimit ?? Infinity;
        while (
          groups < selectedLimit &&
          candidates.length < COLLECTION_SOURCE_WORK_GROUP_LIMIT &&
          (input.work || fixedPageWork || l.allowance().remaining.candidateKeys > 0)
        ) {
          const seek =
            input.work && current
              ? await seekCollectionSourceWorkGroup(input.work, current, coveredThrough, {
                  deadline: input.deadline,
                })
              : await useCanonical(l, () =>
                  seekCanonicalSourceGroup(dependencies.pool, {
                    route: obs.route,
                    collectionId: obs.collectionId,
                    basis: saved.basis,
                    generation: saved.generation,
                    afterSubjectId: coveredThrough,
                    deadline: input.deadline,
                    allowance: canonicalAllowance(l.allowance(), 1),
                  }),
                );
          if (!('subjectId' in seek)) throw new ProblemError('dependency_unavailable');
          if (!seek.subjectId) {
            exhausted = true;
            break;
          }
          groups++;
          // Keep the last settled frontier when the seek leaves too little for a native group proof.
          // An empty Source can still prove exhaustion with the single seek key above.
          if (!input.work && !fixedPageWork && l.allowance().remaining.candidateKeys < 4) break;
          const result = await membership({ ...input, subjectId: seek.subjectId }, saved, l, current);
          if (result.result === 'not_proven') throw new ProblemError('dependency_unavailable');
          coveredThrough = seek.subjectId;
          if (result.result) candidates.push({ subjectId: result.subjectId, evidence: result.positiveEvidence });
        }
        if (!exhausted && coveredThrough === input.afterSubjectId) throw new ProblemError('dependency_unavailable');
        await revalidate(input, l, current);
        return {
          kind: 'canonical_subject_prefix',
          candidates,
          coveredThrough,
          exhausted,
          observation: obs,
          work: l.receipt(),
        };
      });
    },
    readRawStoredPrefix(input) {
      return guarded(input, async (l, current) => {
        const saved = await revalidate(input, l, current),
          ids: string[] = [];
        let after = input.afterStoredSubjectId,
          exhausted = false;
        if (after !== null && routeOf(after) === null) throw new ProblemError('invalid_cursor');
        const drivers: readonly CanonicalRawKey['driver'][] =
          saved.metadata.authority === 'curated'
            ? ['member']
            : saved.metadata.authority === 'activated_output'
              ? ['output']
              : saved.metadata.builtinKind === 'state'
                ? ['entry']
                : ['entry', 'label', 'session', 'copy'];
        while (
          (fixedPageWork
            ? ids.length < COLLECTION_SOURCE_WORK_GROUP_LIMIT
            : l.allowance().remaining.candidateKeys >= drivers.length) &&
          ids.length < COLLECTION_SOURCE_WORK_GROUP_LIMIT
        ) {
          const heads: string[] = [];
          for (const driver of drivers) {
            const page = await l.run((allowance) =>
              readNativeCollectionRawPage(dependencies.pool, saved.metadata, {
                driver,
                ...(input.work ? { tx: input.work.tx } : {}),
                after: after
                  ? {
                      driver,
                      storedSubjectId: after,
                      factId: driver === 'output' ? after : 'ffffffff-ffff-ffff-ffff-ffffffffffff',
                    }
                  : null,
                limit: 1,
                deadline: input.deadline,
                allowance,
              }),
            );
            if (page.rows[0]) heads.push(page.rows[0].key.storedSubjectId);
          }
          const first = heads.sort()[0];
          if (!first) {
            exhausted = true;
            break;
          }
          ids.push(first);
          after = first;
        }
        if (!ids.length && !exhausted) throw new ProblemError('dependency_unavailable');
        await revalidate(input, l, current);
        return {
          kind: 'raw_stored_subject_prefix',
          storedSubjectIds: ids,
          storedCoveredThrough: after,
          storedExhausted: exhausted,
          observation: current?.observation ?? observation(saved.metadata, saved.basis),
          work: l.receipt(),
        };
      });
    },
    readRawOrdinalPrefix(input) {
      return guarded(input, async (l, current) => {
        const saved = await revalidate(input, l, current);
        const page = await l.run((allowance) =>
          readNativeCollectionRawOrdinalPage(dependencies.pool, saved.metadata, {
            after: input.after,
            limit: input.limit,
            ...(input.work ? { tx: input.work.tx } : {}),
            deadline: input.deadline,
            allowance,
          }),
        );
        await revalidate(input, l, current);
        const actor = 'actor' in input ? input.actor : undefined;
        const domain = peekLibraryDomain();
        if (domain && actor) {
          const prepared = await domain.memberPreparation.prepare({
            actor: libraryActorOf(actor),
            collectionId: saved.metadata.collectionId,
            deadline: input.deadline,
            occurrences: page.rows.flatMap((row, index) =>
              row.subjectId === null
                ? []
                : [
                    {
                      occurrenceId: row.memberId,
                      subjectId: row.subjectId,
                      ordinal: index,
                      note: null,
                    },
                  ],
            ),
            observation: current?.observation ?? observation(saved.metadata, saved.basis),
          });
          if (prepared.status !== 'prepared') throw new ProblemError('dependency_unavailable');
        }
        return {
          kind: 'raw_curated_ordinal_prefix',
          rows: page.rows,
          frontier: page.frontier,
          exhausted: page.exhausted,
          observation: current?.observation ?? observation(saved.metadata, saved.basis),
          work: l.receipt(),
        };
      });
    },
  };
}
