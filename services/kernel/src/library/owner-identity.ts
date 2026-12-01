import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { shareAccount } from './access-port.ts';
import { builtinCollectionId } from './builtin-identity.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { identityEpochStore, IdentityEpochStoreError } from '../semantic/identity-adapters/index.ts';
import { lookupIdentityReceivingEffect, type IdentityReceivingEffect } from '../semantic/identity-receiving-effects.ts';
import { readOwnerOriginalTruth, currentOwnerState } from './owner-index.ts';

/** Structural scopes, never per-session/per-copy membership witnesses. */
export const libraryIdentityRoles = ['member', 'entry', 'label', 'session', 'copy', 'output'] as const;
export type LibraryIdentityRole = (typeof libraryIdentityRoles)[number];

/** This namespace denotes ONLY source-basis invalidation, not whole-role completion. */
export function libraryIdentityInvalidationScope(role: LibraryIdentityRole): string {
  return `library.identity.source.${role}.invalidate`;
}

export function libraryIdentityInvalidationRole(scope: string): LibraryIdentityRole {
  const role = libraryIdentityRoles.find((candidate) => libraryIdentityInvalidationScope(candidate) === scope);
  if (!role)
    throw new IdentityEpochStoreError('identity_epoch_unavailable', 'Unbound Library identity Source effect scope');
  return role;
}

export const libraryOwnerIdentitySQL = Object.freeze({
  insertScope: `INSERT INTO library.owner_identity_scope
      (partition_no,original,source_id,incarnation,role,owner_id,source_route)
     VALUES($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT(partition_no,original,source_id,incarnation,role) DO NOTHING`,
  readScope: `SELECT 1 FROM library.owner_identity_scope
     WHERE partition_no=$1 AND original=$2 AND source_id=$3 AND incarnation=$4 AND role=$5
       AND owner_id=$6 AND source_route=$7`,
  deleteSupport: `DELETE FROM library.owner_identity_candidate_support
       WHERE partition_no=$1 AND owner_id=$2 AND canonical_id=$3 AND original_id=$4 AND source_id=$5
         AND incarnation=$6 AND role=$7 AND fact_id=$8
       RETURNING canonical_id::text,owner_id::text,original_id::text`,
  decrementAggregate: `UPDATE library.owner_identity_candidate SET support=support-1
         WHERE partition_no=$1 AND owner_id=$2 AND canonical_id=$3 AND original_id=$4 AND support>1
         RETURNING support::text`,
  deleteAggregate: `DELETE FROM library.owner_identity_candidate
           WHERE partition_no=$1 AND owner_id=$2 AND canonical_id=$3 AND original_id=$4 AND support=1`,
  insertSupport: `INSERT INTO library.owner_identity_candidate_support
     (partition_no,owner_id,canonical_id,original_id,source_id,incarnation,role,fact_id)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING fact_id`,
  insertAggregate: `INSERT INTO library.owner_identity_candidate(partition_no,owner_id,canonical_id,original_id,support)
       VALUES($1,$2,$3,$4,1)
       ON CONFLICT(partition_no,owner_id,canonical_id,original_id)
       DO UPDATE SET support=library.owner_identity_candidate.support+1`,
});

const accountPlacedScopes = new WeakMap<
  CommandTransaction,
  {
    owner: string;
    source: string;
    original: string;
    incarnation: string;
    role: LibraryIdentityRole;
    disposition: LibraryIdentityCandidateInput['disposition'];
  }
>();

/** Resolves exact receiving admission in the same native command.
 * The Source-owned validator establishes existence/scope; this directory stores no fact/value/pin.
 * OLD and NEW obligations remain independently retained in the receiving ledger.
 */
export async function registerLibraryOwnerIdentityScope(
  tx: CommandTransaction,
  effect: IdentityReceivingEffect,
  expectedRole?: LibraryIdentityRole,
): Promise<LibraryIdentityRole> {
  const record = await lookupIdentityReceivingEffect(tx, effect);
  if (!record || record.applied)
    throw new IdentityEpochStoreError('identity_effect_stale', 'Missing unapplied Library scope receiving record');
  const role = expectedRole ?? libraryIdentityInvalidationRole(record.source.scope);
  if (expectedRole && record.source.scope !== 'collection-source')
    throw new IdentityEpochStoreError(
      'identity_epoch_unavailable',
      'Native owner scope needs a Collection Source receipt',
    );
  const command = currentCommand(tx);
  const route = routeOf(record.source.id);
  const ownerRoute = routeOf(record.owner);
  if (
    route === null ||
    ownerRoute === null ||
    command.basis !== null ||
    command.partition !== partitionOf(route) ||
    command.partition !== partitionOf(ownerRoute) ||
    record.source.home !== command.partition ||
    record.source.receivingHome !== command.partition
  )
    throw new IdentityEpochStoreError('identity_epoch_unavailable', 'Library source directory needs same-home custody');
  await shareAccount(tx, record.owner);
  await identityEpochStore().admitHomeEffect(tx, effect);
  await tx.query(libraryOwnerIdentitySQL.insertScope, [
    command.partition,
    record.original,
    record.source.id,
    record.source.incarnation,
    role,
    record.owner,
    route,
  ]);
  // A retained incarnation cannot silently change its owner. A real handoff is a separate obligation.
  const current = await tx.query(libraryOwnerIdentitySQL.readScope, [
    command.partition,
    record.original,
    record.source.id,
    record.source.incarnation,
    role,
    record.owner,
    route,
  ]);
  if (current.rowCount !== 1)
    throw new IdentityEpochStoreError('identity_effect_stale', 'Library structural scope owner changed');
  if (record.source.native.proof?.sourceSealDigest) {
    accountPlacedScopes.set(tx, {
      owner: record.owner,
      source: record.source.id,
      original: record.original,
      incarnation: record.source.incarnation,
      role,
      disposition: record.source.disposition,
    });
  }
  return role;
}

export type LibraryIdentityCandidateInput = Readonly<{
  partition: number;
  owner: string;
  canonical: string;
  original: string;
  source: string;
  incarnation: string;
  role: LibraryIdentityRole;
  fact: string;
  labelUsesAssignmentId?: boolean;
  disposition: 'OLD' | 'NEW' | 'first-apply' | 'handoff';
  sourceScope: string;
}>;

function nativeRoute(id: string): number {
  const value = routeOf(id);
  if (value === null) throw new TypeError('Library identity candidate requires a native ID');
  return value;
}

/** The private native planner's raw keys include clear-only Entry evidence and dormant label assignments. */
const ownerLabelFact = (key: 'label_id' | 'assignment_id') =>
  `SELECT CASE WHEN a.slot_no IS NULL OR a.assignment_id IS NULL THEN 'unready' ELSE 'present' END AS state
    FROM library.label_assignment a JOIN library.personal_label p USING(route,account_id,label_id)
    WHERE (a.route,a.account_id,a.subject_id,a.${key})=($1,$2,$3,$4)
      AND a.deleted_at IS NULL AND p.deleted_at IS NULL`;

const ownerPlacedLabelFact = `SELECT CASE
    WHEN a.deleted_at IS NOT NULL OR p.deleted_at IS NOT NULL THEN 'inactive'
    WHEN a.slot_no IS NULL OR a.assignment_id IS NULL THEN 'unready'
    ELSE 'present' END AS state
  FROM library.label_assignment a JOIN library.personal_label p USING(route,account_id,label_id)
  WHERE (a.route,a.account_id,a.subject_id,a.assignment_id)=($1,$2,$3,$4)`;

const ownerIdentityFact = {
  entry: `SELECT CASE WHEN (
      $3::uuid=$4::uuid AND (
        EXISTS(SELECT 1 FROM library.entry e WHERE (e.route,e.account_id,e.subject_id)=($1,$2,$3)) OR
        EXISTS(SELECT 1 FROM library.entry_clear c WHERE (c.route,c.account_id,c.subject_id)=($1,$2,$3))
      )
    ) OR EXISTS (
      SELECT 1 FROM library.entry_personal_fact f
      WHERE (f.route,f.account_id,f.subject_id)=($1,$2,$3) AND f.fact_id=$4
        AND (f.note IS NOT NULL OR f.priority IS NOT NULL OR EXISTS (
          SELECT 1 FROM library.entry_source_observation o
          WHERE (o.route,o.account_id,o.subject_id)=(f.route,f.account_id,f.subject_id)))
    ) THEN 'present' ELSE 'absent' END AS state`,
  label: ownerLabelFact('label_id'),
  session: `SELECT 'present' AS state FROM library.progress_session s
    WHERE (s.route,s.session_id)=($1,$4) AND (s.account_id,s.subject_id)=($2,$3) AND s.state<>'retired'`,
  copy: `SELECT 'present' AS state FROM library.copy c
    WHERE (c.route,c.copy_id)=($1,$4) AND (c.account_id,c.subject_id)=($2,$3) AND c.deletion_id IS NULL`,
} as const;

/** Candidate rows retain only source/fact locators. OLD withdrawal and NEW insertion are idempotent;
 * a unique support contributes exactly once to the aggregate structural count.
 */
export function applyLibraryIdentityCandidate(tx: CommandTransaction, input: LibraryIdentityCandidateInput) {
  return applyOwnerIdentityCandidate(tx, input, false);
}

/** The verified foreign Source dispatcher has already admitted this exact operation in the account command. */
export function applyAccountPlacedIdentityCandidate(tx: CommandTransaction, input: LibraryIdentityCandidateInput) {
  const owner = currentCommand(tx);
  const admitted = accountPlacedScopes.get(tx);
  if (
    !admitted ||
    admitted.owner !== input.owner ||
    admitted.source !== input.source ||
    admitted.original !== input.original ||
    admitted.incarnation !== input.incarnation ||
    admitted.role !== input.role ||
    admitted.disposition !== input.disposition ||
    owner.basis !== null ||
    owner.partition !== input.partition ||
    input.sourceScope !== 'private_builtin' ||
    input.source !== builtinCollectionId(input.owner, { kind: 'everything' }) ||
    input.incarnation !== `${input.source}:everything` ||
    input.role === 'member' ||
    input.role === 'output' ||
    (input.role === 'label' && input.disposition !== 'OLD' && !input.labelUsesAssignmentId)
  )
    throw new IdentityEpochStoreError('identity_effect_stale', 'Unqualified account-placed Library candidate');
  return applyOwnerIdentityCandidate(tx, input, true);
}

/** Exact point statement bound for the account-local candidate branch and its native aggregate trigger. */
export function accountPlacedIdentityCandidateWork(
  sql: string,
): readonly [rows: number, points: number, outputBytes: number] | undefined {
  const s = libraryOwnerIdentitySQL;
  if (
    sql === s.insertScope ||
    sql === s.readScope ||
    sql === s.deleteSupport ||
    sql === s.deleteAggregate ||
    sql === s.insertSupport
  )
    return [2, 2, 128];
  if (sql === s.decrementAggregate || sql === s.insertAggregate) return [3, 3, 128];
  if (sql === ownerIdentityFact.entry) return [4, 4, 32];
  if (sql === ownerPlacedLabelFact) return [2, 2, 32];
  if (sql === ownerIdentityFact.copy || sql === ownerIdentityFact.session) return [1, 1, 32];
  return undefined;
}

async function applyOwnerIdentityCandidate(
  tx: CommandTransaction,
  input: LibraryIdentityCandidateInput,
  accountPlaced: boolean,
): Promise<Readonly<{ state: 'applied' | 'unready' | 'handoff' }>> {
  const ownerRoute = nativeRoute(input.owner);
  const canonicalRoute = nativeRoute(input.canonical);
  const originalRoute = nativeRoute(input.original);
  const sourceRoute = nativeRoute(input.source);
  if (
    partitionOf(ownerRoute) !== input.partition ||
    (!accountPlaced &&
      (partitionOf(canonicalRoute) !== input.partition || partitionOf(originalRoute) !== input.partition)) ||
    partitionOf(sourceRoute) !== input.partition
  )
    return { state: 'handoff' };

  const supportKey = [
    input.partition,
    input.owner,
    input.canonical,
    input.original,
    input.source,
    input.incarnation,
    input.role,
    input.fact,
  ];
  if (input.disposition === 'OLD') {
    const removed = await tx.query<{ canonical_id: string; owner_id: string; original_id: string }>(
      libraryOwnerIdentitySQL.deleteSupport,
      supportKey,
    );
    if (removed.rowCount) {
      const aggregate = await tx.query<{ support: string }>(
        libraryOwnerIdentitySQL.decrementAggregate,
        supportKey.slice(0, 4),
      );
      if (!aggregate.rowCount) {
        const removedAggregate = await tx.query(libraryOwnerIdentitySQL.deleteAggregate, supportKey.slice(0, 4));
        if (removedAggregate.rowCount !== 1) throw new Error('Library identity candidate aggregate lost support');
      }
    }
    return { state: 'applied' };
  }
  if (input.disposition === 'handoff') return { state: 'handoff' };

  // Curated membership and active explicit output use their retained Source proof.
  // Each private role must prove its OWN exact fact before adding support.
  if (input.role === 'member' || input.role === 'output') {
    const scope = input.role === 'member' ? 'curated' : 'active_explicit_output';
    if (input.sourceScope !== scope) return { state: 'unready' };
  } else {
    if (input.sourceScope !== 'private_builtin') return { state: 'unready' };
    const [fact] = (
      await tx.query<{ state: 'present' | 'absent' | 'inactive' | 'unready' }>(
        input.role === 'label' && input.labelUsesAssignmentId
          ? accountPlaced
            ? ownerPlacedLabelFact
            : ownerLabelFact('assignment_id')
          : ownerIdentityFact[input.role],
        [ownerRoute, input.owner, input.original, input.fact],
      )
    ).rows;
    if (fact?.state === 'unready' || (accountPlaced && (!fact || fact.state === 'absent'))) return { state: 'unready' };
    if (fact?.state !== 'present') return { state: 'applied' };
  }
  const inserted = await tx.query(libraryOwnerIdentitySQL.insertSupport, supportKey);
  if (inserted.rowCount) {
    const aggregate = await tx.query(libraryOwnerIdentitySQL.insertAggregate, supportKey.slice(0, 4));
    if (aggregate.rowCount !== 1) throw new Error('Library identity candidate aggregate was not retained');
  }
  return { state: 'applied' };
}

/** Read a bounded structural original page and recompute state/clear order using owner_write_seq.
 * Caller persists the cursor and merges page winners, including winner.clear when state is absent.
 * Duplicate max sequences are a source defect; clear-only originals never enter the live originals result.
 */
export async function readLibraryIdentityCandidatePage(
  tx: CommandTransaction,
  input: Readonly<{ partition: number; owner: string; canonical: string; after: string | null; limit?: number }>,
) {
  const limit = input.limit ?? 100;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100)
    throw new RangeError('Owner identity candidate page must be 1..100');
  const ownerRoute = nativeRoute(input.owner);
  if (partitionOf(ownerRoute) !== input.partition || partitionOf(nativeRoute(input.canonical)) !== input.partition)
    throw new TypeError('Owner identity candidate page crossed its native home');
  const rows = await tx.query<{ original: string }>(
    `SELECT original_id::text AS original FROM library.owner_identity_candidate
     WHERE partition_no=$1 AND owner_id=$2 AND canonical_id=$3 AND ($4::uuid IS NULL OR original_id>$4)
     ORDER BY original_id LIMIT $5`,
    [input.partition, input.owner, input.canonical, input.after, limit + 1],
  );
  const selected = rows.rows.slice(0, limit);
  const truth = await Promise.all(selected.map((row) => readOwnerOriginalTruth(tx, input.owner, row.original)));
  const live = truth.filter((row) => row.presence === true);
  const winner = currentOwnerState(truth);
  return {
    originals: live,
    winner,
    after: selected.at(-1)?.original ?? input.after,
    exhausted: rows.rows.length <= limit,
    examined: selected.length,
    unready: truth.some((row) => row.presence === null),
  };
}
