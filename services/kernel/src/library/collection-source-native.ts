import { bindSqlOperands, shiftSqlParameters } from '../database/pg-parameters.ts';
import { decideExposure } from '@rezics/access';
import { memoizedValue } from '../memoized.ts';
import { privateSubjectDisclosureFootprint } from '../semantic/private-subject-disclosure.ts';
import { statementBytes } from '../database/statement-bytes.ts';
import readTime from '../command/time.sql';
import { everythingWindowFootprint } from './logical-everything-window.ts';
import entryWindow from './logical-everything-entries.sql';
import releasePointer from '../semantic/definitions-active.sql';
import ordinalPage from './collection-source-native-ordinal.sql';
import { types, type Pool, type PoolClient, type QueryResult, type QueryConfig } from 'pg';

import { requireLibraryDomain } from './domain-binding.ts';
const deadlineClient = <T extends object>(client: T, deadline: number): T =>
  requireLibraryDomain().authorization.deadlineClient(client, deadline);
import {
  currentOperationalResources,
  hasLiveOperationalTransaction,
  type OperationalTransaction,
} from '../command/operational.ts';
import { accessRoot } from './access-port.ts';
import { createResourcePublicEligibility, admitGroup } from './access-port.ts';
import { PlatformClosedError } from '../access/contract/errors.ts';
import { withExactReadInverse } from '../access/permission.ts';
import {
  authoritativeTimeValue,
  currentCommandResources,
  hasLiveCommandTransaction,
  type CommandTransaction,
  type AuthoritativeTime,
} from '../command/command.ts';
import { discardConnection, withBoundedReadConnection, withConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { accessCheck } from '../request/access-check.ts';
import type { Access, Actor } from '../request/access.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { CanonicalRawKey } from './canonical-source-store.ts';
import { nativeSourceFence } from './native-source-fence.ts';
import type { NativeSourceIdentity } from './native-source-custody.ts';
import type { WorkAllowance, WorkDimensions, WorkReceipt } from './contract/index.ts';
import { grantCapable } from './account-grant.ts';
import { admittedOwnerWorkingSource } from './owner-filter-working-source.ts';
import {
  CollectionSourceLedger,
  instrumentNativeCollectionWork,
  NativeCollectionWork,
} from './collection-native-work.ts';
import {
  assertLibraryIdentityWork,
  assertLibraryIdentityResources,
  revalidateBoundLibraryIdentityWork,
  withLibraryIdentityWork,
} from './identity-native-planner-work.ts';
import type { ListingStamp } from './listing-freshness-contract.ts';
import type { NativeOrdinalKey, NativeOrdinalRow } from './collection-source-order.ts';
import partitionRead from '../partition/read.sql';
import permissionTime from '../access/permission-time.sql';
import permissionTimeEmptyInverse from '../access/permission-time-empty-inverse.sql';
import inverse from '../access/permission-inverse.sql';
import anonymousPermissions from '../access/permission-check-anonymous.sql';
import candidates from '../access/permission-candidates.sql';
import emptyCandidates from '../access/permission-candidates-empty.sql';
import permissions from '../access/permission-check.sql';
import assignment from '../access/permission-assignment.sql';
import membership from '../access/permission-membership.sql';
import realmRole from '../community/membership-role.sql';
import opening from '../access/gates/opening-read.sql';

type NativePublicOutputOperations = NonNullable<ReturnType<typeof requireLibraryDomain>['nativePublicOutput']>;

/** Compatibility facade over the fully composed native public-output application. */
export function readNativePublicCollectionOutput(
  ...args: Parameters<NativePublicOutputOperations['readNativePublicCollectionOutput']>
) {
  return requireLibraryDomain().nativePublicOutput!.readNativePublicCollectionOutput(...args);
}
export function lockNativePublicCollectionOutput(
  ...args: Parameters<NativePublicOutputOperations['lockNativePublicCollectionOutput']>
) {
  return requireLibraryDomain().nativePublicOutput!.lockNativePublicCollectionOutput(...args);
}
export function bindAndHoldNativePublicCollectionOutput(
  ...args: Parameters<NativePublicOutputOperations['bindAndHoldNativePublicCollectionOutput']>
) {
  return requireLibraryDomain().nativePublicOutput!.bindAndHoldNativePublicCollectionOutput(...args);
}
export function revalidateNativePublicCollectionOutputHold(
  ...args: Parameters<NativePublicOutputOperations['revalidateNativePublicCollectionOutputHold']>
) {
  return requireLibraryDomain().nativePublicOutput!.revalidateNativePublicCollectionOutputHold(...args);
}
export function transferNativePublicCollectionOutputHold(
  ...args: Parameters<NativePublicOutputOperations['transferNativePublicCollectionOutputHold']>
) {
  return requireLibraryDomain().nativePublicOutput!.transferNativePublicCollectionOutputHold(...args);
}
export function releaseNativePublicCollectionOutputHold(
  ...args: Parameters<NativePublicOutputOperations['releaseNativePublicCollectionOutputHold']>
) {
  return requireLibraryDomain().nativePublicOutput!.releaseNativePublicCollectionOutputHold(...args);
}

/** Structural alias of the existing raw owner key; no canonical-order or Access claim. */
export type CanonicalRangeKey = CanonicalRawKey;
type Options = {
  deadline: number;
  allowance: WorkAllowance;
  /** Structural reads only. The Source work branch separately admits the actual native episode. */
  tx?: OperationalTransaction;
  /** Original native creation command; independent of mechanical work authority. */
  commandTx?: CommandTransaction;
};
type QueryClient = Pick<PoolClient, 'query'>;
type Ref = { route: number; collectionId: string };
type Header = Ref & {
  curatorAccountId: string | null;
  state: 'active' | 'deleted';
  visibility: 'private' | 'unlisted' | 'public';
  membershipKind: 'curated' | 'dynamic';
  revision: number;
  createdAt: string | null;
  sourceGeneration: string;
  builtinKind: 'everything' | 'state' | 'liked' | null;
  releaseDigest: string | null;
  profileId: string | null;
  stateSetId: string | null;
  stateId: string | null;
  ruleRevision?: string | null;
  ruleReleaseDigest?: string | null;
  ruleSource?: 'owner' | 'catalogue' | null;
  ruleReady?: boolean;
};
/** Private observation only. Possession grants no source or subject access. */
export type NativeCollectionMetadata = Readonly<
  Header & {
    incarnation: string;
    stamp: ListingStamp;
    factFence: string | null;
    authority: 'curated' | 'private_builtin' | 'activated_output' | 'unavailable_output';
    /** Selected explicit COMPLETE membership only; never a private working generation. */
    outputGeneration: string | null;
    outputPublication: CollectionOutputPublication | null;
  }
>;
/** Current owner/source evidence selected by a logical ID. It is not Collection metadata or reader authority. */
export type NativeLogicalBuiltinBinding = Readonly<{
  route: number;
  collectionId: string;
  accountId: string;
  key: DynamicBuiltinCollectionKey;
  sourceVersion: string;
  sourceFence: string | null;
  ownerIndexReady: boolean;
  stateSupported: boolean;
  ready: boolean;
  partition: number;
  epoch: number;
  position: bigint;
}>;
// Server-local provenance of structural working metadata, never a serialized permission bit.
const workingMetadata = new WeakSet<NativeCollectionMetadata>();
export type NativeCollectionWitness = Readonly<{
  incarnation: string;
  sourceGeneration: string;
  factFence: string | null;
}>;
type ProbeEvidence =
  | {
      result: 'present';
      key: CanonicalRangeKey;
      progress: null;
      witness: NativeCollectionWitness;
    }
  | { result: 'absent'; key: null; progress: null; witness: null }
  | {
      result: 'not_proven';
      key: null;
      progress: CanonicalRangeKey | null;
      witness: null;
    };
export type NativeCollectionProbe = ProbeEvidence & { work: WorkReceipt };
import headerQuery from './collection-source-native-header.sql';
import logicalEverythingQuery from './collection-source-logical-everything.sql';
function headerSQL() {
  return memoizedValue(headerSQL, () => headerQuery.sql);
}
function logicalBindingSQL() {
  return memoizedValue(logicalBindingSQL, () => logicalBindingQuery.sql);
}
function openEverythingBindingSQL() {
  return memoizedValue(openEverythingBindingSQL, () => {
    const gate = shiftSqlParameters(normal(opening.sql), logicalBindingQuery.params.length, opening.params.length);
    return `SELECT b.*,g.open AS "groupOpen" FROM (${normal(logicalBindingSQL())}) b CROSS JOIN (${gate}) g
      WHERE g.open AND EXISTS (SELECT 1 FROM core.partition
        WHERE partition_no=0 AND write_state='active' AND moved_to IS NULL)`;
  });
}
/** Keep the original native release pointer and the owner population on the same statement snapshot. */
export function everythingEntryWindowSQL() {
  return memoizedValue(everythingEntryWindowSQL, () => {
    if (releasePointer.params.length !== 1 || releasePointer.params[0] !== 'route')
      throw new TypeError('Unexpected native release pointer operands');
    const meaning = bindSqlOperands(normal(releasePointer.sql), ['0']);
    return `SELECT e.*, m.digest AS "releaseDigest", m.head AS "releaseHead"
      FROM (${normal(entryWindow.sql)}) e LEFT JOIN (${meaning}) m ON true ORDER BY e.id`;
  });
}
export function openEverythingEntryWindowSQL() {
  return memoizedValue(openEverythingEntryWindowSQL, () => {
    const gate = shiftSqlParameters(normal(opening.sql), entryWindow.params.length, opening.params.length);
    return `WITH gate AS MATERIALIZED (SELECT g.open, EXISTS (SELECT 1 FROM core.partition
        WHERE partition_no=0 AND write_state='active' AND moved_to IS NULL) AS live FROM (${gate}) g)
      SELECT gate.open AS "groupOpen", gate.live AS "gateHome", w.* FROM gate
      LEFT JOIN LATERAL (SELECT e.* FROM (${everythingEntryWindowSQL()}) e WHERE gate.open AND gate.live) w ON true
      ORDER BY w.id`;
  });
}

export function collectionsOpeningValues(at: string) {
  return bind(opening, { at, group: 'collections' });
}

import membersQuery from './collection-source-native-members.sql';
import factsQuery from './collection-source-native-facts.sql';
import stateSize from './owner-filter-entry-size.sql';
import stateRead from './canonical-source-state-read.sql';
import { newestEntryState } from './entry-clear-state.ts';
import { decodeLibraryProfilePin } from './profile-pin.ts';
import probeQuery from './collection-source-native-probe.sql';
import type { CollectionOutputPublication } from './collection-source-output.ts';
import outputHead from './collection-source-output-head.sql';
import outputPage from './collection-source-output-page.sql';
import outputProbe from './collection-source-output-probe.sql';
import logicalBindingQuery from './collection-source-native-logical-binding.sql';
import { builtinCollectionId, type DynamicBuiltinCollectionKey } from './builtin-identity.ts';

export type { NativeCollectionOrdinalPageBound } from './contract/index.ts';
import type { NativeCollectionOrdinalPageBound } from './contract/index.ts';

/** The single native ordinal statement's literal and schema-width bounds. */
export function nativeCollectionOrdinalPageBound(limit: number): NativeCollectionOrdinalPageBound {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError('Native source limit must be 1..100');
  const maxUuid = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  const requestValues = [65535, maxUuid, '~'.repeat(48), maxUuid, limit];
  const requestBytes = statementBytes(ordinalPage) + Buffer.byteLength(JSON.stringify(requestValues));
  const resultBytes = 512 * limit;
  const projection = Object.freeze({
    candidateKeys: limit,
    nativeRows: 4 * limit + 4,
    nativePoints: 1,
    bytes: resultBytes,
  });
  const work: WorkDimensions = Object.freeze({
    candidateKeys: limit,
    nativeRows: 4 * limit + 4,
    identityMetadataRows: 0,
    emptySeeks: 1,
    nativePoints: 1,
    witnessKeys: 0,
    statements: 1,
    bytes: requestBytes + resultBytes,
  });
  return Object.freeze({ limit, requestBytes, resultBytes, work, projection });
}

function probeSQL() {
  return memoizedValue(probeSQL, () => probeQuery.sql);
}
const bind = (query: { params: readonly string[] }, values: Record<string, unknown>) =>
  query.params.map((name) => values[name]);
// Metadata consumes owner state and stamp only. It never needs node or the move address.
export const nativeCollectionPartitionMetadataSQL =
  'SELECT partition_no AS "partitionNo", write_state AS "writeState", epoch, position::text AS position FROM core.partition WHERE partition_no=$1';
const fenceSQL = 'SELECT generation::text AS generation FROM library.fact_source_head WHERE route=$1 AND account_id=$2';
const referenceSQL =
  'SELECT collection_id FROM library.builtin_collection_reference WHERE route=$1 AND collection_id=$2';
const scopeIdentitySQL =
  'SELECT identity FROM library.canonical_source_scope WHERE route=$1 AND collection_id=$2 AND NOT detached AND source_fence=$3';
const accountSQL =
  'SELECT route, account_id AS "accountId", kind, state, authn_fenced AS fenced, minimum_authn_epoch::text AS "minimumAuthnEpoch" FROM access.account WHERE route=$1 AND account_id=$2';
const entrySQL = `SELECT COALESCE(e.state IS NOT NULL, false) OR p.fact_id IS NOT NULL AS present, e.state=$4 AS matches,
    pg_column_size(e.library_profile_pin) AS bytes,
    pg_column_compression(e.library_profile_pin) IS NOT NULL AS compressed,
    COALESCE(e.subject_id,p.fact_id)::text AS "factId"
   FROM (VALUES(1)) anchor(n)
   LEFT JOIN library.entry e ON e.route=$1 AND e.account_id=$2 AND e.subject_id=$3
   LEFT JOIN LATERAL (SELECT x.fact_id FROM library.entry_personal_fact x
     WHERE x.route=$1 AND x.account_id=$2 AND x.subject_id=$3
       AND (x.note IS NOT NULL OR x.priority IS NOT NULL OR EXISTS(
         SELECT 1 FROM library.entry_source_observation o WHERE o.route=x.route AND o.account_id=x.account_id
           AND o.subject_id=x.subject_id))) p ON true`;
const pinSQL =
  'SELECT library_profile_pin FROM library.entry WHERE route=$1 AND account_id=$2 AND subject_id=$3 AND $4::bigint >= 0';
const labelSQL =
  'WITH raw AS MATERIALIZED (SELECT assignment_id, label_id, deleted_at IS NULL AS live FROM library.label_assignment WHERE route=$1 AND account_id=$2 AND subject_id=$3 AND slot_no IS NOT NULL AND assignment_id > $4::uuid ORDER BY assignment_id LIMIT $5) SELECT raw.assignment_id::text AS "factId", raw.live AND parent.deleted_at IS NULL AND parent.label_id IS NOT NULL AS present FROM raw LEFT JOIN library.personal_label parent ON parent.route=$1 AND parent.account_id=$2 AND parent.label_id=raw.label_id ORDER BY raw.assignment_id';
const pointSQL = (table: 'copy' | 'progress_session', key: 'copy_id' | 'session_id') =>
  `SELECT ${key}::text AS "factId" FROM library.${table} WHERE route=$1 AND account_id=$2 AND subject_id=$3${table === 'copy' ? ' AND deletion_id IS NULL' : " AND state <> 'retired'"} ORDER BY ${key} LIMIT 1`;
const copySQL = pointSQL('copy', 'copy_id'),
  sessionSQL = pointSQL('progress_session', 'session_id');
const normal = (sql: string) =>
  sql
    .replace(/--[^\n]*/g, '')
    // SQL-module execution appends this provenance marker; it is not part of the SQL contract.
    .replace(/\/\*file='[^']*'\*\//g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*;$/, '');
export { COLLECTION_SOURCE_NATIVE_SAVED_PROBE_COST } from './collection-source-probe-bounds.ts';

function costs() {
  return memoizedValue(costs, () =>
    (() => {
      const costs = new Map<string, (values: readonly unknown[]) => Partial<WorkDimensions>>();
      const register = (sql: string, cost: (values: readonly unknown[]) => Partial<WorkDimensions>) =>
        costs.set(normal(sql), cost);
      const fixed = (rows: number, points: number, bytes: number) => () => ({
        nativeRows: rows,
        nativePoints: points,
        bytes,
      });
      /**
       * One saved-Collection membership probe: current metadata (including a prior public output head), one entry
       * check, copy and session points, and the complete 32-label native window. The saved-rule contract excludes
       * the state-builtin compressed-pin branch. This bound is paired with the separate canonical group cap.
       */
      // These bounds count plan-node row work, including materialization/sort/joins, rather than result.rowCount.
      // Header/fence/reference/account/partition are exact native primary-key points with fixed-width projections.
      register(logicalEverythingQuery.sql, fixed(32, 5, 256));
      for (const sql of [headerSQL(), fenceSQL, referenceSQL, accountSQL]) register(sql, fixed(4, 1, 2048));
      register(logicalBindingSQL(), fixed(68, 9, 4096));
      register(openEverythingBindingSQL(), fixed(80, 11, 4096));
      // The native identity JSON has a schema-enforced 4096-byte ceiling, plus its result framing.
      register(scopeIdentitySQL, fixed(4, 1, 4608));
      register(nativeCollectionPartitionMetadataSQL, fixed(4, 1, 128));
      register(outputHead.sql, fixed(48, 7, 1024));
      register(outputProbe.sql, () => ({
        nativeRows: 4,
        nativePoints: 1,
        candidateKeys: 1,
        witnessKeys: 1,
        bytes: 256,
      }));
      register(outputPage.sql, (v) => ({
        nativeRows: 4 * Number(v[4]) + 4,
        nativePoints: 1,
        candidateKeys: Number(v[4]),
        bytes: 256 * Number(v[4]),
      }));
      register(ordinalPage.sql, (v) => nativeCollectionOrdinalPageBound(Number(v[4])).projection);
      register(entrySQL, () => ({
        nativeRows: 8,
        nativePoints: 2,
        candidateKeys: 1,
        witnessKeys: 1,
        bytes: 256,
      }));
      register(pinSQL, (v) => ({
        nativeRows: 4,
        nativePoints: 1,
        candidateKeys: 1,
        witnessKeys: 1,
        bytes: Number(v[3]),
      }));
      register(stateSize.sql, fixed(16, 2, 128));
      register(stateRead.sql, (values) => ({
        nativeRows: 16,
        nativePoints: 2,
        candidateKeys: 1,
        witnessKeys: 1,
        bytes: Number(values[stateRead.params.indexOf('projection_bytes')]),
      }));
      for (const sql of [probeSQL(), copySQL, sessionSQL])
        register(sql, () => ({
          nativeRows: 6,
          nativePoints: 1,
          witnessKeys: 1,
          candidateKeys: 1,
          bytes: 256,
        }));
      for (const query of [membersQuery, factsQuery])
        register(query.sql, (values) => {
          const limit = Number(values[query.params.indexOf('limit')]);
          return {
            nativeRows: query === factsQuery ? 32 * limit + 48 : 8 * limit + 8,
            nativePoints: query === factsQuery ? 2 * limit + 8 : 1,
            candidateKeys: limit,
            bytes: 256 * limit,
          };
        });
      register(labelSQL, (v) => ({
        nativeRows: 12 * Number(v[4]) + 8,
        nativePoints: 1 + Number(v[4]),
        candidateKeys: Number(v[4]),
        witnessKeys: Number(v[4]),
        bytes: 256 * Number(v[4]),
      }));
      register(permissionTime.sql, fixed(1, 0, 256));
      register(permissionTimeEmptyInverse.sql, fixed(8, 2, 256));
      register(readTime.sql, fixed(1, 0, 256));
      register(opening.sql, fixed(8, 1, 256));
      // The inverse owner admits <=1000 groups; the anchored view reads one account plus that native inverse range.
      register(inverse.sql, fixed(4004, 1, 128128));
      register(assignment.sql, fixed(8, 2, 512));
      register(membership.sql, fixed(32, 5, 1024));
      // Community's single Realm ACL hit reads its anchor, current interval and next start.
      // The two role projections and intermediate rows are bounded in membership-access-work.
      register(realmRole.sql, () => ({ nativeRows: 16, nativePoints: 3, emptySeeks: 2, bytes: 1024 }));
      // PostgreSQL folds the dependency-bound empty inverse to one Result and visits no ACL rows.
      register(emptyCandidates.sql, fixed(1, 0, 0));
      // Anonymous decisions scan only the supplied UUIDs and return one fixed-width decision per distinct target.
      register(anonymousPermissions.sql, (values) => {
        const ids = values[anonymousPermissions.params.indexOf('resource_ids')];
        const targets = Array.isArray(ids)
          ? ids.length
          : (types.getTypeParser(1009 as Parameters<typeof types.getTypeParser>[0])(String(ids)) as unknown[]).length;
        return { nativeRows: 8 * targets + 4, nativePoints: 0, bytes: 2048 * targets };
      });
      for (const query of [candidates, permissions])
        register(query.sql, (values) => {
          const params = Object.fromEntries(query.params.map((name, i) => [name, values[i]]));
          const roles =
            typeof params.roles === 'string'
              ? (JSON.parse(params.roles) as unknown[])
              : Array.isArray(params.roles)
                ? params.roles
                : [];
          const arrayLength = (value: unknown) =>
            Array.isArray(value)
              ? value.length
              : typeof value === 'string'
                ? (types.getTypeParser(1009 as Parameters<typeof types.getTypeParser>[0])(value) as unknown[]).length
                : 0;
          const grantRoles = arrayLength(params.grant_roles);
          const targets = arrayLength(params.resource_ids) + (params.include_global === true ? 1 : 0);
          const branches = params.include_explicit === true ? 2 : 1;
          // Two actor/principal identities and their active-account keys supplement the admitted group-role records.
          // Each target/key probes one exclusion-constrained grant, <=3 denial reasons and each installed role.
          const keys = roles.length + 4,
            points = targets * branches * keys * (grantRoles + 4) + 1;
          return {
            nativeRows: 32 * points + 64,
            nativePoints: points,
            bytes: 256 * keys,
          };
        });
      return costs;
    })(),
  );
}
export function nativeCollectionFootprint(
  sql: string,
  values: readonly unknown[],
  work?: NativeCollectionWork,
): WorkDimensions | undefined {
  if (work) revalidateBoundLibraryIdentityWork(work);
  const disclosure = privateSubjectDisclosureFootprint(sql, values);
  if (disclosure) return disclosure;
  const window = everythingWindowFootprint(sql, values);
  if (window) return window;
  if (sql === everythingEntryWindowSQL() || sql === openEverythingEntryWindowSQL()) {
    const [route, owner, collection, partition, limit, sourceKey] = values;
    if (
      (sql === everythingEntryWindowSQL()
        ? values.length !== 6
        : values.length !== 6 + opening.params.length ||
          opening.params.some((name, index) => {
            const value = values[6 + index];
            return name === 'group'
              ? value !== 'collections'
              : name !== 'at' || typeof value !== 'string' || value.length > 64;
          })) ||
      typeof owner !== 'string' ||
      routeOf(owner) !== route ||
      typeof collection !== 'string' ||
      routeOf(collection) !== route ||
      typeof route !== 'number' ||
      partitionOf(route) !== partition ||
      typeof limit !== 'number' ||
      !Number.isSafeInteger(limit) ||
      typeof sourceKey !== 'string' ||
      !/^[0-9a-f]{64}$/.test(sourceKey) ||
      limit < 0 ||
      limit > 201
    )
      return undefined;
    const take = limit;
    return {
      statements: 1,
      candidateKeys: take,
      // Fixed keyed owner, publication, scope, release, gate and pending support guards. Each raw key
      // reads one reference and at most one exact live entry.
      nativeRows: 66 + 4 * take,
      nativePoints: 25 + take,
      witnessKeys: 1 + take,
      emptySeeks: 1,
      identityMetadataRows: 0,
      bytes: Buffer.byteLength(sql) + Buffer.byteLength(JSON.stringify(values)) + 2 + Math.max(1, take) * 640,
    };
  }
  // Transaction controls and the two shared native capture SETs access no relation, but their literal statements
  // and bytes remain charged. Access group admission uses BEGIN READ ONLY inside this captured operation.
  const control = [
    'BEGIN',
    'BEGIN READ ONLY',
    'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
    'COMMIT',
    'ROLLBACK',
    'SET auto_explain.log_min_duration = 0',
    'SET auto_explain.log_min_duration = -1',
  ].includes(sql.trim());
  const range = [outputPage, ordinalPage, membersQuery, factsQuery].find((query) => normal(query.sql) === normal(sql));
  if (range) {
    const n = values[range === outputPage || range === ordinalPage ? 4 : range.params.indexOf('limit')];
    if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 1 || n > 100) return undefined;
  }
  const partitionBytes = work?.resultByteBound('partition:' + values[0]);
  const cost = control
    ? { nativeRows: 0, nativePoints: 0, bytes: 0 }
    : normal(sql) === normal(partitionRead.sql)
      ? partitionBytes === undefined
        ? undefined
        : { nativeRows: 4, nativePoints: 1, bytes: partitionBytes }
      : costs().get(normal(sql))?.(values);
  if (!cost) return undefined; // Includes unproved cold catalogue/schema checks and unknown owner ports.
  return {
    candidateKeys: 0,
    identityMetadataRows: 0,
    nativeRows: 0,
    nativePoints: 0,
    witnessKeys: 0,
    statements: 1,
    emptySeeks: control ? 0 : 1,
    ...cost,
    bytes: Buffer.byteLength(sql) + Buffer.byteLength(JSON.stringify(values)) + (cost.bytes ?? 0),
  };
}
async function call<T extends object>(
  pool: Pool,
  options: Options,
  operation: (work: NativeCollectionWork) => Promise<T>,
  sharedWork?: NativeCollectionWork,
) {
  const work = sharedWork ?? new NativeCollectionWork(options.allowance, options.deadline);
  if (sharedWork) assertLibraryIdentityResources(pool, work, options.deadline);
  if (options.tx && options.commandTx) throw new TypeError('Ambiguous native read transaction');
  if (options.tx || options.commandTx) {
    if (options.commandTx) {
      if (!hasLiveCommandTransaction(options.commandTx) || currentCommandResources(options.commandTx).pool !== pool)
        throw new ProblemError('semantic_not_ready');
      if (sharedWork && currentCommandResources(options.commandTx).deadline !== options.deadline)
        throw new TypeError('Library command changed its prepaid resources');
    } else if (!options.tx || !hasLiveOperationalTransaction(options.tx)) throw new ProblemError('semantic_not_ready');
    if (options.tx) {
      const resources = currentOperationalResources(options.tx);
      if (resources.pool !== pool || resources.mode !== 'work-step') throw new ProblemError('semantic_not_ready');
    }
    try {
      return { ...(await operation(work)), work: work.receipt() };
    } catch (error) {
      if (error instanceof Error)
        Object.defineProperty(error, 'work', { get: () => work.receipt(), configurable: true });
      throw error;
    }
  }
  return instrumentNativeCollectionWork(
    pool,
    work,
    (sql, values) => {
      if (sharedWork) assertLibraryIdentityWork(work);
      return nativeCollectionFootprint(sql, values, work);
    },
    async () => ({
      ...(await operation(work)),
      work: work.receipt(),
    }),
  );
}
async function readOnly<T>(
  pool: Pool,
  options: Options,
  work: NativeCollectionWork,
  operation: (client: QueryClient) => Promise<T>,
): Promise<T> {
  const { deadline } = options;
  const tx = options.commandTx ?? options.tx;
  if (tx) {
    // Core owns this transaction and its locks. No checkout, BEGIN, COMMIT or foreign read here.
    const client: QueryClient = {
      // Keep pg's decoder capabilities on the guarded transaction, including frozen work steps.
      ...tx,
      query: (async (config: string | QueryConfig, parameters: unknown[] = []) => {
        const sql = typeof config === 'string' ? config : config.text;
        const values = (typeof config === 'string' ? parameters : config.values) ?? [];
        if (
          options.commandTx
            ? !hasLiveCommandTransaction(options.commandTx)
            : !options.tx || !hasLiveOperationalTransaction(options.tx)
        )
          throw new ProblemError('semantic_not_ready');
        const bound = nativeCollectionFootprint(sql, values, work);
        const reservation = work.reserve(bound);
        reservation.dispatch();
        let result: QueryResult | undefined;
        try {
          const request = {
            text: sql,
            values,
            ...(typeof config !== 'string' && config.types ? { types: config.types } : {}),
            query_timeout: Math.max(1, deadline - Date.now()),
          };
          result = await reservation.query(() => tx.query(request));
          revalidateBoundLibraryIdentityWork(work);
          return result;
        } finally {
          reservation.settle({
            emptySeeks:
              !result || bound!.emptySeeks > 1 ? bound!.emptySeeks : result.rows.length === 0 ? bound!.emptySeeks : 0,
            candidateKeys: result ? Math.min(bound!.candidateKeys, result.rows.length) : bound!.candidateKeys,
            witnessKeys: result ? Math.min(bound!.witnessKeys, result.rows.length) : bound!.witnessKeys,
          });
        }
      }) as QueryClient['query'],
    };
    return operation(client);
  }
  return withConnection(pool, async (client) => {
    const begin = {
      text: 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
      query_timeout: Math.max(1, deadline - Date.now()),
    };
    await client.query(begin);
    try {
      const value = await operation(deadlineClient(client, deadline) as PoolClient);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch (cleanup) {
        discardConnection(client, cleanup instanceof Error ? cleanup : new Error('Native rollback failed'));
      }
      throw error;
    }
  });
}

function validate(ref: Ref) {
  if (routeOf(ref.collectionId) !== ref.route) throw new TypeError('Invalid native Collection reference');
}
async function observe(client: QueryClient, ref: Ref, logical = true): Promise<NativeCollectionMetadata | null> {
  validate(ref);
  let row = (
    await client.query<Header>(headerSQL(), bind(headerQuery, { route: ref.route, collection_id: ref.collectionId }))
  ).rows[0];
  if (!row) {
    if ((await client.query(referenceSQL, [ref.route, ref.collectionId])).rows.length)
      throw new ProblemError('dependency_unavailable');
    if (!logical) return null;
    const point = (
      await client.query<Pick<Header, 'route' | 'collectionId' | 'curatorAccountId' | 'sourceGeneration'>>(
        logicalEverythingQuery.sql,
        bind(logicalEverythingQuery, { route: ref.route, collection_id: ref.collectionId }),
      )
    ).rows[0];
    if (!point) return null;
    row = {
      ...point,
      createdAt: null,
      state: 'active',
      membershipKind: 'dynamic',
      visibility: 'private',
      revision: 0,
      builtinKind: 'everything',
      releaseDigest: null,
      profileId: null,
      stateSetId: null,
      stateId: null,
    };
  }
  if (
    row.createdAt === null &&
    (!row.curatorAccountId ||
      row.builtinKind !== 'everything' ||
      builtinCollectionId(row.curatorAccountId, { kind: 'everything' }) !== ref.collectionId)
  ) {
    throw new ProblemError('dependency_unavailable');
  }
  const home = partitionOf(ref.route);
  const partition = (
    await client.query<{
      partitionNo: number;
      writeState: string;
      epoch: number;
      position: string;
    }>(nativeCollectionPartitionMetadataSQL, [home])
  ).rows[0];
  if (!partition || partition.writeState === 'moved') throw new ProblemError('partition_unavailable');
  const outputPublication =
    row.membershipKind === 'dynamic' && row.visibility !== 'private' && row.state === 'active'
      ? ((
          await client.query<CollectionOutputPublication>(outputHead.sql, [
            ref.route,
            ref.collectionId,
            row.sourceGeneration,
          ])
        ).rows[0] ?? null)
      : null;
  const outputGeneration = outputPublication?.generation ?? null;
  // A catalogue save has no Library owner population: its members come from Search, never the owner capture.
  const authority =
    row.membershipKind === 'curated'
      ? 'curated'
      : row.visibility === 'private'
        ? row.ruleSource === 'catalogue'
          ? 'unavailable_output'
          : 'private_builtin'
        : outputGeneration
          ? 'activated_output'
          : 'unavailable_output';
  const factFence =
    authority === 'private_builtin'
      ? ((await client.query<{ generation: string }>(fenceSQL, [ref.route, row.curatorAccountId])).rows[0]
          ?.generation ?? null)
      : null;
  return Object.freeze({
    ...row,
    incarnation: `${row.collectionId}:${row.createdAt ?? 'everything'}`,
    authority,
    outputGeneration,
    outputPublication,
    factFence,
    stamp: {
      partition: partition.partitionNo,
      epoch: partition.epoch,
      position: BigInt(partition.position),
    },
  });
}
/** Structural producer read only. Maintenance/custody do not obtain reader authority from this result. */
async function observeWorking(client: QueryClient, ref: Ref, logical = true) {
  const metadata = await observe(client, ref, logical);
  if (!metadata || metadata.membershipKind !== 'dynamic') return metadata;
  // Catalogue membership is Search-owned. Working observation stays unavailable_output and carries
  // the curator fence so publication can snapshot public A without an owner capture.
  if (metadata.ruleSource === 'catalogue') {
    const factFence =
      (await client.query<{ generation: string }>(fenceSQL, [ref.route, metadata.curatorAccountId])).rows[0]
        ?.generation ?? null;
    if (!factFence || !metadata.curatorAccountId) return null;
    return Object.freeze({ ...metadata, factFence });
  }
  if (metadata.visibility === 'private') return metadata;
  if (
    !metadata.curatorAccountId ||
    !(metadata.ruleReady || (metadata.builtinKind !== null && metadata.releaseDigest !== null))
  )
    return null;
  const factFence =
    (await client.query<{ generation: string }>(fenceSQL, [ref.route, metadata.curatorAccountId])).rows[0]
      ?.generation ?? null;
  const working: NativeCollectionMetadata = Object.freeze({
    ...metadata,
    authority: 'private_builtin',
    factFence,
    outputGeneration: null,
    outputPublication: null,
  });
  workingMetadata.add(working);
  return working;
}

export function readNativeCollectionWorkingMetadata(pool: Pool, ref: Ref, options: Options) {
  return call(pool, options, async (work) => ({
    metadata: await readOnly(pool, options, work, (client) =>
      observeWorking(client, ref, options.commandTx === undefined),
    ),
  }));
}

/** Public-only observation on the caller's already metered snapshot/client. */
export async function observeNativePublicCollectionOutput(
  client: QueryClient,
  ref: Ref,
  work: NativeCollectionWork,
): Promise<NativeCollectionMetadata | null> {
  const metadata = await observe(client, ref, false);
  return metadata?.state === 'active' &&
    metadata.membershipKind === 'dynamic' &&
    metadata.visibility !== 'private' &&
    metadata.authority === 'activated_output'
    ? metadata
    : null;
}

export function readNativeCollectionMetadata(pool: Pool, ref: Ref, options: Options) {
  return metadataCall(pool, ref, options);
}
export function readNativeCollectionMetadataWithWork(
  pool: Pool,
  ref: Ref,
  options: Options,
  work: NativeCollectionWork,
) {
  return withLibraryIdentityWork(pool, work, () => metadataCall(pool, ref, options, work));
}

/** Resolve a logical key against current owner/access/source rows without manufacturing Collection metadata. */
export function readNativeLogicalBuiltinBinding(
  pool: Pool,
  input: Options & {
    access: Access;
    actor: Actor;
    at: AuthoritativeTime;
    collectionId: string;
    ordinaryPage?: boolean;
  },
) {
  if (input.tx || input.commandTx) throw new ProblemError('semantic_not_ready');
  authoritativeTimeValue(input.at);
  return call(pool, input, async (work) => {
    const actor = input.actor;
    if (
      actor.kind !== 'account' ||
      !actor.scopes.includes('collection:read') ||
      routeOf(actor.accountId) === null ||
      routeOf(input.collectionId) !== routeOf(actor.accountId)
    )
      return { binding: null };

    const route = routeOf(actor.accountId)!;
    const keys = [route, actor.accountId, input.collectionId, partitionOf(route)];
    type Row = {
      groupOpen?: boolean;
      accountRoute: number | null;
      accountId: string | null;
      accountKind: 'actor' | 'organization' | null;
      accountState: string | null;
      fenced: boolean | null;
      minimumAuthnEpoch: string | null;
      partitionState: string | null;
      partitionEpoch: number | null;
      partitionPosition: string | null;
      sourceVersion: string | null;
      ownerIndexPhase: string | null;
      personalCoverageReady: boolean | null;
      pendingLabelRepair: boolean;
      pendingOwnerPin: boolean;
      referenceAccountId: string | null;
      profileId: string | null;
      stateSetId: string | null;
      stateId: string | null;
      stateSupported: boolean;
      likedVersion: string;
    };
    let row: Row | undefined;
    if (input.ordinaryPage && input.collectionId === builtinCollectionId(actor.accountId, { kind: 'everything' })) {
      // The installed opening query admits only the open branch of the real Collections gate.
      // A closed gate still needs the original Access check, funded from this same attempt.
      const gate = collectionsOpeningValues(authoritativeTimeValue(input.at));
      row = await withBoundedReadConnection(
        pool,
        input.deadline,
        async (client) => (await client.query<Row>(openEverythingBindingSQL(), [...keys, ...gate])).rows[0],
      );
      if (
        row &&
        !decideExposure({
          exposure: { kind: 'gate', group: 'collections' },
          open: row.groupOpen === true,
          actor: actor.kind,
          clientScope: actor.scopes.includes('collection:read'),
          gateAuthority: false,
        }).allowed
      )
        row = undefined;
    }
    if (!row) {
      const access = accessRoot(input.access);
      try {
        await admitGroup({
          pool,
          access: () => access,
          actor,
          group: 'collections',
          clientAction: 'collection:read',
          deadline: input.deadline,
          clock: () => new Date(authoritativeTimeValue(input.at)),
        });
      } catch (error) {
        if (error instanceof PlatformClosedError) return { binding: null };
        throw error;
      }
      row = (await readOnly(pool, input, work, (client) => client.query<Row>(logicalBindingSQL(), keys))).rows[0];
    }
    if (
      !row ||
      row.accountRoute !== route ||
      row.accountId !== actor.accountId ||
      !row.accountKind ||
      !row.accountState ||
      row.fenced === null ||
      row.minimumAuthnEpoch === null ||
      !grantCapable(
        {
          route,
          accountId: actor.accountId,
          kind: row.accountKind,
          state: row.accountState,
          fenced: row.fenced,
          minimumAuthnEpoch: BigInt(row.minimumAuthnEpoch),
        },
        actor,
      ) ||
      row.partitionState === 'moved' ||
      row.partitionEpoch === null ||
      row.partitionPosition === null
    )
      return { binding: null };

    let key: DynamicBuiltinCollectionKey | null = null;
    if (input.collectionId === builtinCollectionId(actor.accountId, { kind: 'everything' }))
      key = { kind: 'everything' };
    else if (input.collectionId === builtinCollectionId(actor.accountId, { kind: 'liked' })) key = { kind: 'liked' };
    else if (
      row.referenceAccountId === actor.accountId &&
      row.profileId !== null &&
      row.stateSetId !== null &&
      row.stateId !== null
    )
      key = { kind: 'state', profileId: row.profileId, stateSetId: row.stateSetId, stateId: row.stateId };
    if (!key) return { binding: null };

    const ownerIndexReady =
      row.ownerIndexPhase === 'ready' &&
      (key.kind === 'everything'
        ? row.personalCoverageReady === true && !row.pendingLabelRepair
        : !row.pendingOwnerPin);
    const stateSupported = key.kind !== 'state' || row.stateSupported;
    const sourceFence = row.sourceVersion;
    const sourceVersion = key.kind === 'liked' ? row.likedVersion : (sourceFence ?? 'absent');
    return {
      binding: Object.freeze({
        route,
        collectionId: input.collectionId,
        accountId: actor.accountId,
        key,
        sourceVersion,
        sourceFence,
        ownerIndexReady,
        stateSupported,
        ready: key.kind === 'liked' || (ownerIndexReady && stateSupported && sourceFence !== null),
        partition: partitionOf(route),
        epoch: row.partitionEpoch,
        position: BigInt(row.partitionPosition),
      } satisfies NativeLogicalBuiltinBinding),
    };
  });
}

/** Selected Source adapter: exact metadata statements and multiplicity, with no allowance or work ledger. */
export async function readNativeCollectionMetadataForWork(
  pool: Pool,
  ref: Ref,
  options: Readonly<{ deadline: number; tx: OperationalTransaction; working?: boolean }>,
): Promise<{ metadata: NativeCollectionMetadata | null }> {
  const { tx, deadline } = options;
  const resources = currentOperationalResources(tx);
  if (
    !hasLiveOperationalTransaction(tx) ||
    resources.pool !== pool ||
    resources.mode !== 'work-step' ||
    !Number.isFinite(deadline) ||
    deadline > resources.deadline ||
    Date.now() >= deadline
  )
    throw new ProblemError('semantic_not_ready');
  const allowed = new Set(
    [headerSQL(), referenceSQL, nativeCollectionPartitionMetadataSQL, outputHead.sql, fenceSQL].map(normal),
  );
  const calls = new Set<string>();
  const client: QueryClient = {
    query: (async (config: string | QueryConfig, parameters: unknown[] = []) => {
      if (Date.now() >= deadline || !hasLiveOperationalTransaction(tx)) throw new ProblemError('semantic_not_ready');
      const sql = typeof config === 'string' ? config : config.text;
      const values = (typeof config === 'string' ? parameters : config.values) ?? [];
      const key = normal(sql);
      if (!allowed.has(key) || calls.has(key)) throw new ProblemError('dependency_unavailable');
      const bound = nativeCollectionFootprint(sql, values);
      if (!bound) throw new ProblemError('dependency_unavailable');
      const requestBytes = Buffer.byteLength(sql) + Buffer.byteLength(JSON.stringify(values));
      if (requestBytes > bound.bytes) throw new ProblemError('dependency_unavailable');
      calls.add(key);
      const result = await deadlineClient(tx, deadline).query(sql, values);
      const resultBytes = Buffer.byteLength(JSON.stringify(result.rows) ?? '');
      if (result.rows.length > 1 || resultBytes > bound.bytes - requestBytes)
        throw new ProblemError('dependency_unavailable');
      return result;
    }) as QueryClient['query'],
  };
  return {
    metadata: await (options.working ? observeWorking(client, ref, false) : observe(client, ref, false)),
  };
}
function metadataCall(pool: Pool, ref: Ref, options: Options, sharedWork?: NativeCollectionWork) {
  const owner = admittedOwnerWorkingSource(pool, ref.collectionId);
  return call(
    pool,
    options,
    async (work) => ({
      metadata: await readOnly(pool, options, work, async (client) => {
        const metadata = await (owner ? observeWorking(client, ref) : observe(client, ref));
        if (
          owner &&
          metadata?.membershipKind === 'dynamic' &&
          (owner.actor.kind !== 'account' || metadata.curatorAccountId !== owner.actor.accountId)
        )
          throw new ProblemError('not_found');
        return metadata;
      }),
    }),
    sharedWork,
  );
}
/** Raw source discovery stays separate from Source.prepare and never executes the built-in query recursively. */
export function readNativeCollectionScopeIdentity(pool: Pool, input: Ref & Options) {
  return call(pool, input, async (work) => ({
    identity: await readOnly(pool, input, work, async (client) => {
      const metadata = await observe(client, input);
      if (!metadata || metadata.state !== 'active') return null;
      return (
        (
          await client.query<{ identity: NativeSourceIdentity }>(scopeIdentitySQL, [
            input.route,
            input.collectionId,
            nativeSourceFence(metadata),
          ])
        ).rows[0]?.identity ?? null
      );
    }),
  }));
}
type CollectionAuthority = Options & { access: Access; actor: Actor; at: AuthoritativeTime };

export async function authorizeNativeCollectionMetadata(
  pool: Pool,
  metadata: NativeCollectionMetadata,
  context: CollectionAuthority,
) {
  if (context.tx) throw new ProblemError('semantic_not_ready');
  authoritativeTimeValue(context.at);
  if (metadata.createdAt === null) {
    return readNativeLogicalBuiltinBinding(pool, { ...context, collectionId: metadata.collectionId }).then(
      ({ binding, work }) => ({
        authorized:
          binding?.ready === true &&
          binding.key.kind === 'everything' &&
          binding.accountId === metadata.curatorAccountId &&
          binding.sourceFence === metadata.factFence &&
          binding.epoch === metadata.stamp.epoch,
        work,
      }),
    );
  }
  const owner = workingMetadata.has(metadata) ? admittedOwnerWorkingSource(pool, metadata.collectionId) : undefined;
  if (workingMetadata.has(metadata) && (!owner || owner.actor !== context.actor || owner.at !== context.at))
    throw new ProblemError('not_found');
  const gate = await readCollectionGate(pool, context);
  if (!gate.admitted) return { authorized: false, work: gate.work };
  const ledger = new CollectionSourceLedger(context.allowance, context.deadline);
  ledger.take(gate.work);
  try {
    const { authorized } = await ledger.run((allowance) =>
      authorizeCollectionResource(pool, metadata, { ...context, allowance }, !!owner),
    );
    return { authorized, work: ledger.receipt() };
  } catch (error) {
    if (error instanceof Error) Object.defineProperty(error, 'work', { value: ledger.receipt(), configurable: true });
    throw error;
  }
}

/** Admission to the Collections surface alone grants no authority over a Collection or its members. */
export async function readCollectionGate(pool: Pool, context: CollectionAuthority) {
  const ledger = new CollectionSourceLedger(context.allowance, context.deadline);
  try {
    // Access prepares both gate actions from one current membership inverse. Charge the native
    // declaration and the dispatched SQL against the same shrinking Source reservation.
    await ledger.authorize((work) =>
      admitGroup({
        pool,
        access: () => accessRoot(context.access),
        actor: context.actor,
        group: 'collections',
        clientAction: 'collection:read',
        deadline: context.deadline,
        clock: () => new Date(authoritativeTimeValue(context.at)),
        time: context.at,
        work,
      }),
    );
    return { admitted: true, work: ledger.receipt() };
  } catch (error) {
    if (error instanceof PlatformClosedError) return { admitted: false, work: ledger.receipt() };
    if (error instanceof Error) Object.defineProperty(error, 'work', { value: ledger.receipt(), configurable: true });
    throw error;
  }
}

function authorizeCollectionResource(
  pool: Pool,
  metadata: NativeCollectionMetadata,
  context: CollectionAuthority,
  owner: boolean,
) {
  return call(pool, context, async (work) => {
    const access = accessRoot(context.access);
    let current: NativeCollectionMetadata | null = null,
      failure: unknown;
    const eligibility = createResourcePublicEligibility({
      resource: { route: metadata.route, id: metadata.collectionId },
      action: 'collection:read',
      async prepare() {
        return { route: metadata.route, collectionId: metadata.collectionId };
      },
      async verify({ client }) {
        try {
          current = await observe(client as PoolClient, metadata);
          // A public read floor authorizes the selected output, never the curator's working facts.
          return !owner && current?.state === 'active' && current.visibility !== 'private';
        } catch (error) {
          failure = error;
          throw error;
        }
      },
    });
    const check = await withExactReadInverse(() =>
      accessCheck(
        access,
        context.actor,
        'collection:read',
        { route: metadata.route, id: metadata.collectionId, eligibility },
        { pool, deadline: context.deadline },
      ),
    );
    return readOnly(pool, context, work, async (client) => {
      const allowed = await check(client, context.at);
      if (failure) throw failure;
      current ??= await observe(client, metadata);
      if (!allowed || !current || current.state !== 'active' || current.incarnation !== metadata.incarnation)
        return { authorized: false };
      if (current.visibility !== 'private' && !owner) return { authorized: true };
      const actor = context.actor;
      if (
        actor.kind !== 'account' ||
        routeOf(actor.accountId) === null ||
        (current.membershipKind === 'dynamic' && actor.accountId !== current.curatorAccountId)
      )
        return { authorized: false };
      const account = (
        await client.query<{
          route: number;
          accountId: string;
          kind: 'actor' | 'organization';
          state: 'active';
          fenced: boolean;
          minimumAuthnEpoch: string;
        }>(accountSQL, [routeOf(actor.accountId), actor.accountId])
      ).rows[0];
      return {
        authorized:
          account !== undefined &&
          grantCapable(
            {
              ...account,
              minimumAuthnEpoch: BigInt(account.minimumAuthnEpoch),
            },
            actor,
          ),
      };
    });
  });
}
async function currentSource(client: QueryClient, metadata: NativeCollectionMetadata, work: NativeCollectionWork) {
  const current = await (workingMetadata.has(metadata) ? observeWorking(client, metadata) : observe(client, metadata));
  if (!current || current.state !== 'active') throw new ProblemError('not_found');
  if (
    current.incarnation !== metadata.incarnation ||
    current.curatorAccountId !== metadata.curatorAccountId ||
    current.sourceGeneration !== metadata.sourceGeneration ||
    current.ruleRevision !== metadata.ruleRevision ||
    current.ruleReleaseDigest !== metadata.ruleReleaseDigest ||
    current.factFence !== metadata.factFence ||
    current.authority !== metadata.authority ||
    current.outputGeneration !== metadata.outputGeneration
  )
    throw new ProblemError('stale_cursor');
  if (current.authority === 'unavailable_output' || (current.authority === 'private_builtin' && !current.factFence))
    throw new ProblemError('dependency_unavailable');
  return current;
}
/** Reduce a COMPLETE bounded canonical group supplied by the admitted Source, never a caller alias hint.
 * This native projection supplies no disclosure or completeness authority of its own.
 */
export async function readNativeCollectionStateGroup(
  pool: Pool,
  metadata: NativeCollectionMetadata,
  input: Options & { originals: readonly string[] },
): Promise<({ result: true; originalSubjectId: string } | { result: false | 'not_proven' }) & { work: WorkReceipt }> {
  if (
    input.originals.length > 100 ||
    new Set(input.originals).size !== input.originals.length ||
    input.originals.some((original) => routeOf(original) === null)
  )
    throw new TypeError('Invalid native state group');
  return call(pool, input, async (work) =>
    readOnly(pool, input, work, async (client) => {
      const current = await currentSource(client, metadata, work);
      if (current.authority !== 'private_builtin' || current.builtinKind !== 'state' || !current.curatorAccountId)
        throw new ProblemError('dependency_unavailable');
      const facts: {
        subjectId: string;
        state: string | null;
        ownerWriteSeq: bigint | null;
        pin: ReturnType<typeof decodeLibraryProfilePin> | null;
      }[] = [];
      for (const original of input.originals) {
        const key = { route: current.route, account_id: current.curatorAccountId, subject_id: original };
        const size = await stateSize.run(client, key);
        if (!size) continue;
        const storedBytes = Number(size.projectionBytes);
        if (size.projectionBytes === null || !Number.isSafeInteger(storedBytes) || storedBytes < 0)
          throw new Error('Invalid native state projection size');
        const projectionBytes = 6 * (size.projectionCompressed ? 4 * 1024 * 1024 * 1024 : storedBytes) + 1024;
        const row = await stateRead.run(client, { ...key, projection_bytes: projectionBytes });
        if (!row) throw new ProblemError('stale_cursor');
        facts.push({
          subjectId: row.subjectId,
          state: row.state,
          ownerWriteSeq: row.ownerWriteSeq === null ? null : BigInt(row.ownerWriteSeq),
          pin: row.state === null ? null : decodeLibraryProfilePin(row.libraryProfilePin),
        });
      }
      const winner = newestEntryState(facts);
      if (winner === 'not_proven') return { result: 'not_proven' as const };
      if (winner === null || winner.state === null) return { result: false as const };
      if (
        winner.pin?.provenance !== 'profile' ||
        winner.pin.releaseDigest !== current.releaseDigest ||
        winner.pin.profileId !== current.profileId
      )
        return { result: 'not_proven' as const };
      return winner.state === current.stateId
        ? { result: true as const, originalSubjectId: winner.subjectId }
        : { result: false as const };
    }),
  );
}

function keyInput(key: CanonicalRangeKey | null | undefined, driver?: CanonicalRangeKey['driver']) {
  if (
    key &&
    (routeOf(key.storedSubjectId) === null ||
      routeOf(key.factId) === null ||
      !['member', 'entry', 'copy', 'session', 'label', 'output'].includes(key.driver) ||
      (key.driver === 'output' && key.factId !== key.storedSubjectId) ||
      (driver && key.driver !== driver))
  )
    throw new ProblemError('invalid_cursor');
}
/** Internal raw data only: deletion episodes advance the same native ordinal frontier as live occurrences. */
export function readNativeCollectionRawOrdinalPage(
  pool: Pool,
  metadata: NativeCollectionMetadata,
  input: Options & { after: NativeOrdinalKey | null; limit: number },
) {
  if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 100)
    throw new RangeError('Native source limit must be 1..100');
  if (input.after && (routeOf(input.after.memberId) === null || !/^[\x21-\x7e]{1,48}$/.test(input.after.ordinalKey)))
    throw new ProblemError('invalid_cursor');
  return call(pool, input, async (work) =>
    readOnly(pool, input, work, async (client) => {
      const current = await currentSource(client, metadata, work);
      if (current.authority !== 'curated') throw new ProblemError('dependency_unavailable');
      const raw = (
        await client.query<Omit<NativeOrdinalRow, 'memberRevision'> & { memberRevision: string }>(ordinalPage.sql, [
          current.route,
          current.collectionId,
          input.after?.ordinalKey ?? '',
          input.after?.memberId ?? '00000000-0000-0000-0000-000000000000',
          input.limit,
        ])
      ).rows;
      const rows: NativeOrdinalRow[] = raw.map((row) => {
        const memberRevision = Number(row.memberRevision);
        if (!Number.isSafeInteger(memberRevision) || memberRevision < 1)
          throw new ProblemError('dependency_unavailable');
        return { ...row, memberRevision };
      });
      const last = rows.at(-1);
      return {
        rows,
        frontier: {
          after: last ? { ordinalKey: last.ordinalKey, memberId: last.memberId } : input.after,
        },
        exhausted: rows.length < input.limit,
      };
    }),
  );
}
type RawPageInput = Options & { driver: CanonicalRangeKey['driver']; after: CanonicalRangeKey | null; limit: number };
export function readNativeCollectionRawPage(pool: Pool, metadata: NativeCollectionMetadata, input: RawPageInput) {
  return rawPageCall(pool, metadata, input);
}
export function readNativeCollectionRawPageWithWork(
  pool: Pool,
  metadata: NativeCollectionMetadata,
  input: RawPageInput,
  work: NativeCollectionWork,
) {
  return withLibraryIdentityWork(pool, work, () => rawPageCall(pool, metadata, input, work));
}
function rawPageCall(
  pool: Pool,
  metadata: NativeCollectionMetadata,
  input: Options & {
    driver: CanonicalRangeKey['driver'];
    after: CanonicalRangeKey | null;
    limit: number;
  },
  sharedWork?: NativeCollectionWork,
) {
  if (!Number.isSafeInteger(input.limit) || input.limit < 1 || input.limit > 100)
    throw new RangeError('Native source limit must be 1..100');
  if (!['member', 'entry', 'copy', 'session', 'label', 'output'].includes(input.driver))
    throw new TypeError('Invalid native source driver');
  keyInput(input.after, input.driver);
  return call(
    pool,
    input,
    async (work) =>
      readOnly(pool, input, work, async (client) => {
        const current = await currentSource(client, metadata, work);
        if (
          (current.authority === 'curated' && input.driver !== 'member') ||
          (current.authority === 'activated_output' && input.driver !== 'output') ||
          (current.authority === 'private_builtin' && (input.driver === 'member' || input.driver === 'output')) ||
          (current.authority === 'private_builtin' && current.builtinKind === 'state' && input.driver !== 'entry')
        )
          throw new ProblemError('dependency_unavailable');
        if (input.driver === 'output') {
          const rows = (
            await client.query<{ storedSubjectId: string; factId: string }>(outputPage.sql, [
              current.route,
              current.collectionId,
              current.outputGeneration,
              input.after?.storedSubjectId ?? '00000000-0000-0000-0000-000000000000',
              input.limit,
            ])
          ).rows.map((row) => ({ key: { driver: 'output' as const, ...row } }));
          return {
            rows,
            after: rows.at(-1)?.key ?? input.after,
            exhausted: rows.length < input.limit,
          };
        }
        const query = input.driver === 'member' ? membersQuery : factsQuery;
        const rows = (
          await client.query<{ storedSubjectId: string; factId: string }>(
            query.sql,
            bind(query, {
              route: current.route,
              collection_id: current.collectionId,
              account_id: current.curatorAccountId,
              after_subject: input.after?.storedSubjectId ?? null,
              after_fact: input.after?.factId ?? null,
              limit: input.limit,
              driver: input.driver,
            }),
          )
        ).rows.map((row) => ({ key: { driver: input.driver, ...row } }));
        return {
          rows,
          after: rows.at(-1)?.key ?? input.after,
          exhausted: rows.length < input.limit,
        };
      }),
    sharedWork,
  );
}
/** Current original-source fact only. This result never authorizes original/terminal Subjects or disclosure. */
export async function probeNativeCollectionOriginal(
  pool: Pool,
  metadata: NativeCollectionMetadata,
  input: Options & {
    originalId: string;
    keyHint?: CanonicalRangeKey;
    after?: CanonicalRangeKey | null;
  },
): Promise<NativeCollectionProbe> {
  if (routeOf(input.originalId) === null) throw new TypeError('Invalid original subject');
  keyInput(input.keyHint);
  keyInput(input.after);
  if ([input.after, input.keyHint].some((key) => key && key.storedSubjectId !== input.originalId))
    throw new ProblemError('invalid_cursor');
  if (
    input.after &&
    (input.after.driver !== 'label' || metadata.authority !== 'private_builtin' || metadata.builtinKind === 'state')
  )
    throw new ProblemError('invalid_cursor');
  let progress = input.after ?? null;
  try {
    return await call(pool, input, async (work) =>
      readOnly(pool, input, work, async (client) => {
        const current = await currentSource(client, metadata, work);
        const done = (result: NativeCollectionProbe['result'], key: CanonicalRangeKey | null = null): ProbeEvidence => {
          if (result === 'present') {
            if (!key) throw new TypeError('Missing native source witness key');
            return {
              result,
              key,
              progress: null,
              witness: {
                incarnation: current.incarnation,
                sourceGeneration: current.sourceGeneration,
                factFence: current.factFence,
              },
            };
          }
          return result === 'absent'
            ? { result, key: null, progress: null, witness: null }
            : { result, key: null, progress, witness: null };
        };
        if (current.authority === 'activated_output') {
          const row = (
            await client.query<{ storedSubjectId: string; factId: string }>(outputProbe.sql, [
              current.route,
              current.collectionId,
              current.outputGeneration,
              input.originalId,
            ])
          ).rows[0];
          return row ? done('present', { driver: 'output', ...row }) : done('absent');
        }
        if (current.authority === 'curated') {
          const row = (
            await client.query<{ storedSubjectId: string; factId: string }>(
              probeSQL(),
              bind(probeQuery, {
                route: current.route,
                collection_id: current.collectionId,
                subject_id: input.originalId,
              }),
            )
          ).rows[0];
          return row ? done('present', { driver: 'member', ...row }) : done('absent');
        }
        const params = [current.route, current.curatorAccountId, input.originalId];
        if (!progress) {
          const row = (
            await client.query<{
              present: boolean;
              matches: boolean | null;
              bytes: number | null;
              compressed: boolean;
              factId: string | null;
            }>(entrySQL, [...params, current.stateId])
          ).rows[0];
          if (row?.present && current.builtinKind !== 'state')
            return done('present', {
              driver: 'entry',
              storedSubjectId: input.originalId,
              factId: row.factId ?? input.originalId,
            });
          if (row?.matches && current.builtinKind === 'state') {
            // A compressed datum's wire expansion has no small bound. Admit the native maximum, rather than cap type IDs.
            const bytes = 6 * (row.compressed ? 1024 * 1024 * 1024 : (row.bytes ?? 0)) + 256;
            {
              const pin = (
                await client.query<{
                  library_profile_pin: {
                    provenance?: string;
                    releaseDigest?: string;
                    profileId?: string;
                  } | null;
                }>(pinSQL, [...params, bytes])
              ).rows[0]?.library_profile_pin;
              if (
                !pin ||
                pin.provenance !== 'profile' ||
                pin.releaseDigest !== current.releaseDigest ||
                pin.profileId !== current.profileId
              )
                return done('not_proven');
              return done('present', {
                driver: 'entry',
                storedSubjectId: input.originalId,
                factId: input.originalId,
              });
            }
          }
          if (current.builtinKind === 'state') return done('absent');
        }
        // Hints never select an incomplete negative path; an old witness miss still checks all current drivers.
        if (!progress || progress.driver !== 'label') {
          for (const [driver, sql] of [
            ['copy', copySQL],
            ['session', sessionSQL],
          ] as const) {
            const row = (await client.query<{ factId: string }>(sql, params)).rows[0];
            if (row)
              return done('present', {
                driver,
                storedSubjectId: input.originalId,
                factId: row.factId,
              });
          }
        }
        const limit = Math.min(
          32,
          work.available('candidateKeys'),
          work.available('witnessKeys'),
          work.available('nativePoints') - 1,
          Math.floor((work.available('nativeRows') - 8) / 12),
          Math.floor(work.available('bytes') / 256),
        );
        if (limit < 1) return done('not_proven');
        const rows = (
          await client.query<{ factId: string; present: boolean }>(labelSQL, [
            ...params,
            progress?.driver === 'label' ? progress.factId : '00000000-0000-0000-0000-000000000000',
            limit,
          ])
        ).rows;
        for (const row of rows) {
          progress = {
            driver: 'label',
            storedSubjectId: input.originalId,
            factId: row.factId,
          };
          if (row.present) return done('present', progress);
        }
        // There are at most 32 reserved labels per subject; a full page is a complete materialized reservation set.
        return done(rows.length === limit && limit < 32 ? 'not_proven' : 'absent');
      }),
    );
  } catch (error) {
    const receipt = error instanceof Error && 'work' in error ? (error as Error & { work: WorkReceipt }).work : null;
    if (error instanceof ProblemError && error.code === 'dependency_unavailable' && receipt)
      return {
        result: 'not_proven',
        key: null,
        progress,
        witness: null,
        work: receipt,
      };
    throw error;
  }
}
