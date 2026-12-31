# Capture and retire a Collection source

Use this contract to register, hold or retire a native source. For a search or a Zone read,
start at [source selection](../../../../docs/capabilities/library/collection-source.md#authority-and-source-selection).
A capture preserves evidence. Readers still need their own permission and complete membership.
[Source costs](cost-source-custody.md) cover control reads, locks and cleanup.

## Existing-owner native capture and custody

[`native-source-custody.ts`](native-source-custody.ts) owns Library capture and holds.
Use `createNativeLibrarySourceCustody({pool, clock?})` for these operations.

- `capturePage({identity, frontier, limit, allowance, deadline})` returns `pending` with raw dependency rows,
  a persisted `NativeSourceFrontier` and work, or typed `unavailable`.
- `finishCapture({identity, frontier, allowance, deadline})` returns `complete` with opaque
  `NativeSourceCapture` and work only after the native receipt transaction commits, or `unavailable`.
- `readAndHold({client, at, identity, captureId, holdId, allowance, deadline})` returns `held` with opaque
  `NativeSourceCustody` and work, or `unavailable`. `client` is the actual Core `CommandTransaction` query
  capability, including its private live attempt registration, or the actual same-home live
  `OperationalTransaction` in work-step mode with its exact single owning account and installed pool. `at` is
  the live attempt's `AuthoritativeTime`. No cast or structural client creates that registration.
- `revalidateHold({client, at, identity, captureId, holdId, allowance, deadline})` has exactly the
  `readAndHold` input and result types. It verifies only already committed retained custody for that exact
  binding; later Source generations or writer counters do not grant a fresh read or invalidate that custody.
- `releaseHold({client, at, identity, captureId, holdId, allowance, deadline})` returns `released` with
  work, or `unavailable`. Releasing the same real hold again is idempotent under its exact owner fences.

`NativeSourceIdentity` contains `route`, `collectionId`, `accountId`, native `incarnation`, source
`generation`, `scope`, `ownerEpoch`, `receivingEpoch` and `effectKey`.
The ordinary `curated` and `private_builtin` variants are unchanged. Commerce and Semantic consumers may use the
additional exact variant `{scope:'active_explicit_output', outputGeneration:string,
publicationTransactionId:string, publicationPosition:string}` with all of those common fields. The account is the
actual current curator, never an Account synthesized from a Collection ID. Output generation is a native UUID;
publication transaction and positive position identify the native publication receipt and its same-transaction
Core write basis. The owner rereads native xid, selected head, exact member count and source/writer fences; these
locator fields do not certify completeness. No consumer type or public-catalogue capture is imported by the owner.
This variant covers active curator-owned output only. Frozen output after curator removal still needs an exact
existing ownership binding from Semantic/Commerce; it remains explicitly unavailable and retains public custody.
These are lookup hints, never evidence or admission. Receiving owns the meaning/currentness of its epoch and
planned/accepted record; the native seam requires exact equality to the committed capture's binding.
`NativeSourceCaptureWork` carries the existing `WorkAllowance` and unchanged absolute deadline. Every result,
including insufficient allowance and missing evidence, carries the consumed `WorkReceipt`.

### Identity and progress

The native incarnation is the existing Collection ID plus its exact native creation epoch, as used by native
metadata. A capture is bound to the active Collection, its native curator, the active unfenced account and the
current active, unmoved partition epoch. Source and account must occupy that same native partition; this seam
cannot promise a cross-owner hold. Ordinary caller/source/subject authorization remains with the consumer's
existing Access boundary. Neither these metadata nor a successful custody read grant disclosure permission.

A raw page scans at most 100 native rows, before eligibility filtering. Its frontier contains the capture ID,
actual driver, native `after` and stable `tie`, current session parent where needed, total `scanned` and persisted
`version`. The owner verifies every frontier field before advancing it. Curated occurrence order uses native
ordinal plus member ID, including retained occurrences. Other ranges cover live and retained entries, personal
labels, every assignment (including excluded/unreserved assignments), sessions and their unit/change children,
copies including retained copies, and account-owned published logs. Active explicit-output capture instead starts
at the output driver and scans only `(route,collection_id,output_generation,subject_id)` in native UUID order.
It visits every selected original, including originals a consumer later excludes, without scanning private inputs.
The persisted scanned total must equal the receipt's exact expected native member count before finalization or a
fresh hold; native tuple exhaustion alone or caller counts cannot establish a complete empty capture. Child pages stay anchored to one already
scanned native session; they never search other owners to discover dependencies. Publication tombstones without
an account or subject carry no dependency. No subject normalization or eligibility classifier runs here.

### Register a curated source

During registration of a stored curated `collection-source`, Semantic opens its own capture. The first outer
finish spends one of the 100 raw keys. The registration member range therefore requests 99 keys, even on its
final empty seek. Only a full page stays on that driver. The persisted scanned count equals the page width
times the version while still on member, so an existing one-key frontier keeps its width. A smaller caller
defers to a funded Source turn. One committed page ahead replays under both original fences. If the first
reply was lost before the registration saved a cursor, the next open uses a fresh capture ID.

The [member page budget](../semantic/identity-scope-member-page.ts) reserves native
custody and the locked forward transfer together. Each attempted UUID pays for both consumer guard points,
conflict and index writes. The Source receives all eight dimensions, including failed dispatch. The command
association has its separate maintenance debit. Duplicates advance the raw cursor and exact original UUIDs
share a forward row within this registration. Two aliases of one terminal still require independent tickets.
The other drivers, final receipt, hold and ready checks retain their own steps.

After the native hold, a funded curated registration [selects up to five unresolved originals](../semantic/identity-scope-enrollment.ts)
in dependency order. Each turn takes one prefix of unsent or previously bound rows. One Source command
records new directory destinations before any send. Each original still requires a separate locked directory
command and independent inverse and prearm evidence. Only the setup of the routed hint reads and the setup
of the fresh committed reads are shared. One Source command installs the confirmed prefix of tickets.

A lost reply leaves the same destinations on unticketed rows. An already committed inverse rolls back
the duplicate attempt before any new role, native component or event. Only a fresh paired receipt can
supply a ticket. A closed or superseded directory stops progress until the obligation is resolved.
The next turn always seeks the first null ticket. It may use a smaller prefix. A changed Source,
incomplete update or missing [native association proof](../semantic/identity-scope-committed-receipt.md#durable-writer-association)
aborts the affected command. Ready still needs an independent held capture, no active claim and a locked
absence probe. None of this grants a visitor access.

### Writer fences and holds

`native_source_fence` holds only route-leading native writer counters. Every insert/update/delete of these
owner rows, including raw reorder/rebalance, retained deletion/restoration, Collection activation and participant
writes, advances the corresponding control in that same transaction. Direct native `fact_source_head` inserts,
deletes and updates targeting route, account or generation advance the same account control, including no-op
barriers and migration or participant changes. Updates confined to the [owner-index schedule and lease](retention-inventory.md)
leave source generations unchanged. Session child writes fence their native
parent account. Account lifecycle/authentication-floor writes also advance that account control, including
transient suspension and restoration between pages. Capture pages compare both Collection and account controls; finalization repeats the checks under
native shared row locks. The final receipt increments the actual active Core partition fence and commits with the
completed frontier. Consumption rereads the receipt and capture, verifies their same-transaction native provenance
and current owner position/epoch, and refuses a receipt from the consuming transaction itself.

`readAndHold` retains native partition, account, source and writer-control locks on the receiving command's own
client through adoption. No connection or callback crosses an owner checkout, and no process-local token or lock
establishes durable proof. The hold locator references only that committed native custody. Releasing it changes
only hold metadata, preserving facts, shared history and receipt provenance. An intervening native fact change
invalidates fresh capture/holding; it does not give this seam authority to withdraw or purge a public destination, or
acknowledge destination disposition. Releasing an existing hold tolerates later fact/source generations while
requiring its original capture binding, source incarnation/ownership and current owner/account fences, including the exact deleted source and actual terminal erasure scope.

`revalidateHold` rereads that exact capture, its committed same-transaction receipt and the already committed,
unreleased hold on the live receiving command client. It never inserts, recreates or updates custody. All original
identity, scope, generation, owner/receiving epoch and effect keys must still match the retained capture; current
source incarnation, ownership and partition must still apply. The account must be active and unfenced, or have
the actual terminal erasure obligation; the exact source may already be deleted. This retained-only exception
allows revalidation/release, never fresh reading or holding. Source generation and
Collection/account writer counters may have advanced. An absent, altered, released or differently controlled hold
is unavailable, as is a hold newly written by the consuming command. The returned opaque custody retains the old
binding: it grants no fresh Source read, complete/current observation, publication, permission, byte access, new
admission or ordinary purge authority. Each lookup uses bounded indexed native points and the original work
allowance and deadline. There is no cross-partition transfer or destination acknowledgement authority here.

### Selected public output

Active curator-owned public/unlisted saved-dynamic output uses `active_explicit_output`. Native metadata exposes
`outputPublication: CollectionOutputPublication | null` with `generation`, `transactionId`, `position`, `nativeXid`,
`sourceGeneration`, `memberFence` and `members` (all strings). The selected COMPLETE head, its source generation,
immutable publication receipt and actual same-transaction Core `editorial.write_basis` must agree on reread.
The receipt's source writer fence must equal the current native Collection control; a restored head or unchanged
caller metadata cannot hide an intervening writer. A build also retains and checks its actual curator at every append and completion.
The publication hook uses Core's live command callback and executor transaction ID; a deferred native constraint
requires the actual Core fence/basis at commit, including same native xid provenance. It copies no request body,
private criteria, pins or author-approval JSON. Its source incarnation and actual curator are retained explicitly.

Native membership triggers maintain a separate exact row count and member fence; COMPLETE compares these with
its bounded append checkpoint and declared expected count. Changes to selected rows, keys or the head invalidate
the publication proof and advance native Collection controls. Pending B does not replace or fence unchanged A.
Every capture page and its committed final fence rereads current publication proof. Releasing/revalidating an
already held capture still uses the original retained receipt, allowing later selection/visibility changes without
new reading authority. Ordinary curated/private-built-in source paths retain their existing drivers.

Missing, pending, cancelled, stale or forged output remains unavailable. Historical output without this real
publication receipt is preserved without invented provenance. Frozen output after account T/curator minimization
still has no selected exact native ownership binding: capture remains unavailable and original output/header/
publication custody is retained pending Semantic/Commerce ownership and destination disposition. The published-log
range and Semantic public catalogue capture are never borrowed as output authority. Cross-partition owner holds
also remain unavailable. This seam imports no identity receiving,
scoped observation, coordinator, canonical Source store or Library participant. Scoped protocols and canonical
Source remain separate authorities. Export presence and local compilation do not establish native physical-plan,
full-row payload, acceptance, integration or main readiness; those proofs are deferred to controller checks.

## Native capture retirement

`createNativeLibrarySourceCustody().retireCapture` takes the existing `allowance` and absolute `deadline`, a live
Core `CommandTransaction` as `client` and its matching `AuthoritativeTime` as `at`, exact `identity` and `captureId`,
and the current `sourceGeneration`. Collection erasure requires `{kind:'terminal'}`
and the actual native account obligation. An expired record ticket supplies no
retirement authority. Superseded derived generations follow the checks below.

After a capacity refusal the [canonical worker](canonical-source-reclamation.ts)
locks the active stored curated Collection on a fenced operational transaction. An explicit output blocks this
path. Active scopes and ordinary generations each have two slots. Each page checks both prefixes and the two
plan keys (a third row refuses), the stable Semantic registration and consumer fences. Any retained plan
including its old head, label evidence or live capture hold preserves custody. A selected predecessor needs
a newer registered capture on this Source. An interrupted, unregistered successor may go first. A newer
committed revision of the same capture permits only a stale non-head generation to drain.

### Retire a superseded generation

Only never-public turnover uses `{kind:'superseded'}`. A single serializable attempt seeks the first remaining
exact native identity capture, including a first page committed before its frontier. It retires at most 80
released holds under the native declaration, clearing the matching frontier with the final receipt and capture.

Public visibility, an earlier public listing or listing history requires retention. The worker verifies each
candidate's existing anchor under the native controls, including committed proof for completed captures.
It preserves all native captures (including interrupted opens), receipts, controls, holds and public evidence.
A same-generation writer change can clear only the exact unfinished cursor without receipt, plan or hold.
The old native scan stays in custody.

Both paths abandon the obsolete generation by version, delete at most 100 ordinary references in primary-key
order per page and then remove the empty header. Never-public turnover can then drop the empty scope.
Public turnover instead matches the original identity, frontier, capture and revision and marks the scope
`detached`. Capacity, predecessor selection, current reads and writes use the active index. Exact historical
release retries and the erasure inventory still use the full key. Metadata retention grows with source edits.

Local work reserves 100 candidate keys, 1,024 rows, points and empty seeks each, 32 identity metadata rows,
48 statements and 256 KiB including rollback and one transactional maintenance intent. Each committed change
queues the same owner and Collection locator once. A blocked page leaves recovery to the existing sweep.

The result is `retired` or `progress` with `removed`, `blocked` with `live_hold`, `release_uncommitted`, `source`
or `public_custody`, or the existing typed `unavailable`; every result carries the actual `WorkReceipt`. None
means readable, permitted, ready or erased at a destination. Unreleased holds survive generation changes. Only
native releases committed before this command can be removed. Retirement deletes bounded released holds, then
the receipt and capture, under current partition/account/Collection/control locks. The terminal
owned-graph runner consumes this operation before deleting local children.
Every retained explicit-output generation (including building, cancelled and superseded copies), its publication
receipt and public history remain retained pending actual Source and ordinary destination disposition. Existing
account probes enumerate output and publication owner indexes even after curator minimization; child-family
entries describe FK obligations, not independently observed rows or global no-data. Native source/control release
guards and terminal Collection cleanup preserve these roots.
There is no new public endpoint, scheduler, shared custody wakeup or participant acknowledgement.
