# Bounded imports, repair and retention

[Performance capabilities](../performance.capabilities.md) · [Operation coverage](operations.md)

A member can retry an import, resume an interrupted job or delete eligible history
without replaying the entire population. Check **one page, the complete sweep and
recovery** independently. A page with no eligible result can still inspect many
records. Follow raw candidates, receipts, dependencies and side effects through
the native call and any nested database work. Keep independent background work
visible. The cost model counts design-visible traversal and excludes invisible
MVCC versions.

The commands below identify the owning evidence. Use the [verification policy](../../development/verification.md)
for execution and placement. Record the tested revision and exact scenario.
Typing, a test name or a missing-driver refusal supplies no passing native result.

## Imports and lifecycle operation coverage

An imported record passes through three boundaries. Reproduce the same item and
its expected effect at each. The earlier stages cannot establish later behavior.

1. [Pure conversion](../../../packages/conversion/README.md#cost-derivation) exercises
   the Bangumi, VNDB, Wikidata and Open Library exports. Intercept external I/O for
   fixed inputs, perform actual unrelated conversions and vary the payload separately.
   Check supported field and byte limits and whole-return UTF-8 size. Logical bytes
   and zero external I/O alone cannot establish CPU or heap cost.
2. [Importer coordination](../../../services/importer/README.md#operation-bounds-and-growth-evidence)
   covers acquisition, parsing, reconciliation, retained run history, empty scans and
   public dispatch. Retain SQLite statements, returned rows and indexed plans in their
   own units. A transport fixture cannot show Auth, Access or PostgreSQL cost.
3. [Connected import](../../../specs/imports-growth.test.ts) needs real converters,
   importer, Auth, Access and public API. Independently vary catalogue and retained
   history at 32, 128 and 512 and field counts at 1, 8 and 64. Replace or reset the
   appropriate scenario populations on isolated resources. Capture parser work,
   SQLite plans, native PostgreSQL work, actual responses and background attribution.

```sh
bun run --cwd packages/conversion check tests/bangumi-growth.test.ts tests/vndb-growth.test.ts tests/wikidata-growth.test.ts tests/open-library-growth.test.ts tests/logical-growth.test.ts
bun run --cwd services/importer check tests/dumps-growth.test.ts tests/record-cpu-growth.test.ts tests/importer-reconciliation-growth.test.ts tests/run-store-growth.test.ts tests/run-store-empty-growth.test.ts tests/importer-growth.test.ts tests/import-fetch-growth.test.ts
bun run --cwd services/kernel check test/imports/growth-outcomes.test.ts
```

The [Kernel entry](../../../services/kernel/test/imports/growth-outcomes.test.ts)
resolves its [sibling driver](../../../services/kernel/test/imports/growth-driver.ts)
and gives the frozen suite an absolute binding. Keep that group separate. An
explicit isolated invocation uses
`env IMPORT_GROWTH_DRIVER=services/kernel/test/imports/growth-driver.ts bun test specs/imports-growth.test.ts`.
Check placement resolves the repository-relative assignment on the admitted
checkout. The [interface](../../../specs/imports-growth-driver.ts) describes
the driver and the [missing-driver check](../../../specs/support/verify-import-growth.ts)
exercises the refusal.

## Work retention and recovery

Use the [installed cleanup and replay protocol](../../../services/kernel/src/work/README.md#installed-queue-controls-and-cleanup-replay)
and [native writer retirement](../../../services/kernel/src/work/README.md#native-workflow-writer-retirement).
Freeze the application and cutoff. Check the production selector on the acquired
pool client. Interrupt on each side of the durable batch checkpoint and resume
with the same workflow identity. Verify owned row and byte counts, permanent
fences, surviving child, nonterminal and foreign workflows, cancellation and
repeated empty selection.

| Series | Hold fixed and vary |
| --- | --- |
| Basic selection | Exercise empty, short (10), full (1,000) and eligible backlog at 64, 512 and 4,096. Separate the two-batch sweep. |
| Foreign-key cascades | Seed all eight SDK families. Vary operations fanout at 1, 8 and 64, then each payload family independently. Pack inserts by parent and retain the 32,768-row planner floor to exercise indexed equality deletion. |
| Payload | Map harness scales 1, 8 and 64 to 1,024, 8,192 and 65,536 admitted payload bytes. Include mixed maximum, unrelated payload, sparse and deep cases. |
| Status and steps | Read [exact status and both step pages](../../../services/kernel/src/work/README.md#workflow-status-and-step-reads) by actual workflow ID and SDK indexes with unrelated history at 64, 512 and 4,096. |

Use a separate application and seed identity for each series. Derive deletion
work from reached payload rows, bytes and cascades. For a 1,000-ID batch, raw
nested plan notices can exceed 32 MiB and 20,000 retained entries. Use folded
capture and read the owned inventory after measurement. Preserve selector
notices, rollback, replay and the complete engine envelope. The statement
checks include control statements. Empty, nonempty and two-batch cases expect
1, 7 and 14 respectively.

```sh
bun run --cwd services/kernel check test/work/retention-selector.test.ts test/work/retention-migration.test.ts test/work/retention.test.ts test/work/growth-retention.test.ts
bun run --cwd services/kernel check test/work/growth-work-client.test.ts
```

### What the earlier retention run established

At `e06e70f8c26d1f3175633ca1ecf08507f0ccd5b0`, the
[Work record](../../../services/kernel/src/work/README.md#cost-workflow-retention-batch)
reports an index-only selector and zero background work.

| Case | Examined rows | Statements |
| --- | ---: | --- |
| Empty | 0 | 1 |
| Short | 90 | 5 application + 2 control |
| Full or backlog | 107,304 | 5 application + 2 control |
| Operations fanout at 1, 8, 64 | 90, 160, 720 | Separate fanout series |
| Two-batch sweep | 41,868 | 10 application + 4 control |

That observation covers the measured selection and operations fanout.
It cannot certify additional family, byte, mixed, sparse or interrupted
recovery cases on a different revision.

## Rating jobs and identity repair

Follow [Rating’s repair protocol](../../../services/kernel/src/rating/README.md#identity-repair)
and [commit bound](../../../services/kernel/src/rating/README.md#cost-identity-repair-commit).
Keep segment, eligibility and re-key pages separate. Measure each delivered
page at three scales, including interrupted continuation, replay, join or
leave reversal and empty completion.

For identity repair, fix the selected nonempty page at 64 votes and cap
memberships at 100. Grow unrelated voters, retained withdrawal receipts for
the same voter and voter input independently at 256, 1,024 and 4,096 while
fixing the other axes at 256. Grow later input beyond the captured upper
key for empty completion. Charge full-key vote and winner probes, at most
three effects per vote and bounded account, command, frame and receipt
work. Seek constant rows and statements per step with logarithmic index
blocks. Keep preparation and outcome reads outside each measured command.

- The injected page producer exercises pending, selection, commit, rollback,
  replay, cancellation, withdrawal and empty completion. An unavailable
  producer keeps selection and checkpoint unchanged with no effects or
  receipt. Local withdrawal requires no producer. Rank convergence through
  an injected dependency establishes only that behavior.
- The installed series uses a real native host and Semantic
  `createIdentityRatingRepairProducer` through `installIdentityRatingRepairProducer`
  and `createInstalledIdentityRepairCommands`. Verify hold and completion,
  redirect, competing and cleared votes, the later-vote trigger, a preparing
  foreign dependency, pending-event handoff, membership cap and repeated
  empty receipts. Confirm rollback before resumption and preservation of
  the previous checkpoint after withdrawal and repeated cancellation.
- For [classification cleanup](../../../services/kernel/src/rating/README.md#cost-lifecycle-cleanup),
  include the command event after an empty Access cleanup, outbox, relay
  and terminal no-effect. Exact replay uses the receipt only. Charge empty,
  repeated-empty and replay under the original actor and request deadline.

```sh
bun run --cwd services/kernel check test/rating/growth-segment-job.test.ts test/rating/segment-job.test.ts
bun run --cwd services/kernel check test/rating/identity-repair.test.ts test/rating/identity-repair-native.test.ts test/rating/growth-identity-repair.test.ts test/rating/realm-rank-repair.test.ts
```

## Auth workflow retention

[Auth retention](../../../services/auth/README.md#workflow-history-retention)
uses the supported SDK status scan. `openWorkflowStatusScan` freezes an
application, creation cutoff and upper key. `readWorkflowStatusScanPage`
examines up to 1,000 raw keys. Checkpoint the last examined key even when
nothing qualifies. A registered maintenance tick takes one page. An
administrative drain can take at most 60. Across ticks a full sweep can be
linear in history.

Check a full and a short page, zero eligible keys, drain and repeated empty
selection. Independently grow workflow rows, old-created but recently
completed history, request bindings and irrelevant accounts and custody
roles at 256, 1,024 and 4,096. Use the native registration result and an
HTTP revoke request. The terminal cutoff is inclusive
(`completed_at <= createdBefore`). Live workflows, recent completions
and missing consumer custody still consume raw slots. Keep unverifiable
technical bindings and pending consumers.

### Interrupt a deletion

1. Exercise tied timestamps, late insertions below the captured upper key,
   continuation after 60 pages, and recovery at the original cutoff.
   Opening uses one query. Reading a nonempty upper key uses one more.
   A null upper key needs no page query. Use the SDK scan without
   private-table SQL or synthetic fences.
2. Close personal writers with the same `AuthRetentionInvocation` in
   `closeAuthSdkWriters` and `retireWorkflow(id, invocation)`. Keep one
   deadline and cancellation signal through consumption, custody, receipt
   reread and deletion. The default is 60 seconds and one admitted SDK
   attempt per closure, with at most eight attempts. Retain failed charges
   and the original writer identity after an uncertain commit. Timeout
   cannot demonstrate absence.
3. Technical and personal paths use `maintainWorkflowOnce` on the native
   pool and original restore and fence identity. Account for foreign-key
   deletion, Auth recorder, consumer, request triggers and the admitted
   139 artifacts, 10 MiB and 16 roles. Verify physical absence. Clear the
   inventory and zero counts atomically while retaining the consumer
   commitment and permanent fence. A lost first-ID reply leaves the second
   ID for replay.
4. Inspect the [executable ceilings](../../../services/auth/src/core/retention-cost.ts)
   and actual dispatches separately. Reserve raw slots before effects.
   Re-execution inside one invocation spends another page and retains
   earlier charges. Later ticks admit a new operation at the saved frontier.
   The plain pool adds no application retry loop and offers no bound on
   acquisition or full scan, state and fence read time.

```sh
bun run --cwd services/auth check test/retention-application.test.ts test/retention.test.ts test/growth-retention.test.ts test/growth-empty-retention.test.ts test/sdk-retirement-binding.test.ts test/sdk-retirement-fence.test.ts
```

Collect folded statements and plans, examined rows, block hits and reads,
bytes and independent background work on the integrated revision. Retain
each closure, failed dispatch, consumer, trigger and cascade in its original
operation context. A stubbed callback cannot establish native deletion.
