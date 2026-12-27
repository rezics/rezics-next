import type { Pool } from 'pg';
import { isProjectionCommandDeclined, runProjectionCommand, runProjectionReservation } from '../command/command.ts';
import type { IdentityNativeReceipt } from '../semantic/identity-adapters/identity-epoch-contract.ts';
import type { IndexAction } from './document.ts';
import { searchIdentityWriterChanged as changed } from './identity-epoch-participant-events.ts';
import { SearchUnavailableError } from './opensearch.ts';
import { subjectRelayIntent } from './subject-relay-recovery.ts';
import { typeCollectionRankEffect } from './type-collection-rank-settlement.ts';
import { validateIndexWriteReceipt } from './write-actions.ts';

export type SubjectBirthObservation = Readonly<{ epoch: number; position: string; ids: readonly string[] }>;
export type WriterEnrollment = IdentityNativeReceipt | Awaited<ReturnType<typeof runProjectionReservation>>;

export function enrollmentCut(enrollment: WriterEnrollment) {
  return 'through' in enrollment ? enrollment.through : enrollment.position;
}

type Admission = Readonly<{
  target: string;
  consumer: string;
  incarnation: string;
  alias: string;
  original: string;
  token: string;
  observation?: SubjectBirthObservation;
}>;

/** Prove first absence and commit the writer before reading any Subject or preparing an action. */
export async function enrollSubjectBirth(pool: Pool, partition: number, admission: Admission) {
  try {
    if (admission.observation) {
      const value = await runProjectionReservation(pool, {
        partition,
        operation: 'search_subject_reserve',
        payload: admission,
      });
      return { value, admission };
    }
    const result = await runProjectionCommand(pool, {
      partition,
      operation: 'search_subject_enroll',
      events: changed(),
      payload: admission,
    });
    return { value: { ...result, partition }, admission };
  } catch (error) {
    // Only a rolled-back decline may return to regular enrollment/recovery.
    if (!isProjectionCommandDeclined(error)) throw error;
    return undefined;
  }
}

export type SettleBookBirth = (item: string) => Promise<void>;

/** No client, command or lock survives either external observation. The
 * caller owns allocation verification before dispatch and settlement. */
export async function dispatchBookBirth(
  pool: Pool,
  admission: Admission,
  receipt: WriterEnrollment,
  action: Extract<IndexAction, { op: 'index' }>,
  intent: string,
): Promise<SettleBookBirth> {
  const { partition, epoch, transactionId } = receipt;
  const payload = {
    ...admission,
    writerEpoch: epoch,
    writerPosition: String(enrollmentCut(receipt)),
    writerTransaction: transactionId,
    sourcePosition: String(action.version),
    intent,
  };
  if ('through' in receipt) {
    await runProjectionReservation(pool, { partition, operation: 'search_subject_launch', payload });
  } else {
    await runProjectionCommand(pool, {
      partition,
      operation: 'search_subject_dispatch',
      events: changed(),
      payload,
    });
  }

  return async (item) => {
    const response = JSON.parse(item);
    if (
      action.id !== admission.original ||
      response.op !== 'index' ||
      response.version !== payload.sourcePosition ||
      subjectRelayIntent(action) !== intent
    )
      throw new SearchUnavailableError('Book receipt conflicts with the dispatched action');
    validateIndexWriteReceipt(response.bulk, admission.target, [action]);
    const { rank } = typeCollectionRankEffect(epoch, action);
    const completion = { ...payload, receipt: item, rank };
    if ('through' in receipt) {
      await runProjectionReservation(pool, { partition, operation: 'search_subject_confirm', payload: completion });
      return;
    }
    await runProjectionCommand(pool, {
      partition,
      operation: 'search_subject_settle',
      events: changed(),
      payload: completion,
    });
  };
}
