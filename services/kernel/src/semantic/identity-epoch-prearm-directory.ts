import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { currentCommand, type CommandTransaction } from '../command/command.ts';
import { IdentityEpochStoreError } from './contract/identity-errors.ts';
import {
  identityJobPartition,
  type IdentityJobRef,
  type IdentityNativeReceipt,
} from './identity-adapters/identity-epoch-contract.ts';
import { serializeIdentityValue as json } from './identity-core/index.ts';
import type { IdentityPrearmTicketData, IdentityPrearmTicketLocator } from './identity-epoch-prearm-contract.ts';
import { withReadTransaction } from './read.ts';
import ticketSQL from './identity-epoch-prearm-ticket.sql';
import exportSQL from './identity-epoch-prearm-export.sql';

export const stale = () => new IdentityEpochStoreError('identity_effect_stale', 'Native pre-arm custody changed');
export const unavailable = () =>
  new IdentityEpochStoreError('identity_epoch_unavailable', 'Native pre-arm custody is unavailable');

export function receipt(
  partition: number,
  transactionId: string,
  epoch: number,
  position: string | bigint,
): IdentityNativeReceipt {
  return { partition, transactionId, epoch, position: BigInt(position) };
}

/** Caller data is only a locator. Resolve the pinned native export, attempt, bridge and current owner. */
export async function readNativeIdentityPrearmTicket(
  pool: Pool,
  locator: IdentityPrearmTicketLocator,
): Promise<IdentityPrearmTicketData | null> {
  if (
    locator.ordinal !== 0 ||
    !Number.isSafeInteger(locator.directory.partition) ||
    locator.directory.partition < 0 ||
    locator.directory.partition > 4095
  )
    return null;
  return withReadTransaction(pool, async (tx) => {
    const row = (
      await tx.query(ticketSQL.sql, [
        locator.directory.partition,
        locator.job.jobId,
        locator.job.epoch.toString(),
        locator.pageId,
        locator.directory.epoch,
        locator.directory.position.toString(),
        locator.directory.transactionId,
      ])
    ).rows[0];
    return row
      ? {
          locator,
          scope: row.scope,
          registration: row.registration,
          captureId: row.capture_id,
          attempt: receipt(
            locator.directory.partition,
            row.attempt_transaction_id,
            row.attempt_epoch,
            row.attempt_position,
          ),
        }
      : null;
  });
}

/** In the actual PREPARE command callback, after its executor-native admission receipt exists. */
export async function recordPreparedIdentityPrearm(
  tx: CommandTransaction,
  ref: IdentityJobRef,
  scope: string,
  transactionId: string,
): Promise<void> {
  const home = currentCommand(tx).partition;
  await tx.query(
    `INSERT INTO semantic.identity_epoch_prearm_directory
    (partition_no,job_id,job_epoch,generation,terminal,basis_version,owner_epoch,scope_digest,attempt_transaction_id)
    SELECT $1,$2,$3,i.generation,i.terminal,i.basis_version,i.owner_epoch,$4,$5
    FROM semantic.identity_epoch_admission_handoff h,
    LATERAL jsonb_to_recordset(h.inputs) i(terminal uuid,generation uuid,basis_version bigint,owner_epoch integer)
    WHERE h.partition_no=$1 AND h.job_id=$2 ON CONFLICT DO NOTHING`,
    [home, ref.jobId, ref.epoch.toString(), scope, transactionId],
  );
}

/** SAME native command, after closed-bridge prefix seeks prove a genuinely empty colocated directory.
 * No boolean from a caller can select this path. A nonempty prefix aborts the whole command.
 */
export async function sealColocatedEmptyIdentityPrearm(
  tx: CommandTransaction,
  ref: IdentityJobRef,
  transactionId: string,
) {
  const home = currentCommand(tx).partition;
  if (home !== identityJobPartition(ref)) throw stale();
  const inputs = (
    await tx.query(
      `SELECT * FROM semantic.identity_epoch_input
    WHERE partition_no=$1 AND job_id=$2 ORDER BY terminal LIMIT 2`,
      [home, ref.jobId],
    )
  ).rows;
  if (!inputs.length || inputs.some((i) => i.control_partition !== home)) throw unavailable();
  const nativeRow = (
    await tx.query(
      `SELECT epoch,position FROM semantic.identity_epoch_native_commit
    WHERE partition_no=$1 AND transaction_id=$2 AND purpose='admission'`,
      [home, transactionId],
    )
  ).rows[0];
  if (!nativeRow) throw stale();
  const native = receipt(home, transactionId, nativeRow.epoch, nativeRow.position);
  const bases = (
    await tx.query(
      `SELECT * FROM semantic.identity_epoch_admission_source
    WHERE partition_no=$1 AND job_id=$2 ORDER BY original LIMIT 2`,
      [home, ref.jobId],
    )
  ).rows;
  for (const base of bases) {
    if (base.route >> 4 !== home) throw unavailable();
    await tx.query(`SELECT original FROM semantic.identity_epoch_dirty WHERE route=$1 AND original=$2 FOR UPDATE`, [
      base.route,
      base.original,
    ]);
    await tx.query(
      `INSERT INTO semantic.identity_epoch_admission_source_hold
      (partition_no,job_id,job_epoch,original,route,scope_digest,basis,transaction_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        home,
        ref.jobId,
        ref.epoch.toString(),
        base.original,
        base.route,
        base.scope_digest ??
          (
            await tx.query(`SELECT scope_digest FROM semantic.identity_epoch_job WHERE partition_no=$1 AND job_id=$2`, [
              home,
              ref.jobId,
            ])
          ).rows[0].scope_digest,
        json(base),
        transactionId,
      ],
    );
    await tx.query(
      `INSERT INTO semantic.identity_epoch_admission_validation
      (partition_no,job_id,original,source_home,transaction_id,native_epoch,native_position)
      VALUES($1,$2,$3,$1,$4::uuid,$5::integer,$6::bigint)`,
      [home, ref.jobId, base.original, transactionId, native.epoch, native.position.toString()],
    );
  }
  for (const input of inputs) {
    const d = (
      await tx.query(
        `SELECT d.* FROM semantic.identity_epoch_prearm_directory d
      JOIN semantic.identity_epoch_prearm_bridge b USING(partition_no,generation)
      WHERE d.partition_no=$1 AND d.job_id=$2 AND d.generation=$3 AND b.job_id=d.job_id
        AND b.job_epoch=d.job_epoch AND NOT d.released FOR UPDATE OF d,b`,
        [home, ref.jobId, input.generation],
      )
    ).rows[0];
    if (!d || d.exhausted) throw stale();
    if ((await tx.query(exportSQL.sql, [home, input.generation, null, null, null])).rowCount) throw unavailable();
    const pageId = randomUUID();
    await tx.query(
      `INSERT INTO semantic.identity_epoch_prearm_page
      (partition_no,job_id,generation,sequence,page_id,transaction_id) VALUES($1,$2,$3,1,$4,$5)`,
      [home, ref.jobId, input.generation, pageId, transactionId],
    );
    await tx.query(
      `INSERT INTO semantic.identity_epoch_prearm_disposition(partition_no,page_id,stage,transaction_id)
      VALUES($1,$2,'unsafe',$3)`,
      [home, pageId, transactionId],
    );
    await tx.query(
      `INSERT INTO semantic.identity_epoch_prearm_custody
      (partition_no,job_id,generation,sequence,directory_partition,page_id,directory_receipt,empty,transaction_id)
      VALUES($1,$2,$3,1,$1,$4,$5,true,$6)`,
      [home, ref.jobId, input.generation, pageId, json(native), transactionId],
    );
    await tx.query(
      `UPDATE semantic.identity_epoch_prearm_directory
      SET sequence=1,exhausted=true,sealed_transaction_id=$4::uuid WHERE partition_no=$1 AND job_id=$2 AND generation=$3`,
      [home, ref.jobId, input.generation, transactionId],
    );
    await tx.query(
      `UPDATE semantic.identity_epoch_input
      SET prearm_sequence=1,prearm_transaction_id=$4::uuid,prearm_epoch=$5::integer,prearm_position=$6::bigint
      WHERE partition_no=$1 AND job_id=$2 AND generation=$3`,
      [home, ref.jobId, input.generation, transactionId, native.epoch, native.position.toString()],
    );
  }
  await tx.query(
    `INSERT INTO semantic.identity_epoch_prearm_decision(partition_no,job_id,job_epoch,scope_digest,stage,transaction_id)
    SELECT partition_no,job_id,epoch,scope_digest,'sealed',$3 FROM semantic.identity_epoch_job
    WHERE partition_no=$1 AND job_id=$2`,
    [home, ref.jobId, transactionId],
  );
  await tx.query(
    `UPDATE semantic.identity_epoch_job SET prearm_phase='prearm-sealed',prearm_transaction_id=$3::uuid
    WHERE partition_no=$1 AND job_id=$2 AND state='preparing'`,
    [home, ref.jobId, transactionId],
  );
  await tx.query(
    `INSERT INTO semantic.identity_epoch_prearm_claim
    (partition_no,job_id,job_epoch,scope_digest,seal,transaction_id)
    SELECT partition_no,job_id,epoch,scope_digest,$3,$4 FROM semantic.identity_epoch_job
    WHERE partition_no=$1 AND job_id=$2 AND epoch=$5`,
    [home, ref.jobId, json(native), transactionId, ref.epoch.toString()],
  );
}
