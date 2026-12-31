import mappingDisposition from './account-erasure-mapping.sql';
import { declareCopyHistory, semanticRolePrefix } from './account-erasure-roles.ts';
import { prepareSubjectBirth } from '../command/subject-installation.ts';
import type { Pool } from 'pg';
import {
  currentCommand,
  noEffect,
  registerCommandCallback,
  runCommand,
  runCommandWithPreparation,
  type CommandCallback,
  type CommandResult,
  type CommandTransaction,
  type CommandOptions,
} from '../command/command.ts';
import { withReadTransaction } from './read.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { identityJobPartition, type IdentityJobRef } from './identity-adapters/identity-epoch-contract.ts';
import {
  erasureRecordPredicate,
  identityMappingProofKeys,
  isKnownErasureStore,
  SEMANTIC_RECEIVING_ERASURE_STORES,
} from './account-erasure-stores.ts';
export { SEMANTIC_RECEIVING_ERASURE_STORES } from './account-erasure-stores.ts';

const sourceRoleInsert = 'INSERT INTO semantic.erasure_source_role(partition_no,transaction_id,account_id,role)';
const sourceCommitInsert = `INSERT INTO semantic.erasure_source_commit(partition_no,transaction_id,epoch,position)
     SELECT partition_no,$2,epoch,position+1 FROM core.partition WHERE partition_no=$1 AND write_state='active'`;

/** Explicit account input of a native platform producer, in the producer's own home/transaction.
 * No account registry or business payload is copied. Deferred source hooks attach exact record ordinals.
 */
export async function recordSemanticProducerRole(
  tx: CommandTransaction,
  transactionId: string,
  accountId: string,
  role: 'subject' | 'operator',
): Promise<void> {
  const command = currentCommand(tx);
  await tx.query(exposeSemanticOriginSql, [transactionId]);
  await tx.query(
    `${sourceRoleInsert}
    VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
    [command.partition, transactionId, accountId, role],
  );
}

const openings = new WeakMap<CommandTransaction, { route: number; subject: string; receipt: string }>();

/** Enroll the creator and fence of a revision that this command actually wrote. */
export async function enrollRevisionErasureSource(
  tx: CommandTransaction,
  route: number,
  subject: string,
  revision: number,
  requireSubjectBirth: boolean,
  birthReceipt?: string,
  opening = false,
): Promise<boolean> {
  const { partition, transactionId, basis } = currentCommand(tx);
  const prior = openings.get(tx);
  if (prior) {
    openings.delete(tx);
    if (
      opening ||
      prior.route !== route ||
      prior.subject !== subject ||
      revision !== 1 ||
      !requireSubjectBirth ||
      prior.receipt !== birthReceipt
    )
      throw new TypeError('Mismatched Subject allocation');
    return true;
  }
  if (!basis?.actorAccountId) throw new TypeError('Revision Source enrollment requires an account writer');
  // A declared Subject birth and its original revision must come from the
  // same command. Check both before enrolling the original Source.
  const {
    rows: [original],
  } = await tx.query<{ birth_valid: boolean; epoch: number | null; position: string | null }>({
    name: 'semantic_enroll_revision_source_v4',
    text: `WITH original AS MATERIALIZED (
      SELECT r.recorded_transaction_id,
        CASE WHEN $7::boolean THEN r.revision=1 AND r.kind='create' AND EXISTS (
          SELECT 1 FROM semantic.subject s
          WHERE (s.route,s.subject_id,s.recorded_transaction_id)=(r.route,r.subject_id,r.recorded_transaction_id)
        ) ELSE true END AS birth_valid
      FROM semantic.revision r
      WHERE (r.route,r.subject_id,r.revision,r.recorded_transaction_id)=($3::integer,$4::uuid,$5::integer,$2::uuid)
        AND r.kind IN ('create','propose','terms')
        AND (NOT $9::boolean OR EXISTS (
          SELECT FROM semantic.record_source_set s
          WHERE s.partition_no=$1 AND s.transaction_id=$2 AND NOT s.sealed
            AND s.native_xid=pg_current_xact_id_if_assigned()::text
        ))
    ), origin AS MATERIALIZED (
      SELECT set_config('semantic.erasure_native_transaction',recorded_transaction_id::text,true),
        -- A transaction-local address only. The deferred enrollment must match
        -- the genuine receipt and its exact original after the executor fences.
        CASE WHEN $7 AND $8::text IS NOT NULL THEN set_config('semantic.birth_receipt',$8,true) END
      FROM original
      WHERE birth_valid
    ), producer AS (
      ${sourceRoleInsert}
      SELECT $1::integer,$2::uuid,$6::uuid,'operator' FROM origin ON CONFLICT DO NOTHING
    ), fence AS (
      ${sourceCommitInsert} AND EXISTS (SELECT FROM origin) ON CONFLICT DO NOTHING
      RETURNING epoch,position
    )
    SELECT birth_valid,fence.epoch,fence.position::text FROM original LEFT JOIN fence ON true`,
    values: [
      partition,
      transactionId,
      route,
      subject,
      revision,
      basis.actorAccountId,
      requireSubjectBirth,
      birthReceipt ?? null,
      opening,
    ],
  });
  if (!original) return false;
  if (original.birth_valid !== true) throw new TypeError('Native subject creation basis is invalid');
  if (opening && birthReceipt) openings.set(tx, { route, subject, receipt: birthReceipt });
  if (birthReceipt && requireSubjectBirth && original.epoch !== null && original.position !== null)
    prepareSubjectBirth(tx, original.epoch, BigInt(original.position));
  return true;
}

export type SemanticCopyRole = { account_id: string; role: string };

export const exposeSemanticOriginSql = "SELECT set_config('semantic.erasure_native_transaction',$1,true)";
export const bindSemanticProducerRolesSql = `${sourceRoleInsert}
      SELECT $1,$2,account_id,role FROM unnest($3::uuid[],$4::text[]) AS input(account_id,role) ON CONFLICT DO NOTHING`;

const identityErasureRoleSelect = `SELECT l.account_id::text,l.role FROM semantic.identity_epoch_job j
     JOIN semantic.erasure_locator l
       ON l.partition_no=j.partition_no AND l.store='identity_epoch_job' AND l.record_key=j.erasure_key
     WHERE j.partition_no=$1 AND j.job_id=$2 ORDER BY l.account_id,l.role`;
export const identityErasureRolesSql = `${identityErasureRoleSelect} LIMIT 9`;
export const identityErasureRolePairSql = `${identityErasureRoleSelect} LIMIT 2`;

/** Bounded real job-home provenance, loaded before a receiving-home command is opened. */
export async function identityErasureRoles(
  pool: import('pg').Pool,
  jobId: string,
  options?: Readonly<{ preferSingleRole: boolean }>,
): Promise<SemanticCopyRole[]> {
  const { routeOf, partitionOf } = await import('../route/route.ts');
  const partition = partitionOf(routeOf(jobId)!);
  const result = await withReadTransaction(pool, async (tx) => {
    const key = [partition, jobId];
    if (options?.preferSingleRole) {
      const prefix = await tx.query<SemanticCopyRole>(identityErasureRolePairSql, key);
      if (prefix.rows.length < 2) return prefix;
    }
    return tx.query<SemanticCopyRole>(identityErasureRolesSql, key);
  });
  if (result.rows.length > 8) throw new TypeError('Identity producer role bound exceeded');
  return result.rows;
}

type ProducerRoleOptions = Readonly<{ exposeCaptureOrigin: boolean }>;

/** A Source owner with a deferred write can run this binding first inside
 * that callback. It belongs to this one executor transaction. */
export function semanticProducerRoleBinding(
  tx: CommandTransaction,
  roles: readonly SemanticCopyRole[],
  options?: ProducerRoleOptions,
): CommandCallback {
  const { partition, transactionId: origin } = currentCommand(tx);
  if (roles.length > 8) throw new TypeError('Identity producer role bound exceeded');
  return async (transactionId) => {
    if (transactionId !== origin) throw new TypeError('Semantic producer transaction changed');
    if (options?.exposeCaptureOrigin !== false) await tx.query(exposeSemanticOriginSql, [transactionId]);
    await tx.query(bindSemanticProducerRolesSql, [
      partition,
      transactionId,
      roles.map((r) => r.account_id),
      roles.map((r) => r.role),
    ]);
  };
}

/** Bind roles to this source transaction. Other captures can also inherit them through the native origin. */
export function bindSemanticProducerRoles(
  tx: CommandTransaction,
  roles: readonly SemanticCopyRole[],
  options?: ProducerRoleOptions,
): void {
  registerCommandCallback(tx, semanticProducerRoleBinding(tx, roles, options));
}

/** Fixed Search steps on the job home inherit the admission's provenance. Foreign steps
 * carry the job roles on their own source transaction. Both still bind roles for native records.
 */
export function bindSearchIdentityJobRoles(
  tx: CommandTransaction,
  job: IdentityJobRef,
  roles: readonly SemanticCopyRole[],
): void {
  bindSemanticProducerRoles(tx, roles, {
    exposeCaptureOrigin: currentCommand(tx).partition !== identityJobPartition(job),
  });
}

/** Bind a Source receipt to this executor's real fence. A deferred native constraint
 * checks the same-transaction write basis after the executor appends its commit.
 */
export async function recordSemanticSourceCommit(tx: CommandTransaction, transactionId: string): Promise<void> {
  const { partition } = currentCommand(tx);
  await tx.query(
    `${sourceCommitInsert}
     ON CONFLICT DO NOTHING`,
    [partition, transactionId],
  );
}

/** Thrown during source preparation, before any receiving transaction or page claim. */
export class SemanticCopyScopeOverflow extends Error {}

/** Fence newly received copies under their own transaction, leaving inherited origins intact. */
export async function runSemanticCopyCommand<T>(
  pool: Pool,
  options: Pick<CommandOptions, 'partition' | 'clock'> & {
    clientId: string;
    roleSources?: readonly { subjectId: string; candidateId: string }[];
    claim?: { acquire: (tx: CommandTransaction, transactionId: string) => Promise<boolean>; replay: T };
  },
  body: (tx: CommandTransaction, transactionId: string, roles: SemanticCopyRole[][]) => Promise<CommandResult<T>>,
) {
  const { clientId, roleSources, claim, ...command } = options;
  const commandOptions = {
    ...command,
    principal: { kind: 'account' as const, id: '00000000-0000-8000-8000-000000000001' },
    basis: { clientId, requestedBy: null },
  };
  const receive = async (
    tx: CommandTransaction,
    { transactionId }: { transactionId: string },
    roles: SemanticCopyRole[][],
  ) => {
    if (claim && !(await claim.acquire(tx, transactionId))) return noEffect(claim.replay);
    await recordSemanticSourceCommit(tx, transactionId);
    const written = await body(tx, transactionId, roles);
    await declareCopyHistory(tx, written.events);
    return written;
  };
  if (!roleSources?.length) return runCommand(pool, commandOptions, (tx, context) => receive(tx, context, []));
  const sources = new Map<string, { index: number; route: number; subjectId: string; candidateId: string }>();
  const addresses = roleSources.map(({ subjectId, candidateId }) => {
    const key = `${subjectId}/${candidateId}`;
    const known = sources.get(key);
    if (known) return known.index;
    const index = sources.size;
    sources.set(key, { index, route: routeOf(subjectId)!, subjectId, candidateId });
    return index;
  });
  const unique = [...sources.values()];
  const readRoles = async (client: CommandTransaction) => {
    const roles: SemanticCopyRole[][] = unique.map(() => []);
    const result = await client.query<SemanticCopyRole & { address: number }>(
      `SELECT (source.ordinality - 1)::integer AS address, roles.*
       FROM unnest($1::integer[],$2::integer[],$3::uuid[],$4::uuid[]) WITH ORDINALITY
         AS source(partition_no,route,subject_id,candidate_id,ordinality)
       CROSS JOIN LATERAL (
         SELECT DISTINCT l.account_id::text, l.role
         FROM semantic.candidate c
         JOIN semantic.erasure_locator l
           ON l.partition_no=source.partition_no AND l.store='candidate' AND l.record_key=c.erasure_key
         WHERE (c.route,c.subject_id,c.candidate_id)=(source.route,source.subject_id,source.candidate_id)
         ORDER BY l.account_id::text,l.role LIMIT 513
       ) AS roles`,
      [
        unique.map(({ route }) => partitionOf(route)),
        unique.map(({ route }) => route),
        unique.map(({ subjectId }) => subjectId),
        unique.map(({ candidateId }) => candidateId),
      ],
    );
    for (const { address, ...role } of result.rows) {
      if (roles[address]!.push(role) > 512) throw new TypeError('Semantic key history role bound exceeded');
    }
    const ordered = addresses.map((address) => roles[address]!);
    if (semanticRolePrefix(ordered) < ordered.length) throw new SemanticCopyScopeOverflow();
    return ordered;
  };
  if (unique.length === 1) return runCommandWithPreparation(pool, commandOptions, readRoles, receive);

  const roles = await readRoles(pool);
  return runCommand(pool, commandOptions, (tx, context) => receive(tx, context, roles));
}

/** The owner's native row version, independent of both partition position and identity epoch. */
/** A first-version member shares its immutable owner's transaction, but
 * has its own role address. Both are needed to prove native presence. */
export async function readSourceMemberVersion(tx: CommandTransaction, key: string, owner: string | null) {
  const { partition } = currentCommand(tx);
  const present = await tx.query<{ version: string }>(
    `SELECT xmin::text AS version FROM semantic.record_source_set_member
      WHERE route=$1::integer*16 AND erasure_key=$2
     UNION ALL
     SELECT s.xmin::text FROM semantic.record_source_set s CROSS JOIN LATERAL unnest(s.initial_sources) m
      WHERE s.partition_no=$1 AND s.transaction_id=$3 AND s.sealed AND m.erasure_key=$2`,
    [partition, key, owner],
  );
  if (present.rows.length > 1) throw new Error('Conflicting Semantic source membership');
  return present.rows[0]?.version ?? null;
}

async function sourceVersion(
  tx: CommandTransaction,
  store: string,
  key: string,
  owner: string | null,
): Promise<string | null> {
  if (!isKnownErasureStore(store)) throw new TypeError('Unknown Semantic Source store');
  const { partition } = currentCommand(tx);
  if (store === 'record_source_set_member') return readSourceMemberVersion(tx, key, owner);
  const table =
    store === 'zone' ? 'zones.zone' : store === 'write_basis' ? 'semantic.erasure_provenance' : `semantic.${store}`;
  const where = erasureRecordPredicate(store);
  return (
    (await tx.query<{ version: string }>(`SELECT xmin::text AS version FROM ${table} WHERE ${where}`, [partition, key]))
      .rows[0]?.version ?? null
  );
}

/** A released payload or generation has only a same-command removal
 * receipt. A live one can still serve a retry. Permanent mapping frames
 * are retained only against the published native control and effect. */
export async function mappingRetentionReady(
  tx: CommandTransaction,
  store: string,
  key: string,
  owner: string | null,
) {
  if (!owner || !isKnownErasureStore(store) || !identityMappingProofKeys(store)) return false;
  if (store === 'identity_epoch_mapping_generation' || store === 'identity_epoch_mapping_payload') return false;
  const { partition } = currentCommand(tx);
  const current = await tx.query(
    `SELECT 1 FROM semantic.${store} WHERE ${erasureRecordPredicate(store)} LIMIT 1 FOR SHARE`,
    [partition, key],
  );
  if (!current.rowCount) return false;
  const row = await mappingDisposition.run(tx, {
    partition_no: partition,
    record_key: key,
    store,
    origin: owner,
  });
  return row?.closed === true;
}

/** Recheck real payload and minimizer custody in the actual same-home command. Missing
 * payload is accepted only with its real native removal receipt, never by absence alone.
 */
export async function readSemanticSourceDisposition(
  tx: CommandTransaction,
  store: string,
  key: string,
  owner: string | null = null,
): Promise<'removed' | 'retained-nonpersonal' | null> {
  // Native pending identity custody retains account/role locators. Its own existence or a
  // generic minimizer receipt must never be interpreted as terminal source closure.
  if (store === 'identity_epoch_source_consumer_custody' || store === 'identity_epoch_source_consumer_terminal')
    return null;
  const { partition } = currentCommand(tx);
  const version = await sourceVersion(tx, store, key, owner);
  const row = (
    await tx.query<{ disposition: 'removed' | 'retained-nonpersonal'; native_xmin: string | null }>(
      `SELECT d.disposition,d.native_xmin FROM semantic.erasure_source_disposition d
     JOIN semantic.erasure_source_commit c USING(partition_no,transaction_id)
     JOIN core.partition p ON p.partition_no=c.partition_no AND p.epoch=c.epoch AND p.position>=c.position AND p.write_state='active'
     WHERE d.partition_no=$1 AND d.store=$2 AND d.record_key=$3 AND d.xmin=c.xmin FOR SHARE OF d,c,p`,
      [partition, store, key],
    )
  ).rows[0];
  if (!row || row.native_xmin !== version || (row.disposition === 'removed') !== (version === null)) return null;
  if (identityMappingProofKeys(store)) {
    if (store === 'identity_epoch_mapping_generation' || store === 'identity_epoch_mapping_payload') {
      if (row.disposition !== 'removed') return null;
      const removal = await tx.query(
        `SELECT 1 FROM semantic.erasure_source_disposition d
         JOIN semantic.identity_epoch_native_commit n USING(partition_no,transaction_id)
         JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch AND p.position>=n.position
         WHERE d.partition_no=$1 AND d.store=$2 AND d.record_key=$3 AND d.disposition='removed'
           AND d.native_xmin IS NULL AND n.xmin=d.xmin AND p.write_state='active' AND p.moved_to IS NULL
           AND (n.purpose='mapping' OR ($2='identity_epoch_mapping_generation'
                                       AND n.purpose IN ('identity-generation-reclaim','bootstrap')))
         FOR SHARE OF d,n,p`,
        [partition, store, key],
      );
      return removal.rowCount === 1 ? 'removed' : null;
    }
    if (row.disposition !== 'retained-nonpersonal' || !(await mappingRetentionReady(tx, store, key, owner))) return null;
  }
  if ((SEMANTIC_RECEIVING_ERASURE_STORES as readonly string[]).includes(store)) {
    // Receiving skeletons are not terminal merely because the local minimizer retained them.
    // Resolve the real accepted effect and released native gate/custody, never their JSON hints.
    const control = store === 'identity_epoch_receiving_plan' || store === 'identity_epoch_receiving_custody';
    const closed = await tx.query(
      control
        ? `SELECT 1 FROM semantic.${store} source
       JOIN semantic.identity_epoch_receiving_custody custody USING(partition_no,job_id,effect_key)
       JOIN semantic.identity_epoch_native_commit c ON c.partition_no=custody.partition_no AND c.transaction_id=custody.transaction_id
         AND c.purpose='identity-receiving-custody' AND c.xmin=custody.xmin
       JOIN core.partition p ON p.partition_no=c.partition_no AND p.epoch=c.epoch AND p.write_state='active' AND p.position>=c.position
       WHERE source.partition_no=$1 AND source.erasure_key=$2`
        : `SELECT 1 FROM semantic.${store} source
       JOIN semantic.identity_epoch_receiving_record r USING(partition_no,job_id,effect_key)
       JOIN semantic.identity_epoch_receiving_effect e USING(partition_no,job_id,effect_key)
       JOIN semantic.identity_epoch_native_commit c ON c.partition_no=e.partition_no AND c.transaction_id=e.transaction_id
         AND c.purpose='library-private-follow-counts' AND c.xmin=e.xmin
       JOIN semantic.identity_epoch_receiving_gate g ON g.partition_no=r.partition_no AND g.owner_id=r.owner_id
         AND g.original=r.original AND g.owner_epoch=r.owner_epoch AND g.pending_job IS NULL AND g.pending_epoch IS NULL
       JOIN core.partition p ON p.partition_no=c.partition_no AND p.epoch=c.epoch AND p.epoch=g.owner_epoch
         AND p.write_state='active' AND p.position>=c.position
       WHERE source.partition_no=$1 AND source.erasure_key=$2`,
      [partition, key],
    );
    if (closed.rowCount !== 1) return null;
  }
  return row.disposition;
}

/** Persist only after the owner's real minimizer has run in this same source command. */
export function recordSemanticSourceDisposition(
  tx: CommandTransaction,
  store: string,
  recordKey: string,
  disposition: 'removed' | 'retained-nonpersonal',
  owner: string | null = null,
): void {
  const { partition } = currentCommand(tx);
  registerCommandCallback(tx, async (transactionId) => {
    const version = await sourceVersion(tx, store, recordKey, owner);
    if ((disposition === 'removed') !== (version === null))
      throw new TypeError('Semantic Source disposition disagrees with its native payload');
    await recordSemanticSourceCommit(tx, transactionId);
    await tx.query(
      `INSERT INTO semantic.erasure_source_disposition(partition_no,store,record_key,disposition,transaction_id,native_xmin)
       VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(partition_no,store,record_key) DO UPDATE
       SET disposition=EXCLUDED.disposition,transaction_id=EXCLUDED.transaction_id,native_xmin=EXCLUDED.native_xmin`,
      [partition, store, recordKey, disposition, transactionId, version],
    );
  });
}
