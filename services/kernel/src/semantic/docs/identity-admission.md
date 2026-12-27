# Concurrent control and coherent admission

[Kernel Semantic](../README.md) · [Identity publication](../identity-epoch-contract.md)

## Immutable cut before any new effect

After current authorization, resolve same-receipt replay through an indexed read BEFORE fresh cap collection.
Recheck a raced original receipt binding before returning overflow: existing preparing/admitted custody wins over
a fresh refusal, and resumes that same job. Neither lookup creates a receipt or any other effect.

Resolve the at-most-two input groups to immutable, non-ABA current generation/source versions and exact counts.
Perform an effects-free double collection: capture EVERY input header/source version, then validate EVERY captured
version remains current, ready and under the same native owner/generation. A common cut lies between last capture
and first validation when all versions match. A version cannot return to an earlier value after a change. A
single mixed read is insufficient: moving an original can expose a new 2048 count with an old 2049 count even
when the coherent union is 4096. Immutable data alone does not make differently timed current pointers coherent.
Both passes include current original-to-group source bindings and readiness, not just unchanged group headers;
a stable former group or gated half-publication cannot qualify as a current input. Distinguish the claim/CAS
version from the published basis version. Preparing/cancelling advances CAS state, while the published basis
changes only with published generation/routing: cancellation cannot invalidate every original's unchanged pointer.

Use that coherent cut and constant transform to check EVERY resulting cardinality, including split/repoint and
undo's explicit restored original. Shared generation references collapse once. No caller original vector,
privacy-filtered member count, whole-group scan or generated input copy precedes this check. Missing bootstrap or
source custody is unavailable. Overflow snapshots include ALL installed tables, indexes' logical inputs and
partition state, including new history/job/claim/slot/generation/scope/revision/effect/ACK/wakeup records; existing
legacy subject/revision/redirect/member/receipt/outbox snapshots alone cannot prove this boundary.

After the check, prepare with durable immutable input references and a constant transform. Claims later revalidate
those exact versions before admission. Drift after safe preparation follows native cancellation/recovery of that
attempt; a new coherent attempt keeps the original binding. An Accounts decision/reversal source intent already
committed in its native transaction is not a new Semantic admission effect and is never erased by overflow.

## Native pre-arm boundary

[The pre-arm protocol](../identity-prearm-protocol.md) owns enrollment, scope custody and claim ordering.
`identity-epoch-prearm.ts` implements the control side: the existing home reservation is first held by a
`prepared` native attempt with no group/control pending fields. Immutable retained inverse pages advance only
through contiguous Source disposition and job-home custody. Explicit empty exhaustion seals each pinned input;
the maintained input heads permit the fixed root seal. A native seal handoff precedes every `acquired` claim
receipt and final pending promotion. The colocated fast path proves empty closed prefixes in its own native
transaction; a nonempty prefix requires released preparation. No caller boolean supplies coverage.

`identity-epoch-prearm-contract.ts` exposes a locator-only read of immutable native page/item, exact attempt,
immutable input handoff, retained membership, bridge and current owner. Captured membership cannot be changed
until release, including by the admitted job; structural results use a new generation. Source enrollment owns the real capture and forward/inverse ticket custody;
it takes the native generation bridge lock before issuing a ticket and retains retirement while closed.
The selected Source receiving exports commit unsafe state and their own native receipt together. Missing Source
receiving support remains retryably unavailable. Ordinary post-admission arm does not supply admission proof.

Cancellation closes every planned native attempt, including unknown deliveries, before reconciling every
exported Source ticket. Only complete cancellation custody or real publication releases the same reservation
and bridge. Replaying the original receipt reauthorizes and collects a fresh cap cut; only complete native
closure of the cancelled attempt retires its history pointer and permits a new generation with the same intent
and receipt. Missing closure remains unavailable. Existing WorkModule wakeups advance each retained unit and reopen capacity without a new queue.
Native framework, erasure roles, SQL/index/FK work and physical copies remain charged separately from public
probe work; the runtime feasibility evidence required by the protocol is not supplied by body counters alone.

## Receipt history, ordered capacity and P=1 progress

The stable original receipt-to-job binding is compact indexed **HISTORY**. It binds original receipt, normalized
intent digest, immutable job/attempt home and replay disposition, with account-role locators and native cleanup
custody. It is not a free full job, hidden input generation, group snapshot, claim or unbounded active-control
slot. Its retained bytes/indexes belong to H under existing receipt/erasure policy. Retain the minimal immutable
binding needed for replay after full job minimization; cleanup cannot let the same original receipt mint a new job.

For an immutable attempt, order all planned control resources deterministically by native partition and key,
INCLUDING job home. Changed group control homes come from their actual source/current-group bases (incarnation, immutable generation,
monotone version and native owner epoch), not from a currently visible representative. The actual job home is the
FIRST ordered resource. Do not reserve an arbitrary receipt-hash
home out of order. The compact binding can be established only after cap validation; its unique native CAS
selects the one attempt/home before remote delivery. A full job, claim, full copy and slot are charged where
physically stored, even when another home retains a locator. Acquisition at the first resource reserves local
P-capacity and the job there atomically; later acquisitions proceed strictly in order. At every home, native
capacity is charged once per `(home,job)`, shared by both changed groups when they reside at that home. Its full
physical allocations still count individually. At every home, the
partition-owner fence, attempt lock, capacity counter/unique slot and group overlap predicate are checked in the
same transaction as the claim. A read followed by an unlocked insert is insufficient.

Crash before first acquisition: lookup binding, then indexed native job/attempt state; absent acquisition resumes
at the same first resource. Crash after sending a remote acquire: lookup that same binding/job, retain the uncertain
planned home, and reconcile the exact attempt there. Do not allocate a replacement job because an RPC result was
lost. Binding history cannot certify that remote admission occurred, and mapping cannot query remote admission.

At P=1, a blocked attempt holds only resources lower than the next one it awaits. Every wait-for edge strictly
increases this total order, including job homes, so a finite cycle is impossible. Follow a blocked attempt to
the holder of its requested resource: that holder can only await a strictly higher resource. On a finite set
of resources this chain ends at an attempt with no capacity dependency, which fair bounded native scheduling
and eventual available owners let complete or cancel and release. Release then enables its predecessors.
This proves absence of a capacity cycle, not starvation freedom under endless competing relevant arrivals;
retained recovery work must receive fair service alongside new admission. Native slot checks/fences/locks must realize those
edges. A long unavailable owner may pause its dependent attempts, not disjoint partitions. No lease expiry,
timing luck or repeated try/unwind is the liveness proof. Cancellation and reclamation allocate no new slot and
must be runnable while capacity is full. Native schedules must prove both the ordering and those reserve-free paths.

## Admission versus cancellation, including uncertain delivery

PREPARING is affected pending and overlap-busy from its first native claim. The job retains EVERY planned home,
not only successful responses. At each planned home, delayed acquire and cancellation serialize on the SAME
native attempt lock, including first absence (unique insertion plus locked recheck). Cancellation installs an
irreversible closed-attempt fence even if no claim exists yet. An uncertain RPC cannot remove a home from this set.
The retained native job-home CAS selects exactly one disposition: admitted or cancelling. Admission consumes exact
native claim receipts and revalidated source versions; cancellation closes every planned home and reconciles
receipts/slots before releasing custody. Admitted work cannot be cancelled by a stale delivery. Delayed acquisition
cannot resurrect a closed attempt. No new attempt overlaps the old one's uncertain claims without that proof.
Retain rejected-attempt fences until every registered delayed delivery/retry has receiving native custody.
Minimization to an indexed per-home/job rejected-attempt watermark requires that custody proof; absence or elapsed
time cannot permit recreation of an old attempt. These minimal fences are charged history, never full-job slots.

The admitted record atomically binds immutable intent, inputs, affected pending descriptor, native receipt and
wakeup. That descriptor is authoritative before home gates or participants run; it need not materialize 4096 rows
in admission. Initial capacity failure with no committed preparation remains retryable; once any preparation has
committed, disposition and cleanup are durable recovery work. No failed step discards retained generations.

## One current mapping route per original

The actual source mapping/birth basis names ONE relevant current control home per original. Routing is not a
terminal hash guess, all previous homes, a history traversal or remote admission query. A route handoff keeps old
routing pending/unavailable until the new current basis and native custody can be installed coherently. Missing,
moved or retired source/control state is unavailable, never a fresh self mapping. Birth has exact same-transaction
self evidence at its source home; absent Search is irrelevant. Unaffected points continue during disjoint jobs.

An affected original observes its pending immutable descriptor from the relevant home, including PREPARING.
Mapping reads no ancestor generations and exposes no Access. An admission after a released source snapshot must
be caught by the control cut; publication/newer pending before final validation must invalidate stale success.
See [publication costs](../identity-epoch-contract.md#cost) for same-backend and cross-backend observations.
