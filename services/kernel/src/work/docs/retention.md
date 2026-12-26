# Enqueue jobs and run retention

[Kernel Work](../README.md)

[Queue controls](../core/queues.ts) bound concurrent claims. [Retention](../retention.ts) deletes eligible workflow families in replayable batches. [Status scanning](status.md) uses a different ordering and cursor.

## Installed queue controls and cleanup replay

`WorkIntent` forwards `queuePartitionKey`, `deduplicationID`, `priority` and `delaySeconds` to the installed
`DBOSClient.enqueueInTransaction` on the source transaction. The effects, locator-effects, media and import queues
set `partitionConcurrency: 1` and worker limits of eight, eight, two and two. Ordinary effects poll at a
50 ms minimum interval and locator effects at 250 ms. Producers identify the source partition with
`queuePartitionKey`. Work rejects a missing key before committing a partitioned intent because the worker
cannot claim that row. Media isolates both the upload effect
and its image job from unrelated effects.
Priority and delay use the SDK's normal admission, execution-owner and recovery paths.

The governance queue has two workers per executor and a 250 ms minimum polling interval. A ready
successor remains a distinct durable job. Its original ID, owner checks, retry sequence and any later due
time remain in force. Each poll can admit at most two jobs when both workers are available. The SDK's
one-second default can leave capacity idle after short jobs with a backlog. The shorter interval
costs about three additional claim attempts per second per idle executor.

The native Community overlap test sends eight independent account deletions 7.5 seconds apart. The clock
starts at each request, including its authorization. It requires Community by 30 seconds and Content and
Delivery by 90 seconds. A Content cleanup job must arrive after the 30-second slow-mode delay while another
account's Community work is active and Semantic is still pending. All ordinary serial cases retain their deadlines.
Measure queue delay and job runtime separately. Waiting for full Content and Delivery cleanup
between arrivals hides overlap and cannot establish the concurrent deadlines.

Keep installed queue-wide deduplication with rejection on collision; partition keys do not scope a
deduplication ID, and a caller does not silently receive another partition's workflow.

## Retention schedule

[Retention](../application/retention.ts) runs every ten minutes. `KERNEL_WORKFLOW_RETENTION_DAYS`
defaults to 30 and admits integers from 7 to 365. The registered workflow records its starting time,
retention days and application name in one durable step.
Each subsequent batch is a separate durable step using the registered `DBOSClient`; replay skips committed batch
results. A batch that fails before its checkpoint reselects work and repeats the supported SDK deletion without
descendants. There are at most 60 batch steps per scheduled invocation, each with at most three attempts, plus the
starting step. Each batch returns at most 1,000 workflow IDs. The scheduled path uses the repository indexed selector,
not `listWorkflows`.

Scheduled retention selects `client.applicationName ?? rezics-kernel` through
`createWorkflowRetentionSelector` on WorkContext's existing pool, so recovery can isolate an application without a
new WorkClient signature. Repository bootstrap waits for Postgres, creates the database if needed, installs the SDK
schema, then applies dbmate migrations so `workflow_retention_selector` is created only after `dbos.workflow_status`
exists. `dbos schema` reruns leave that index in place.

## Indexed selection

```sql
SELECT workflow_uuid FROM dbos.workflow_status
WHERE application_name = $application AND completed_at < $cutoff
  AND status IN ('SUCCESS', 'ERROR', 'CANCELLED', 'MAX_RECOVERY_ATTEMPTS_EXCEEDED')
ORDER BY completed_at, workflow_uuid LIMIT 1000;
```

```sql
CREATE INDEX workflow_retention_selector
  ON dbos.workflow_status (application_name, completed_at, workflow_uuid)
  WHERE status IN ('SUCCESS', 'ERROR', 'CANCELLED', 'MAX_RECOVERY_ATTEMPTS_EXCEEDED');
```

The seek is on `(application_name, completed_at)` and stops after `LIMIT 1000` or exhaustion, so examined keys are
the returned batch plus logarithmic index descent. Unrelated applications, nonterminal rows (absent from the partial
index), recent completions and long-lived terminals completed after the cutoff are outside that range. Eligible
backlog beyond 1,000 stays unvisited. SDK `deleteWorkflows(ids, false)` is six transaction statements (BEGIN, four
exact-ID DELETEs of input/output/operations/status, COMMIT) plus owned payload rows and FK cascades into events,
event history, notifications and streams. Nested FK SQL is four engine statements inside the status delete (five
points including the parent). Those cascade and payload rows grow with the selected neighbourhood's owned copies
and admitted payload bytes, not with unrelated history or with the selected workflow count. Permanent writer
fences stay. MVCC visibility work is excluded. The growth harness counts BEGIN/COMMIT as control statements, not
`Cost.statements`. Empty batches are the selector only (one application statement, zero control, zero deletion
rows). A nonempty batch is five application statements plus two control (seven). A two-batch sweep of 1,000 then
10 is ten application plus four control (fourteen). A failed batch before its checkpoint prices the same five
application statements plus BEGIN/ROLLBACK; replay repeats that envelope on the remaining identities.

`test/work/growth-retention.test.ts` measures empty, short (10) and full (1,000) batches at scales 64, 512 and 4,096
history units (16 rows each) with selected work and unit payload fixed; eligible-application backlog with the
returned batch fixed at 1,000; the `operation_outputs` fanout 1/8/64; independent copy axes for
every variable family within owner limits (operations/history/notifications/streams 1/8/64, events 1/8 capped at
8); payload-byte axis 1,024/8,192/65,536 on harness scales 1/8/64 (`retentionAdmittedByteScale`) with single-copy
families held at one row; mixed maximum admitted neighbourhoods; unrelated payload history; sparse/deep selected
identities; and a 1,010-row two-batch sweep. Inventory before deletion is unmeasured `prepare`; after deletion is
`verify` on the admin pool so owned-row/byte/fence readback is not product cost. Growth scales cannot exceed 4,096,
so the admitted 65,536-byte axis cannot be the harness scale.
Each check uses `captureMode: 'cost-folded'` so nested SDK-delete auto_explain notices stay inside the 32 MiB
and 20,000-entry telemetry caps; raw retention of those notices overflowed on eligible-backlog, payload-fanout and
two-batch sweep. Folded captures recycle each notice envelope and plan-walk occupancy after charging summaries;
unmeasured prepare/warmup records only top-level write plans.
The 32,768-row planner floor owns unit copies of every payload family so exact-ID deletes keep indexed seeks when
fanout is 1, 8 or 64; a selected-only payload table seq-scans at small N and the linear blocks family cannot fit
that plan change. Cascade inserts pack by parent so each FK nested loop reads adjacent heap tuples. The derived
envelope is affine in owned copies: a constant per-parent index probe plus linear heap pages. Packing or a plan
transition is retained in relation pages, sequential-scan evidence and the affine residual; it is not removed by
holding cascade families at one copy. Inspect selector plans from acquired pool clients after the
auto_explain probe. The selector should use
`workflow_retention_selector` (Index Only Scan, no sequential scan); folded lists classify the four exact-ID
deletes and nested FK kinds. Statement pins are `Cost.statements + Cost.controlStatements` = 1/7/14. Native
recovery `test/work/retention.test.ts` interrupts before and after the durable batch checkpoint, resumes the same
workflow identity on the frozen cutoff/application, reads owned rows/bytes/fences before and after, and finishes
on repeated empty. A 1,000-id delete seq-scans the 32,768-row selected payload neighbourhood; fanout stays indexed.
The full-batch growth series includes all steps of `workflow retention batch`.

## Cost: workflow retention batch

- Touches: the tagged indexed selector on `dbos.workflow_status` plus SDK `deleteWorkflows(ids, false)` — BEGIN, four
  exact-ID DELETEs of input/output/operations/status, COMMIT — and FK cascades into events, event history,
  notifications and streams. Permanent writer fences are not deleted.
- Bound: empty batch 1 application statement, 0 control, 0 deletion rows; nonempty batch 5 application + 2 control
  (7); a 1,000-then-10 sweep 10 application + 4 control (14). Deletion/examined rows are selected IDs plus owned
  payload and cascade copies, constant in unrelated workflow/payload history and in eligible backlog beyond 1,000,
  linear in each variable family within owner limits and in admitted payload bytes with single-copy families held
  at one row. Nested FK work is four engine statements / five points inside `DELETE workflow_status`. Selector
  blocks are logarithmic; cascade-fanout blocks are affine (per-parent index probes plus heap pages), declared
  `indexProbes` for depth/packing staircases. Interrupted batches price BEGIN/ROLLBACK in the same operation
  context; replay repeats the remaining identities. Fences are not deleted.
- Growth check: `test/work/growth-retention.test.ts` empty, short, full, eligible-backlog, operations fanout,
  per-family cascade, payload-byte, mixed-maximum, unrelated-payload, sparse/deep and two-batch sweep titles.

Use independent application and seed identities in each series. Even an empty cascade table
contributes its nested FK statement on a nonempty batch. Preserve packing changes in relation
pages and in the affine residual of `classifyEngineWork`. A single-copy family stays at one row
as its admitted byte payload grows. Check the installed selector and migration, interrupt and
resume against the frozen cutoff and application, and verify fences after rollback or replay.
A selected count alone cannot bound payload and cascade deletion. `retention_timestamp` indexes
do not decide eligibility. Scheduled retention uses the indexed completed-time selector while
`listWorkflows` stays creation-ordered. Measure [writer retirement](retirement.md) separately,
including failed attempts and same-identity recovery.
