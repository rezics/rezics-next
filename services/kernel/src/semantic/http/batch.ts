import {
  BATCH_CONSTRAINT_NAME,
  WALK_GRAPH_SQL_FUNCTIONS,
  type BatchWriteFailureStage,
  type WalkCommitCause,
  type WalkPostgresFailure,
} from '@rezics/definitions/bulk';
import { classifyUnavailability } from '../../access/unavailable.ts';
import { GrantDeniedError } from '../../access/grant-commands.ts';
import {
  AppliedCommandResponseError,
  CommandCommitUncertainError,
  CommandUnavailableError,
} from '../../command/command.ts';
import { commandTimingSnapshot } from '../../command/timing.ts';
import { isPostgresServerError } from '../../database/bounded-read-lifetime.ts';
import {
  PROBLEM_TYPE_BASE,
  ProblemError,
  logInternalError,
  problemResponse,
  problemSchema,
  type FieldError,
} from '../../http/problem.ts';
import { isImportCatalogueWalk } from '../../imports/catalogue-walk.ts';
import { EditorialConflictError, SubjectNotFoundError, SubjectRedirectError } from '../contract/subject-errors.ts';
import { SubjectInputError } from '../item.ts';
import { SubjectAccessDeniedError } from '../subject.ts';

export const BULK_WRITE_ROUTE = '/v1/subjects:batchWrite';

const TRANSACTION_PHASES = [
  'before_command',
  'command_overhead',
  'time_mint',
  'access_prepare',
  'gate_wait',
  'transaction_pool_wait',
  'transaction_body',
  'commit',
  'writable_wait',
  'contention_pause',
  'request_completion',
] as const;

export type BulkWriteTransactionPhase = (typeof TRANSACTION_PHASES)[number];
export type BulkWriteAction = 'subject:create' | 'subject:merge' | 'statement:propose';
export type BulkWriteProblemBody = {
  type: string;
  title: string;
  status: number;
  code: string;
  retryable: boolean;
  effect_status: string;
  request_id: string;
  detail?: string;
  errors?: FieldError[];
  operation?: BulkWriteAction;
  partition?: number;
  phase?: BulkWriteTransactionPhase;
  contention_retries?: number;
  command_index?: number;
  failure_stage?: BatchWriteFailureStage;
  sqlstate?: string;
  constraint_name?: string;
  redirect?: { from: string; to: string };
};

const TRANSACTION_PHASE_SET = new Set<string>(TRANSACTION_PHASES);

export function bulkWriteAction(op: string | undefined, reviewedGame = false): BulkWriteAction {
  if (op === 'create' && reviewedGame) return 'subject:merge';
  return op === 'create' ? 'subject:create' : 'statement:propose';
}

export function bulkWriteUnavailableSchema() {
  return problemSchema(
    'semantic_not_ready',
    'overloaded',
    'deadline_exceeded',
    'partition_unavailable',
    'transaction_retry_exhausted',
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function publicPartition(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 65535 ? value : undefined;
}

function publicPhase(value: unknown): BulkWriteTransactionPhase | undefined {
  return typeof value === 'string' && TRANSACTION_PHASE_SET.has(value)
    ? (value as BulkWriteTransactionPhase)
    : undefined;
}

function publicRetries(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= 10_000 ? value : undefined;
}

/** Safe RFC9457 extensions: operation, partition and transaction phase only. */
export function bulkWriteDiagnostics(
  error: unknown,
  action: BulkWriteAction,
): Pick<BulkWriteProblemBody, 'operation' | 'partition' | 'phase' | 'contention_retries'> {
  const timing = commandTimingSnapshot();
  if (error instanceof AppliedCommandResponseError) error = error.cause;
  const partition =
    error instanceof CommandUnavailableError || error instanceof CommandCommitUncertainError
      ? publicPartition(error.partition)
      : undefined;
  const phase = publicPhase(timing?.dominant_phase);
  const retries = publicRetries(timing?.contention_retries);
  return {
    operation: action,
    ...(partition === undefined ? {} : { partition }),
    ...(phase === undefined ? {} : { phase }),
    ...(retries === undefined ? {} : { contention_retries: retries }),
  };
}

export function logBulkWriteUnavailable(options: {
  requestId: string;
  action: BulkWriteAction;
  commandIndex: number;
  error: unknown;
  code: string;
}): void {
  const diagnostics = bulkWriteDiagnostics(options.error, options.action);
  const timing = commandTimingSnapshot(true);
  console.error(
    JSON.stringify({
      event: options.code,
      request_id: options.requestId,
      method: 'POST',
      route: BULK_WRITE_ROUTE,
      command_index: options.commandIndex,
      operation: diagnostics.operation,
      ...(diagnostics.partition === undefined ? {} : { partition: diagnostics.partition }),
      ...(timing
        ? {
            elapsed_ms: timing.elapsed_ms,
            phases_ms: timing.phases_ms,
            dominant_phase: timing.dominant_phase,
            contention_retries: timing.contention_retries,
          }
        : diagnostics.phase === undefined
          ? {}
          : { dominant_phase: diagnostics.phase }),
    }),
  );
}

function mapBulkWriteError(
  error: unknown,
  commandIndex: number,
  op: string | undefined,
): { problem: unknown; redirect?: { from: string; to: string } } {
  // The receipt may already be durable. A fresh request with the same command key
  // can recover it after this request has spent its entire database deadline.
  if (error instanceof CommandCommitUncertainError && classifyUnavailability(error.cause) === 'deadline')
    return { problem: new ProblemError('deadline_exceeded') };
  if (error instanceof SubjectInputError)
    return {
      problem: new ProblemError('invalid_request', {
        errors: error.violations.map((violation) => ({
          ...violation,
          pointer: `/commands/${commandIndex}${op === 'create' ? '/subject' : ''}${violation.pointer}`,
        })),
      }),
    };
  if (error instanceof SubjectNotFoundError) return { problem: new ProblemError('not_found') };
  if (error instanceof EditorialConflictError) return { problem: new ProblemError('conflict') };
  if (error instanceof SubjectRedirectError)
    return { problem: new ProblemError('conflict'), redirect: { from: error.from, to: error.to } };
  if (error instanceof SubjectAccessDeniedError || error instanceof GrantDeniedError)
    return { problem: new ProblemError('forbidden') };
  return { problem: error };
}

/** Only the command's own COMMIT error establishes its stage. Batch timing includes concurrent commands. */
function catalogueCommandDiagnostics(
  error: unknown,
): Pick<BulkWriteProblemBody, 'failure_stage' | 'sqlstate' | 'constraint_name'> {
  const commit = error instanceof CommandCommitUncertainError;
  const cause = commit ? error.cause : error;
  const stage = commit ? { failure_stage: 'transaction_commit' as const } : {};
  if (!isPostgresServerError(cause)) return stage;
  const constraint = 'constraint' in cause ? cause.constraint : undefined;
  return {
    ...stage,
    sqlstate: cause.code,
    ...(typeof constraint === 'string' && BATCH_CONSTRAINT_NAME.test(constraint)
      ? { constraint_name: constraint }
      : {}),
  };
}

function walkPostgresFailure(error: unknown): WalkPostgresFailure | undefined {
  const cause = error instanceof CommandCommitUncertainError ? error.cause : error;
  if (!isPostgresServerError(cause) || cause.code !== '53200') return undefined;

  const file = 'file' in cause ? cause.file : undefined;
  const routine = 'routine' in cause ? cause.routine : undefined;
  const hint = 'hint' in cause ? cause.hint : undefined;
  let resource: WalkPostgresFailure['resource'] = 'unknown';
  if (file === 'lock.c' && hint === 'You might need to increase "max_locks_per_transaction".')
    resource = 'heavyweight_lock_table';
  else if (file === 'predicate.c' && hint === 'You might need to increase "max_pred_locks_per_transaction".')
    resource = 'predicate_lock_table';
  else if (file === 'predicate.c' && (routine === 'SetRWConflict' || routine === 'SetPossibleUnsafeConflict'))
    resource = 'serializable_conflict_pool';
  else if (file === 'mcxt.c' && routine === 'MemoryContextAllocationFailure') resource = 'backend_heap';
  else if ('message' in cause && cause.message === 'out of shared memory') resource = 'shared_memory_unspecified';

  // The final context line is the enclosing PL/pgSQL frame. Earlier lines may contain arbitrary SQL text.
  const tail = 'where' in cause && typeof cause.where === 'string' ? cause.where.slice(-512) : '';
  const frame = /(?:^|\n)PL\/pgSQL function ([a-z_]+\.[a-z_]+)\([^()\n]*\) line \d+ at [^\n]+$/.exec(tail);
  const sqlFunction = WALK_GRAPH_SQL_FUNCTIONS.find((name) => name === frame?.[1]);
  return sqlFunction ? { resource, sqlFunction } : { resource };
}

function walkCommitCause(cause: unknown): WalkCommitCause {
  if (cause instanceof CommandUnavailableError && cause.reason === 'deadline') return 'command_deadline';
  if (!(cause instanceof Error)) return 'unknown';
  if (cause.message === 'Query read timeout') return 'pg_query_timeout';
  const code = 'code' in cause ? cause.code : undefined;
  if (code === 'ETIMEDOUT') return 'socket_timeout';
  if (
    code === 'ECONNRESET' ||
    code === 'EPIPE' ||
    code === 'ECONNABORTED' ||
    cause.message === 'Connection terminated unexpectedly' ||
    cause.message === 'Connection terminated' ||
    cause.message === 'Client has encountered a connection error and is not queryable'
  )
    return 'connection_lost';
  return 'unknown';
}

export async function bulkWriteCommandProblem(
  error: unknown,
  options: {
    requestId: string;
    commandIndex: number;
    op: string | undefined;
    reviewedGame?: boolean;
    failureStage?: BatchWriteFailureStage;
  },
): Promise<{ status: number; problem: BulkWriteProblemBody }> {
  const action = bulkWriteAction(options.op, options.reviewedGame);
  const mapped = mapBulkWriteError(error, options.commandIndex, options.op);
  const response = problemResponse(mapped.problem, {
    method: 'POST',
    id: options.requestId,
    route: BULK_WRITE_ROUTE,
  });
  const observeCommand = (options.op === 'create' || options.op === 'propose') && isImportCatalogueWalk();
  if (response.status === 500)
    logInternalError({
      requestId: options.requestId,
      method: 'POST',
      route: BULK_WRITE_ROUTE,
      cause: error,
      commandIndex: options.commandIndex,
      postgresFailure: observeCommand ? walkPostgresFailure(error) : undefined,
      ...(observeCommand && error instanceof CommandCommitUncertainError && !isPostgresServerError(error.cause)
        ? { commitCause: walkCommitCause(error.cause) }
        : {}),
    });
  const payload: unknown = await response.json();
  if (!isRecord(payload) || typeof payload.code !== 'string' || typeof payload.status !== 'number')
    throw new TypeError('bulk write problem payload');
  const problem: BulkWriteProblemBody = {
    ...(payload as BulkWriteProblemBody),
    ...(error instanceof CommandCommitUncertainError ? { effect_status: 'unknown' } : {}),
    ...bulkWriteDiagnostics(error, action),
    ...(response.status === 500 || (observeCommand && error instanceof CommandCommitUncertainError)
      ? {
          command_index: options.commandIndex,
          failure_stage: options.failureStage ?? 'command_execution',
          ...(observeCommand ? catalogueCommandDiagnostics(error) : {}),
        }
      : {}),
    ...(mapped.redirect ? { redirect: mapped.redirect } : {}),
  };
  if (
    response.status === 503 &&
    (problem.code === 'transaction_retry_exhausted' || problem.code === 'deadline_exceeded')
  )
    logBulkWriteUnavailable({
      requestId: options.requestId,
      action,
      commandIndex: options.commandIndex,
      error,
      code: problem.code,
    });
  return { status: response.status, problem };
}

export function logPendingFenceFailure(requestId: string, commandIndex: number): Error {
  const cause = new Error('Source fence was still pending after the retry pass');
  logInternalError({
    requestId,
    method: 'POST',
    route: BULK_WRITE_ROUTE,
    cause,
    commandIndex,
  });
  return cause;
}

export { PROBLEM_TYPE_BASE };
