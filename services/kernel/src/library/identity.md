# Identity and owner ordering

[Library](README.md)

Use Semantic’s scoped capture to relate originals. Use the owner sequence to order Library state changes. A timestamp cannot stand in for either.

## Native identity participant prerequisites

The [Semantic contract](../semantic/docs/identity-participants.md#complete-library-canonical-coverage-under-the-fixed-participant)
owns the fixed participant protocol. The following inventory identifies existing native seams and their missing
custody; it defines no replacement writer or completion interface.

| Existing producer | Native boundary still required |
| --- | --- |
| `collection-source-native.ts:readNativeCollectionRawPage` | Member, entry, label, session, copy and selected explicit COMPLETE output ranges exist. Built-in public and frozen reads use the sealed capture above. Structural identity mutation still requires owner-qualified receiving for affected scopes. |
| `canonical-source-bounds.ts` closed plan consumed by store, Work and receiving getters | Indexed generation/reference/head storage supports bounded repair and publication under source fences and committed scoped observations. The default worker captures complete native dependencies; absent Semantic scope/public capture remains unavailable. Table absence or emptiness cannot establish coverage. |
| `follow-store.ts:applyFollow`, `readFollow`, `pageFollows` | `follow-identity.ts` now has bounded original-to-follower discovery and owner-local pair/support/total/outgoing/fence mutations; `follow_count_source_identity` indexes negative and positive source rows by target. Semantic still must drive saved changes, route owner/target handoffs and reconcile a closed follow receipt. |
| `owner-fact-version.ts:readOwnerFactVersion` and native entry/copy/session/label stores | `owner_identity_candidate_support` and `owner_identity_candidate` now retain structural source/fact locators and bounded candidate pages recompute live state with highest `owner_write_seq`. Birth/late-writer enrollment and integration into canonical generation rebuild/readback still belong to Source and the owner query. |

Semantic's installed `identity-receiving-effects.ts` now supplies the distinct receiving family. The original-home
structural gate and ordinary published follow-count gate retain their existing meanings. Independent owner effects
use `prepareIdentityReceivingEffect`, `lookupIdentityReceivingEffect`, same-transaction `admitHomeEffect` and
`recordIdentityReceivingEffect`, followed by released-home `reconcileIdentityReceivingEffect`. These APIs are used
by the receiver below; they do not replace native Source capture/hold or the independent control receipt.

`identity-epoch-participant.ts:stepLibraryIdentityEpoch` retains the exact fixed step ABI. Unknown, PREPARING,
cancelling and cancelled jobs are refused before Library effects. Complete receipt replay releases the read home
before Store reconciliation. `createLibraryIdentityEpochReceiver({pool})` is the exact default binding for the
Source owner: `advanceScope(key, after, context)` reads one prepaid sealed-manifest page at limit 1 and enrolls only
operations reread from that manifest; `step(job, context)` applies at most one queued receiver effect and returns
an explicit pending proof state. An unexhausted scope, unresolved owner handoff or missing follow closure keeps
completion pending.
The empty-directory path requires the committed first-and-final pre-arm page for every input generation and a
16-route check for building plans, affected members and selected, held or frozen outputs in the completion
command. A lost completion response recovers the same native step after rechecking the locked admission cut. Nonempty scopes require
Semantic to compose and independently reconcile the Source, owner, follow and six-driver receipts.

The Source owner can call `prepareLibraryIdentitySourceInvalidation(pool, selection)` using the existing
`IdentityReceivingSelection`, or recover a retained receiving locator with
`registerLibraryIdentitySourceInvalidation(pool, effect)`. It can call the fixed receiver's `advanceScope` for a
sealed six-driver plan. The Source must persist/retry either handoff: a crash between Semantic preparation and
local queue registration leaves the already registered expected effect pending.
The owned scope namespace is `library.identity.source.<role>.invalidate`, with roles member, entry, label,
session, copy and output. These scopes mean only basis invalidation; they do not acknowledge OLD withdrawal,
NEW addition, first-apply closure, whole-role rebuild, target fences or completed public output. The Source reader
must resolve each exact scope/disposition/effect key from its committed manifest, not infer it from selection JSON.
Its immutable source ID is the actual Collection ID for this handler. An absent canonical state is unavailable.

In the same admitted native receiving transaction, the handler locks the actual source and active owner account,
retains both working/ready generation bases, clears both ready/build pointers and checkpoints, marks mapping pending,
and registers structural `(original,source,incarnation,role)` existence. A sealed native role operation also applies
an idempotent owner candidate support delta, keyed by source incarnation and native fact. Each private role checks
the exact original fact before adding support. For a new logical Everything plan, the raw Label cursor and
manifest keep the label ID, and serving references and candidate support use the native assignment ID.
An exact deleted assignment with no occurrence ID has a separate generation-owned negative witness.
It participates in the bounded owner fold and never supplies candidate support. An unidentified live assignment
keeps the plan pending for the Label owner's bounded reservation cutover. Pre-cutover held seals retain their
receiving custody and are ineligible for publication staging. Admission cancellation applies while the job is
PREPARING. A sealed PENDING plan requires a Semantic control disposition of its existing effects and hold before
a fresh plan can take custody. Only an identified
assignment with its own live parent supplies support. Ordered Entry clears retain
their reduction evidence. Candidate reads recheck live original truth and the current
`owner_write_seq` winner. Facts, original IDs, pins, sessions, copies, values and
write sequences remain untouched. The receiving effect/frontier and these local changes commit atomically. Replays
resolve that receipt before mutation, so a lost response cannot invalidate a newer build. Source/receiving/control
custody precedes queue completion. The partial pending index selects one raw work key without scanning completed
history, including lower-key registrations arriving behind previous work.

The installed `native-source-custody.ts:createNativeLibrarySourceCustody` supplies bounded `capturePage`,
`finishCapture`, same-CommandTransaction/native-T `readAndHold` and `releaseHold`. Semantic's receiving record
retains the capture identity/receipt and exact hold. The Library queue accepts only same-home account/source/
receiving/control work, under the actual account barrier; foreign homes are retained as precise owner handoffs and
public/frozen outputs remain owner-qualified work. The Source adapter must invoke the receiver inside its existing
live maintenance frame and carry its opaque prepaid context through all pages. Ordinary destination disposition is
separate from identity hold release. Library receives that live frame as an injected `LibrarySourceFrame` accessor
(`libraryWork(pool, token, deadline)`) in `createLibraryIdentityEpochReceiver` and `createLibraryIdentityNativePlanner`;
the participant never imports the frame module, so the adapter index keeps only type re-exports and adds no value cycle.

Custody uses the live caller frame for SQL reservations and holds COMMIT and ROLLBACK before checkout.
Closed statement counts and literal maxima enforce the static operation bound. Explicit-output custody fixtures
grant the OWNER presence reads: `library_entry:read`, `progress_session:read` and `copy:read`.

Stage order inside one frame call (`stepLibraryIdentityEpochWithSource`): native receiving effects, then source
scopes, then one follow page, then ordinary logical owner readback, then one canonical store call, then handoff and
closure reporting. A follow
obligation rides on the FIRST native OLD, NEW or first-apply row per (job, original, disposition); its cursor is the
row's `follow_partition`/`follow_after`, and it reads its terminals from `identity_scope_effect.operation.change`.
Each canonical store call receives the lesser of the frame's remaining allowance and its declared per-call ceiling,
then settles the usage the store returns. The ordinary Source writer checks blocking identity plan custody while it
locks the affected generation for reuse, repair, replacement or publication. The step reports `closed` only when
every stage closes; a foreign follower is recorded as an
owner handoff with its target in the locator, and it never blocks supported account-backed follows.

For logical Everything, ordinary maintenance advances one `(canonical, original)` from the sealed generation
per call. The existing Source scope row retains the current group's highest ordered entry or clear and a digest of
completed groups. The Source, admitted job and committed seal are checked in the transaction that advances the
cursor. Unsequenced state, a live winner without a pin and a lost Source fence leave the cursor pending. A second
bounded pass over the exact sealed references checks each original through `readOwnerOriginalTruth`, including
current label parents, and recomputes the ordered winner digest with `currentOwnerState`. It records a match under
the same working generation and native seal. A folded nonempty generation still holds canonical publication for
that Collection until completeness, receiving custody, and publication proof close. Other eligible Collections
can continue their canonical repairs while the fixed participant remains pending.

After a match, ordinary maintenance can stage the logical generation's exact publication basis once Semantic's
committed scope finish and current ready capture resolve through its native receipt reader. It locks that receipt
and compares the exact generation seal. The same command independently proves the copied job-home pre-arm page for
the finished Source ticket and saves its input generation, directory sequence and copy transaction. A later turn
repeats those native checks and reads the stage through the committed Core transaction before recording readback.
This evidence stays attached
to the held scope. It supplies the generation and capture basis for publication, while the serving head and the fixed
participant still require complete all-role coverage.

The existing canonical Source sweep offers this operation to the exact logical Collection at its saved cursor,
including clear-only owners with an active stage. Selection starts at the unique working generation and checks
its exact sealed plan and pending job reservation. Retained terminal and superseded plans remain available for
custody. When staging makes no progress, the sweep runs ordinary repair for that Collection before advancing.

For a nonempty admission, the ordinary receiver validates one copied sequence
per turn in the existing Library step's `more` state. The committed cursor binds the admitted input generations,
checks contiguous pages and the exact final empty receipt for each input, and folds their immutable native copy
receipts into a digest. Each checkpoint also names the same copy locator as the individual Source stage by digest.
For a job with foreign input homes, the receiver releases the job home before reading one input's claimed native
directory and page. The input read refuses moved, released or mismatched custody. The receiver then returns to
the job home, compares the selected cursor and admission seal, and checks the exact copied disposition and Source
receipts before committing. The checkpoint retains what the input owner proved at observation time.
At the last mixed-home page, the receiver reopens the exact terminal receipt of each admitted input and
compares their job-home copies in the same closing turn. The final checkpoint retains an ordered confirmation
digest. Earlier seven-field checkpoints remain valid inventory, including those with no closing confirmation.
The final cursor represents directory inventory. For a foreign logical Everything Source, scheduled scoped repair
can separately resolve its active unsafe preparation, the pending job's exact committed copy, and the original
directory owner's claimed ticket. It releases each snapshot, rereads the job copy, then holds the Source preparation
again in the Library planner's owner command alongside the complete current RAW capture, account and Collection
fences. The Source progress row retains the digest and native transaction of that exact pending claim. The
planner can then build one private RAW key per turn in the normal working generation. It checks the original at each
admitted input generation, including the old generation retained by Mapping after header turnover, and reads the
native Mapping transaction for an affected original. For an unaffected original, it repeats the released Source
and published control observations and applies Semantic's normal mapping classifier. The Source owner rechecks
the copied job claim, complete capture, generation and exact plan frontier before committing that key and its
mapping evidence digest. The working generation stays held by the exact local Source attempt. After RAW
exhaustion, an independent bounded traversal starts again from the original retained OLD and RAW sources.
It compares each remapped key and its exact expected effects and reference or Label absence, then matches the
complete frontier. The Source home commits the matching readback, manifest seal and native transaction together.
The native page reader rechecks the pending claim and reads only the exact committed matching seal.
For a foreign Source, each receiving binding retains a digest of that seal. Source progress keeps the original
prepared claim and its native transaction even as the per-effect cursor advances. A Source turn checks the exact
applied receipt, its job-home custody and the live Source seal before advancing, including after the effect's
individual capture hold has been released. The finished Source keeps the exact private generation under native
custody. Job-home queue completion, serving and the fixed participant still require their own native role proofs.

Semantic's prepaid Source schedule must reserve inclusive `WorkDimensions` for each planner, discovery,
verification and transitive operation, including retry, rollback and receiving/control custody. Each follow page
must fit the installed statement ceiling; refuse an original partition that cannot be fully funded before I/O.
Drive saved changes through first-apply and late-birth closure. The coordinator reconciles the fixed Library receipt
only after all six roles, canonical publication/readback, owner proof, follow partitions, and receiving/control
custody independently close. Empty queues and owner handoffs do not establish completion. Published undo also
requires the existing Mapping, Search and coordinator composition.

Retention inventory: `identity_epoch_participant_work` stores exact receiving locators at the account/control home;
`identity_epoch_participant_scope` stores source-plan cursor/exhaustion; `identity_epoch_participant_handoff` stores
unresolved owner locators; `identity_epoch_source_basis` retains detached source bases; `owner_identity_candidate*`
stores structural fact locators; and `owner_identity_scope` stores structural existence. Each has a bounded
partition-leading index; `follow_count_source_identity` leads by target and includes negative rows. Receiving native effect/frontier and control
custody remain in the existing Semantic ledgers, with their existing erasure-role/receipt obligations. Events contain
job locators only; no new DBOS payload, worker or workflow output is created. These private links and bases survive
uncertainty until actual irreversible Source/receiving/control closure, never timeout or local count exhaustion.
Library's erasure probe now names all three stores, and its missing-custody inventory prevents an ACK while their
minimizer/late-item handoff is absent. Inherited job subject/operator-role locators for these Library copies also remain unbound;
the owner-prefix probes do not certify absence for those other roles. Neither local invalidation nor Semantic
reference exhaustion proves erasure.

Cost: one exact registered work key, native source/account/gate/receipt points, one source-state mutation and one
structural directory point per step; zero original fact enumeration, engine calls or history scans. Existing
command/callback/Source hold/control ACK/replay work and all retained copies remain charged to shared limits.
Frozen refusal, positive reversal, and six-driver custody and growth acceptance remain required.

## Native owner state-write sequencing

[Owner state-write order](../../../../docs/capabilities/library/records.md#owner-state-write-order) owns the rule. Entry
create/update, physical clear and Undo restore must increment one per-account counter in the owner's partition,
using `UPDATE ... SET seq=seq+1 RETURNING seq` in the same authorized transaction as the fact, receipt, source hooks
and outbox. Initialization is part of the first authorized write, never GET. Live entries store the result as private
`owner_write_seq`; clear stores its new sequence in `entry_clear` in the same transaction as physical deletion,
archive retention and receipt. All of an owner's state writes share that partition and total order, with contention only among that
owner's state writes. Do not derive this order from a global coordinator, clock/UUID sorting, max of unrelated
per-slot revisions or an executor hook.

Native receipt replay skips allocation. Failed/denied/CAS-stale/expired/occupied operations roll back counter changes
with the fact; branded `noEffect` cannot persist a counter update. Successful state-setting writes allocate even if
their value equals another row. Use native bigint for counter and stored sequence, no Number truncation, reset,
wrap or client-selected value; overflow explicitly aborts the write. Physical payload purge and derived repair
allocate nothing. Epoch maintenance consumes `owner_write_seq` and re-keys only derived indexes, never originals.
The counter is private ordering data, never permission, an account lifecycle generation, a membership witness store
or a disclosed aggregate.

The delivered [`allocateOwnerWriteSeq` contract](owner-write-sequence.md) owns the live-execute, same-owner allocator,
private counter/columns and integrated native set/clear/Undo callers on that same authorized command, including the
original-keyed clear register. Null is legacy/unsequenced, with no default/backfill.
Bounded legacy NULL migration/cutover/readiness, epoch consumer and complete terminal/shared-custody cleanup remain separate producers. Existing unsequenced values must not be ordered by dates, transaction UUIDs, source-type positions or fabricated zero.
The [native cutover plan](../../../../docs/capabilities/library/owner-observations.md#sequencing-cutover-bounded-cuts-and-native-proof)
requires complete authoritative native state-write evidence, exact verified locators and bounded live-write cutover,
or explicit real owner reassertion. Affected winner/NOT-state/Continue state stays unready; independent complete
original/presence/label/session/holding paths need not all wait. Fresh supported writers must set real sequences
before canonical readiness. Unknown chronology is a required producer gap, not a permanent launch exception.

The distinct delivered [`readOwnerFactVersion` ABI](owner-fact-version.md) reads one exact owner head in the caller's
native snapshot. Its bigint result is private invalidation metadata; `null` means unbuilt, never zero or ready absence.
It provides no authorization, bootstrap, identity-epoch or whole-query coverage proof. Full changed-row UPDATE hooks
are integrated for entries, copies, sessions, label assignments and label parents. Each actual row change, including
a separate sequence stamp, pays automatic trigger work; genuine no-change updates do not. Never disable coverage or
add a manual duplicate head increment. Multiple row changes can advance the head repeatedly while the state-write
allocator increments once per successful state write. Complete owner indexes/plans and canonical/source/Content
version integration remain required under [owner predicates](../../../../docs/capabilities/library/owner-queries.md).
