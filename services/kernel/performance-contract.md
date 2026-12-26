# Kernel performance contract

For one operation, declare the work every producer can consume. Then measure the installed path
while growing the data it reads or writes. Use [the operation table](README.md#cost) and
[HTTP and worker costs](docs/costs.md) for individual derivations.
[Performance acceptance](../../docs/areas/performance.capabilities.md) defines the scenarios.

## Growth checks

Use [`checkGrowth`](test/support/growth.ts) for one bounded operation, including each periodic job
step. Count native work independently of wall time. Keep the chosen neighbourhood fixed and grow
both the total population and the busiest partition. For a variable payload or fan-out, give that
dimension its own check.

| Change                                   | Start here                                                          | A mistake this exposes                                                       |
| ---------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Add a growth check                       | [Design the fixture and settle the database](docs/growth-design.md) | A 500-row seed batch can be part of a larger transaction.                    |
| Trace SQL and nested work                | [Attribute a capture](docs/growth-capture.md)                       | Identical SQL can belong to a failed attempt and a successful retry.         |
| Read a failure or an inconclusive result | [Interpret growth verdicts](docs/growth-verdicts.md)                | A cold backend cannot establish warmed growth.                               |
| Export or compare runs                   | [Collect and calibrate profiles](docs/growth-profiles.md)           | Identically named checks can have different revisions, bounds or scale sets. |

Use [native evidence guidance](../../docs/development/checks/native-growth.md#native-growth-evidence)
for check placement and failure handling. A configuration check or a fake port can establish
admission only. An unavailable native run leaves the product outcome unverified.

## Finite bounds

[`@rezics/bounds`](../../packages/bounds/README.md) admits immutable declarations with nine axes.
Count candidate keys, native rows, identity metadata rows, empty seeks, native points, witness keys,
statements, bytes and engine requests. Include the whole nested cost using overflow-safe sums.
Resolve conflicts deterministically and declare aliases explicitly. Check each ceiling before work.
A declared bound alone grants no dispatch authority and supplies no evidence of execution.

Use the producer's own dimensions at its boundary. For example, Access has an eight-axis
original-work vector. When translating to a wider declaration, account for every additional axis.
Charge authorization, queries, controls, failure and retry on the actual route. Invisible engine
MVCC housekeeping lies outside the application-visible SQL claim.

## Measured native units

Use [`Cost`](test/support/growth-cost.ts) from every measured repetition at every scale.
Require growth bounds for rows examined, shared blocks and statements. A plan node contributes
removed rows only for reported `Rows Removed by *` fields. Optional `byteBounds` track request
and response bytes. Use [counted units](docs/growth-verdicts.md#counted-units) for operation-specific
ceilings such as connections or slots. Compare [measured relation pages](docs/growth-design.md#check-the-access-path)
independently of row and block totals.

Cite a growth check in the owner's Cost table by test file and title. Name what grows and what
stays fixed. Keep scale numbers in the fixture, outside its title and citation.
[Source validation](test/support/growth-cost-table.ts) matches generated names from at least
12 fixed Unicode characters and nonempty substitutions without running tests. Read each canonical
source once per validation. The document and each source fit 1 MiB apiece. All unique sources
together fit 8 MiB. Missing, changed, unreadable or oversized sources fail with the path.

## Native growth capture memory

[The budget](test/support/growth-capture-budget.ts) is shared by foreground and background work.
A focused check can tighten the ceilings. Exhaustion fails the capture after the operation and
tracked queries drain. Retain observed work and the omission count and reason.

| Resource                                       | Ceiling and charge                                                                                                                         |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Capture                                        | 20,000 evidence entries and 32 MiB. Charge retained statement and error strings by UTF-8 bytes.                                            |
| Native notice                                  | At most 1 MiB. Reserve one envelope entry and eight times the UTF-8 bytes before parsing JSON.                                             |
| [Plan tree](test/support/growth-plan-walk.ts)  | 10,000 nodes, root depth zero, maximum depth 256. Share the 20,000-entry ceiling across the walk and retained evidence.                    |
| Failure reserve                                | Up to 16 entries and 0.1% of the byte limit, capped at 72 KiB. For smaller budgets reserve at least 128 bytes where available.             |
| [Measured run](test/support/growth-capture.ts) | At most 128 completed or failed nested captures under the same aggregate ceilings. Reserve 512 entries and 32 KiB for final check context. |

Raw mode retains native documents and cumulative walk occupancy. Folded mode charges bounded
occurrence costs and provenance, then releases each processed notice and its walk occupancy.
Explicitly retained trees keep the full charge. Unmeasured warm-up and preparation capture
top-level plans for write discovery only. [Capture ownership](docs/growth-capture.md) and
[diagnostic export](docs/growth-profiles.md#record-an-incomplete-capture) describe what survives.

## Content publication source map

Measure the installed `GET /v1/publication-places/{placeId}/threads` route. It selects one discussion
or review policy and uses [Content's bounded candidate and disclosure readers](src/content/discussions-contract.md#realm-subject-discussion).
Evidence for a different route cannot qualify that admission.

## Library domain composition

[Library composition](src/library/composition.md#module-layers-and-measured-boundary) installs native
Source capture, identity, Access, Search, Content and Semantic producers in [the application](src/composition/library.ts).
The inward layers add no SQL. Use [Library's derivations](src/library/performance-contract.md)
for the actual Source, member, follow, publication, identity and lifecycle paths.

[Published Log](src/library/published-log-bounds.ts) composes original and terminal Source,
Follow FULL disclosure and public-account work under the original absolute deadline. Retries
receive only remaining time. SQL leaves declare zero `engineRequests` and `witnessKeys`.
[Execution](src/library/published-log-native.ts) skips duplicate consumption inside an already
reserved envelope. Withhold a changed Source from a FULL public snapshot. Hold the selected
neighbourhood fixed as unrelated history grows at 64, 512 and 4,096.

## Access domain composition

[Original admission](src/access/application/original-admission.ts) combines native Content avatar,
Community realm claim, Semantic identity, Library original and Kind input, and Search Kind preparation
work with [local and transfer controls](src/access/core/original-work.ts).
Include `HISTORY_ORIGINAL_LOCAL_ALLOWANCE` and `ADDITIONAL_ORIGINAL_TRANSFER_CONTROL` where reached.
[Kind audience](src/access/core/kind-audience-work.ts) adds
`originalControlWork(0, 4, 13, statementBytes)`. The inward layers add no independent query.
Use [History transfer rules](src/access/history-contract.md#transfer-original-and-private-history)
when changing who pays for the original.

## Work domain composition

[Work modules](src/composition/work-modules.ts) bind product producers to the
[native adapters](src/composition/work.ts). Price the SDK, SQL, authorization, receipt association
and selected admission on their real calls. [Auth retirement](../auth/src/sdk-retirement-fence.ts)
passes the original deadline and dispatch budget to `retireWorkflow(id, invocation)`.

[Retention](src/work/docs/retention.md#cost-workflow-retention-batch) charges selected IDs, owned
payload rows and bytes, and foreign-key cascades. Capture a full batch or sweep once in folded mode.
At 1,000 IDs, raw nested delete notices can exhaust both shared ceilings. Keep the selector plan
for `workflow_retention_selector` on acquired pool clients. Read the resulting inventory after capture.

[Retention growth](test/work/growth-retention.test.ts) uses a 32,768-row planner floor.
Grow variable payload families independently at fan-outs 1, 8 and 64. For single-copy families
keep one row and grow bytes through 1,024, 8,192 and 65,536. For mixed maxima and sparse or deep
selections grow unrelated history through 64, 512 and 4,096. A nonempty batch reaches five application
statements and two transaction controls, including four nested engine statements within status
deletion as a separate engine count. Check rollback and replay of the remaining identities separately.

## Semantic domain composition

[Semantic composition](src/composition/semantic.ts) installs Library custody, Search currentness,
Rating review, Content lifecycle and batch covers, hashing, routing and storage. Resolve Content
through the installed registry even without identity participants. Price the native adapters once.
The inward Subject, summary and bulk handlers add no independent cover query.

Check item facts up to 512, [Rating review](src/semantic/identity-core/rating-review-bounds.ts)
up to two keys, two control locators and 16,384 operand bytes, and
[identity publication](src/semantic/identity-epoch-contract.md#cost) at 100 originals per page,
100 pages per epoch segment and eight frontier keys, 2,048 bytes and 100 step rows.

## Rating identity repair

[Rating's repair bounds](src/rating/identity-repair-bounds.ts) apply to
[the installed Semantic producer](src/rating/docs/identity-repair.md#cost-identity-repair-commit).
A missing producer leaves the operation unavailable. Allow 64 votes per page, 100 memberships,
three effects and two winner probes per vote, up to eight continuation events and a 65,536-byte
selection. Admission captures the upper key. Later votes mark `later_vote` and stay out of that generation.

Hold `core.partition` through commit for the same home. For foreign homes persist the preparing
obligation and continuation under the original actor, request and deadline. Roll back the page on
failed completion. [Repair growth](test/rating/growth-identity-repair.test.ts) varies unrelated voters,
same-voter receipts and current input independently at 256, 1,024 and 4,096. For empty completion,
grow later input beyond the captured upper key. Capture every reached pool. A substituted hold or
complete operation cannot establish the installed cost.

## History domain composition

[History composition](src/composition/history.ts) installs the native capability in server,
worker and runtime defaults. [Command and test preloads](src/composition/preload.ts) install the
same adapters. Work receiving and durable locator recording, and Access history calls, reach the
[History application](src/history/docs/composition.md). The wiring adds no statement.
Charge native receiving, prepaid identity, purge and receipt-key work to their producers.
