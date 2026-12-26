# Baseline enrollment receiving

`beginPublicFilterCoverageBaseline` pins the original registration generation before native home enrollment.
Each Access enrollment commits under its own writer-home locks and retains the compiler-key frontier, creation pin
and complete original receipt. The receiver verifies the exact committed receipt, active home epoch and creation
checkpoint for each home in a bounded page. It releases that read checkout before locking the Search registration.
Only the verified contiguous prefix is eligible for adoption.

The registration transaction retains the original predecessor and root per home and advances the receiver and
Source cursors once per page. The guards check the bounded chain from each old root to the new root. Source also
checks that every bootstrap account in a multi-home advance is present. Both cursors commit with all the page's
rows. An interrupted page can replay its committed Access receipts. A receiver that was one home ahead during
legacy single-home adoption reuses its original root. Empty homes still owe the original repair ACK.

Binding and receipt fields are copied before checkout. They must be own data fields on plain objects. Accessors,
proxies, coercible positions and out-of-domain scalars are refused before native work. The database proof and receiver
use the same snapshot.

## Cold Subject enrollment ranges

The version 1 native preparation input accepts at most four ordered, disjoint ranges on one funded offer for a
pinned, unpublished Subject job. Complete home enrollment rows and creation checkpoints are the durable range
evidence. Recovery reconstructs the same digest from those original rows, including for empty homes. No duplicate
payload needs a separate retention lifetime. Parallel preparation only enrolls the compiler keys and verifies
their committed receipts. It leaves the Search and Source cursors untouched.

The first Search page prepares two disjoint ranges in one Source call. Later pages can prepare one funded
Access group while the preceding page adopts. Each page pays for both retained binding reads and one adoption.
The Subject scan uses only a committed prefix. A failed predecessor leaves later original receipts available for
replay. Adoption rereads the whole batch under the native owner and checkpoint locks, verifies each range
digest against its own slice, and binds the existing Source and Search prefix to the same job, bootstrap,
definition, registration generation and incarnation. A gap returns pending. An overlapping retry appends only the
unadopted suffix with its original predecessors. The ordinary path can consume the same home receipts.
Observation, repair, ACK and serving use their existing authority checks.

### Cold Subject enrollment preparation and adoption

- Touches: Original registration and Source binding, Access writer-home enrollment and compiler edges, then the
  keyed home receipt and creation checkpoint. Adoption also writes the existing receiver baseline and both cursors.
- Bound: One offer reserves aggregate inputs and bytes before dispatch. Preparation reserves 24 fixed inputs plus
  26 inputs per home and two per compiler key per home, including a rejected fresh group probe and single-home
  fallback. Batched adoption reserves 24 fixed and 20 inputs per home. The combined worker path charges the
  shared definition and bootstrap reads once. Lookahead reserves another 16 inputs and 64 KiB for its second
  binding read. At most one lookahead page prepares alongside one ordered adoption.
- Growth check: The focused native enrollment fixture holds one predecessor, reads the later committed home from
  a second connection, and checks the unchanged prefix, batch rejection on digest or epoch drift, recovery and
  ordinary continuation.
  It records input keys, statements and bytes for the prepared pair.

## Shared subscription design

Cold Source preparation opens a versioned retention hold for the native creation and privacy streams
before sampling any home. It registers the definition's keys once and persists a gapless cover of original home
cuts in bounded immutable pages. Core cleanup honors outstanding holds. Privacy maintenance owns disposition
of each captured interval, and the receiver independently verifies the native evidence before its ACK.
Each persisted preparation retains its original protocol.

### Core retention boundary

On a co-located installation, the offline `core.enable_subject_retention_v1()` checks all 4096 active
homes under the placement lock. The migration starts in legacy mode. Enabling the Core guard makes
missing cleanup permission pending. Search admission still requires the privacy and receiver protocols.

At home 0, commit `core.open_subject_subscription_v1(job, bootstrap)` before taking the first cut.
Its returned `birth` identifies the original job, Source configuration, definition, meaning, consumer,
target generation, incarnation and at most 64 canonical compiler keys (16 KiB together). Privacy captures `core.subject_membership_revision_v1()` in the interval
transaction. It checks store and registration lineage and holds the membership and restore locks until commit. Seek `core.subject_subscription_key_v1(input_key,birth)`
through that revision and resolve each birth in `core.subject_subscription_v1`. A key captured before
birth belongs to the later subscriber's original population.

`core.capture_subject_retention_page_v1(birth, first_home, end_home)` persists the next half-open interval
of 1–32 homes. Each ordered entry binds home, epoch, home generation and the command and privacy positions
as decimal strings. Retrying the original interval checks current lineage and returns its original cuts.
Source must bind its Access revisions and enqueue carry to the same snapshot before using a page for enrollment.

Maintenance calls `core.advance_subject_cleanup_v1(home)`. A call examines at most 32 births under the
membership revision. An unresolved home returns pending. Each issued pair of inclusive positions is capped
by original cuts and native legacy pins. A live privacy key holds both grants at the previous issued
positions until its interval is accounted for. The local mutation checks the grant, both finite heads, restore
generation, physical store and home lineage. The guard covers the outbox, privacy log and the write-basis
transaction/epoch/position join. Acting-human provenance can still be cleared independently. A restore or
placement fence invalidates the grant. Distributed placements require routed owner coordination before admission.
Memberships and pages remain immutable through delivery and ACK. Closing them requires the future native
retirement proof covering outstanding fanout, readers, copies and repairs.

The native two-home fixture measured the following PostgreSQL user-table tuple visits and writes
with seven compiler keys. Each operation below is one SQL call. The write count excludes row locks,
index maintenance and WAL. Tuple visits exclude empty seeks and system catalogs. The guarded outbox update includes its local retention trigger.

| Operation                                   | Tuple visits | Row writes |
| ------------------------------------------- | -----------: | ---------: |
| Open membership / resolve original on retry |      16 / 16 |      9 / 0 |
| Capture two homes / recover original page   |      25 / 29 |      1 / 0 |
| Issue permit before membership birth        |            7 |          1 |
| Request permit for unresolved home          |            8 |          0 |
| Issue permit at saved base / repeat         |      10 / 11 |      1 / 0 |
| Minimize one permitted / held outbox slot   |       23 / 7 |      1 / 0 |

The ordinary create and hide each appended two original event slots and one write basis. Hide added one
privacy-log entry. Both commands recorded zero scans and zero writes on the retention tables. The added
legacy minimum indexes track checkpoint position and home enrollment position on their respective paths.

### Source and Access preparation on the shared hold

`openHeldSubjectPreparation` takes the cold job and its original bootstrap UUID. Under the publication
lock it opens the Core membership and reserves the ordinary prepared Source request in one transaction.
A different bootstrap or a previously started preparation fails admission. Source pins this version by
membership birth. Production admission remains with the publication owner.

`semantic.capture_subject_access_page_v1(birth, first_home, end_home)` captures the Core and Access
pages together. It holds the Account population rows through commit and reads the Account revision,
claim revision and original Account-domain enqueue for each native cut. An existing Core page without
its Access companion cannot acquire a later Access observation. The single-home reader
`semantic.subject_access_cut_v1(bootstrap, home)` returns the original tuple and current heads only
under the original membership, definition, registration, store and active owner. The Subject path reads
Account metadata while enumerating only Subject originals.

A committed page admits Source inventory by route and original ID, including hidden and redirected rows.
Each step reads at most 32 keys plus a lookahead. Source captures finite command ends after inventory or
closes a fresh empty inventory and unchanged command interval together. The creation reader walks every outbox slot through those ends, including unrelated
events. The saved envelopes carry the owner epoch, event ID, position, sequence, count, type, original
subject, payload digest and native write-basis transaction where present. The page receipt binds the home
generation and both stream bases. An uncertain commit reopens the same birth, interval and ordinal.

For a job with an explicit held preparation, the ordinary publication step consumes these original IDs
and positions through its writer and physical generation comparison. Only a successful comparison and a
fresh check of the page can advance the Source reconciliation cursor. A fresh capture commits before the same
turn seeks the first original key. When a step has no writer obligations, its evidence and cursor
advance share the transaction that checked every home. A fresh
inventory with writer obligations leaves its ordinal for the next funded comparison. For an empty interval,
Search can adopt the committed cut before Source starts its inventory. Source verifies that independent
receiver transaction and closes the interval when every command head still equals its original base.
Occupied and advanced intervals keep the separate finite-window step after inventory commit. Changes after its finite end belong to the subsequent
publication revalidation and held traversal. The physical fixture checks
the pending writer, the settled resident Book, the withdrawn Book and continuation into a fresh page.
[PostgreSQL and OpenSearch fixture](../../test/semantic/public-filter-held-publication.test.ts)

Privacy fanout resolves the membership's original home with `subject_access_cut_v1`. A missing page stays
pending. The saved privacy base distinguishes original inventory from later delivery. The privacy owner
compares stored log epochs and records the shared interval disposition before clearing its live key.
The receiver owns adoption and ACK. The publication owner owns the fence, alias and activation, and
retirement owns release of the original membership and pages.

A visitor using [another population's proof](public-filter-coverage-population.sql) keeps the exact
compiler keys for the requested child. Price the live pending check on the distinct union of the
child, publication and any required catalogue expansion. When the publisher covers all keys,
reuse its immutable vector directly. Only a verified withdrawal covering the complete set can
remove this pending charge. The 64 fixed inputs do not include that variable work. An unverified
ten-key name request on a fourteen-key publication costs at least 78 inputs per role. With
230 subjects on 230 homes, no baseline shortcuts and no other variable cost, the FINAL gate
would require 64 + 14 + 3 + 2 × 230 + 2 × 230 = 1,001 inputs. Refuse it before reading the
selected rows. The [role regression](../../test/semantic/public-filter-population-lifetime.test.ts)
uses the smaller ordinary request and checks that a changed child is still rejected.

### Live Feed windows

A continuation changes the exact Discovery request. For a fresh descending ID or scored Feed
window, only the population lookup may ignore the validated sort tuple and ID direction.
The child retains its original filter, compiled text, query order and cursor. An interior window
cannot supply a population. Source still compares release, incarnation, registered consumer,
kind set, dependencies and coverage keys, then rereads the current receiver and withdrawal gates.

A Home requiring About posts has a separate population for each placement scope. Both the
compiled Subject or mixed placement predicate and the selected About dependency must agree.
A plain visitor, a Subject-only visitor and a mixed visitor cannot borrow each other's publication.
Content resolves the selected post, language, revision and authorization on every live read.
These rules [leave Book views and terminal search unchanged](../../test/semantic/public-filter-source-binding.test.ts).

### Empty Book projections

Mixed Discovery and the original Subject publication with ordinary enrollment and acknowledgement
can prove up to 128 consecutive Books in a home have no public filter records to write. The
[Source query](public-filter-unselected-books.sql) starts at the first raw route and ID with one
lookahead. It requires the active release, owner, enrollment and privacy cut, a visible first
revision, ready selection, no active selections or redirects and a direct local identity with no
pending job. At the first unproved key, retain only the preceding verified prefix. The independent
reader requests that exact width and checks the lookahead again. Held and manifest publications
keep their own proofs.

An existing projection can stay in place when its route, release, revisions, terminal, owner,
source position and sole local privacy head agree with this observation. Reclamation or another
dependency requires ordinary projection. Bind the build ID, generation and source position to
the original receipt. A scan-only continuation has no allowance to open a new Book proof.

Reserve six ranges of 129 rows, 16 controls, 128 privacy probes and up to eight pairs of head
and reclamation checks. An incomplete home sample or more than eight relevant builds selects a
24-key page with exact identity-job and build lookups. Each original then costs at most six points
across five indexed probes. Both paths fit 942 points and 162 input keys per observation.

[Privacy baselines](public-filter-unselected-baselines.sql) are keyed by the original Subject. A
fresh write locks the same owner position and privacy head, then checks the original enrollment
before inserting missing keys. The independent reader reopens the exact raw range and requires those baselines. Its receipt
binds the ordered originals and lookahead, release and original enrollment. No replay may create a
missing baseline. An ambiguous write can restart from the retained key or original predecessor.
Account inventory, creation windows, receiver ACK, writer settlement and live disclosure still run.

A mixed worker keeps its scheduler lease only while the same repair job makes progress and the
original deadline has room for another turn. Every verified cursor remains durable. The worker
releases the lease for a changed locator or retry, and a lost delivery recovers from the expired
claim. [Interruption and changed keys](../../test/semantic/public-filter-unselected-books.test.ts)
and [delivery liveness](../../test/search/public-preparation-delivery-liveness.test.ts) exercise
these boundaries.

### Two-home Source preparation cost

The [interrupted Source fixture](../../test/semantic/public-filter-held-subject.test.ts) uses seven compiler keys, one resident Book and one initially empty home.
After the inventory connection is terminated, ordinary commands create and hide a Book behind its saved cursor.
The statement count includes Source transaction control. PostgreSQL user-table tuple visits and row writes
include the fixture’s native verification of each writer obligation during the cursor handoff. A rolled-back
in-flight Account update, stale compiler closure and deliberately torn outbox group exercise refusal separately.

| Phase                                         | Statements | Tuple visits | Row writes |
| --------------------------------------------- | ---------: | -----------: | ---------: |
| Open membership and reserve Source bootstrap  |          6 |           28 |         11 |
| Capture the two-home page                     |          1 |           54 |          2 |
| Scan original keys                            |          7 |           59 |          1 |
| Resolve original membership and bootstrap     |          4 |           19 |          0 |
| Resolve original page                         |          1 |           54 |          0 |
| Recover inventory after disconnect            |          5 |           61 |          0 |
| Advance Source cursor after inventory handoff |          7 |          124 |          1 |
| Save both finite creation ends                |          6 |           61 |          1 |
| Recover finite ends after a later append      |          5 |           71 |          0 |
| Advance Source cursor after window handoff    |          6 |           65 |          1 |
| Replay four creation and visibility slots     |          6 |           91 |          1 |
| Advance Source cursor after event handoff     |          6 |          151 |          1 |

### Shared Subject receiver pages

A cold job may explicitly select subscription protocol 1 with the terminal manifest ACK protocol.
The job and its producer membership commit together. Search pins the registration generation and derives its
own root from the original bootstrap and consumer. It reopens the committed Core and Access cut for each page
of at most 32 homes, preserving the Subject enqueue carry and the per-home receipt and predecessor. A fresh
page inserts one Search page and updates one Search cursor. Source checks that page on a separate transaction
and updates one cursor. A lost receiver reply resumes the same page. Ordinary job creation selects protocol 0.

During a batched cold delivery, capture starts at the accepted receiver edge and can continue while a
writer holds the Source cursor. Adjacent Core and Access pages commit together before inventory.
Each receiver page commits before Source accepts it. Acceptance and adoption of the following page
can share a transaction. Source inventories committed intervals together, compares occupied homes
through the ordinary writer, then reopens each page to advance the ordered prefix and save finite ends.
A retry starts with the outstanding original at the frontier before comparing later pages again.
An empty interval whose command heads still match its cut can save its complete window behind a waiting writer.
The frontier still visits those receipts in order. If a home advances during a writer comparison, an available
offer can reread that home's projection and settlement once, including its physical winner before advancing.
A window can close unrelated singleton commands in one or more homes with their original event and write-basis
evidence. Other groups continue through the saved event cursor. After the receiver seals, the Source lane
can finish any retained inventory or event ordinal against that same committed page.

After the original inventory and creation bridge finish, the first engine traversal uses the original command
position for untouched homes. A changed position still requires the existing writer comparison. Search compares
each verified creation window with its own page, the original Core and Access tuple, and the current owner.
The existing range parents, fenced repair settlement and independently committed manifest authorize Source's
terminal ACK. The held traversal, alias readback and observation retirement use their existing fences.

A held Subject repair can cover up to sixteen aligned 32-home cuts. Source seeks the first live Subject
and up to 97 positive command heads. It compares these heads against the immutable command bases in
their pages. A zero-base empty capture or the original complete, empty Source inventory binds each
page to its Core and Access cut. For each of at most 64 post-base positions, Source seeks two outbox slots
and the editorial basis. A complete, irrelevant singleton contributes its original identity, payload digest
and basis to the step digest. Every other group stays on the ordinary bridge.

The independent reader reopens the same pages, finite ends and event groups. A later append belongs to
the writer. Both scans together use a 640-input allowance within the existing 768-input repair reservation.
For N pages and K original membership keys, each anchor and page scan costs at most 34 + K + 5N inputs.
The producer pays for its ordered inventory seek, membership and positive heads with one cut lookup per
touched page. The reader looks up only the retained positive differences. Each captured position costs
three points per scan. A declined probe can leave a zero-home successor for a separately funded detailed
scan. A stale replay rechecks one page under its placement, privacy and cleanup authority before retrying.
Retained zero-base steps keep their original digest and replay protocol. Older nonzero pages without
the command-repair stamp use the detailed comparison.

Held repair processes other inventory and finite command windows in ordered intervals of 32 homes.
An empty raw Subject seek can close the contiguous prefix whose native outbox groups contain only
irrelevant single-slot events. Source and its independent reader compare the original positions, payload
digests and write bases. An original key, relevant command, missing slot or multi-slot group goes through
the existing projection or creation bridge. A saved execution resumes the ordering in its original receipt.

The Access page samples the revisions of the 32-home groups it intersects. Changes to Account population,
claims or their enqueue carry rotate the affected group revision in the writer transaction. A matching
revision reuses the captured Access comparison. A changed revision or an older page requires the native
home comparisons. Each reader still checks placement, store, restore generation and both stream bounds.

The receiver may compare a complete aligned compact span of 64 to 512 homes against its independently
adopted receiver pages and the verified Source step. It binds their adjacent roots under the current
witness. After tree descent, a compact comparison reserves 201 + 8N keyed inputs and 88 + 8N KiB.
This includes reopening the verified step and at most 64 captured command ends.
Folding two children reserves 64 inputs and 64 KiB. Other leaves use the original per-home comparison
as their ordered window closes. After a stale stamp, the receiver sizes the aligned leaf from the remaining
key and byte allowances. A later offer can join its committed children under their current witnesses. The
comparison decodes each packed Source step once and compares its homes with independently adopted receiver
pages. Final assembly reopens the current witnesses and rebuilds stale leaves before linking the root to the
terminal settlement.

A post-base captured privacy interval inserts its exact intake under the receiver registration lock. A new
high water updates the registration generation and upserts one dirty home in the same transaction. Delivery of a
second key already covered by that high water retains its own intake. Original ACK readback preserves later dirty
homes. Population and Book reads seek the birth/home and registration/change indexes and resolve each requested
original from its page. The Book withdrawal exception still requires the original moderation and physical proof.

## Subject receiver ACK protocol

The original Search preparation pins its ACK protocol at insertion. Production defaults to version 0.
Version 1 is reserved for a cold catalogue Subject job. Its receiver compares the original verified
creation windows, including empty homes, against enrollment, the retained creation checkpoint, Search
baseline and current coverage. A funded comparison waits for a complete verified interval. Parents
bind the two adjacent child revisions. A complete root covers homes 0 through 4095 before Source closes the terminal.

Receiver changes update the affected subtree clocks synchronously. Loss of an original enrollment,
baseline or creation pin changes the preparation's continuity witness. Native owner, Semantic and
Access changes without a narrower witness can require a full comparison again. Each classified home
retains a separately indexed delta against its original native tuple.

Search commits one immutable manifest in the transaction that verifies and fences the original repair
settlement. Source locates it using its own terminal and checks the committed root, execution, observation,
settlement and continuity in the same transaction as its 0-to-4096 CAS. The trigger rejects adoption by
the inserting transaction. A later withdrawal keeps its pending key and current delta across historical
readback. Publication still reopens the settlement and original population start.

Population and Book withdrawal readers resolve the original manifest, terminal and retention clock in their
statement snapshot. The manifest supplies the ACK origin. Each home supplies the position, native enqueue
and nullable revisions from its immutable baseline. The explicit receiver operation proves that same tuple.
A higher materialized position requires independent settlement evidence before it can supersede the baseline.

Dirty reads seek the registration’s delta index. Book capture checks up to nine homes against its limit of
eight withdrawals. A missing cut yields pending. The changed-generation seek remains independent at population
start and final. Discovery uses its materialized ACK protocol. Ordinary v1 selection awaits composed serving,
writer admission, copy erasure and target retirement qualification.

## Shared Subject privacy fanout

The pending-row capture freezes `core.subject_membership_revision_v1()` in the original transaction.
`semantic.subject_privacy_fanout_v1` retains the original `(partition_no, input_key, enqueue_revision)`,
owner epoch, home generation, inclusive first and through positions, membership revision and accepted birth
prefix. The same SQL mutation guard applies to an older maintainer. A capture already open at activation
precedes the first shared birth. Account enqueue and per-home enrollment keep their original protocols.

For a matching `core.subject_subscription_key_v1(input_key,birth)` at or below the cutoff, Search resolves
the immutable cut with `semantic.subject_privacy_member_base_v1(fanout, birth)`. A missing or mismatched cut
keeps the interval live. A cut at or above the interval's through position covers that interval in original
population repair. For a later interval, Search records the home behind in the same transaction that inserts
`search.subject_privacy_intake_v1(birth, partition_no, input_key, enqueue_revision, privacy_base)`.
Search retries the same identity and uses that retained intake in its shared-home reads and repair.
The SQL intake guard checks the original committed interval, exact cut and current lineage. Semantic advances
over post-base work only after that receiver transaction commits. Intake grants no population or physical ACK.

The maintainer pages by matching birth with one bounded lookahead, sharing the limit with the legacy traversal.
The SQL CAS requires a completed disposition for the original home, epoch, generation, key, range and enqueue
revision. A concurrent enqueue preserves the live barrier and its later first position. Shared replay requests
set `retentionProtocol: 1` on `readPrivacyReductionPage` and check the epoch stored in every log row.
Shared Search admission stays closed until its readers and repair consume this intake.

### Original lineage for retained intervals

A per-home baseline and its original ACK bind the enrollment, owner epoch, privacy and creation positions,
and Account enqueue, revision and claim tuple. A legacy subscription baseline lacks the original home authority
and registration generations, DBOS restore generation, and store identity. A move can rotate authority
within the same numeric epoch. A restore can leave the registration and physical index identities intact.
Current authority rows cannot establish the lineage of a retained baseline.

A receiver that classifies post-baseline work by request must commit the lineage in the original Source
enrollment transaction and bind it to the baseline receipt and root. It must verify that lineage and the exact
original ACK against current authority, including the Account enqueue, revision and claim tuple. The receiver needs
an authenticated record at every position through its exact high-water mark so that an unrelated later
delivery cannot hide a relevant earlier one. An interval with missing lineage or a history gap stays pending.
A new authoritative enrollment can establish a fresh cut under the shared protocol.

## Reconciliation after a late Account enqueue

Home can have a settled receipt on home zero while a different home still needs a newer
native Account revision. The background [reconciliation lookup](public-filter-mixed-reconcile.sql-fragment)
checks the first effective dirty home. If its original baseline and ACK both name the exact
requested consumer and a later native enqueue is outstanding, the worker can start a fresh
enrollment. Earlier unrelated dirt can mask a later native gap in this bounded probe. Serving
still has to prove the requested scope at capture, START and FINAL.

The pending selector keeps a partial Home ACK with the original repair. A published Book view
continues to own its named proof. A later baseline replaces receiver rows under the same
registration. A zero dirty count on the old baseline after this change does not prove settlement.
[Native selector cases](../../test/search/discovery-book-withdrawal-scope.test.ts)

## Serving from published catalogue coverage

Full Subject publication enrolls a catalogue-text key for label, alias, description, name-order and relevance
reductions. The same native outbox fanout writes this key alongside each matching exact dependency. Its receiver
uses the original enrollment, creation pin, verified terminal chain and contiguous ACK.

An eligible serving plan retains its own definition, bootstrap and observation. The bootstrap pins the exact job
and current receiver generation of a clean active publication whose coverage includes every compiled dependency.
The publication keeps its own coverage seal and its maintenance payload stays unavailable to serving. Each current
population read resolves the pinned publication again and applies the existing pending, fence, receiver-generation
and keyed own-row checks. A missing or incompatible parent follows ordinary independent enrollment at capture.
Later loss of the parent prevents the attached read from completing. The first attached request may retain a
single preparation segment within the existing prepared-page allowance. An unfinished build uses the ordinary
worker; recovery identifies the original observation by bootstrap and snapshot kind.

Catalogue publication enrolls the physical `name_sort` field. The experimental worker setting
`KERNEL_SEARCH_CATALOGUE_PROPERTIES` is absent by default. It accepts one to eight distinct comma-separated
property IDs. The [Subject publisher](../search/public-runtime.ts) sorts this set and admits only quantities and
relation facets supported by the current release. The resulting list belongs to the immutable publication
definition. The compiler and Source binding both reject an unsupported, duplicate or unordered list, or an
attempt to add it to a filtered capture. A change to the setting does not alter an active publication.

Readers still have their own predicate, snapshot, order and disclosure checks. Only a matching release, generation
and complete dependency subset can attach. A missing property can require independent enrollment. Every added
key widens the receiver's obligations. A pending change to any enrolled key can delay a text-only reader sharing
that parent. Property enrollment alone cannot clear a withdrawal.

A first-public name-ordered Book TypeList can attach after up to eight direct Subject withdrawals. Its predicate uses the original’s type and its order uses
that original’s labels and ID. Source checks the entire outstanding privacy interval against the moderation commands
and the ordinary writer’s refresh-visible settlements on the published incarnation. The PIT pins the withdrawn IDs
and receiver generation. Start and final recheck their current owners and visibility, and refuse any withdrawn ID
in the raw candidate window. A Subject born at an already advanced privacy position requires its original creation
command. Other reductions keep ordinary preparation and the catalogue receiver keeps its outstanding obligations.

A [complete Books window](../search/zone-book-window.ts) has no retained snapshot. The exhaustive
type-only NAME read can prove one direct Book withdrawal. Its [opening and final observations](public-filter-terminal-population.ts)
check the same generation, complete original keys, one-step privacy interval and refresh-visible physical
settlement. The withdrawn key must be absent from the rank and the matching raw hits. A second outstanding
position, another home, an unproved writer or a changed proof prevents release. Zone refinements use the
surviving originals under current access. The receiver still owes the catalogue ACK.

An [exhaustive lexical Subject window](../search/public-filter-consumer-contract.md#terminal-lexical-subject-reads)
can reuse that one-step withdrawal proof for intrinsic relevance. A single-term ID or name query with one
keyword additionally requires that the active publication enrolled that property. Its literal must be a
visible singleton Concept. The original keys include the literal and every raw hit, even a rejected hit.
Each hit must be a visible direct Book identity. Source checks the same release and ready selection in a
fresh snapshot. A keyed read of up to two selected tags per Book distinguishes absence, one native direct
assertion and an unsupported set. Extra item dependencies, imports, qualifiers or ambiguous identity
prevent release. Neither the empty case nor negation can bypass the literal checks. A pending writer
refuses disclosure. These proofs leave the receiver's generation and outstanding maintenance unchanged.

### Incremental catalogue withdrawal on a new store

The [Search receiver](../search/catalogue-receiver.ts) handles one verified deletion at a time
on an active Subject publication with both subscription and ACK protocols at zero. The
original preparation, observation, execution, coverage root and physical index remain the
same. A new visit captures the current receiver generation. Its request key includes that
generation. Completing the work never resets the recorded change or a captured start.

This is an opt-in experiment for a co-located installation. Before any statement, candidate,
redirect or coverage preparation, call `semantic.enable_catalogue_withdrawals()` offline on a
fresh store. It installs synchronous tracking on the original inputs, enrollment and writer.
Leave the triggers disabled for an ordinary installation. The Search worker also needs
[additional properties](#serving-from-published-catalogue-coverage) on initial publication.
The released fixture's `KERNEL_SEARCH_CATALOGUE_WITHDRAWALS=1` requests the offline setup
on its private database. Setting an environment variable on a worker cannot upgrade an old cut.

The receiver uses the following evidence.

1. Before the first home, retain the original preparation key, definition, root, placement
   generation, registration authority, restore generation and physical store. Any placement
   rotation invalidates this proof for all homes. Verify the first predecessor, the changed
   home's enrollment and creation checkpoint, original execution, closed settlement,
   Account tuple and predecessor ACK. No new enrollment or scan of all homes runs on a hide.
2. Record membership by SHA-256 of the binary target UUID for every UUID-shaped content value
   in native statements and proposals, including qualifiers and reference parts. Record
   redirect targets too. This conservative set includes unselected and retracted records.
   It cannot enumerate referrers. Even a false positive requires another repair path.
   A reference racing a claim either wins the unique key first or fences the claiming
   publication. Existing positive entries need no repeated write.
3. Seek the next dirty home in registration order. Only its next contiguous privacy record
   may advance. Require a matching single-Subject moderation event, active owner, current
   visibility and revision, no redirect and no foreign target membership. A gap, unrelated
   earlier event, pending delivery or different owner leaves the work outstanding.
4. The ordinary writer consumes the exact delete intent and validated bulk item on the same
   dispatch. Preserve the token only for that visible settlement. Compare physical UUID and
   write alias around an independent engine winner read. Reopen the original and current
   evidence with the registration and writer locked. Never hold a database connection across
   an engine request.
5. Commit the target claim, one receipt and one home ACK together. A later position remains
   behind. Neither a locator nor a worker's in-memory cursor grants authority. A failed turn
   or restart can find the work again on the existing behind index. A blocked home
   retains its own pending position.

An exhaustive keyword visit that opened on a settled one-step withdrawal can cross this ACK.
If no home remains behind, FINAL looks up the opening home on the same active publication.
It requires the original enrollment, observation and execution, the exact acknowledged position
and generation, and an unreferenced target claimed by this bootstrap. The immutable receipt
must bind the moderation transaction to the original visible delete token, source position
and settlement. FINAL repeats the withdrawal proof, including exclusion from every raw hit.
The receiver generation and all other opening evidence must still match.

On the opt-in catalogue, a successful Subject relay batch containing a hide or takedown
[wakes the receiver](../search/catalogue-delivery.ts) for the current index. Discovery also checks for
missed wakes and restart work. The worker retains one timer or one running turn. Each turn
has two seconds for one indexed seek and at most one verified receipt. It yields at least
10 ms between turns. A pass visits dirty homes in order, wrapping after progress so a long
home shares the worker with other homes. Refusals and settlement errors back off per home
from 250 ms to five seconds. A failed seek retains its cursor for one second before retry.
The worker keeps at most 4,096 retry hints, discards them on index replacement and disarms
after an empty pass. Pause and stop drain any admitted turn. A wake carries no proof.

The work grows with distinct referenced targets, claimed withdrawals and publications.
The membership set retains neither source pairs nor statement bodies. Its fingerprints
still need an approved retention and retirement policy before general use. Repeated
withdrawals of a claimed target, referenced targets and non-moderation reductions require
another verified cut or complete dependent repair. A later birth in a changed home still
needs its own proof. None of these cases may borrow the new position as a blanket
exemption. Keep the shared-subscription and manifest protocols separate.

An eligible turn reads the scheduling cursor, opens the proof, sends two allocation reads
and one winner search, then locks the receiver, repeats the proof and commits the change.
The original delete and refresh still belong to the publisher. Price those separately.
The membership set adds work on every enrolled input write. Resolving published coverage
also consults the enrollment and receipt indexes, even on a store with tracking disabled.
See the [serving decision](../../../../docs/development/performance/product-serving.md#incremental-catalogue-receiver)
for the capacity limit.

## Preparation cost

Each home reserves 15 Access inputs, three committed-receipt inputs, nine coverage adoption inputs and seven
Source cursor inputs. Each compiler key adds two inputs for its enrollment edge and foreign-key check. The page
reserves five shared inputs for the registration owner, registration and preparation rows and the final Source
reread. Initial authorization, pinning and other fixed reads are charged before planning. Wide closures continue
the native key frontier and admit at most 450 keys per home per turn, or fewer when the remaining budget requires it.

Full Subject publication and mixed Discovery can enroll fresh complete key closures in groups of up to 16 homes.
Each group takes Core, Account and Source locks in order. A retained pin or receipt uses the single-home path with
up to three independent Access checkouts. Subject receipts omit Account and claim revisions.

The cold Subject catalogue starts with seven compiler keys. With P additional properties the planner reserves
`56 + 2P` inputs per home including the eight-input group probe. The 872-input maximum Search offer leaves 867
after the five shared inputs. Each adopted page writes two durable cursors. These lower bounds exclude repair,
replay, lock waits and writer work.

| Additional properties | Inputs per home | Maximum homes per offer | Minimum turns across 4,096 homes |
| ---: | ---: | ---: | ---: |
| 0 | 56 | 15 | 274 |
| 2 | 60 | 14 | 293 |
| 5 | 66 | 13 | 316 |
| 8 | 72 | 12 | 342 |

A default Search preparation delivery can claim exact ready revisions inline while Source advances and time remains
in the delivery's deadline. During cold Subject publication, one revision can enroll up to 32 Source pages under
the same publication lock. Each page keeps its own Search meter, revalidates registration custody and commits its
own receipt chain and cursor. The due scan rediscovers interrupted work and the next delivery resumes from the
committed Source cursor. The ordinary enqueue path owns the final revision of each delivery.

Cold Subject publication can continue the registration's original prepared bootstrap directly after reconciliation.
Search checks the physical incarnation and alias under its publication lock. Source reloads the exact definition,
checks the job's Source basis and revalidates the live registration before enrolling the next bounded page.
The completed page only advances enrollment. Opening the observation and publishing the generation still require
the normal custody, repair and writer-fence checks.
