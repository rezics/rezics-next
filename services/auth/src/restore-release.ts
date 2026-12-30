import type { AuthReceivingBinding } from '@rezics/auth-contract';
import type { Pool, PoolClient } from 'pg';
import { fail, restoreDatabaseWithin } from './restore-progress.ts';

const installationId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
type Reader = Pick<PoolClient, 'query'>;
type Release = {
  generation: string | null;
  database_identity: string | null;
  timeline: number | null;
  read_only: boolean;
};

// A private schema may be invisible to the service role. Its presence still
// rules out the unmanaged path, even before the first declaration.
const neverRestored = `NOT EXISTS(SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname='restore_operations')
    AND NOT EXISTS(SELECT 1 FROM public.auth_restore_generation LIMIT 1)`;
const unmanaged = `SELECT NULL::text AS generation,NULL::text AS database_identity,NULL::integer AS timeline,
    false AS read_only
  WHERE $1::text IS NULL
    AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_namespace WHERE nspname='receiving_operations')
    AND ${neverRestored}`;

// Both kinds of installation have a database-owner-only authority. Count the
// actual base tables that supplied the rows, including column-level grants.
const privateSchema = `NOT pg_catalog.pg_is_in_recovery()
    AND NOT pg_catalog.pg_has_role(session_user,d.datdba,'MEMBER')
    AND NOT pg_catalog.pg_has_role(current_user,d.datdba,'MEMBER')
    AND NOT pg_catalog.has_schema_privilege(n.oid,'CREATE')
    AND NOT EXISTS(SELECT 1 FROM pg_catalog.aclexplode(n.nspacl) a
      WHERE a.grantee<>d.datdba AND (a.grantee=0 OR a.privilege_type<>'USAGE' OR a.is_grantable))`;
const privateTables = `SELECT count(*) FROM pg_catalog.pg_class c
      WHERE c.relnamespace=n.oid AND c.relowner=d.datdba
        AND c.relkind='r' AND c.relpersistence='p' AND NOT c.relrowsecurity
        AND NOT EXISTS(SELECT 1 FROM pg_catalog.aclexplode(c.relacl) a
          WHERE a.grantee<>d.datdba AND (a.grantee=0 OR a.privilege_type<>'SELECT' OR a.is_grantable))
        AND NOT EXISTS(SELECT 1 FROM pg_catalog.pg_attribute col, LATERAL pg_catalog.aclexplode(col.attacl) a
          WHERE col.attrelid=c.oid AND a.grantee<>d.datdba
            AND (a.grantee=0 OR a.privilege_type<>'SELECT' OR a.is_grantable))
        AND pg_catalog.has_table_privilege(c.oid,'SELECT')
        AND NOT pg_catalog.has_table_privilege(c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN')
        AND NOT pg_catalog.has_any_column_privilege(c.oid,'INSERT,UPDATE,REFERENCES')`;

// A restored backup may still contain its previous receiving installation.
// A stamp or a pending declaration invalidates that identity unconditionally.
const installed = `SELECT i.incarnation::text AS generation,
    i.system_identifier||'/'||i.database_name AS database_identity,i.timeline,
    pg_catalog.current_setting('transaction_read_only')='on' AS read_only
  FROM ONLY receiving_operations.installation i
  JOIN pg_catalog.pg_database d ON d.datname=pg_catalog.current_database()
  JOIN pg_catalog.pg_namespace n ON n.nspname='receiving_operations' AND n.nspowner=d.datdba
  WHERE i.singleton AND i.incarnation::text=$1 AND i.database_name=d.datname::text
    AND i.system_identifier=(pg_catalog.pg_control_system()).system_identifier::text
    AND i.timeline=(pg_catalog.pg_control_checkpoint()).timeline_id
    AND pg_catalog.pg_last_wal_replay_lsn() IS NULL
    AND ${neverRestored}
    AND ${privateSchema}
    AND (${privateTables} AND c.oid=i.tableoid AND c.relname='installation')=1`;

// Select the latest declaration BEFORE matching the seal. A new declaration
// without inventory must immediately disqualify any older admission.
// A later recovery can copy that entire declaration, stamp and receipt.
// Compare the running server with the promotion the operator actually sealed.
const admitted = `SELECT g.generation,g.inventory->>'databaseIdentity' AS database_identity,r.timeline,
    pg_catalog.current_setting('transaction_read_only')='on' AS read_only
  FROM (SELECT * FROM public.auth_restore_generation ORDER BY declaration_id DESC LIMIT 1) g
  JOIN ONLY restore_operations.incarnation i ON i.singleton AND i.incarnation::text=g.generation
    AND i.prior_incarnation IS DISTINCT FROM i.incarnation
  JOIN ONLY restore_operations.auth_run r ON r.generation=i.incarnation AND r.cut_id=g.source_cut_id
  JOIN public.auth_restore_live_generation l ON l.generation=g.generation
    AND l.source_cut_id=g.source_cut_id AND l.inventory=g.inventory
  JOIN pg_catalog.pg_database d ON d.datname=pg_catalog.current_database()
  JOIN pg_catalog.pg_namespace n ON n.nspname='restore_operations' AND n.nspowner=d.datdba
  WHERE r.admission_digest=$1 AND r.seal_digest=$1 AND r.seal_partition=4096 AND r.owners_verified AND r.main_partition=4096
    AND r.freeze_request IS NOT NULL
    AND r.plan_digest=g.inventory->>'planDigest' AND g.inventory->>'generation'=g.generation
    AND (pg_catalog.pg_control_system()).system_identifier::text=r.system_identifier
    AND (pg_catalog.pg_control_checkpoint()).timeline_id=r.timeline
    AND (pg_catalog.pg_last_wal_replay_lsn() IS NULL OR pg_catalog.pg_last_wal_replay_lsn()=i.replayed_through)
    AND g.inventory->>'sourceCluster'=r.system_identifier
    AND g.inventory->>'databaseIdentity'=(r.system_identifier||'/'||d.datname::text)
    AND g.source_cut->>'cutId'=r.cut_id::text AND g.source_cursor IS NULL AND g.source_verify_partition=4096
    AND g.native_coverage_started AND l.live_verified_partitions=4096 AND l.replay_inventory_complete
    AND NOT EXISTS(SELECT 1 FROM public.auth_restore_live_work
      WHERE generation=g.generation AND state<>'external' LIMIT 1)
    AND NOT EXISTS(SELECT 1 FROM public.auth_restore_live_work
      WHERE generation=g.generation AND state='external' AND closure_digest IS NULL LIMIT 1)
    AND ${privateSchema}
    AND (${privateTables} AND c.oid IN (i.tableoid,r.tableoid) AND c.relname IN ('incarnation','auth_run'))=2`;

// A post-release tombstone uses the ordinary engine. An imported obligation
// stays on its generation-specific replay path, even if it carried a terminal
// native marker in the restored snapshot.
const original = `WHERE EXISTS(SELECT 1 FROM public.auth_erasure e
  WHERE e.id=$2 AND e.original_native_id IS NULL AND e.source_route IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.auth_restore_replay p
      WHERE p.generation=image.generation AND p.obligation_id=e.id))`;

export async function readAuthRelease(
  reader: Reader,
  admission: string | undefined,
  incarnation: string | undefined,
  id?: string,
): Promise<Release | undefined> {
  if (admission !== undefined && incarnation !== undefined) return;
  if (admission !== undefined && (!/^[a-f0-9]{64}$/.test(admission) || /^0+$/.test(admission))) return;
  if (incarnation !== undefined && !installationId.test(incarnation)) return;
  const query = admission !== undefined ? admitted : incarnation !== undefined ? installed : unmanaged;
  const pin = admission ?? incarnation ?? null;
  const result = await reader.query<Release>(
    id === undefined ? query : `SELECT * FROM (${query}) image ${original}`,
    id === undefined ? [pin] : [pin, id],
  );
  return result.rowCount === 1 ? result.rows[0] : undefined;
}

function readRuntimeRelease(reader: Reader, id?: string) {
  return readAuthRelease(reader, process.env.AUTH_RESTORE_ADMISSION, process.env.AUTH_RECEIVING_INCARNATION, id).catch(
    () => undefined,
  );
}

/** Called before issuer, executor or handler construction. The deployment
 * pin is independent of this database and is never a request parameter. */
export async function requireAuthRestoreRelease(database: Pool): Promise<void> {
  const deadline = Date.now() + 5000;
  const image = await readRuntimeRelease(restoreDatabaseWithin(database, deadline));
  if (!image || Date.now() >= deadline) fail('restore-lineage-unavailable');
}

export async function allowNativeErasurePublication(reader: Reader, id: string, binding?: AuthReceivingBinding) {
  const image = await readRuntimeRelease(reader, id);
  return (
    !!image &&
    (binding === undefined ||
      (image.generation !== null &&
        image.generation === binding.receivingIncarnation &&
        image.generation === binding.restoreGeneration &&
        image.database_identity === binding.databaseIdentity))
  );
}
