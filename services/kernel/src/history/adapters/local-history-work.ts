import type { CommandTransaction } from '../../command/command.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import wake from './local-history-wake.sql';

export const LOCAL_HISTORY_WORK_PENDING = 'local-history-work-pending';

/** An unrelated coverage gap keeps its own redrive. Only the last local disposition can wake this one. */
export async function wakeAfterLocalHistory(tx: CommandTransaction, jobId: string) {
  await tx.query(wake.sql, nativeQueryValues(wake, { job_id: jobId, gap: LOCAL_HISTORY_WORK_PENDING }));
}
