# Publish Book placements and repair adoption coverage

[Kernel Community](../README.md)

Distinguish [same-home placement](../publication-book-home.ts) from [cross-home intent](../publication-intent.ts). A [Subject inventory](../publication-subject-inventory.ts) requires evidence of coverage beyond any one projection page.

## Fixed-home Book publication authority

Current Realm lifecycle and revision changes and Realm ban writes advance their routed home's publication
authority epoch in the same native transaction. Content records Realm homes only when the exact target
read traverses that ancestry, then compares and locks those recorded homes during final Book activation. This
invalidation does not replace Community's current read decision or create a cross-home permission transaction.
`realm_member` inserts, interval/role updates and deletions advance the same logical home's publication
authority epoch in that transaction; rollback retains the prior basis and unrelated homes stay unchanged.

## Book editor same-home placement inventory

The authenticated Book editor may read `/v1/books/:subjectId/realmPlacements/sameHome`. Pass the
ready page's opaque `next` as `cursor` until it is null, including after an empty page. This lists
manageable current adoptions in the Book's native partition only. `allRealms` remains `preparing`.

Each request seeks `publication_head_subject_home` by Subject and the last examined
`(route, realm_id)`. It checks at most 20 candidates and one lookahead, then repeats that bounded
range to confirm stability. The encrypted cursor binds the Book, reader authority, partition,
generation and epoch. It can pass concealed keys without returning their identities. Each page
rechecks Book access, current publish and Realm authority, and the admitted observations.
An unavailable or unstable source returns `preparing` without a partial page. Retry the same step.
Restart after an invalid or stale cursor. The editor retains one page and opens a selected
Realm through the ordinary exact publication preparation read.

## Cross-home Realm publication intent

The internal Community command records a cross-home intent under the ordinary Realm publication
authorization and governance lock. Its receipt binds the original Subject, Realm revision and exact
slot head. The durable row records its native home, epoch and topology generation. The open command
precedes any publication, inverse candidate or Work reservation.

The original actor can reauthorize and record a terminal abort under the same Realm lock and
current native generation. The abort transaction stores the terminal marker with its own Command
receipt and outbox event. Repeating the same command returns that historical receipt. Recording a
new abort receipt requires the intent's original topology generation.

The internal Community application stage reauthorizes the original request and observes its exact
committed Realm receipt, source generation, slot, write basis and opened event. It releases the Realm
connection before reserving the original Subject at the Work home. The reservation binds both native
generations, the Realm source position and transaction, and the original intent's expiry.

The Work stage repeats the Realm and Subject observations before dispatch. One current Work
transaction records the dispatch, inserts the private original Subject and Realm candidate, and emits
its command receipt and outbox event. The candidate identifies a slot and carries no verdict. A
recorded response identifies the committed Work receipt and may be replayed under current account
authorization. Unknown commits remain uncertain. The stage is available on the bound internal application.

Dispatch also installs the Work-home hold in the same transaction. A Core topology change checks one
indexed pending row in the affected Work home and refuses the change while a hold exists. Position
advancement proceeds normally. Elapsed expiry retains the hold.

The trusted Community application coordinates publication with the original actor, idempotency key,
deadline, Realm revision, Subject and expected publication head. It first tries native Realm
finalization so an authorized replay can retrieve a committed receipt without restaging Work.
A preparing result allows one Work stage, and a recorded stage allows another finalization attempt.
An uncertain result returns to the caller with the original request identity for retry. The
application also accepts an explicit abort with the same operands.

The Realm finalizer reauthorizes the request and reads the outstanding dispatch, candidate and
exact Work receipt before opening the Realm transaction. The movement hold preserves that Work
dispatch until the Realm has reached a terminal decision. Under the existing Realm
governance lock, the command checks the original source generation, current Realm revision, expiry
and exact publication head. It records the adopted publication and Work dispatch transaction on
the intent and uses the ordinary publication writer in the same command. Abort and adoption compete
for that one terminal decision. A replay reauthorizes before reading its historical receipt.

The worker receives either exact Realm terminal outcome for a dispatch. It first checks the original
accepted basis, current Realm generation, and committed terminal basis and event on the Realm home. After releasing
that connection, it locks the Work home and matches the original Realm tuple and current Work dispatch
basis and event. The receipt records the Realm terminal transaction, position and event ID. An
adoption also binds the committed publication ID and the exact dispatched Work transaction. The
existing native adoption projection identifies the exact private intent and delivers its receipt
through the same Work receiver. Minimizing a publication's actor preserves the terminal proof.
The original dispatch and candidate remain retained.

An abort received before dispatch has an independent dispatch wake-up. A replay from a previous Realm
generation can recognize an identical recorded receipt. A first acknowledgement requires the current
Realm generation. Missing, changed or unavailable proof retains the hold.

The internal protocol uses unchanged native homes while custody is outstanding. Physical transfer of
unresolved custody, destination activation, and inventory readiness still require an acknowledged
Core copy and reconciliation of each owner's retained evidence. Ordinary publication remains the
public action.

## Project and repair the Subject inventory

The default Community worker also projects committed ordinary Realm adopt, withdraw and reject
events. It checks the event ID, epoch, position and payload against the current Realm home outbox
and the exact retained decision, then releases that connection before inserting the Work key.
Retained decisions can replay after the source advances its epoch. Reordered and repeated
decisions keep the first seek key. The candidate stores only the original
Subject and Realm slot. Complete inventory reads still require installation of historical keys,
acknowledged live coverage and current authorization for each selected Realm decision.

For private maintenance, `bun scripts/repair-publication-subject-candidates.ts begin <partition>`
from the Kernel workspace captures one active Realm home and prints a cursor. Save that cursor and
pass it as one JSON argument to `bun scripts/repair-publication-subject-candidates.ts step <cursor-json>`.
Each step reads at most 21 ordered native slot keys and applies at most 20 Work commands. The command
preserves an existing seek key and releases the Realm snapshot before opening any Work command.
Repeat the same saved cursor after a lost result. Save the returned `next` before advancing, or stop
when it is null. The step rejects a changed source node, epoch or topology generation and does not
advance if the source changes while Work commands run. Committed keys remain safe to replay.

This repair reads the retained heads of one historical source. Normal event delivery continues to
project concurrent publication decisions. Finishing the walk does not certify an event checkpoint,
destination activation, or all-Realm inventory readiness. The cursor is private operator input.

The private Subject inventory reader carries the bounded Realm candidate page and disclosure cursor.
It needs an explicit, current coverage proof from the source owner before reading candidate keys.
It checks each Realm with the current viewer and binds the cursor to that viewer, the Work home
generation and the coverage generation. Hidden rows and raw lookahead do not appear in the page or
the cursor. This reader is not mounted in the same-home endpoint or any other transport.

The private repair also retains one fixed-cut replay step for a future installation owner. Capture the
active source before and after the historical walk and save both positions. A replay step accepts
only one unchanged native home and processes at most eight contiguous positions between those cuts.
It confirms each retained publication decision before projecting its original Work key. The source
snapshot closes before Work writes, repeated decisions retain their seek key, and neither custody nor
the regular consumer checkpoint changes. An unavailable event or a gap leaves the frontier at the
caller's previous acknowledgement. Current Core allows eventless coordination positions, so a gap
requires exact Core evidence before a future installer can cross it.

Durable installation needs an enrolled source roster, a persisted progress fence per source, and
native evidence for live progress after the fixed cut. Activation also needs independently verified
destination coverage and Core transfer receipts when a source or Work home moves. Scheduling the
historical walk, draining a fixed cut, or replaying an older projection cannot supply those proofs.
