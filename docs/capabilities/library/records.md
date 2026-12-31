# Personal records and progress

A person can be halfway through a reread while their saved status still says **Finished**.
The status describes their choice about the work. The current session describes this particular
reading. A previous completion still contributes to their diary and statistics.

A [private Fic record](fic.md) can start with a personal label alone. It has its own reading history.
A reference to a Subject leaves the reader's Subject status, sessions, diary and public ratings unchanged.

## Personal facts and profile meaning

One account has at most one explicit state per stored Subject. Labels, progress sessions, Copies,
personal annotations and reviewed source observations have their own identities and lifecycles.
A label assignment can put a work in [Everything](collections.md#built-in-membership) without creating
a state, Copy, session or Follow. Creating a label definition alone adds no work. Clearing a fact
preserves every independent fact. Rating owns scores. [Visibility](visibility.md) applies per record.

A paired Library read can list tracked records or check a single tracked work. The private
`scope=everything` window also requires Collections and progress reads, following
[built-in membership](collections.md#built-in-membership). Public profiles always use the public index.

Immutable [Definitions releases](profile-consumers.md) supply state sets, progress modes and units,
Copy kinds and statuses, and accepted import mappings. A write requires the current profile and exact
admitted ID for each profiled value. Preserve original release pins through later publication, retirement,
identity changes and Undo. A missing current profile blocks new profiled values while preserving
historical reads, clearing and exact Undo. Labels and curated occurrences need no profile or default state.

Keep stored Subject IDs and [curated occurrence IDs](collections.md) intact. New writes resolve the
current terminal. A canonical card brings together matching originals and their labels, keeps each
session and holding separate, and preserves conflicting original facts. [State order](#owner-state-write-order)
determines the effective status. Every read still checks permission on the originals and terminal.

## Private rich personal entries

An authenticated owner can read a canonical Subject’s private notes, priority and provider observations
together at `GET /v1/libraryEntries/{subjectId}/personal`. Reads and write responses are private and
`no-store`. Current Subject access, account lifecycle and native command receipts apply. These changes
leave status, sessions, consumption dates and publication alone.

- [Annotations](entry-annotations.md) use `PUT /v1/libraryEntries/{subjectId}/annotations`.
  Revision 0 creates the first version. Every successful compare-and-set advances it. Note and priority
  each use `set`, `clear` or `unchanged`. A note has a 4,096-byte UTF-8 limit. Priority ranges from
  1 (highest) to 100. Null is Unranked. Ascending starts with 1 and descending with 100. Unranked
  stays last and Subject UUID ascending breaks ties in either direction.
- [Selected corrections](entry-selected-correction.md) bind exact existing entry incarnations and
  revisions. Confirming reuses the individual annotation command. Review, expiry and cancellation
  preserve individual outcomes and current values when reopened.
- [Provider observations](entry-provenance.md) use POST and PATCH on
  `/v1/libraryEntries/{subjectId}/sourceObservations`. The key includes the owner, canonical Subject,
  provider and provider record ID. Admission requires `confirmReviewed:true` and inserts once.
  A correction needs confirmation and the current revision. Duplicate admission and stale correction
  return `409`. A retry with the original key and body replays its result.

A provider’s `private` or `source_visible` flag describes only that source. Keep absent, unknown and
explicitly cleared values distinct. Preserve original timestamp strings, precision and known or unknown
zone independently of native audit times and consumption dates. Leave unsupported evidence out when
the adapter cannot retain its meaning.

[Import review](import-entry-metadata.md) requires an already resolved canonical Subject and stable
provider row identity. Provider lookup, parsing and vocabulary releases remain with the source owners.
Local edits survive unless the owner explicitly selects changes against the current revision. Missing
input cannot clear a note or priority.

A nonempty annotation or reviewed provider observation contributes through native `entry` support.
An empty shell contributes nothing. Clearing the state leaves both kinds of private content intact.
[Terminal erasure](lifecycle.md) removes them and every retained observation.

## Progress belongs to a session

Each reread is a separate occurrence. Sparse and noncontiguous units stay individually meaningful.
An active session may coexist with a different explicit state. A mapped provider ID supplies no
session, measure, historic activity, counted use or completion.

### Independent scalar progress measures

A session can retain chapters, volumes or other profile-approved measures simultaneously.
Keep the session unit primary. Additional units each have their own nullable amount and total.
The shared session revision guards edits and retries. Clearing one measure preserves every other one.
[Progress measures](progress-measures.md) owns the HTTP, history, storage and profile rules.

### Canonical episode facts

The [episode checklist](episode-progress.md) records actual Episode Subject IDs under admitted direct
parent relationships. Preserve gaps, specials and repeats. A scalar amount or manual unit token cannot
identify an Episode. Changes in catalogue order, membership or visibility leave recorded rows intact.
Bounded reads conceal withheld identities. Corrections and clearing survive missing current catalogue
support under the native session, profile, revision, receipt and terminal checks.

[Progress discovery](progress-discovery.md) finds non-retired sessions by state, profile or mode.
[Continue](continue.md) uses active-session or profile-active-state eligibility and a bounded native
activity order. [Footprints](footprint.md) records elapsed time, usage context and activity periods.
A footprint can point to a specific progress occurrence.

## Newly completed readings

To check for finishes since a previous visit, use `KernelClient.libraryCompletions.get`
(`GET /v1/libraryCompletions`, operation `library_completion.list`). The private, no-store read
requires the signed-in owner's `library_entry:list` and `progress_session:list` scopes plus
admission to Personal Library and Reading Progress. Each request checks the current account and
Subject permissions again. A checkpoint grants no access.

1. Call with no checkpoint to establish a baseline. The page is empty even if the library already
   has years of completed entries. Save its `checkpoint` for the next visit.
2. Send that checkpoint with the same `limit` (1–20, default 20). The first read fixes the upper
   bound for this visit. Review `completions` in ascending `position` order. Every item gives
   `kind` (`entry` or `session`), exact `subjectId`, current `subjectType` and a positive decimal
   string `position`. Keep the string intact. The same work can have multiple finishes.
3. Keep `replay` to review just this page under its original bounds, including after an interruption.
   Compare the current evidence again before acting. Later writes cannot enter this replay.
   Once reviewed, send the returned `checkpoint` to continue. When `end` is true, save it for the
   next incremental visit. An empty unchanged check leaves the checkpoint stable under the same key.

The read follows live entries and progress sessions entering state `completed`. A backdated import,
restored completion or fresh finish after reopening gets a new position. Saving the same completed
state, editing a journal or repeating a command receipt adds nothing. Deleting or changing a status,
reopening a session and retiring a session remove that current completion. A session names its
Subject even when it also records a version. For historical dates use the [diary](#private-consumption-diary).

Each unavailable or redirected original consumes one place and adds one to `unavailable` without
disclosing its ID. Even an entirely withheld page can have `end: false`. Review the omission before
advancing. For an interrupted review, a removed row can shrink the final replay. A missing row in
a nonfinal replay returns `409 conflict`. Retry from the ordinary checkpoint that began the page.
An owner or page-size mismatch, invalid token or retired key returns `400 invalid_cursor`. A changed
partition epoch or future position returns `409 stale_cursor`. Report the gap before establishing
a new baseline. Preserve the last reviewed checkpoint on access or availability errors.

The only query fields are `checkpoint` (opaque URL-safe token of at most 1,024 characters)
and `limit`. Both returned tokens survive idle intervals. See the
[bounded read and write costs](../../../services/kernel/src/library/cost-progress.md#newly-completed-readings).

## Private consumption diary

[The diary](consumption-diary.md) orders native sessions across Subjects by immutable recorded start
descending and then full session UUID descending. Repeats and unfinished sessions stay separate.
Use eight expiring owner slots and the presented-session method for exact reopening. The seek reads
partial dates and their journal revision. Unknown dates stay null. Audit recording times never
supply a missing date. Subject access controls optional labels.

The [session journal](occurrence-reflections.md) keeps partial start and finish dates, a private
reflection and an assessment together under one journal revision independent of progress. At
`/v1/progressSessions/{sessionId}/journal`, omitted fields stay unchanged and `null` clears.
Editing the journal leaves progress, activity and public snapshots intact.
[Consumption dates](consumption-history.md) owns date precision.
[Occurrence correction and retirement](occurrence-correction.md) owns revision checks, receipt
recovery, reopening and retirement. See [history visits](visits.md#web-private-entry-and-history-visit)
for page and publication behavior.

| Question | Source |
| --- | --- |
| How many completions, distinct stored Subjects and repeats? | [All-time statistics](consumption-statistics.md) count explicit native completions independently of current state, Copies and logs. |
| Which year did a completion belong to? | [Reported-year summaries](reported-year-summary.md) use journal finish dates, twelve monthly buckets and a year-only bucket. [Annual goals](yearly-goals.md) count repeated completions individually. |
| Which units, assessments and profiles can be compared? | [Reading insights](reading-insights.md) keeps unknown historical coverage explicit. Current profiles cannot supply missing historical meaning. |

## Owner state-write order

Suppose a reader sets a status on A, clears a later status on B, then the catalogue merges A and B.
A lookup restricted to surviving entries would incorrectly bring back A’s older status. Compare every
original live state **and** retained clear by greatest `owner_write_seq`. A winning clear means no
current state. After a split, B’s clear stays on B and A’s status can reappear on A.

### Allocate, clear and restore

Every successful set, clear and deletion Undo increments one native per-account counter in the owner
partition. The counter row may already exist with state sequence zero after a session completion.
Use `UPDATE ... SET seq=seq+1 RETURNING seq` inside the
authorized fact transaction. All of that account’s state writes serialize there. Clocks, UUIDs,
per-row revisions, digest order and cross-partition hooks cannot order them.

- A live entry stores the allocated private bigint. A successful same-value write can advance the
  sequence. An idempotent receipt replay allocates nothing. Denied, stale, failed, expired or occupied
  attempts roll back any counter change. A `noEffect` result cannot hide a persisted increment.
  Never truncate to Number, accept a client sequence, reset or wrap the counter. Overflow rolls back.
- A clear moves the live entry into its private archive and stores an original-keyed `entry_clear` register in the
  same transaction as the snapshot and receipt. Preserve the ordinary status, body and headers.
  The register stores only the owner and original key, clear sequence and native transaction ID.
  Keep the latest clear per original until terminal erasure, even when the [Trash deadline](lifecycle.md)
  ends owner access. The register suppresses older aliased states without establishing membership.
- Deletion Undo restores the exact state, Subject IDs, pin, source stamps and user dates under native
  revision and transaction rules. It assigns a fresh higher sequence. Archived rows retain the original
  sequence and never compete. Purging payloads or repairing derived data allocates nothing.
- [State history and explicit recovery](entry-state-history.md) retain up to 64 state or pin changes
  per account and Subject across incarnations. Pruning marks affected coverage partial. Entries predating
  capture remain unknown until an actual transition. Recovery checks the live entry and current profile.
  It cannot restore a deletion receipt.

### Currentness and coverage

The [allocator and schema](../../../services/kernel/src/library/owner-write-sequence.md) use private nullable
positive sequence columns on live and archived entries and a native owner counter. The
[canonical state reader](../../../services/kernel/src/library/canonical-source-state-read.sql) compares
live states with clears. Unknown existing order blocks ready canonical state results. Use complete
authoritative evidence and verified locators for a bounded cutover or obtain genuine owner reassertion.
Dates, source positions, transaction UUIDs and zero cannot fill a gap. Independent complete presence,
label, session and holding reads can proceed. [Owner query readiness](owner-observations.md#sequencing-cutover-bounded-cuts-and-native-proof)
owns the required evidence beyond the allocator.

[Owner fact version](../../../services/kernel/src/library/owner-fact-version.md) reads a separate native
head. Missing metadata is `null` and signals an unbuilt source. Each changed row, including a separate
sequence-stamp UPDATE, incurs trigger work. Keep those hooks enabled and avoid duplicate increments.
The head alone grants no permission and proves no bootstrap, identity epoch or whole-query coverage.
[Identity maintenance](lifecycle.md#native-identity-expected-effects) rekeys derived data without
rewriting originals or allocating sequences. The private counter supplies no public activity count.

### Cost of state writes

One write locks and updates one counter by primary key, plus the addressed entry or archive and the
existing account, authorization, receipt, source-hook and outbox work. Counter rows and statements per
write are constant, including initialization. Charge indexed depth, bigint fields, contention and
rollback. No owner history scan or global counter is required.

Native evidence needs same-time writes on two merged originals, concurrent writes on the same and
different accounts, clear and Undo ordering, rejection, stale revision, replay, overflow rollback
and no resurrection after erasure. Capture owner, entry and history growth at three scales.
[Filtered lists](../search/filtered-lists.md) owns query budgets and [Library acceptance](lifecycle.md#acceptance-and-cost-evidence)
tracks the remaining evidence.
