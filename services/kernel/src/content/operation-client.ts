import { nativeReceiptKeyCandidates } from '../command/receipt-key.ts';
import type { Pool } from 'pg';
import canonicalize from 'canonicalize';
import { within, deadlineClient } from './access-port.ts';
import type { KernelClock } from '../clock.ts';
import { beginTransaction, rollbackTransaction, withConnection } from '../database/pool.ts';
import { readPartition } from '../partition/partition.ts';
import type {
  NativeAuthorErasureWorkflows,
  NativeWorkflowStatus,
  OperationProgress,
  OperationResponse,
} from './operation-contract.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import type { WorkClient } from '../work/client.ts';
import readErasureProgress from './author-erasure-progress.sql';
import readOperationEnqueue from './read-operation-enqueue.sql';
import readOperationEnqueueReceipt from './read-operation-enqueue-receipt.sql';
import {
  CONTENT_OPERATION_PROGRESS,
  CONTENT_QUEUES,
  CONTENT_WORKFLOWS,
  contentWorkWorkflowId,
} from './work-contract.ts';
import { validateInput } from './work-input.ts';

function counters(value: unknown, steps: boolean): OperationProgress {
  const row = value as OperationProgress | undefined;
  const fields = steps
    ? (['processedPosts', 'erasedRevisions', 'steps'] as const)
    : (['processedPosts', 'erasedRevisions'] as const);
  if (!row || fields.some((key) => !Number.isSafeInteger(row[key]) || row[key] < 0))
    throw new Error('Invalid native content progress');
  return { processedPosts: row.processedPosts, erasedRevisions: row.erasedRevisions, steps: steps ? row.steps : 0 };
}

/** Enqueue/status adapter only. A committed, bound operation supplies all work
 * authority; the supplied actor is compared with its immutable initiating scope
 * and is never forwarded to a job. Accounts restores authority for each action.
 * Pool, SDK client and trusted clock remain owned by the host.
 */
export function createContentOperationClient({
  pool,
  client,
  clock,
}: {
  pool: Pool;
  client: WorkClient;
  clock: KernelClock;
}): NativeAuthorErasureWorkflows {
  return {
    async enqueue(input, context) {
      const route = routeOf(input.operationId);
      if (route === null || input.actor.kind !== 'account' || !Number.isFinite(clock().getTime()))
        throw new Error('Content operation is unavailable');
      const row = await within(context.deadline, () =>
        withConnection(pool, async (connection) => {
          const tx = deadlineClient(connection, context.deadline);
          // A retained delivery receipt takes share locks on the current SDK fence and domain.
          await beginTransaction(connection, tx, 'BEGIN ISOLATION LEVEL REPEATABLE READ');
          try {
            const anchor = await readPartition(tx, partitionOf(route));
            if (!anchor || anchor.writeState === 'moved') throw new Error('Content partition is unavailable');
            const row = await readOperationEnqueue.run(tx, {
              route,
              operation_id: input.operationId,
            });
            const receipt =
              row &&
              row.initiator_account_id !== null &&
              (await readOperationEnqueueReceipt.run(tx, {
                partition_no: partitionOf(route),
                initiator_account_id: row.initiator_account_id,
                creation_command_kind: row.creation_command_kind,
                creation_idempotency_keys: nativeReceiptKeyCandidates(
                  pool,
                  row.creation_command_kind,
                  row.initiator_account_id,
                  row.creation_idempotency_key,
                ),
                recorded_transaction_id: row.recorded_transaction_id,
                creation_request_digest: row.creation_request_digest,
                operation_id: row.operation_id,
              }));
            await tx.query('COMMIT');
            return receipt ? row : null;
          } catch (error) {
            await rollbackTransaction(connection);
            throw error;
          }
        }),
      );
      if (
        row === null ||
        row.native_workflow_id === null ||
        row.source_epoch === null ||
        row.source_partition === null ||
        row.source_position === null ||
        row.source_event_index === null ||
        row.thread_id !== input.threadId ||
        row.author_account_id !== input.authorId ||
        row.initiator_account_id !== input.actor.accountId ||
        row.actor_client_id !== input.actor.clientId ||
        row.actor_requested_by !== input.actor.requestedBy ||
        Number(row.actor_authn_epoch) !== input.actor.authnEpoch ||
        canonicalize([...row.actor_scopes].sort()) !== canonicalize([...input.actor.scopes].sort())
      )
        throw new Error('Content operation is unavailable');
      const source = {
        epoch: row.source_epoch,
        partition: row.source_partition,
        position: row.source_position,
        eventIndex: row.source_event_index,
      };
      validateInput({ mediaId: input.operationId, source });
      const workflowID = contentWorkWorkflowId(
        { ...source, position: BigInt(source.position) },
        source.eventIndex,
        'authorErase',
        input.operationId,
      );
      if (workflowID !== row.native_workflow_id) throw new Error('Content operation is unavailable');
      if (row.retired) return;
      // The source read transaction has released its connection before enqueue.
      await within(context.deadline, () =>
        client.enqueue(
          {
            workflowName: CONTENT_WORKFLOWS.authorErase,
            queueName: CONTENT_QUEUES.authorErase,
            workflowID,
            workflowIDReusePolicy: 'return-existing',
          },
          { operationId: input.operationId, source },
        ),
      );
    },
    async status(workflowID, context): Promise<NativeWorkflowStatus | null> {
      return within(context.deadline, async () => {
        const workflow = await client.getWorkflow(workflowID);
        if (!workflow || workflow.workflowName !== CONTENT_WORKFLOWS.authorErase) return null;
        // A zero timeout reads again whenever the first read returns within the same millisecond, so the statement
        // count varies from run to run. A deadline already past makes the read exactly once.
        const event = await client.getEvent<OperationProgress>(workflowID, CONTENT_OPERATION_PROGRESS, -1);
        // One event freezes final logical counters. Until then the committed
        // cursor is usable only for this existing SDK execution and domain.
        let observed: unknown = event;
        if (event === null) {
          const operationId = workflowID.slice(-36);
          const route = routeOf(operationId);
          if (route !== null)
            observed = await withConnection(pool, async (connection) => {
              const tx = deadlineClient(connection, context.deadline);
              await beginTransaction(connection, tx, 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
              try {
                const home = await readPartition(tx, partitionOf(route));
                if (!home || home.writeState === 'moved') throw new Error('Content partition unavailable');
                const row = await readErasureProgress.run(tx, {
                  route,
                  operation_id: operationId,
                  workflow_id: workflowID,
                });
                await tx.query('COMMIT');
                return row?.progress ?? null;
              } catch (error) {
                await rollbackTransaction(connection);
                throw error;
              }
            });
        }
        const progress =
          observed === null ? { processedPosts: 0, erasedRevisions: 0, steps: 0 } : counters(observed, true);
        if (workflow.status === 'SUCCESS') {
          const { processedPosts, erasedRevisions } = counters(workflow.output, false);
          const response: OperationResponse = { processedPosts, erasedRevisions };
          return { done: true, progress, response };
        }
        if (['ERROR', 'CANCELLED', 'MAX_RECOVERY_ATTEMPTS_EXCEEDED'].includes(workflow.status)) {
          const error = workflow.error;
          const permission = error instanceof Error && error.name === 'ErasurePermissionDenied';
          return {
            done: true,
            progress,
            error: permission ? { code: 7, message: 'Permission denied' } : { code: 13, message: 'Internal error' },
          };
        }
        return { done: false, progress };
      });
    },
  };
}
