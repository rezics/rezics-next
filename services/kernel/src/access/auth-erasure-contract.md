# Transfer an erasure obligation to Auth

Trace each [Auth obligation](auth-erasure-obligations.ts) from discovery to a current receiving proof. A
credential barrier can stop access before every dependent copy has been retired.

## Auth-only erasure evidence

`createNativeAccountBindings` composes `createAuthHistoryProofBindings(pool)` into
the optional-capability/fail-closed `createAuthBindings` boundary. Shared types are
`AuthErasureBarrier` (`accountId`, immutable erasure `version`, exact `at`) and
`AuthErasureSource` (that tuple plus original `continuationId`/`receiptId`) in
`@rezics/auth-contract`. The trusted readers are `readAuthErasureBarrier(accountId)`
and `readAuthErasureSource({accountId,receiptId})`. Each read is anchored to the
account partition and the permanent committed kernel obligation; Auth wall time
or an authentication floor never supplies the barrier.

The fixed methods `recordAuthNativeConsumption(source)` and
`recordAuthHistoryCompletion(barrier)` write separate immutable phases in
`access.auth_history_proof`. The closure fixes the source to Auth and accepts no
principal, participant, phase selector, locator, payload or authorization flag.
Missing capability, original continuation, target, barrier or terminal/fenced
account fails closed. The same immutable proof is idempotent after a lost reply;
a different tuple is refused. Every redrive rechecks the permanent erasure and
terminal/fenced account. A copies-erased submission requires the matching earlier
native-consumed phase; one fact cannot stand in for the other. Kernel keeps no
Auth database handle or credential
and makes no maintenance call into Auth.

`readAuthNativeConsumption(pool, source)` lets Access consume only the exact
native fence/release dependency transferred by Auth's actual consumer. Mere
acceptance/enqueue/progress or terminal DBOS status supplies no witness. This
phase can precede Auth copy cleanup and cannot discharge other native consumers.
`readHistoricalAuthHistoryCompletion(pool, barrier)` reads the later immutable
local-copy publication. It carries no current receiver or restore authority.
`readAuthHistoryCompletion` now requires the independent current closure described
below. No participant ACK or final Kernel ACK dependency is introduced.

## Current Auth receiving controls

[`shared-history-auth.ts`](shared-history-auth.ts) retains its original native/history exports and supplies
registration, invalidation, publication, released preparation and live-transaction
verification. `createNativeAccountBindings` binds publication to the actual Auth
service's private `internal.receivingClosure` factory. The caller supplies only
an exact obligation key; it cannot submit a consumer proof blob.

Access owns `auth_receiving_control`, `auth_receiving_obligation` and immutable
`auth_receiving_closure` outside the Auth image. A control revision is a fencing
sequence. Retained receipt schemas bind Source continuity, exact account/version/T and original accepted
source continuation/receipt, with implementation database/installation/writer/custody fields. Those fields do
not define a runtime restore-generation witness requirement; operational restore is owned by Deletion. Historical copy publication,
early source transfer, successful child, registration and page EOF cannot issue it.
Registration creates only a pending obligation. No identity is backfilled.
Barrier validation rejects account IDs without a native route before checking
out a home; a UUID without a route cannot select partition zero through coercion.

`prepareCurrentAuthReceivingClosure` releases its native checkout before returning.
`verifyCurrentAuthReceivingClosure` re-locks that exact receipt and binding in the
caller's live transaction; it refuses autocommit and changed receipts. The local
SQL function `lock_current_auth_receiving_closure` locks Source/home, current
control, account/original floor/barrier and exact custody/receipt/history keys.
All keys belong to one partition. Invalidation takes the same control exclusively;
its quarantine/revision commit precedes replacement enrollment or replay. Locks
survive destructive COMMIT. No Auth I/O, second home, cross-home join, process-only
cache or caller attestation supplies authority. JSONB object ordering is irrelevant
to exact structural equality.

The native fence-receipt consumer uses this same function inside its existing
transaction. The forward `auth_receiving_witness` DELETE trigger independently
rechecks it, including the original receipt identity. The closure INSERT guard
independently validates Source, control, original tombstone receipt/floor and
exact custody/native consumption under those same locks. Pending control and
obligation INSERT guards also validate the live original Source and exact
account/barrier/floor under native locks, including ON CONFLICT attempts; a
registration cannot permanently pin a caller-selected Source or barrier. A held tombstone cannot be
retired on early transfer or historical custody. [Historical fences](cleanup-contract.md#confirm-the-access-participant)
require their own original release and consumer evidence under this same current custody.

Operational restore follows [Deletion](../../../../docs/capabilities/accounts/deletion.md#access-and-auth-participants)
and the [isolated operator guide](../../../../docs/operations/database-restore.md).
After independent signature and database verification, the owner-only [installer](restore-receiving.ts)
binds the new Auth incarnation, current Access stamp, Source home, installation and writer fence.
The native guard requires the operator receipt in the same transaction. Custody installation also checks
the original source receipt, floor and consumed continuation. The private Auth producer must still
publish its own closure. A Main mirror reads the current Platform receipt after releasing its checkout,
validates the same immutable deletion and installs the evidence under Main's independent local controls.
Live registration cannot install operational custody. The [ordinary operator](../../../../docs/operations/live-receiving.md)
can stage the initial receiver on an authorized home, then install separately signed custody for one
original after both stores record the matching native transfer. A different generation requires
isolated recovery. Missing original proofs leave the obligation pending.

### Bounded receiving SQL

These are derived upper bounds for the implemented local entries, for local native work; they do not prove external custody. A key visit counts each keyed table row read or write,
including repeated reads and FK checks; a missing indexed prefix costs at most
one examined key. Q is client SQL statements on the successful longest path;
inner SQL table statements are stated separately. Add one ROLLBACK statement on
a failure after BEGIN. Engine MVCC visibility work follows the architecture rule.
Returned binding/locator limits are 1 KiB, total result limit 64 KiB. Each entry
selects one exact account and one home; none expands into an owner inventory.

| Entry | Key visits | Client Q | Additional SQL table statements / bounds |
| --- | ---: | ---: | --- |
| Read control | 3 | 5 | Source/home 2, control 1; includes BEGIN/settings/COMMIT |
| Register | 17 | 9 | Source/home 2; control INSERT + source FK 2; control lock 1; account/barrier/original floor 3; obligation INSERT + two FKs 3; binding 1; INSERT guards reread Source/home 2 and original barrier/floor 3 in two inner statements. At most two inserted rows |
| Invalidate | 8 | 7 | Source/home 2; control INSERT + FK 2; control lock 1; revision/quarantine UPDATE 1; control INSERT guard rereads Source/home 2 in one inner statement, including conflicts. Same requested generation is idempotent; no fanout |
| Native current locator | 9 | 1 | Four inner table statements: Source/home 2, control 1, root/floor 3, obligation/closure/native consumption 3. No writes |
| Prepare | 9 | 4 | Native locator's four inner table statements, plus BEGIN/settings/COMMIT |
| Verify in caller transaction | 9 | 3 | Same four inner statements plus xid assignment and live-xid comparison; caller funds its transaction controls |
| Publish, native portion | 44 | 19 | Full register 17/9 including its two inner registration guards, then released Auth producer, then final native transaction 27/10. Final Source/home 2, binding 1, root 3, custody 1, consumption 1, closure INSERT + FK 2 + insert guard 8, current locator 9; adds four inner statements each for guard and locator |
| Closure INSERT guard | 8 | within INSERT | Four inner table statements: Source/home 2, control 1, root/floor 3, custody/native consumption 2; no Auth I/O or writes |
| Shared-history verify Auth addition | 9 | 1 | Same-home locator, four inner statements; a different job home refuses before the call; original History work is unchanged |
| Shared-history ACK Auth gate | 11 | 2 | Exact job/registry 2 then current locator 9/four inner statements; removes the historical Auth-proof join; caller retains transaction/final ACK costs |
| Fence consumer current check | 12 | 1 | Exact barrier, obligation and selected receipt 3 plus native locator 9/four inner statements. Add the historical release probes below for a prior fence. |
| Fence DELETE guard | 13 | caller's DELETE | Selected old row 1 plus the same 12 current-custody keys. Repeat the historical release probes for a prior fence. |

A historical check adds one release pair, fence and obligation, then two original receipt,
event and effects-checkpoint lookups, one open-consumer prefix per event and up to three
terminal effect keys. Final release rechecks the pair and both root keys. The pair cascades
only on that original receipt's deletion.

Read/registration/invalidation/preparation/publication share the caller's absolute
deadline, SQL statement/lock timeouts and bounded pool wait. Publication releases
registration before the Auth factory and releases Auth before its final native
transaction. Its complete bound is the native portion above PLUS the actual Auth
factory below. The factory also repeats a full native registration (17 keys/9
client statements) before creating local work; thus publication without a native
page totals 61 native key visits/28 native client statements, plus 17 Auth key
visits/38 Auth client statements. If a native page is reached, add its original
engine/Kind fence bounds, that fence's receiving begin (5 Auth keys/18 client
statements plus native registration 17/9), and its terminal callback (3 Auth
keys/one body statement). Every invocation pays again. No cost from an identity
original or another child is reused. Physical custody remains unverified and is never assigned an assumed fixed foreign cost. Operational restore
evidence is separately required; these local bounds establish neither custody nor deployment readiness.

## Auth obligation discovery

`createAuthBindings` directly composes `createAuthErasureObligationBindings(pool)`.
The dependency-free literal types live in
[`packages/auth-contract/src/auth-erasure-obligations.ts`](../../../../packages/auth-contract/src/auth-erasure-obligations.ts). This fixed Auth capability
accepts no actor, participant, HTTP proof or cleanup acknowledgement. The original
barrier/source readers and their proof phases retain their existing ABI and meaning.

The deferred native `access.erasure` producer captures the immutable route, account,
version and exact PostgreSQL T together with the native tombstone receipt's original
`minimum_authn_epoch`. Both commit atomically; later floors cannot replace that
captured floor. All producers, including older native lifecycle callers, pass the
same trigger. Each partition's native source owns a monotonic ordinal and retained
index. The existing `core.partition` writer lock orders admission, bootstrap and
cut capture; erasure does not take a global counter or mutex.

A replayable cut ID locates a native header. Pages visit partitions 0–4095 in order,
one per call, and retain each immutable high-water row at Source. Callers carry only
`{partition,afterOrdinal}`. Bootstrap drains at most 48 preinstallation roots per
call through the partial index of unindexed erasures, never living accounts. This
installation-only walk uses the erasure primary key; the delivered feed always
seeks its native ordinal. The retained native tombstone receipt supplies historical
floor evidence. Missing/ambiguous original receipts remain permanent pending
obligations, including their original tuple. Current floors and Auth `accepted_at`
are never substitutes. Initializing, empty and exhausted pages alone prove nothing.
No cut partition is sealed while a missing original floor remains.

Every request has an explicit absolute deadline, including connection queueing,
statement and lock waits. Pages contain at most 48 obligations, each at most 1 KiB,
and at most 64 KiB overall. Point reads recheck the exact root and terminal/fenced
account under current native ownership. Cut verification reads one retained
partition, rechecks source generation, owner, epoch, position and live head, and
reports current only after all 4096 partitions have native seals. Auth must retain
its own consumed cursors and verify every partition; no header is Source proof.
New committed erasures necessarily enter the same producer/feed before becoming
visible. A later head invalidates current verification without changing an old cut;
finite-only consumers reconcile a new cut to consume that tail. The additive live
handoff below retains the original cut while enrolling its native tail. Ordinary current
sign-in still checks Access's live account fence, including during restore admission cutover.

Source generation/ownership epoch and inventory/producer versions are independent
of account barrier versions. A missing, moved, fenced or changed-epoch source stays
pending; current native deletion still captures its original obligation under the
current home fence. Lineage recovery cannot relabel retained source rows or reset
completed roots. The port assumes the independently current Access source required by the
Auth custody contract. It does not certify recovery of an older Access database,
physical backup/restore lineage, external receiving closure, Auth native replay,
consent due evidence or final cleanup. Those authorities remain with their owners;
this native discovery feed cannot release an isolated restore by itself.

## Native Auth live obligation handoff

The additive `authErasureLiveReceiver` trusted composition option on `createAuthBindings`
mounts the closed `AuthErasureLivePorts` from
[`packages/auth-contract/src/auth-erasure-live.ts`](../../../../packages/auth-contract/src/auth-erasure-live.ts), implemented by
`createAuthErasureLiveBindings(pool, receiver)`. Composition supplies the actual restored
Auth generation, verified database identity, inventory entry/version and original cut ID.
The four receiver identifiers retain Auth inventory's nonempty string format (at most
1 KiB each); its inventory version is independent of the native feed version.
These immutable binding values are data, never a certificate of physical receiving or
restore admission. Existing callers and finite obligation ports keep their original meaning.

`armAuthErasureLivePartition` arms one already sealed original cut partition. It takes
exactly the native `core.partition` writer lock used by tombstone capture, checks the
original source generation/epoch/owner/position and persists the receiver, subscription
and enrollment before committing. The subscription records both the original cut high
water and the immutable arm high water. Obligations committed between those frontiers
are already in the permanent original ordinal feed; later obligations advance a durable
partition enrollment frontier through an `AFTER INSERT` trigger in the same transaction
as original native capture. There is no receiver fanout at append, account enumeration,
account cursor, global cut update or lock across partitions. Failed transactions roll
back the tombstone, original receipt, feed and enrollment together. Exact retries retain
the original subscription; changing any receiver binding for that cut refuses, including
when arming a different partition.

`readAuthErasureLivePage` begins at the original cut high water and seeks native ordinals
in that same feed. It returns at most 48 original tuples, each at most 1 KiB, and at most
64 KiB overall. `next` stays on the same partition even at `tail-end`; it is never an ACK,
consumption proof or instruction to discard tail. A pending original floor retains its
exact tuple and the continuation stops before the first pending item. Missing receiver
composition leaves all native obligations retained. There is no tail deletion operation.

`verifyAuthErasureLivePartition` rechecks the actual current native writer lineage,
retained original cut, exact receiver, immutable subscription and transactionally
maintained late enrollment. It can stay current as the native head advances because
that advancement is enrolled durably, rather than because a snapshot or current maximum
was observed. Verification and arm are per partition; other partitions can continue
while one source is unavailable. An epoch/owner change keeps the old provenance pending,
including when genuine native confirmations continue. Enrollment records that mismatch
without stopping ordinary native deletion; it cannot automatically repin or reset an old
lineage. A native lineage handoff remains the source owner's responsibility.

[`test/access/auth-erasure-live.test.ts`](../../test/access/auth-erasure-live.test.ts) covers cut/arm/append races, retry, page bounds,
continued tail after EOF, source lineage changes, partition independence, transaction
rollback and precise unknown-floor pending. The additional
[`test/access/auth-erasure-live-binding.test.ts`](../../test/access/auth-erasure-live-binding.test.ts) covers conflicting cross-partition receiver
composition, atomic refusal, immutable composition capture and absence of an uncomposed
live capability. These ports supply Source enrollment only.
Auth owns its database, consumed checkpoints, maintenance and gate. External receiving,
backup/tail custody, replay/restore admission and final erasure ACK remain unproven by
this subscription and require their existing owning evidence.

## Auth-dependent authorization witnesses

Retire only consumed own-human credential approvals, consumed session or narrowed credential openings
for the erased subject, and that subject's credential floors, in the actual account/source native partition, after
both historical copy completion and independently current receiving custody; keep all other consumers pending.

[`erasure-auth-consumers.ts`](erasure-auth-consumers.ts) prepares the original opaque `CurrentAuthReceivingClosure` with every checkout
released before the purge transaction. The existing native engine still locks progress, validates the saved raw
page, and checks every selected row before its first mutation. The consumer locks each full source key and calls
`verifyCurrentAuthReceivingClosure` in that transaction. `auth_consumer_retirement_ready` additionally checks the
selected role, exact saved page key, immutable erasure root and actual same-partition binding. The destructive
DELETE repeats this native predicate against its actual source row. Both calls lock the original current closure
and matching `copies-erased` phase through COMMIT. Absence and the destructive checkpoint still commit together;
scheduling positions, page bounds and blocked-page rotation are unchanged. There is no caller readiness flag,
Auth database read under a source checkout, foreign-home proof or participant acknowledgement.

Own-human credential approvals have a closed subject/purpose descriptor. Session openings and narrowed
credential-management openings are inputs to the subject's Auth session, consent or credential consumers. Complete
subject custody closes those readers; erasing only a surviving subject's operator, acting human or delegate does
not. Other approvals can precede registration, membership, deletion or other native business effects and retain
`approval-consumer-proof-unavailable`. Unconsumed openings, unsupported bindings and surviving subjects retain
`opening-consumer-proof-unavailable`; unavailable floor custody retains `credential-consumer-proof-unavailable`.
The original source bytes, keys, current authorization and ordinary approval/credential replay semantics remain
intact until the exact prerequisite holds. No source metadata is recreated.

The later Auth-local `copies-erased` publication requires native role/phase coverage, the original consent cutoff,
real source discharge and actual SDK writer retirement plus physical copy absence. Its account/version/T alone
cannot distinguish a restored Auth image retaining a historical publication. The integrated original receiving
reader now supplies released preparation and same-transaction verification of database identity, incarnation,
restore generation, Source ownership and writer/custody fences. An early `native-consumed` phase or a historical
`copies-erased` row alone never permits these deletions, including after receiving quarantine or replacement.

Require independent physical custody evidence under
[Current Auth receiving controls](#current-auth-receiving-controls). Retained guards return null for unavailable
inputs and preserve each witness's existing consumer reason. Registration alone cannot establish custody.

Each selected key adds only fixed primary-key probes: selected source; native progress, root and saved discovery
page; original current locator (nine keyed visits); and the historical copy phase. Preparation adds one root read
and the original released locator once per nonempty same-home page. Verification adds the original three client
statements per present key; readiness and DELETE each repeat the fixed native locator and manifest checks. This is
O(k log N) for the original k <= 100, with no account-global collection, history scan or changed raw-page allowance.
[Auth consumer cases](../../../auth/test/erasure-native-consumers.test.ts) require current receiving
preparation before purge and refuse mismatched barriers.

[Native completion](erasure-native.ts) stores `native_complete_at` outside DBOS. Check
`shared-history-producer` separately for Access receipts, outbox events and actual DBOS copies.
The marker never calls `acknowledgeErasure`. Access and shared history remain pending in `readErasureStatus`
until their independent obligations close. Native readiness does not depend on the final shared-history or
Auth acknowledgement.

[Access completion](cleanup-contract.md#confirm-the-access-participant) acknowledges only Access.
For receipts, outbox events and DBOS copies confirm the separate shared-history result. Neither the
shared-history nor the final Auth acknowledgement is an early native readiness condition.
