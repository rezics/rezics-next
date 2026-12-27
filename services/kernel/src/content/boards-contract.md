# Read Board policies, pins and ordered pages

Check [the Board page](board-page.ts), [pin advice](board-pin-advice.ts) and current authority together.
Discovery order and publication authority can change independently.

## Publication policy disclosure

Each Global or Realm place has one internal policy for discussions and one for reviews. The policy identity
stays internal to pin ordering, posting intervals, opening watches and native source validation.

Item reads prepare the containing policy and place before reading a thread and recheck them after the thread
chain's final check. A changed source or permission withholds the item. A protected Realm also checks the
current bans of the acting account and any delegating principal during authorization. The same admission
applies to exact revisions and media.

### Discussion reply locks

The [thread reader](../../../../apps/web/src/threads/reply-lock.md) uses the private, uncached
`GET /v1/threads/{id}/reply-lock`. On a readable, published discussion it returns the current
`version`, optional public `reason` and viewer-specific `canManage`. The reason is `off_topic`,
`safety` or `concluded`. A null reason means open. The initial version is null.

`PUT /v1/threads/{id}/reply-lock` takes `expectedVersion`, `reason` and the ordinary idempotency header.
The caller needs existing `moderation:takedown` authority at the exact Realm or Global Context.
The command checks the current place, policy, discussion and opening even on a receipt replay.
It returns 204 for a confirmed change or current no-op. A stale version returns 409. Every change
replaces the opaque version, including a reopening. The corresponding Content event names the thread
and carries no statement, moderator identity or reason.

Lock changes take an exclusive lock on the thread row. A fresh reply (including a new draft or a
protected reply) and the first publication of a saved reply take a shared lock there, inside the
serializable command after receipt replay. A closed discussion refuses those effects with
`409 thread_locked`. Existing posts and their edits, grants, voting, read positions, question status
and answer selection retain their own rules. Reviews have no reply lock.

The policy read uses the exact opening, publication policy and place keys, then rechecks their
authority and reads one thread record. Board and reading projections check the disclosed thread
keys in one bounded batch (at most 100). Only the `post.create` suggestion is suppressed.
The command remains responsible for a lock that changed since the reader opened the page.

### Publication pins

`PUT /v1/publication-places/{placeId}/pins/{threadId}?kind=discussion|review` accepts `{ pinned: boolean }` with an `Idempotency-Key` and returns
`{ placeId, threadId, pinned, pinPosition }`. It is a desired-state native command: repeating the same request is
safe, and requesting the current state does not change ordering. At most five same-board threads are pinned.
New pins lead the section; existing pins keep their position; unpinning compacts the remaining positions.
`409 conflict` means the five slots are full. The board row lock serializes competing commands.
Same-board membership comes from the current thread row and board projection; a thread and its opening may have a different native home from the board.

New and Oldest seek by first publication time and Thread ID, including questions. A saved draft
enters this range on publication. The [Board seek](page-board-thread-keys.sql) uses the published-only
`board_thread_publication_idx` in either direction and keeps microsecond precision in the cursor.
Internal projection traversal keeps its separate creation key. Private reply search uses the publication
range even when returning to a mutable ranking.

On an initial page, `pinnedThreads` contains up to five pins, newest pin first. The ordinary range
excludes this cohort and continuations return `pinnedThreads: []`. Opening text and Questions only
apply to both sections. The [presence and absence queues](reviews-contract.md) include pins in ordinary
order so an unfinished reply window can resume on the same Thread. Recent order uses ordinary placement
for all reply filters. Sparse pages record scanned candidates, including withheld rows, and can continue
beyond the bounded range without an unbounded refill.

Effective pin/unpin operations increment a board-home `pin_revision` atomically with the slots;
no-ops, receipt replays, slow mode and feed/rank updates leave it unchanged. The versioned `published-cohort-v3`
cursor authenticates that revision together with board, normalized query, sort, viewer, home epoch and exact ordinary
keyset. Its scanned key is encrypted, since even a hidden pin may be the last scanned row. No cohort identities or
client-selected cohort flags appear in its readable payload. Old representations or any changed revision return
`400 invalid_cursor`: discard the cursor and restart from an initial request. Pin/unpin ABA also requires restart.

Pins are projection hints, never visibility authority: current board, Realm, thread, opening-post and Access checks
disclose each result. Concealed pins are withheld from both sections and never supply author/body fields. All native
snapshots release before the final board/Realm read and pin-revision comparison; a changed cohort or home epoch
fails closed with `invalid_cursor`, even on an initial request. That request can be retried without a cursor.

The command checks current `moderation:takedown` authority on the Realm or Global Context. Before receipt lookup, it also rechecks current board, Realm (when present), thread and opening-post reads;
protected Realm board checks retain current ban and account-standing behavior. A replay repeats these checks. Web
owns pin controls and restart UI; its existing deduplicating pin-author hydration consumes only disclosed threads.

Selected pin inspection rejects every duplicate reference, including identical repeats, and withholds
an entire selection with the ordinary exact-read 404 when any selected source is missing, concealed or erased.

## Inspect selected pins

`POST /v1/publication-places/{placeId}/pin-advice?kind=discussion|review` is an authenticated, private `no-store` read. Its closed input is
`{ selected: [{ threadId, placeId, sourceRevisionId }], pinRevision? }`: at most twenty-five unique references
from the displayed ordinary/pinned cohort. Each reference must name the requested place; source revision must belong to the
thread's native route, which may differ from the Board home. All shape/size/duplicate checks precede native work.
No membership or caller-supplied action is accepted. Available output is
`{ state: "ready", viewer: { kind: "account", id }, placeId, pinRevision, management, threads }`, with only
selected original thread IDs, current `pinned` and closed `actions` per row. Full native capacity removes only
`pin`; current pins retain `unpin`. A row includes `reportsReadable: true` when both protected snapshots observe
`moderation:read_reports` on that exact selected Thread. The Thread report queue independently checks current authority when opened. Current read access never
supplies curation authority.
The route uses the authenticated `board:pin_advice` action, separate from anonymous `board:read`.

The reader reuses native Board/Realm disclosure and two exact selected reading-card disclosure rounds, then
prepares current curation and evaluates it in the final native pin snapshot. That snapshot fences the exact
selected native home epochs and positions against their final disclosure anchors, so source changes during
foreign preparation invalidate advice. An unrelated write in a selected home can conservatively require a retry. It compares source/security witnesses,
Board parent, native home epochs and pin generation. A changed observed source or generation returns only
`{ state: "stale" }`; the consumer must explicitly inspect fresh sources and restart its current Board sort without
the prior cursor. Native dependency failure remains unavailable, separate from denial or unpinned state.
The existing pin command and its authorize-before-receipt protocol are unchanged.

The place routes pass the selected policy to [`boards.ts`](boards.ts), [`board-pin.ts`](board-pin.ts) and [`board-pin-advice.ts`](board-pin-advice.ts). The publication
and rank cursors bind that policy and its pin generation. The native publication-place journey checks pin
writes, current thread selection, and advice.
[`publication-place-controls.test.ts`](../../test/content/publication-place-controls.test.ts)

## Validate public eligibility

The `readResource` public-eligibility callbacks declare native work through
`ResourceEligibilityOptions.work.prepare/verify`. Preparation returns the already captured evidence and performs
no IO. Verification rereads the actual board, thread or post point (including its current head and exact moderation
decision), compares the full existing disclosure signature and applies current admissibility. Protected Realm board
checks retain the actual actor and delegating principal ban probes at the evaluator's T. Each dispatched plan keeps
its full row charge, including misses; successful byte receipts cover the actual parameters and closed projection.
The adjacent derivation in [`read-eligibility-access-work.ts`](read-eligibility-access-work.ts) uses the native keys, unique constraints and title bounds.
It reads no body or digest and does not charge previously captured evidence or surrounding reader IO.

These declarations participate only in trusted `AccessContext.work`, using the caller's existing Source ledger.
They supply no permission, cached result or allowance. Every check, including a second check in the same read window,
executes current native verification; independent board/Realm checks and final snapshots remain required. The separate
revision projection (digest, bounded arrays/citation and optional body) has no declaration in this callback and refuses
before dispatch as `Content read eligibility revision projection native work producer`. Ordinary unmetered reads
retain their existing behavior. Focused callback and receipt cases are in [`test/content/eligibility-access-work.test.ts`](../../test/content/eligibility-access-work.test.ts).

Native thread and post creation accepts `protected` visibility, while revisions cannot enter or leave that
state; only the exact selected edition source receives the protected-source read exemption.

Native thread creation sets `published`, `draft` or `protected` on both the thread and opening post. Native reply
creation accepts optional `visibility: published | draft | protected`, defaulting to `published`. Revision input
accepts only optional `published | draft`; omission preserves visibility. Explicit draft edits remain drafts. Only
the first `draft` to `published` revision changes visibility; published-to-draft and protected-state changes are
refused. Publication chooses the new revision, advances the post security revision and, for an opening, publishes
its draft thread with a security revision increase in the same transaction. Existing Access and current ancestry checks apply.
Immediate published creation and draft publication emit the closed publication event with `threadId`, `itemId`,
`revisionId`, `actorId`, `placeId`, `kind`, `subjectIds` and `activityAt`. Drafts, subsequent edits, rollback and receipt
replay emit no publication event. Reply index fields retain the existing opening-post subject inheritance.

Resource initialization records same-command `side='new'` provenance from the exact inserted grant
`RETURNING` rows and does not scan role history. The thread growth fixture seeds initialization, provenance and
slow-permit histories so `ANALYZE` measures the existing point keys at the original 32/256/2048 scales. Thread
creation keeps its native creation event and separate opening-post publication event.

### Public opening publication evidence

The internal `readPublicOpeningPublication` reader accepts the committed publication locator
`{partition, epoch, position, eventId}`. It selects the retained `com.rezics.content.post.published.v1`
original and confirms the exact revision, native opening (`thread.first_post_id`), and author against
the original account write basis. It returns only `{accountId, sourceEventId, postId, occurredAt}`,
with the occurrence time from the native outbox. An eligible delegated publication is attributed to
the same native author. Credential and delegation details stay in editorial provenance.

The caller supplies the same Realm-aware Access used by mounted Content and worker authorization.
The anonymous, metadata-only Post reader verifies the exact published revision and its current
Post, Thread, Board, Realm and Access context. An ordinary edit preserves the original
publication evidence while its exact revision remains publicly readable. Current takedown,
withdrawal or erasure prevents a fresh positive result. Replies and nonpublic content are
ineligible. Missing or minimized originals give no evidence. Native dependency, deadline and
unstable positive observations are retryable failures. Consumers use the original locator and a
fresh deadline before applying any newly admitted effect.

`readPublicPostPublication` accepts the same locator and returns the same four fields plus
`documentKind`. It uses the Thread's first Post pointer to distinguish an opening from a reply.
A top-level reply can have no parent and can have a different author from the Thread. The exact
reply revision and its own editorial account basis determine attribution. Current anonymous
ancestor disclosure applies to the reply in both observations. The opening reader continues
to accept openings only.

The read examines only the selected outbox command position, bounded by the Core event limit,
and the routed Thread, Post, revision and write-basis points. It repeats the original check with
retained current Content admission, without loading document bytes. The private Incentive owner
selects trial recipients and action policy. Linked compensation requires exact committed moderation
evidence and the original Progression grant.

`readOpeningPublicationTakedown` accepts the retained publication locator and a later whole-Post
takedown locator. One released read-only snapshot authenticates both originals and their write
bases, the exact native opening and its published revision, and the same-transaction moderation
decision by target and security revision. It returns the verified author, original publication
locator, correction event ID and `source_withdrawn` reason. The proof remains historical when a
native appeal restores the Post. Current eligibility still uses the anonymous publication reader.
Progression checks its original grant and owns compensation and deduplication.

The historical read has one active-home point, at most two bounded outbox command positions and
their write-basis points, the exact opening chain, and one indexed decision point. It reads no
body, moderation statement, moderator identity or history range. Minimized originals and
revision-only, thread-only and reply decisions supply no opening-post correction evidence.

## Board snapshots and deadlines

Board point and Realm-board directory snapshots carry the visit deadline through checkout, BEGIN, read, COMMIT and cleanup; expired or uncertain native work discards the checkout without queueing rollback. Board projection reads accept a caller deadline, while effects retain their existing invocation contract. Deadline transitions are pinned by [`test/content/board-read-connection.test.ts`](../../test/content/board-read-connection.test.ts).

## Publication thread page raw-work units

For `GET /v1/publication-places/{placeId}/threads?kind=discussion|review`, let `s` be the requested
limit (at most 100). Chronological and ranked ranges take up to 200 candidates, reduced to
`min(200, 2(s + 1) + 1)` for a reply filter. The opening reader requests 21 ordinary candidates
including lookahead. [Recent order](discussion-order.ts) owns a separate bounded frontier.
Final disclosure checks at most `s + 1` ordinary entries plus up to five first-page pins.

Charge each source range, candidate-selection batch, ordinary and pinned disclosure, and Board,
pin-revision, Realm and Access observation. Include reply evidence and answer checks for discussion
rows. A reply filter can need these both before admission and on final disclosure. The
[activity reader](discussion-activity.ts) checks up to 96 Post targets per batch, plus a raw
lookahead per Thread, and repeats the source read to verify its witnesses. Account for recent
ordering's work once when the returned evidence supplies the activity.

Sum PostgreSQL plan rows and rows removed by filters and rechecks multiplied by actual loops
across every statement and nested Access operation. Indexed blocks grow logarithmically in indexed
relation sizes. Retain stage row evidence, statement count, buffer blocks and request and response
bytes. Keep control, catalog and independent background work separately visible. Hidden, mismatched,
erased, withheld, pinned and discarded candidates already examined remain charged. Output length
and terminal deduplication never reduce these raw units.

Newest and Oldest traverse the publication keyset in opposite directions. Native Active and Hot
use their distinct rank keysets. Check current publication policy, Realm membership and bans where
applicable, and current Thread, Post and revision disclosure before serialization.

Content setup writes one installation marker and one Global `reaction:set` grant once. The Global grant growth
check uses scales [256, 1024, 4096] with the series rule.

## Scheduled board rank refresh

Every ten minutes UTC, `content.board-rank.refresh` checks the configured homes in windows of at most 128.
Each durable selection step gets a fresh Content clock reading and a 30-second wall-clock budget. It records
the elected homes in request order. Recovery reuses that list. The workflow patch preserves the original
eight-home step sequence for sweeps already in progress. Each new sweep starts at the beginning, including
after a missed tick. The schedule has no automatic backfill.

One read joins only consecutive requested homes into route ranges. Within each range it seeks the first
nonzero rank in `board_thread_rank_refresh_idx`, ordered by route and then oldest refresh time. A fresh first
row rules out that route. A row last refreshed at least ten minutes ago elects the entire home. The next seek
starts after that route or elected home. For H homes in R disjoint ranges this takes at most 16H + R index
seeks, including one possible empty tail per range. The bound counts logical probes. Each probe can incur
index traversal and heap visibility work.

The selection grants no locks. Up to eight elected owners run concurrently. Each checks its own current time
and eligibility again in a separate read-committed transaction, locking at most 500 candidates with
`FOR UPDATE SKIP LOCKED`. A concurrent refresh can leave zero rows to update. Locked or newly due rows remain
eligible for later sweeps.

For the default 4,096 consecutive homes and D elected owners, one successful sweep uses 32 + D Content pool
checkouts before retries. With no active ranks, each window needs one seek and the sweep uses 32 checkouts
instead of 4,096, a 128-fold reduction. With every home due the selection adds 32 reads. These counts exclude
DBOS bookkeeping. [`test/content/board-rank-partition.test.ts`](../../test/content/board-rank-partition.test.ts) covers gaps, the inclusive cutoff and lock
recovery. [`test/content/board-hot-refresh.test.ts`](../../test/content/board-hot-refresh.test.ts) checks the index probes against a dense fresh route.

The same check measures a fresh 500-row batch at 128,000, 512,000 and 2,048,000 background candidates.
Each candidate has its own Realm, revision, policy, thread entry and reaction total. The private growth database
uses ordinary triggers for every due batch and the first 32 background rows of each scale. Two disposable
admin connections initialize the remaining background rows in sets, including the seven related membership,
follow, discovery and moderation rows per candidate. Replica mode on those connections bypasses row triggers
and foreign keys during setup. Every write count is checked and both ends of each lane verify persisted
identity links. The connections are destroyed before restoring the shared counters and checking them against
the ordinary slice. Population setup has a cumulative 300-second guard. The original 180 seconds still cover
the rest of the series, including vacuum, analysis, warm-ups, retries, measurement and cleanup.

## Board pins

### Selected pin advice

- **Touches:** Three released Board/Realm native snapshots, fresh read-decision preparations and two precise
  curation preparations/evaluations; each snapshot reads one Board generation; the two authority snapshots also read the indexed current pin prefix
  of at most five. The final snapshot also point-reads at most 26 selected/Board partition fences. Two selected disclosure rounds use exact Board, Realm, thread, opening and revision keys through
  the existing native Accounts/Access/Realm/Subject and account-standing owners. Their pools, runner work,
  preparations, controls, evaluations and both disclosure observations remain part of the operation's cost.
- **Bound:** Raw selection S <= 25 before all I/O; no candidate scan, history traversal, refill or pin census.
  At most 50 thread/opening/revision materializations across the two rounds. Ordinary disclosure can load a 2 MiB
  opening per selected row per round; these discarded raw bodies, parse copies, native parent/eligibility bodies and
  Access work must still be charged. Retained advice contains at most 25 compact source witnesses, two five-pin
  prefixes and 25 output rows; no body is copied into advice. Each output UUID is 36 ASCII bytes, the revision at
  most 19 digits and each action at most five characters: the closed response fits 16 KiB before serialization.
  Final byte validation is an invariant in addition to these upstream bounds.
- **Growth check:** Composition tests cover fixed selection, full capacity, hidden-pin non-disclosure and source,
  parent, generation, revocation and home changes. Grow threads, pin history, revisions and nested
  Access, Account, Realm and Subject populations independently at 256/1024/4096. Capture indexed prefixes,
  rows, blocks, authentication, every pool and runner, raw bytes, copies and serialization.

### Pin and unpin

- **Touches:** One board row lock, one target and at most five current pin rows; at most six projection writes and
  one counter update, plus the existing command receipt, Access and registered event envelope.
- **Bound:** Constant rows/statements; indexed board and slot probes grow logarithmically. No thread enumeration,
  rank refresh or history reconstruction. True no-ops leave the pin counter unchanged.
- **Growth check:** Structural fixed-key/slot bound; focused capacity/concurrency outcomes in
  [`test/content/board-pin-http.test.ts`](../../test/content/board-pin-http.test.ts). Measure broader growth separately.

### Initial section and ordinary continuation

- **Touches** — The candidate snapshot reads at most five pins through the slot index. Each publication policy
  read also supplies the pin revision. After disclosure, a fresh board and Realm snapshot confirms the revision
  and home epoch. Initial pages disclose at most five pin candidates and continuations disclose none. Ordinary
  work retains its fixed 200-candidate, two-round limit and exact sort key.
- **Bound:** Constant rows/statements beyond existing disclosure/Access costs, logarithmic indexed probes; no
  pinned-content cache, unlimited refill or other index. Cursors carry one encrypted key and authenticate one counter.
- **Growth check:** Structural fixed-window bound; focused sparse continuation beyond 200 raw rows and four-sort
  traversal in `test/content/board-pin-http.test.ts`. Measure broader growth separately.
