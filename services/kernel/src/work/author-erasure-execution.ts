import { DBOS, DBOSWorkflowConflictError } from '@dbos-inc/dbos-sdk';
import { requireOwnerXid } from '@dbos-inc/dbos-sdk/internal/context';
import type { CommandTransaction } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { WORK_APPLICATION } from './contract/vocabulary.ts';
import hold from './hold-author-erasure.sql';

/** Only a running step may advance a Content cursor. A recovered invocation
 * gets its own SDK owner. No token enters a receipt or a workflow argument. */
export async function holdAuthorErasureExecution(tx: CommandTransaction, workflowId: string): Promise<string> {
  const step = DBOS.stepStatus;
  if (!step || DBOS.workflowID !== workflowId) throw new DBOSWorkflowConflictError(workflowId);
  step.cancelSignal.throwIfAborted();
  step.timeoutSignal?.throwIfAborted();
  const locked = await nativeSourceQuery(tx, hold, {
    application: WORK_APPLICATION,
    workflow_id: workflowId,
    owner_xid: requireOwnerXid(workflowId),
    step_id: step.stepID,
  });
  if (!locked?.restore_generation) throw new DBOSWorkflowConflictError(workflowId);
  step.cancelSignal.throwIfAborted();
  step.timeoutSignal?.throwIfAborted();
  return locked.restore_generation;
}
