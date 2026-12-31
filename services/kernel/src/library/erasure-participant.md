# Library terminal participant

[Account deletion](../../../../docs/capabilities/accounts/deletion.md#account-erasure),
[Access](../access/erasure-contract.md#erasure-consumers) and the
[retention inventory](retention-inventory.md) own policy. This page describes
the [installed terminal participant](erasure-participant.ts).

## Admission and recovery

The default WorkModule registers `library_account_erasure` as a native consumer.
The relay transaction checks the original tombstone against its log position,
epoch, event ID, body, time, account, authentication fence and lifecycle receipt.
That transaction installs the terminal Follow fence and inserts one indexed
[Library job](erasure-admit.sql) for the account and barrier. Duplicate delivery
preserves the existing cursor. An existing participant acknowledgement prevents
new admission.

The worker [claims](erasure-claim.sql) one due job and runs one page. The lease
allows recovery after worker loss. Only the current random attempt can advance
the checkpoint or acknowledge. The first inspection records whether an owner or
copied role exists and seals the shelf in one transaction. Later observations
can add positive evidence. A completion attempt reopens the original version
and timestamp. A failed command leaves a due job. A failed custody observation
stores the unresolved family and schedules another attempt.

New terminal work keeps its cursor under the Library obligation. It creates no
account-bearing workflow or page receipt. The terminal commit marker carries
only a random UUID. Reading feedback also publishes the existing subject totals
invalidation. A repeated page selects the first remaining keys or reopens its
exact parent. Session removal verifies absence after a lost commit response.
The [graph cursor](erasure-owned-work.ts) advances by the last raw key where
blocked parents or remote outcomes could otherwise hide later work.

## Current outcome

A [native probe](erasure-probe.sql) examines owner roots and independent
derivatives including shelf scratch, statistics, preparation and Follow stores.
The [copied-role probe](erasure-remote-probe.sql) uses account-leading indexes
under the current full placement fence. It covers workspace actors, creators,
members and owners, notebook sources, retained operator and delegated principal
references, receiving Follow controls, bulk effects and identity handoffs.

The worker removes workspace chunks and seats before records. An organization
keeps its own record when its creator is erased. The worker removes the creator
link and that person's action, seat and curator rows. The issuing workspace keeps
its [allocated entry IDs](workspace-issue.sql) until owner erasure. A notebook recipient
keeps imported content after the private source association is erased. A new
import locks the actual source account and rejects a missing or terminal owner.
Shelf maintenance scratch and rebuild intents retire after sealing. The
[maintenance root page](erasure-maintenance-roots.sql) also removes up to 50
canonical Source job keys, including leased rows. Two title controls and at
most 48 shelf runs share its 100-key budget. A delayed worker settles only
its existing token. Another wake requires a live account fence. The final
probe checks the same owner prefix even after a lost acknowledgement. Session
and entry derivatives drain after their writers. Owner controls retire last.

The terminal worker waits for exact Source custody. Logical Everything work
reopens the same capture after Semantic advances its registration. Active
public curated contributions keep published members and lose the curator,
private history and deleted members after actual listing disposition. A saved
Collection keeps only its selected committed generation with the existing
frozen-output proof. Clearing a verified curator can retire the corresponding
fence attribution while preserving generation continuity. A separate disposition
bit distinguishes a scrubbed continuity row from a historical orphan.

## Portable resources

The owner may be an actor or an organization. Its account fence blocks new writes and replays.
The owner graph removes [target keys](erasure-owned-resource-target.sql), then
[records and tombstones](erasure-owned-resource.sql), then the [generation](erasure-owned-resource-head.sql).
Removing a member leaves the organization's records intact. Every write associates its receipt
and change event with the verified actor and the resource owner before commit.
[History](../history/adapters/library-resource-consumers.ts) checks those associations and
the erasure barrier independently of owner graph cleanup. Other Library producers retain
their own coverage requirements.

## Members preparation

Both modes use the same [A5 phases](erasure-owned-graph.ts) and [native probe](erasure-probe.sql).
Neither filters by mode, state, seal or lease. Delete [results](erasure-owned-members-preparation-result.sql)
by the preparing owner's route and account even when the original or terminal Subject lives elsewhere.
Remove [headers](erasure-owned-members-preparation.sql) only after their last child and
[owner control](erasure-owned-members-preparation-owner.sql) after the last header. These phases remove
the ordered keys, witnesses, request binding, watermark, frontier, reader and claim with their native rows.
They preserve the existing child-first order and numeric checkpoints.

The [ordered sweep](retention-inventory.md#ordered-preparation-expiry) owns idle work only while the account
is active. Terminal deletion waits for any held account share and prevents a new cleanup transaction.
Queued SDK copies remain a separate shared-history obligation. Local ordered disposal cannot establish
shared completion or authorize a participant ACK.

## Bulk targets and owner manifests

A blocked receipt in the first 100 targets must not hide later operations. The
[raw target window](erasure-owned-bulk-target.sql) advances by the last inspected
`(operation_id, ordinal)`, including pages with no deletions. The [header pass](erasure-owned-bulk-operation.sql)
visits each owner operation once and keeps every header with a remaining child.
A remote Collection target requires its exact [History disposition](collection-bulk-history-consumer.ts).
The target writer holds the initiating account even on an early conflict or refusal that creates a receipt.
A missing binding, source mismatch or unresolved disposition leaves the manifest and its owner probe outstanding.

A command reads up to 100 indexed raw keys before filtering. One batch read checks the distinct
destination partitions for those keys. Missing, fenced and moved destinations wait for a later pass.
If a destination moves or fences during settlement, skip the remaining targets for that partition
on this page. Other failures propagate. Routing cannot prove the absence of a receipt.

History prepares at most 100 receipt dispositions outside the source checkout and revalidates them
with the locked manifest. Each receipt locator is at most 2 KiB and the continuation contains only
a UUID and an ordinal. A pass costs one visit per target and per operation plus the exact History
lookups. Retrying unresolved work requires another pass over the remaining rows.
The [held-window case](../../test/library/collection-bulk-erasure-custody.test.ts) keeps 101 remote
targets while a later local operation and its header retire. An unused remote preview retires only
when its destination recovers and History proves the receipt absent.

## Locator closure and acknowledgement admission

The Accounts live-copy owner seals homes and discovers the native inverse.
Its receiver gate and exact transition handle old and replaced listings.
Library requires both the discovered frontier and an empty inverse. Open late
items, unattributed controls, retained identity work, unresolved holds, remote
bulk effects and foreign initiator references block completion. Their native
owners must supply the actual disposition before the next attempt can proceed.
A missing placement proof blocks cross-home inspection.

The worker obtains per-account Library coverage from History after the local
pass. The separate Access acknowledgement transaction [rechecks](erasure-closure.sql)
the local roots, copied roles, active placement, count fence, listing evidence,
late items and the exact shared proof under the original account barrier. It
marks the shelf purged and removes the job in that transaction. The participant
reports `erased` when the recorded native or History evidence applies and
`none` only after both sources establish absence. The coordinator owns external
custody and overall completion.

## Cost

Admission touches one event and account. Dispatch seeks the first due job.
The checkpoint is capped at 2 KiB. The final proof uses a fixed number of
indexed existence probes. A fact or graph page selects at most 100 keys per
driver. A maintenance or statistics page removes at most 100 keys across its
fixed drivers. A workspace page selects at most 16 keys per driver including
at most 16 chunks. Each committed removal shortens the next first-remaining
page. Unresolved controls survive the pass and are retried under fresh proof.

The [terminal fixture](../../test/library/erasure-participant.test.ts) reads
the actual acknowledgement for an empty owner and exercises a late review
and worker restart. The [owned graph fixture](../../test/library/erasure-owned-graph.test.ts)
checks public survival, private disposal and capture release. The
[fact page fixture](../../test/library/account-fact-purge-boundaries.test.ts)
checks a lost checkpoint and the absence of personal event payloads.
