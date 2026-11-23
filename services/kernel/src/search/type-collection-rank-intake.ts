import { currentCommand, type CommandTransaction } from '../command/command.ts';
import type { IndexAction } from './document.ts';
import { lockWriterPublicationAdmission } from './publication-admission.ts';
import { typeCollectionRankEffect } from './type-collection-rank-settlement.ts';

export class TypeCollectionRankReadbackRequired extends Error {}

export const readTypeCollectionRankAdmissionSql = `SELECT 1 FROM search.type_collection_rank_build
     WHERE (partition_no,physical_target,incarnation)=(0,$1,$2) AND phase IN ('backfill','ready')`;
export const retainTypeCollectionRankActionsSql = `INSERT INTO search.type_collection_rank_dirty AS current(partition_no,physical_target,incarnation,subject,owner_epoch,source_position,rank)
     SELECT $1,$2,$3,i.subject,$4,i.position,i.rank FROM jsonb_to_recordset($5::jsonb) AS i(subject uuid,position bigint,rank jsonb)
     ORDER BY i.subject
     ON CONFLICT (partition_no,physical_target,incarnation,subject) DO UPDATE SET
       owner_epoch=excluded.owner_epoch,source_position=excluded.source_position,rank=excluded.rank
     WHERE (current.owner_epoch,current.source_position)<(excluded.owner_epoch,excluded.source_position)`;

/** Retain only the newest visible action in its Subject home, atomically with the native writer settlement. */
export async function retainTypeCollectionRankActions(
  tx: CommandTransaction,
  target: string,
  incarnation: string,
  epoch: number,
  actions: readonly IndexAction[],
  missingReceipt = false,
): Promise<void> {
  // A baseline can pass this Subject immediately after opening a build. Order
  // pre-admission settlements before registration even with an older command snapshot.
  await lockWriterPublicationAdmission(tx, target);
  const admitted = await tx.query(readTypeCollectionRankAdmissionSql, [target, incarnation]);
  if (!admitted.rowCount) return;
  if (missingReceipt)
    throw new TypeCollectionRankReadbackRequired('Collection rank admission changed during Subject receipt recovery');
  const items = actions.map((action) => {
    const effect = typeCollectionRankEffect(epoch, action);
    return { subject: effect.subject, position: String(effect.sourcePosition), rank: effect.rank };
  });
  await tx.query(retainTypeCollectionRankActionsSql, [
    currentCommand(tx).partition,
    target,
    incarnation,
    epoch,
    JSON.stringify(items),
  ]);
}
