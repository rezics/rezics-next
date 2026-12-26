import {
  SEARCH_INDEX_STATEMENT_KEYS,
  SEARCH_RECEIVING_ROLE_CAPTURE,
  SEARCH_RECEIVING_ROLE_SEEK,
} from './contract/identity-search-statement-bounds.ts';
import { LIBRARY_ADMITTED_DIRECTORY_CLOSING_METADATA } from '../library/contract/identity-admitted-directory-bounds.ts';
import type { NativeStepWork } from './identity-adapters/identity-epoch-contract.ts';
import type { WorkDimensions } from '../library/contract/work-dimensions.ts';

type Environment = Readonly<Record<string, string | undefined>>;

export { IDENTITY_SOURCE_ORIGINAL_SCHEDULE } from './contract/identity-source-schedule.ts';
export type {
  IdentitySourceLibraryOperation,
  IdentitySourceScheduledOperation,
} from './contract/identity-source-schedule.ts';

export type IdentitySourceMaintenanceConfig = Readonly<{
  native: NativeStepWork;
  library: WorkDimensions;
}>;

const prefix = 'KERNEL_IDENTITY_SOURCE_MAINTENANCE_';

// Baseline invocation: original Account settlement and two History Source checks.
// This is NOT the allocation for the installed guarded History handoff. Final frame
// adoption also requires initial/repeated Source verification and the sole Library
// producer's exact SQL declaration. Insufficient balances continue to refuse; the
// final composition owner derives the replacement aggregate and hard ceilings.
// Directory planning stays independently capped below.
// No PostgreSQL engine request is dispatched.
const nativeDefaults = {
  ROWS: 577,
  POINTS: 577,
  STATEMENTS: 173,
  BYTES: 630784,
  ENGINE_REQUESTS: 0,
} as const;

/** Keep the original two-child Source planning envelope bounded by remaining frame balance. */
export function identitySourceConsumerDirectoryPlan(allowance: NativeStepWork): Readonly<{
  envelope: NativeStepWork;
  child: NativeStepWork;
}> {
  const envelope = Object.freeze({
    rows: Math.min(100, allowance.rows),
    points: Math.min(200, allowance.points),
    statements: Math.min(36, allowance.statements),
    bytes: Math.min(229376, allowance.bytes),
    engineRequests: Math.min(0, allowance.engineRequests),
  });
  const child = Object.freeze({
    rows: Math.floor(envelope.rows / 2),
    points: Math.floor(envelope.points / 2),
    statements: Math.floor(envelope.statements / 2),
    bytes: Math.floor(envelope.bytes / 2),
    engineRequests: Math.floor(envelope.engineRequests / 2),
  });
  return Object.freeze({ envelope, child });
}

// One private Library effect selection uses the existing one-page bounds. Identity metadata
// is not read by this consumer path; the Source page is limited to one raw effect and keeps
// the established Collection Source SQL/point/byte caps for that child. Coordinator produce
// runs Search and Library participants inside this same independent frame; emptySeeks follows
// the statement ceiling so Search readJob (partition, job, ack) and later participant SQL
// can dispatch. Consumer page-end and sealed-empty probes still use two seeks, not this cap.
const libraryDefaults = {
  CANDIDATE_KEYS: 1,
  IDENTITY_METADATA_ROWS: 0,
  NATIVE_ROWS: 8192,
  NATIVE_POINTS: 128,
  WITNESS_KEYS: 1,
  STATEMENTS: 128,
  BYTES: 1048576,
  EMPTY_SEEKS: 128,
} as const;

// The existing one-role Search turn can retain two receiving records in one
// transaction. Account verification can carry the subject, actor and editor on
// each event. Fund both added roles at each event and one rollback control.
const additionalSearchRoles = 2 * (3 - 1);
const searchCaptureTurn = {
  STATEMENTS:
    additionalSearchRoles * (SEARCH_RECEIVING_ROLE_CAPTURE.statements + SEARCH_RECEIVING_ROLE_SEEK.statements) + 1,
  POINTS: additionalSearchRoles * (SEARCH_RECEIVING_ROLE_CAPTURE.points + SEARCH_RECEIVING_ROLE_SEEK.points),
  EMPTY_SEEKS:
    additionalSearchRoles * (SEARCH_RECEIVING_ROLE_CAPTURE.emptySeeks + SEARCH_RECEIVING_ROLE_SEEK.emptySeeks),
} as const;

function dimension(env: Environment, key: string, fallback: number, maximum: number): number {
  const name = `${prefix}${key}`;
  const raw = env[name];
  if (raw === undefined) return fallback;
  if (!/^(0|[1-9][0-9]*)$/.test(raw)) throw new TypeError(`Invalid ${name}`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value > maximum || (fallback !== 0 && value === 0))
    throw new TypeError(`Invalid ${name}`);
  return value;
}

/** Parse ceilings for independent Source work. These are never additive original
 * funding: the selected History route requires Accounts' private prepaid partition. */
export function readIdentitySourceMaintenanceConfig(
  env: Environment,
  scope: Readonly<{
    independentSearchWriter?: true;
    independentLibraryReceiver?: true;
    independentSearchReceiver?: true;
  }> = {},
): IdentitySourceMaintenanceConfig {
  const { independentSearchWriter, independentLibraryReceiver, independentSearchReceiver } = scope;
  // The independent writer can assemble or revalidate eight selected values in an owned turn.
  // Per key: seven disclosure/selection points, four provenance points and one source fence.
  // Include the wider count probe and the selection lookahead. Explicit limits still win.
  const additionalPoints = independentSearchWriter
    ? SEARCH_INDEX_STATEMENT_KEYS * (7 + 4 + 1) + SEARCH_INDEX_STATEMENT_KEYS + 2
    : 0;
  const searchReceiving = independentSearchWriter || independentSearchReceiver;
  const statements = searchReceiving
    ? Math.min(nativeDefaults.STATEMENTS, libraryDefaults.STATEMENTS + searchCaptureTurn.STATEMENTS)
    : libraryDefaults.STATEMENTS;
  const points = libraryDefaults.NATIVE_POINTS + additionalPoints + (searchReceiving ? searchCaptureTurn.POINTS : 0);
  const seeks = libraryDefaults.EMPTY_SEEKS + additionalPoints + (searchReceiving ? searchCaptureTurn.EMPTY_SEEKS : 0);
  // A manifest turn verifies a page and then adopts it or verifies its final
  // seal (two 19-row proofs). Mixed-home directory closure has its own bound.
  const libraryMetadataRows = independentLibraryReceiver
    ? Math.max(38, LIBRARY_ADMITTED_DIRECTORY_CLOSING_METADATA)
    : libraryDefaults.IDENTITY_METADATA_ROWS;
  return Object.freeze({
    native: Object.freeze({
      rows: dimension(env, 'NATIVE_ROWS', nativeDefaults.ROWS, nativeDefaults.ROWS),
      points: dimension(env, 'NATIVE_POINTS', nativeDefaults.POINTS, nativeDefaults.POINTS),
      statements: dimension(env, 'NATIVE_STATEMENTS', nativeDefaults.STATEMENTS, nativeDefaults.STATEMENTS),
      bytes: dimension(env, 'NATIVE_BYTES', nativeDefaults.BYTES, nativeDefaults.BYTES),
      engineRequests: dimension(env, 'NATIVE_ENGINE_REQUESTS', nativeDefaults.ENGINE_REQUESTS, 0),
    }),
    library: Object.freeze({
      candidateKeys: dimension(env, 'LIBRARY_CANDIDATE_KEYS', libraryDefaults.CANDIDATE_KEYS, 1),
      identityMetadataRows:
        env[`${prefix}LIBRARY_IDENTITY_METADATA_ROWS`] === undefined
          ? libraryMetadataRows
          : dimension(env, 'LIBRARY_IDENTITY_METADATA_ROWS', 0, libraryMetadataRows),
      nativeRows: dimension(env, 'LIBRARY_NATIVE_ROWS', libraryDefaults.NATIVE_ROWS, 8192),
      nativePoints: dimension(env, 'LIBRARY_NATIVE_POINTS', points, points),
      witnessKeys: dimension(env, 'LIBRARY_WITNESS_KEYS', libraryDefaults.WITNESS_KEYS, 1),
      statements: dimension(env, 'LIBRARY_STATEMENTS', statements, statements),
      bytes: dimension(env, 'LIBRARY_BYTES', libraryDefaults.BYTES, 1048576),
      emptySeeks: dimension(env, 'LIBRARY_EMPTY_SEEKS', seeks, seeks),
    }),
  });
}

/** Arithmetic for owner adoption only. This result cannot admit a Source callback,
 * authenticate an original, increase a child ceiling or create a private grant. */
export function composeIdentitySourceOriginalCosts(
  parts: Readonly<{
    accountsLocalControl: WorkDimensions | null;
    sourceHistoryNativeAllReachedCalls: WorkDimensions | null;
    libraryAllReachedCalls: WorkDimensions | null;
    additionalOriginalTransferControl: WorkDimensions | null;
  }>,
): Readonly<{ missing: readonly string[]; total: WorkDimensions | null }> {
  const axes = [
    'candidateKeys',
    'nativeRows',
    'identityMetadataRows',
    'nativePoints',
    'witnessKeys',
    'statements',
    'bytes',
    'emptySeeks',
  ] as const;
  const total = Object.fromEntries(axes.map((axis) => [axis, 0])) as Record<keyof WorkDimensions, number>;
  const missing: string[] = [];
  for (const name of [
    'accountsLocalControl',
    'sourceHistoryNativeAllReachedCalls',
    'libraryAllReachedCalls',
    'additionalOriginalTransferControl',
  ] as const) {
    const part = parts[name];
    if (part === null || part === undefined) {
      missing.push(name);
      continue;
    }
    const values = axes.map((axis) => part[axis]);
    if (
      Reflect.ownKeys(part).length !== axes.length ||
      axes.some((axis) => !Object.hasOwn(part, axis)) ||
      values.some((value) => !Number.isSafeInteger(value) || value < 0)
    )
      throw new TypeError('Original composition requires all eight explicit dimensions');
    axes.forEach((axis, index) => {
      total[axis] += values[index]!;
      if (!Number.isSafeInteger(total[axis])) throw new RangeError('Original composition overflow');
    });
  }
  return Object.freeze({ missing: Object.freeze(missing), total: missing.length ? null : Object.freeze(total) });
}

export type IdentitySourceReachedDeclaration = Readonly<{
  name: string;
  calls: number;
  declaration: Readonly<{ work: WorkDimensions; engineRequests: 0 }> | null;
}>;

/** Assemble disjoint reached calls, including repeated validators and alternative
 * failure/rollback controls. This arithmetic never authenticates or funds a child.
 * Call counts come from the owning bounded body, not a caller's claimed progress. */
export function composeIdentitySourceReachedCosts(
  terms: readonly IdentitySourceReachedDeclaration[],
):
  | Readonly<{ state: 'missing'; missing: readonly string[] }>
  | Readonly<{ state: 'complete'; work: WorkDimensions; engineRequests: 0 }> {
  const axes = [
    'candidateKeys',
    'nativeRows',
    'identityMetadataRows',
    'nativePoints',
    'witnessKeys',
    'statements',
    'bytes',
    'emptySeeks',
  ] as const;
  const total = Object.fromEntries(axes.map((axis) => [axis, 0])) as Record<keyof WorkDimensions, number>;
  const names = new Set<string>();
  const missing: string[] = [];
  for (const term of terms) {
    if (!term.name || names.has(term.name) || !Number.isSafeInteger(term.calls) || term.calls < 1)
      throw new TypeError('Invalid reached Source cost term');
    names.add(term.name);
    if (term.declaration === null) {
      missing.push(term.name);
      continue;
    }
    const declaration = term.declaration;
    if (declaration.engineRequests !== 0 || Reflect.ownKeys(declaration).length !== 2)
      throw new TypeError('Source work requires explicit zero engine requests');
    const work = { ...declaration.work };
    if (
      Reflect.ownKeys(work).length !== axes.length ||
      axes.some((axis) => !Object.hasOwn(work, axis) || !Number.isSafeInteger(work[axis]) || work[axis] < 0)
    )
      throw new TypeError('Source work requires all eight explicit dimensions');
    for (const axis of axes) {
      const repeated = work[axis] * term.calls;
      if (!Number.isSafeInteger(repeated) || !Number.isSafeInteger(total[axis] + repeated))
        throw new RangeError('Reached Source composition overflow');
      total[axis] += repeated;
    }
  }
  if (!terms.length) throw new TypeError('Source composition requires reached body declarations');
  return missing.length
    ? Object.freeze({ state: 'missing', missing: Object.freeze(missing) })
    : Object.freeze({ state: 'complete', work: Object.freeze(total), engineRequests: 0 });
}

/** Add already-classified Source declarations. This never invents an axis or
 * treats a five-field envelope as an implicit eight-axis child. */
export function sumIdentitySourceWork(
  parts: readonly Readonly<{ work: WorkDimensions; engineRequests: 0 }>[],
): Readonly<{ work: WorkDimensions; engineRequests: 0 }> {
  const composed = composeIdentitySourceReachedCosts(
    parts.map((declaration, index) => ({ name: `part.${index}`, calls: 1, declaration })),
  );
  if (composed.state !== 'complete') throw new TypeError('Source work sum requires complete children');
  return Object.freeze({ work: composed.work, engineRequests: 0 as const });
}
