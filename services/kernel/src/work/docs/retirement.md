# Retire SDK writers and verify the current fence

[Kernel Work](../README.md)

Use [retirement](../sdk-retirement-fence.ts) to close writes for an exact workflow ID. Charge [each dispatch](maintenance.md) separately. [History](../../history/README.md) owns custody and copy verification.

## Native workflow writer retirement

The pinned SDK extension declares `DBOSClient.retireWorkflow(actualWorkflowId)` and
`getWorkflowWriterFence(actualWorkflowId)`, also available on `DBOS`. The Work wrappers are
`retireSdkWorkflowWriters` and `readSdkWorkflowRetirement` in [sdk-retirement-fence.ts](../sdk-retirement-fence.ts).
The actual, unchanged workflow ID is the native identity. The receipt contains that ID, its permanent writer
generation, a native closure UUID and the native closure timestamp. Repeated retirement returns the same receipt.

Caller-funded retirement is `retireWorkflow(id, invocation)` on `DBOS`/`DBOSClient`, returning
`{ fence, attempts, failedWork }`. `invocation` is `{ deadline, maxAttempts, reserve, signal? }`: `deadline` is
absolute epoch ms and is never reset; `maxAttempts` is an integer 1 through 8; `reserve` is called before every
dispatch including failed attempts, recovery reads and backoff; ambient `AbortSignal` only supplements that budget.
Work maps dispatch names through `SDK_RETIREMENT_DISPATCH` in [bounds.ts](../contract/bounds.ts) and exposes
`invokeSdkWorkflowRetirement`. [Auth](../../../../auth/src/sdk-retirement-fence.ts) uses the funded
overload in `closeAuthSdkWriters`. Failed work includes reserved dispatches of unsuccessful attempts
and remains spent even if a later attempt converges.

The bounded attempt reuses `maintainWorkflowOnce` semantics: prepaid rollback, one READ COMMITTED transaction,
statement and lock waits set to the remaining deadline, no `withDbRetry`, no identity change and no payload
deletion. Connection admission is reserved and raced against the same deadline. A lost COMMIT response is not a
receipt: the next funded attempt rereads the permanent fence for that workflow ID and restore domain, or retires
again if closure is still absent. Exhausted attempts leave custody on the existing maintenance lifecycle.

[Retirement coverage](../../../test/work/sdk-retirement-fence.test.ts) must include persistent connect
failure, lock deadline, transient recovery, exhausted attempts and lost COMMIT. Verify the permanent
fence, scanning and transaction behavior independently. [Work bounds](../contract/bounds.ts) combine the
payload-family and FK costs with funded retirement declarations. Auth re-exports the SDK invocation,
outcome and budget-error contract.

Retirement establishes technical SDK writer closure only. Genuine Source, consumer and root admission belong to
their owners. SUCCESS, cancellation, an empty status read or a caller boolean cannot supply that authority. This
wrapper neither cancels nor deletes. After genuine owner readiness and native closure, owners use the existing
supported SDK deletion API without descendants, then all exact physical family probes. Unknown original or foreign
custody remains pending. Closure is permanent and survives SDK deduplication and execution/history deletion.

## Permanent fence and SDK migration order

The [Bun patch](../../../../../patches/@dbos-inc%252Fdbos-sdk@5.9.0.patch) targets `@dbos-inc/dbos-sdk` 5.9.0.
The SDK records migration versions by position. Preserve the writer fence and private refusal at 126 and 127,
the transactional fence at 133, selected execution at 134, status scanning at 135 and partition ordering at 136.
The order and SQL of all 148 migrations are unchanged from the preceding pinned SDK.
The separate [history observer](history.md) installs at the SDK schema boundary for Main and Platform.
Its permanent copy receipts survive the entire retirement and deduplication lifecycle.

The SDK-owned migration installs one permanent
`workflow_writer_fences` control row per actual ID, outside deletable execution/history rows. Generation 1 admits
writes; generation 2 carries an immutable native closure UUID and timestamp. There is no reopening API. The control
row contains no execution payload and does not increase the existing execution budgets: 64 operations, eight event
keys, 64 history rows, 64 KiB payloads, 4 KiB metadata, 139 execution rows and 10 MiB remain unchanged.

Every INSERT and UPDATE of `workflow_status`, `workflow_input`, `workflow_output`, `operation_outputs`,
`workflow_events`, `workflow_events_history`, `notifications` and `streams` passes an SDK-installed native row guard.
The guard upserts the actual ID's control row and holds its native row lock through the writer's COMMIT. A conflicting
tombstone is checked against the current locked tuple; an older transaction snapshot cannot admit a stale writer.
The same guards therefore cover previous executors, transactional enqueue, SQL enqueue, queue claims/recovery,
status/output/error updates, steps, messages, events, history, streams, rewind and input restoration. Notifications
guard their actual destination ID. New child/fork status rows also guard their parent/source ID. Existing children
retain their independent lifecycle. Resume, rewind and fork lock the distinct target or source IDs in sorted order
before reading their status, including terminal no-ops. Inside a workflow, the guard uses the same checked-out
client as the management step and its checkpoint. Direct calls hold the guard in the SDK's own transaction.

Retirement joins the original native workflow-owner lock and the permanent control-row lock. It revokes the current
execution token before closing the control row in the same transaction, without changing status or payload. This
also fences the unchanged old `sendFromStep` path: its native owner check shares that lock through notification
COMMIT, so a message to a different live destination must either commit before closure or roll back.
The one-argument `retireWorkflow` uses unlimited `withDbRetry`. `maintainWorkflowOnce` admits one
attempt through `SDK_MAINTENANCE_DISPATCH`. The [funded invocation](maintenance.md#caller-funded-sdk-retirement)
caps attempts and reserves each dispatch. Process shutdown, a global mutex or an application callback
cannot supply the fence. Running JavaScript and application side effects still require owner admission.

The native guards are `ENABLE ALWAYS`, including control-row immutability guards. Ordinary COPY/restore replay into
the live schema cannot recreate a retired ID. Database recovery must preserve the permanent control table and
guards alongside the SDK schema; rolling the entire database back to a pre-fence backup is outside this receipt's
guarantee. Product modules use only supported SDK methods to fence and delete; they install no foreign SDK triggers
or SQL mutations. Any lawful cancellation must precede closure, since cancellation itself updates SDK status.
Remove the patch when the pinned upstream primitive provides equivalent permanent guards and receipts, including
old executors. The patch header records the missing primitive and its reproducer.

## Current fence in a Source command

The SDK also exports `WorkflowWriterState`, exactly readonly
`{workflowID:string, generation:string, restoreGeneration:string, closureID:string|null, closedAt:number|null}`.
`DBOSClient.getWorkflowWriterState(actualWorkflowId)` observes that state, or returns null for a missing original
identity. It does not create an identity or grant readiness. Generation 1 has null closure fields; generation 2
has the unchanged permanent receipt fields. `restoreGeneration` is the SDK-owned current native domain UUID,
independent of History's receiving/source domain. None of the previous API/receipt shapes change.

`lockSdkWorkflowWriterState(tx, expected, sdk)` is the Work producer's supported **current** interface for a live
`CommandTransaction`. It derives the pool from `currentCommandResources(tx)` and invokes
`DBOSClient.checkWorkflowWriterStateInTransaction(tx, pool, expected)`. The SDK refuses a different pool object
before IO, even when its URL matches. It executes only on `tx.query`; there is no independent SDK checkout, detached
callback, transaction, savepoint, statement retry or commit. The native function locks the current SDK domain
`FOR SHARE`, then the exact original workflow's permanent fence `FOR UPDATE`, compares every expected field and
returns the current tuple. Both locks survive the function return until the caller's COMMIT/ROLLBACK. Under an old
SERIALIZABLE/REPEATABLE READ snapshot PostgreSQL refuses a changed locked tuple rather than certifying stale state.
Serialization/deadlock errors must roll back and retry the entire owning command under its existing policy.

Physical placement is established by the existing worker composition: `worker.ts` passes its one configured pool
both to `createWorkClient(databaseUrl, pool)` and Work registration; [Work composition](../../composition/work.ts) passes that same pool to DBOS.
`runCommand` binds its query to its actual checked-out client and records that pool in its live resources. SDK tables
are in `dbos` in this database; the receiving custody is partition zero in `core`, as established by
`history-enqueue.ts`. A Source command can use this port only when its genuine current home is served by that same
configured native pool. A client made with `createWorkClient(databaseUrl)` alone owns another pool and is refused.
A matching hostname, copied schema, workflow receipt or caller-supplied pool assertion cannot replace this Work
executor binding. Dynamic pools spanning databases and sharded SDK databases are outside this supported placement.
No foreign SDK SQL belongs in History or Semantic. There is **no cross-home durable bridge** in this implementation.
A Source moved to another database must remain pending until original-owner physical authority supports a design.

The append-only SDK migration adds the single `workflow_writer_fence_domain` row and the native check function,
after all existing pinned migrations. Existing migration bodies and positional versions are unchanged. Domain
DELETE/TRUNCATE and non-advancing updates are refused by ALWAYS triggers. The supported offline restore operation
`DBOSClient.advanceWorkflowWriterRestoreGeneration()` increments its revision and installs a fresh UUID under its
native UPDATE lock, serializing against current checks. It must finish before admitting restored work. Permanent
writer fences and their ALWAYS guards must be preserved from current custody through restore; a pre-retirement
backup cannot replace them. Ordinary live-schema INSERT/COPY/replay cannot overwrite a closed fence or reuse a
retired workflow, including when execution deduplication/history has gone. A restore/domain change invalidates
previous writer-state observations. A full database rollback that discards current permanent fences remains
unsupported, as before: this operation cannot reconstruct lost closures or authorize such recovery. History must
also revalidate its own current restore/receiving generations and exact physical custody; this SDK UUID is not their
replacement. The SDK restore operation is a technical owner primitive, not a new application restore permission.

Consumers must keep two guarded stages distinct. Before retirement, a current generation-1 check can serialize an
otherwise legitimate durable readiness transition in the same Source command; it does not assert writer closure
and must not require generation 2 as its own prerequisite. After the owners establish readiness, use the unchanged
retirement API on a released checkout. A subsequent final Source/receiving command must check generation 2 and the
exact native closure, original immutable workflow mapping, original source tuple/digest, role/barrier, claim and
all native source/receiver generations under their own guards. A readiness receipt or released observation cannot
replace that final check. After supported SDK deletion the same check still locks the surviving permanent fence;
it does not probe or certify physical execution-copy absence. History owns the actual receiving-copy guard and
physical family probes. This producer changes none of those consumer transitions and confers no legal cleanup
permission. The existing fail-closed History guard remains closed until its owner consumes these prerequisites.

### SQL and funding

New writer-state ports refuse empty IDs and IDs over 1024 UTF-8 bytes before SQL. The original APIs/IDs and all old
execution limits remain unchanged. The domain has one primary key and the fence lookup uses the exact existing
primary key. The current check has no scan, payload read, write, descendant walk or alternate ledger.

| Operation                | SQL dispatched, including nested SQL                                                                                                                                                   | Rows | Points | Statements | Bytes | Engine work |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---: | -----: | ---------: | ----: | ----------: |
| Released observation     | `SELECT f.*,d.restore_generation FROM dbos.workflow_writer_fences f CROSS JOIN dbos.workflow_writer_fence_domain d WHERE f.workflow_uuid=$1 AND d.singleton`                           |    3 |      2 |          1 |  8192 |           0 |
| Current command check    | `SELECT * FROM dbos.check_workflow_writer_state($1,$2,$3,$4,$5)`; domain keyed `SELECT ... FOR SHARE`; fence keyed `SELECT ... FOR UPDATE`; `RETURN QUERY SELECT` of the locked values |    4 |      2 |          4 |  8192 |           0 |
| Offline restore rotation | `UPDATE dbos.workflow_writer_fence_domain SET revision=revision+1,restore_generation=gen_random_uuid() WHERE singleton RETURNING restore_generation`                                   |    2 |      1 |          1 |  1024 |           0 |

Rows conservatively include the two keyed inputs and repeated result production; rotation counts both the old and
new row. Bytes include bounded ID/receipt tuples, bindings and repeated results, with no workflow payload. Points
count keyed accesses; engine work is zero product-level expansion (ordinary MVCC/locking/index maintenance remains
engine work under architecture rules). Trigger branch comparisons/assignments add no nested SQL. A changed domain
fails after the first nested lookup; a changed/missing writer fails after both. The entire current-check allowance
in `SDK_TRANSACTION_FENCE_COST` must be reserved **before every dispatch**, including failures, repeated checks and
whole-command retries, without refunds. Local malformed-state, absent-command or pool refusal dispatches no SQL;
reserving before entering the port is still conservative. The released observation is separately funded; calling
it twice doubles its allowance. Migration DDL is installation work, never part of a per-artifact check.

The new current port never calls retirement, deletion, enqueue, retained-copy probes, Source or History verifiers;
none of those nested costs are hidden in this table. Existing retirement still uses its original owner-status lock,
fence upsert, owner-token UPDATE (including its native row guard) and permanent closure UPDATE; repeated retirement
omits the two updates. Those unchanged operations and all physical family probes retain their original separate
funding and writer coverage. Semantic owns the matching Source footprint and aggregate reservation; no sufficiency
is asserted for the existing aggregate and no default, child cap or ceiling is changed here.

The new existing-database fixture cases in
[sdk-transaction-fence.test.ts](../../../test/work/sdk-transaction-fence.test.ts) cover current locks through command
commit, original transactional enqueue refusal while a live fence is locked, post-delete permanent closure,
independent-pool refusal and stale or wrong identity, closure and restore refusal. Verify these with
the installed SDK and genuine native transaction.
