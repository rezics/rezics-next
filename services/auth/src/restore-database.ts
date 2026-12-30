import type { Pool } from 'pg';
import { readCommittedNativeProgress } from './restore-native-evidence.ts';
import {
  type AuthRestoreDatabaseOwner,
  type AuthRestoreInventory,
  AuthRestoreAdmissionError,
  fail,
  restoreDatabaseWithin,
} from './restore-progress.ts';

/** One database in the independent, signed recovery inventory. The materialized
 * timeline can differ from the archived timeline following PITR promotion. */
export interface PostgresRecoveryImage {
  database: string;
  systemIdentifier: string;
  sourceTimeline: number;
  timeline: number;
  sourceLineage: string;
  capturePoint: string;
  committedTail: string;
  inventoryEntry: string;
  inventoryVersion: string;
  priorIncarnation: string | null;
  incarnation: string;
  mode: 'replayed' | 'surviving';
}

const uuid = (value: string) =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value);
const label = (value: string) => typeof value === 'string' && /^[A-Za-z0-9_][A-Za-z0-9_:./-]{0,254}$/.test(value);
const timeline = (value: number) => Number.isSafeInteger(value) && value > 0 && value <= 2147483647;

function position(value: string) {
  if (typeof value !== 'string' || !/^(0|[1-9A-F][0-9A-F]{0,7})\/(0|[1-9A-F][0-9A-F]{0,7})$/.test(value))
    fail('restore-lineage-mismatch');
  const [high, low] = value.split('/');
  return (BigInt(`0x${high}`) << 32n) + BigInt(`0x${low}`);
}

export function validateRecoveryImage(image: PostgresRecoveryImage) {
  if (
    !image ||
    !label(image.database) ||
    Buffer.byteLength(image.database) > 63 ||
    typeof image.systemIdentifier !== 'string' ||
    !/^[1-9][0-9]{0,19}$/.test(image.systemIdentifier) ||
    !timeline(image.sourceTimeline) ||
    !timeline(image.timeline) ||
    !(image.mode === 'replayed'
      ? image.timeline > image.sourceTimeline
      : image.mode === 'surviving' && image.timeline === image.sourceTimeline) ||
    !label(image.inventoryEntry) ||
    !label(image.inventoryVersion) ||
    typeof image.sourceLineage !== 'string' ||
    !/^[a-f0-9]{64}$/.test(image.sourceLineage) ||
    /^0+$/.test(image.sourceLineage) ||
    !uuid(image.incarnation) ||
    !(image.priorIncarnation === null || uuid(image.priorIncarnation)) ||
    image.priorIncarnation === image.incarnation ||
    position(image.capturePoint) === 0n ||
    position(image.capturePoint) > position(image.committedTail)
  )
    fail('restore-lineage-mismatch');
}

/** Compare the connected server and its recovery administrator's sealed
 * promotion observation. Local writes can move flush LSN arbitrarily far on a
 * divergent branch. Only the original survivor can use a flush position. */
export async function verifyRecoveryImage(database: Pool, image: PostgresRecoveryImage, deadline: number) {
  validateRecoveryImage(image);
  const result = await restoreDatabaseWithin(database, deadline).query(
    `SELECT 1 FROM restore_operations.incarnation i
     JOIN pg_catalog.pg_database d ON d.datname=current_database()
     JOIN pg_catalog.pg_class c ON c.oid=i.tableoid AND c.relowner=d.datdba AND c.relkind='r'
     JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace AND n.nspowner=d.datdba
     WHERE i.singleton AND i.incarnation=$1::uuid AND i.prior_incarnation IS NOT DISTINCT FROM $2::uuid
       AND current_database()=$3 AND (pg_catalog.pg_control_system()).system_identifier::text=$4
       AND (pg_catalog.pg_control_checkpoint()).timeline_id=$5 AND NOT pg_catalog.pg_is_in_recovery()
       AND CASE WHEN $6='replayed' THEN i.replayed_through >= $7::pg_lsn
         AND (pg_catalog.pg_last_wal_replay_lsn() IS NULL OR pg_catalog.pg_last_wal_replay_lsn()=i.replayed_through)
       ELSE pg_catalog.pg_current_wal_flush_lsn() >= $7::pg_lsn END`,
    [
      image.incarnation,
      image.priorIncarnation,
      image.database,
      image.systemIdentifier,
      image.timeline,
      image.mode,
      image.committedTail,
    ],
  );
  if (result.rowCount !== 1) fail('restore-lineage-mismatch');
}

/** The trusted recovery command verifies the signed inventory *before*
 * composition. The separate tail uses restricted read-only access. */
export function createPostgresAuthRestoreDatabaseOwner(options: {
  image: PostgresRecoveryImage;
  tail: PostgresRecoveryImage;
  tailDatabase: Pool;
  planDigest: string;
}): AuthRestoreDatabaseOwner {
  const image = Object.freeze({ ...options.image });
  const tail = Object.freeze({ ...options.tail });
  const { tailDatabase, planDigest } = options;
  validateRecoveryImage(image);
  validateRecoveryImage(tail);
  if (
    image.mode !== 'replayed' ||
    !/^[a-f0-9]{64}$/.test(planDigest) ||
    /^0+$/.test(planDigest) ||
    image.incarnation === tail.incarnation ||
    image.systemIdentifier !== tail.systemIdentifier ||
    image.sourceTimeline !== tail.sourceTimeline ||
    image.sourceLineage !== tail.sourceLineage ||
    image.database !== tail.database ||
    image.committedTail !== tail.committedTail
  )
    fail('restore-lineage-mismatch');
  const inventory: AuthRestoreInventory = Object.freeze({
    generation: image.incarnation,
    databaseIdentity: image.systemIdentifier + '/' + image.database,
    inventoryEntry: image.inventoryEntry,
    inventoryVersion: image.inventoryVersion,
    sourceCluster: image.systemIdentifier,
    sourceTimeline: String(image.sourceTimeline),
    sourceLineage: image.sourceLineage,
    capturePoint: image.capturePoint,
    committedNativeTail: image.committedTail,
    planDigest,
  });
  return {
    async verifyRestoredDatabase({ database, generation, deadline = Date.now() + 5000 }) {
      if (database === tailDatabase || generation !== image.incarnation) return { pending: 'restore-lineage-mismatch' };
      try {
        await verifyRecoveryImage(database, image, deadline);
        await verifyRecoveryImage(tailDatabase, tail, deadline);
        return inventory;
      } catch (error) {
        if (error instanceof AuthRestoreAdmissionError && error.code === 'restore-lineage-mismatch')
          return { pending: 'restore-lineage-mismatch' };
        return { pending: 'restore-lineage-unavailable' };
      }
    },
    async recoverCommittedNativeProgress({ inventory: selected, accountId, deadline = Date.now() + 5000 }) {
      if (
        Object.keys(inventory).some(
          (key) => inventory[key as keyof AuthRestoreInventory] !== selected[key as keyof AuthRestoreInventory],
        )
      )
        return { pending: 'original-progress-unavailable' };
      return readCommittedNativeProgress(tailDatabase, accountId, deadline, tail);
    },
  };
}
