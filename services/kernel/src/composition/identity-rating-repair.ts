import type { Pool } from 'pg';
import { currentCommand, noEffect, runCommand } from '../command/command.ts';
import { bindRatingIdentityProducer } from '../rating/index.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import {
  continueIdentityRatingRepair,
  createIdentityRatingRepairProducer,
  drainIdentityRatingRepair,
  type IdentityRatingRepairWake,
  type IdentityRatingRepairDrain,
  type IdentityRatingRepairProducer,
} from '../semantic/identity-rating-repair-producer.ts';

let installed: IdentityRatingRepairProducer | undefined;

/** Bind the native Identity mapping/obligation producer used by Rating identity repair. */
export function installIdentityRatingRepairProducer(): void {
  installed = createIdentityRatingRepairProducer();
  bindRatingIdentityProducer(installed);
}

export function identityRatingRepairProducer(): IdentityRatingRepairProducer {
  if (!installed) throw new TypeError('Identity rating repair producer is not installed');
  return installed;
}

export type InstalledIdentityRatingRepairCustody = Readonly<{
  obligationId: string;
  pageId: string;
  mappingDigest: string;
  state: 'preparing' | 'held' | 'bound';
  laterChange: boolean;
  laterVote: boolean;
  receiptTransactionId: string | null;
  drainReceiptId: string | null;
}>;

type CustodyRow = {
  obligationId: string;
  pageId: string;
  mappingDigest: string;
  state: InstalledIdentityRatingRepairCustody['state'];
  laterChange: boolean;
  laterVote: boolean;
  receiptTransactionId: string | null;
  drainReceiptId: string | null;
};

/** Drain later_change/later_vote on the installed producer in an owner command. */
export async function drainInstalledIdentityRatingRepair(
  pool: Pool,
  partition: number,
): Promise<IdentityRatingRepairDrain> {
  return drainIdentityRatingRepair(pool, partition, identityRatingRepairProducer());
}

/** Continue one prepare/handoff or drain using the installed producer instance. */
export async function continueInstalledIdentityRatingRepair(pool: Pool, data: IdentityRatingRepairWake): Promise<void> {
  return continueIdentityRatingRepair(pool, data, identityRatingRepairProducer());
}

/** Independent Semantic obligation readback for a voter's installed repair receipts. */
export async function readInstalledIdentityRatingRepairCustody(
  pool: Pool,
  voterId: string,
): Promise<readonly InstalledIdentityRatingRepairCustody[]> {
  const route = routeOf(voterId);
  if (route === null) throw new TypeError('Invalid Rating identity voter');
  const rows = (
    await pool.query<CustodyRow>(
      `SELECT obligation_id AS "obligationId",
              page_id AS "pageId",
              mapping_digest AS "mappingDigest",
              state,
              later_change AS "laterChange",
              later_vote AS "laterVote",
              receipt_transaction_id AS "receiptTransactionId",
              drain_receipt_id AS "drainReceiptId"
         FROM semantic.identity_rating_repair_obligation
        WHERE partition_no = $1 AND voter_id = $2
        ORDER BY generation, obligation_id`,
      [partitionOf(route), voterId],
    )
  ).rows;
  return Object.freeze(
    rows.map((row) =>
      Object.freeze({
        obligationId: row.obligationId,
        pageId: row.pageId,
        mappingDigest: row.mappingDigest,
        state: row.state,
        laterChange: row.laterChange,
        laterVote: row.laterVote,
        receiptTransactionId: row.receiptTransactionId,
        drainReceiptId: row.drainReceiptId,
      }),
    ),
  );
}

export async function holdInstalledIdentityRatingRepairPartition(
  pool: Pool,
  partition: number,
  body: (producer: IdentityRatingRepairProducer, transactionId: string) => Promise<unknown>,
): Promise<void> {
  const producer = identityRatingRepairProducer();
  await runCommand(pool, { maintenance: true, partition }, async (tx) => {
    const transactionId = currentCommand(tx).transactionId;
    await body(producer, transactionId);
    return noEffect(null);
  });
}

/** Semantic work module continues through the same factory; host composition uses the bound instance. */
export { continueIdentityRatingRepair };
