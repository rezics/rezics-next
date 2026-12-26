# Fund maintenance and bound retirement retries

[Kernel Work](../README.md)

Use [one maintenance attempt](../sdk-retirement-fence.ts) for a held workflow state or [caller-funded retirement](#caller-funded-sdk-retirement) for bounded recovery. Both depend on [permanent SDK fences](retirement.md).

## Bounded selected identity maintenance

`maintainSdkWorkflowOnce(pool,sdk,expected,action,deadline,reserve)` consumes the pinned SDK's additive
`DBOSClient.maintainWorkflowOnce` port. It requires the actual same configured Pool and original exact current
writer tuple. `retire` accepts generation 1; `delete` accepts generation 2. The caller must establish genuine native
History readiness before retirement and bounded eight-table physical custody before deletion. This is the original
retirement function and original four-table deletion body, children=false. Permanent fences/domain and ALWAYS
writer guards are never deleted or disabled. The wrapper does not assert legal Source/History authority.

The owner opens one READ COMMITTED transaction and makes one attempt. Every dispatch calls the caller's existing
Source reservation before IO. It does not use `withDbRetry`, create a frame, refund failures, retry statements,
change IDs, launch an SDK executor or install dependencies. Rollback is prepaid before checkout/BEGIN. Native
current domain and exact workflow locks survive all owner work through COMMIT. Refusal of a later reservation
rolls back the original transaction. An ambiguous commit propagates; later ordinary admission must read the exact
current durable state and original binding. Old methods retain their original semantics and retry policy.

| Dispatch identity / literal SQL                                                                    | rows / points / statements / returned content bytes / engine |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| rollback: `ROLLBACK` prepaid                                                                       | 0/0/1/0/0                                                    |
| begin: `BEGIN ISOLATION LEVEL READ COMMITTED`                                                      | 0/0/1/0/0                                                    |
| settings: `SELECT set_config('statement_timeout',$1,true),set_config('lock_timeout','200ms',true)` | 1/0/1/128/0                                                  |
| lock: original `checkWorkflowWriterStateInTransaction`                                             | 4/2/4/8192/0                                                 |
| retire: `SELECT * FROM dbos.retire_workflow_writers($1)`                                           | 8/5/9/32768/0                                                |
| delete-workflow_input: `DELETE FROM dbos.workflow_input WHERE workflow_uuid=ANY($1)`               | 1/1/1/0/0                                                    |
| delete-workflow_output: same predicate                                                             | 1/1/1/0/0                                                    |
| delete-operation_outputs: same predicate                                                           | 64/1/1/0/0                                                   |
| delete-workflow_status: same predicate, four native FK cascades                                    | 73/5/5/0/0                                                   |
| commit: `COMMIT`                                                                                   | 0/0/1/0/0                                                    |

Retirement's nested allowance includes one status lock, one fence upsert, one status owner-token update, one row-guard
DISTINCT ID selection, guard invocation/upsert, closure update and native/outer return. Deletion's status bound
is 1 status + 8 events + 64 history rows. Independent physical inspection must find no notifications or streams.
The five statements and points include all four actual FK cascades. Inputs/outputs/operations use the original separate
non-FK deletes. No DELETE calls the INSERT/UPDATE writer trigger. Control, locks and rollback are charged once per
attempt. The full retirement bound is 13/7/17/41088/0 and deletion is 144/10/16/8320/0.
Partial or refused dispatches retain all prior charges and rollback's reservation. An unknown dispatch identity refuses before SQL.

A runtime without the bounded owner method refuses before retirement. Test refusal, rollback and
late writers against the installed SDK’s permanent fence, restore domain and native functions.
History owns its original association and receiving guards. [Access](../../access/identity-custody-contract.md#cost-complete-selected-identity-unit)
owns the default wiring and Source costs on the same frame.

## Caller-funded SDK retirement

`invokeSdkWorkflowRetirement` is the supported failure-bounded producer. Each attempt reserves connect, prepaid
rollback, begin, settings, reconcile, retire when still open, and commit. Backoff between retryable failures is
reserved and sleeps at most the remaining deadline. Full success with no predecessors is
13/7/16/41120/1 including the connection; a closed-fence reconcile omits retire (8/2/8/8320/1). Failed attempts keep
every dispatch they reserved. `WorkflowRetirementBudgetError` exposes `attempts` and `failedWork`.

| Dispatch  | SQL / wait                                                     | rows / points / statements / bytes / engine |
| --------- | -------------------------------------------------------------- | ------------------------------------------- |
| connect   | pool checkout, raced against remaining deadline                | 0/0/0/0/1                                   |
| rollback  | `ROLLBACK` prepaid                                             | 0/0/1/0/0                                   |
| begin     | `BEGIN ISOLATION LEVEL READ COMMITTED`                         | 0/0/1/0/0                                   |
| settings  | `statement_timeout` and `lock_timeout` both remaining deadline | 1/0/1/128/0                                 |
| reconcile | keyed closed-fence read                                        | 3/2/1/8192/0                                |
| retire    | original `retire_workflow_writers`                             | 8/5/9/32768/0                               |
| commit    | `COMMIT`                                                       | 0/0/1/0/0                                   |
| backoff   | sleep capped by remaining deadline                             | 0/0/0/0/0                                   |

Auth composes this installed finite SDK overload through one caller-owned invocation;
its copies share the original deadline, signal and irreversible dispatch reservations.
It retains success/error attempts and failed dispatches. Technical and personal payload
removal uses the installed `maintainWorkflowOnce` native pool/restore/fence boundary;
Auth's [retention cost](../../../../auth/retention.md#cost-derivation) adds admitted custody,
recorder, request-trigger and artifact minimization work. The legacy one-argument
`retireWorkflow` overload retains its old retry behavior; it is not Auth's maintenance path.

Pin with `test/work/sdk-retirement-fence.test.ts` (persistent connect failure, lock/deadline, transient recovery,
exhausted attempts, lost COMMIT then same-identity convergence and old-client refusal). Original one-argument
fence assertions stay in that file and `sdk-transaction-fence.test.ts`.
