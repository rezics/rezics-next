# Release qualification

Qualify a fixed candidate while [development continues on `dev`](delivery.md#direct-source-integration). The resident
owns scope and trade-offs, capability owners supply and repair evidence, and the publisher advances `main` and confirms
the running revision. Follow [public scope](../scope.md) for feature exposure.

## Independent product deployment

Promoting source does not change the installed products. Use [product tooling](../../tools/release/README.md)
to build and rehearse one component at a time. Hand the qualified revision, run ID, digest, migration
requirements and rollback limits to [production operations](https://github.com/rezics/ops/blob/main/docs/deployment.md).
Use the private operations checkout for production actions and verification. Leave other products on their recorded artifacts. Each environment
tracks the installed digest, revision, configuration reference and previous compatible artifact. Validate the
provider and consumer contracts in both directions before a change. Publish a compatible provider first.
Keep the previous reader available while any installed client or rollback target can still write its format.
Approval to deploy a product leaves its exposure policy and individual grants unchanged.
Use [application releases](../../tools/release/applications.md) for installed applications. Each application
has independent download artifacts, channel approvals and update checks.

## Post-launch cadence

After the first public release, target **one verified public version per day**. Develop independently shippable
increments for the next batch while a pinned batch qualifies. Count only qualified public publications and record
their running revisions and publication times. Keep first-public prerequisites, feature exposure and candidate time
budgets in force.

Hold or split a batch that cannot qualify. Keep the last verified release serving and record the missed day and
blocking outcome.

## Candidate and time budget

Start the clock at qualification entry. Record the previous qualified revision, candidate source and artifact,
in-scope outcomes and [required evidence](verification.md#choosing-checks). Assign each outstanding outcome an owner.
Apply only release fixes to the candidate and integrate them on `dev` too. Preserve identifiable candidate code,
configuration and data lineage across fixes. Keep the batch pinned as `dev` advances.

Target **12 elapsed hours** through verified publication for a routine batch, including queue time, required setup,
diagnostics, repair and reruns. Keep the initial start through repairs, host replacement and retries. Split known broad
changes into compatible, independently deliverable steps before qualification. Use the separate closeout target and
prerequisites for the [first-public sequence](../scope.md#release-sequence).

Use the existing result events to track these checkpoints.

| Time from entry | Expected result                                                                                                                                                        |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| By hour 1       | Report startup, applicable migrations and a critical native smoke result, or the first failing prerequisite and its owner. Start the independent affected checks.      |
| By hour 8       | Diagnose and repair, revert, or isolate changes on the critical path. Reproduce faults at their smallest real boundary and preserve completed checks.                  |
| By hour 10      | Settle affected evidence for the final candidate, including any required compatibility or recovery check. Reserve capacity for publishing and confirming the revision. |
| By hour 12      | Publish and observe the revision, or record a missed target with the first outstanding required outcome and its owner.                                                 |

The resident may revert or leave a late change unexposed if the rest of the release and dependency contracts hold.
Hold the affected candidate for missing or unknown required evidence or unsafe rollback. Keep the last qualified
release available and continue independent development. Reduced or held batches count against the original target.
Only the owner and maintainer can change adopted product scope.

## Qualifying and publishing

Get required outcomes from capability manifests and [check selection](verification.md#choosing-checks). Reuse valid
development evidence and run candidate checks for changed inputs. Always prove startup and a focused set of critical
journeys through real interfaces. Broaden coverage for shared semantics. Keep the installed publisher's full gate
until a replacement can enforce required evidence for the exact candidate. Publish with the existing
[promotion commands](../../tools/goal/README.md#integration-promotion-culprit-isolation-and-attempt-fencing).

Build once for matching inputs and publish the qualified artifact. On rebuild, verify artifact identity or rerun affected
checks. For changes to shared data, queues, indexes, readers or writers, prove supported version coexistence, migration
and recovery. Split compatible schema changes, resumable backfill, activation and removal when independently shippable.
Prove recovery before irreversible activation. Use isolated representative data and test affected cold startup, replay or
growth. Follow the [production recovery procedure](https://github.com/rezics/ops/blob/main/docs/recovery.md) when restoring data.

Record the running artifact or revision and applicable live smoke before closing release verification. Compare
against the previous release under limited exposure when supported. Close product Goals after proving their adopted
outcomes on the promoted revision. Track the 12-hour result and source-to-publication time under
[release metrics](efficiency.md#release-and-repair-metrics).

## Qualifying the workflow

Compare paths on a local change, stateful cross-owner repair and check-host interruption. Confirm that unaffected
results survive, changed inputs invalidate results and independent source keeps landing. Use the existing report to
compare time to first actionable failure, total release time and active coding during qualification. Retire repeated
full runs only when the publisher can establish all required candidate evidence.
