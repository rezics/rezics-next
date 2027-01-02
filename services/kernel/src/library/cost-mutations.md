# Collection mutation costs

[Library](README.md) · [Cost index](README.md#cost)

Start with the command envelope and authorization. Add the operation, order-repair paths and any occurrence history.

## Command envelope

- Touches: Every library `runCommand`. An attempt starts a serializable transaction, sets the lock timeout and the statement timeout, reads time with `transaction_timestamp()` and no relation, runs authorization, and probes at most one `core.receipt` by `(partition_no, principal_kind, principal_id, command_kind, idempotency_key)`. The fence is one statement. It updates one `core.partition` primary key, inserts one `core.outbox` row per event, zero or one `editorial.write_basis`, and zero or one `core.receipt`. Library bodies emit one event, or two when a public Collection also emits `listing.changed` or an in-progress entry also follows. A matching receipt commits and skips the body and the fence. Listing sync supplies no receipt, write basis or authorization callback; source versions provide its replay ordering. Own-account, trusted-account and Collection commands set a 5 second deadline. Listing sync shares one 2 second deadline across command and operational attempts. Contention retries are deadline-dependent, not a fixed count.
- Bound: Here `k` is 1 or 2. Per attempt `R` is `O(1+k)`, `B` is `O((1+k) L(N))`, and `S` is `O(1)`. Replay omits the body and the fence writes.
- Growth check: `test/library/collections.test.ts`: `create cost stays constant as unrelated collections grow`. That check classifies the whole command, envelope included, as logarithmic rows and blocks and constant statements while unrelated Collections grow at 1, 8 and 64. It does not vary `k` or the deadline.

## Authorization

- Touches: `ownAccount` reads one `access.account` primary key and checks kind, active state, fence, authentication epoch and the request scope in memory. `trustedAccount` reads the same account row for `library:account-command` and does not consult a caller scope list. Collection create adds `parentCreationAuthorization` for `collection:create` on the curator account. That validation reads the account again, and one initialization statement writes access rows. The standing-grant list is empty. The statement inserts one `access.resource_initialization` row and one owner grant `library.collection.owner`. Collection update, delete and member commands use `resourceAuthorization` for `collection:update` or `collection:delete`. Prepare reads the Collection primary key through `visibleCollection` on another connection and runs the Access check. The command transaction then authorizes in memory. A private Collection is hidden from anyone who is not its curator. Entry, copy, follow, progress and published-log commands authorize by the account row and scope, not by a per-row grant. Several also call `readAccount` once before the command. Subject, Collection and Realm reads use `subject:read`, `collection:read` and `realm:read`. Listing sync passes no authorization callback. The permission-check shape is the Access cost in `src/access/README.md`. A subject resolve also uses the semantic read in `src/semantic/README.md`. This section does not re-derive those probes.
- Bound: Each account or Collection anchor point is `R` `O(1)`, `B` `O(L(N))` and `S` `O(1)`, plus the Access preparation and permission-check bounds for that invocation. Initialization is one statement and two result rows. The temporal owner-grant exclusion check is not a B-tree `L(N)` probe.
- Growth check: `test/library/collections.test.ts`: `create cost stays constant as unrelated collections grow`. The whole command includes own-account authorization and does not isolate Access probes. `test/library/subject-anchor.test.ts`: `subject anchoring has constant resolve cost and input-bounded page cost as unrelated subjects grow`. Resolve rows and statements stay constant and blocks stay logarithmic. Page cost grows with the input id count.

## Create Collection

- Touches: The curator's partition. Inside the command, parent-creation prepare runs on the writer pool, then one Collection insert, one creation-proof primary-key read that includes `xmin`, and one initialization statement. A public Collection emits `collection.updated` and `listing.changed`. Any other visibility emits only `collection.updated`. Both events use the Collection id as `subject`.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 3, plus parent-creation Access checks, own-account authorization and the envelope. The GiST exclusion check on the owner grant is not included in that block bound.
- Growth check: `test/library/collections.test.ts`: `create cost stays constant as unrelated collections grow`. Whole-command rows and blocks are logarithmic and statements are constant as unrelated Collections grow. The check does not separate the body from the envelope.

For a [private selection](../../../../docs/capabilities/library/collections.md#select-from-another-public-collection),
two occurrences of one target already defeat a target-keyed note map. Source preview and confirmation
each recheck at most ten selected IDs. Creation already inserts one member per selected occurrence
and one source attribution. Binding original notes by occurrence adds at most ten map entries and
10,000 Unicode code points to validate, digest and write in those same inserts. The existing attribution write also records
the source revision and up to ten ordered pairs of occurrence IDs and separate source note and destination digests (4 KiB cap).
No prompt text or previous personal note enters this record. The eleventh selection is rejected before lookup.

An owner [review](collection-copy-review.ts) after a reorder cannot use the destination order or
the current page as the original selection. On explicit request, read at most ten live keys per side
and one raw source window of ten plus lookahead. Revalidate the same observations after native
disclosure. Each capture uses one indexed batch per side and one ordered range, independent of the
distance between occurrences. Work is O(k log N) for k ≤ 31 plus the ordinary disclosure of at most
ten personal and twenty source rows. A sealed continuation binds both revisions. One request can
return zero additional choices and still advance. It never scans ahead for visible results.

### Exact chapter plans and reading decisions

[Direct plans](../../../../docs/capabilities/library/collections.md#save-and-reopen-a-chapter-plan) can repeat a
Chapter and even the same statement. One start and up to twelve detours create at most thirteen
member and ordinal keys in input order, thirteen bounded notes and thirteen locators of at most
1 KiB each. The first key gets one owner-local current marker. Refuse the fourteenth pick
before any Catalogue read. Preview and fresh confirmation each resolve the exact input window.

For k occurrences on an ordinary page (k ≤ 100), the [resolver](../semantic/chapter-destinations.ts)
deduplicates up to 4k Subject IDs and up to 4k exact statement keys grouped by Context. Probes use
batches of at most 100, checking up to k Contexts and their current releases. One holder with
100,000 chapters takes the same number of keyed probes as one with 100 for the same input.
Check both public and reader disclosure for a public copy. The ten-selection limit and selection
proof cover every retained placement. No holder walk, text load or recursive guide expansion
is needed.

A resume point takes one parent lookup and one partial unique index probe by owner and Collection, followed by one live member check.
An exact occurrence read joins one owner choice. A member window uses at most one such point per
row including lookahead. Marking a step compares the parent and reading revisions and confirms
one live occurrence. Up to two indexed choice deletes and one insert replace the pointer or one
mark. Work is O(log N) and changes no public listing or Collection order. Transfer or terminal
erasure forgets at most one mark per addressed occurrence.

## Collection metadata history

Curators can page a bounded, owner-only journal for the revisioned metadata fields `title`, `description`, `visibility`,
`presentationKind` and `coverMediaId`. Each row is written in the same native transaction as its successful metadata
revision; exact replays, conflicts, no-op field writes and rolled-back commands add no row. Collection creation sets a
complete baseline at revision 1 without inventing a change from a nonexistent Collection. Reviewed archive recovery
creates through the ordinary Collection command, so its baseline uses the same current account and transaction.

Retain at most 128 metadata changes per Collection, page 25 at a time, report new post-install Collections as complete until pruning, pre-install Collections as unknown, and pruned history as partial.

The keyset reader is capped at 50 returned changes and binds cursors to the Collection revision, current curator and
viewer authentication epoch. Every page and addressed revision requires the current native `collection:update`
capability, an active unfenced curator account and current Collection ownership. A public or unlisted Collection has
no public history route. The response carries the current Collection and account-lifetime basis; `review` is allowed
and `reapply` is unavailable. It never turns a past visibility into current publication consent.

Addressed review returns exact recorded before/after values for those five fields. The transaction identifier is not
disclosed, and recorded command time remains distinct from source/import timestamps. Historical cover IDs are only
returned with a current Media cover disclosure; deleted, withheld or unavailable media is represented as unavailable.
The reader releases the Library connection before Media observations, then rechecks the owner, account lifetime,
Collection revision and selected journal row. Curator change deletes the former curator's rows on the next metadata
write and starts unknown coverage for the new owner. Account erasure and terminal Collection cleanup delete the head
and its bounded rows; ordinary deletion keeps history only inside the existing restore window.

Collection `update` writes, explicit curated publication and dynamic output publication record their actual
visibility transitions. Archive recovery's metadata baseline uses `insertCollection`; saved-rule edits and membership
or ordering revisions remain outside this finite metadata journal. The page query returns at most 51 rows including
its sentinel and reserves a scan of the full 128-entry retained set because the primary key does not include the
current-curator predicate. `collection-history-bounds.ts` binds the exact SQL, original operands and schema-bounded
projections for history state, first/next page, exact detail, initialization and capture. Capture composes owner
reconciliation, both metadata snapshots, one transition append, the 129-entry prune probe and conditional
partial-coverage update. Append prunes one indexed oldest row after the 129th retained change; terminal cleanup
removes 25 rows per transaction. An addressed comparison observes at most two distinct historical Media references and performs a final
native owner/lifetime/revision check after those observations. Growth evidence must vary Collections, changes and
historical Media independently at 64, 512 and 4096, and count every participating database/Access pool, negative
foreign observations, bytes, retries and cleanup.
`test/library/collection-metadata-history-growth.test.ts` authors independent Collection, journal, historical Media
and bounded-cleanup cases with constant rows/statements, logarithmic blocks, fixed request/response bytes and backend
attribution. Measure native work separately.

## Update Collection

- Touches: One active Collection primary-key read and one compare-and-swap primary-key update of title, description or visibility. `listing.changed` is emitted only when active-and-public listed-ness changes. The event subject is the Collection id. Members are not rewritten.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 2, plus Collection authorization and the envelope. Independent of `M`.
- Growth check: `test/library/collections.test.ts`: `update cost stays constant as unrelated collections grow`. Whole-command rows and blocks are logarithmic and statements are constant at unrelated scales 1, 8 and 64.

## Delete Collection

- Touches: One active Collection primary-key read and one tombstone primary-key update. Members remain. `listing.changed` is emitted only when the Collection was actively public. The event subject is the Collection id. This command does not delete pair rows.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 2, plus `collection:delete` authorization and the envelope. No member fanout in this command.
- Growth check: `test/library/growth-collections.test.ts`: `Delete Collection has constant rows and statements as collections and its members grow`. Whole-operation rows and statements are constant and blocks logarithmic at scales 1, 4 and 16, including authorization and the command envelope. Other accounts' and the curator's own other Collections and members, Access rows, receipts, outbox and write-basis rows grow by 500 x scale per partition; each probe Collection has 250 x scale members (250, 1000 and 4000). Every run uses a fresh probe and idempotency key.

## Add member

- Touches: Subject resolution, Access preparation, current authorization, receipts, the exact Collection/member
  points, at most two indexed live neighbours, a local window of at most 128 resting occurrences, structure-journal
  append and the original partition/outbox fences. The insert changes count/revision/source generation; local
  respacing additionally changes order epoch. A failed window rolls back with no receipt, then a separately
  authorized repair-begin command commits an intent and returns `503` for the unapplied add.
- Bound: the `collection-order-bounds.ts` add/move actor-command ceiling, independent of membership and unrelated
  History; History writes are absent because these kinds are unregistered. One selected occurrence for ordinary
  add/move and at most 100 for transfer. Refusal uses the same finite points/window, never owner enumeration.
- Growth check: Existing fitting-key, CAS/privacy/Undo and subject-anchor tests remain relevant. The maintained
  `test/library/collection-order.test.ts` outcome adds a native HTTP attempt beyond 5,000, interrupted dense-gap
  repair, default worker continuation, preserved identity/Undo evidence, a successful retry, and nine-axis
  comparison at unrelated scales 64/512/4096.

## Move member

- Touches: Exact live occurrence read, indexed neighbours and the same Access/receipt/window terms as add, without
  a Subject disclosure. The moved row is updated by its full point key after any resting-window rekey; it is never
  found by listing members. Parent source generation/revision advance with the move; local rekeying advances order
  epoch.
- Bound: the shared add/move actor-command ceiling, independent of Collection size. A captured repair rejects
  structural writes by one exact owner barrier; the original move remains unapplied until retried.
- Growth check: verify fitting-key moves, privacy, CAS, duplicate occurrences and Undo. Include a move beyond
  the ordinary allocation bound and compare the same nine axes.

## Durable Collection order repair and cleanup

The Library owns complete nine-axis actor-command declarations for add/move and repair begin, and fixed page/outbox declarations, at their existing call sites; the declarations describe bounded work and do not create dispatch or reservation authority. Pin with one static nine-axis independence test at 64/512/4096 plus existing unsafe-declaration coverage; no new Search stories.

- Touches: One immutable repair capture/progress row, one exact parent/account fence and at most 128 examined original
  raw occurrences per transaction. Output updates are point CAS operations. Parent order/source fences, invalidation
  and the next stable work intent commit atomically. Terminal cleanup deletes one capture; parent erasure cascades
  only that fixed-size control row.
- Bound: O(128 log N + log M) work and bounded keys/memory per step; O(M log N) total maintenance and O(M/128) durable
  pages, plus one finite terminal cleanup page. Deleted rows pay the same examined-frontier budget and retain identity.
  Structural barriers prevent an unbounded invalidate/restart loop. No `generateNKeysBetween` call receives `M`.
- Declaration: `collection-order-bounds.ts` shares each caller's exact SQL literal and prices the raw 128-row window,
  active point writes, 32-byte generated keys, 48-byte stored keys, trigger lifecycle reads, parent/repair locks,
  account share, time and transaction controls, event fence, result bytes, retries, and durable continuation locator.
  Deleted rows remain in `candidateKeys` and `nativeRows` even when no ordinal is rewritten. An exact 128-row result
  always takes another charged query to observe exhaustion. No deferred unique-constraint statement or per-occurrence
  History event runs during this repair.
- Composition: the original HTTP add/move stays on its actor-authorized `runCommand`; a dense edit rolls back with no
  success receipt, then the catch path issues a distinct currently authorized begin command and returns
  dependency-unavailable without acknowledging the edit. After repair, the same body/key is deliberately retried
  through ordinary deduplication. Pages run one `runCommand` attempt per existing DBOS attempt. Each page commits its
  exact next locator and event through the existing outbox fence; the production effect then calls the existing DBOS
  client with the same workflow name, maintenance queue, repair/step identity and return-existing behavior. The
  continuation request is accounted once outside page SQL and event-fence work.
- Binding: local wrappers surround add/move, begin, page and enqueue at their existing execution owners. They preserve
  authorization, absolute deadlines, attempts, transaction and client identity; they do not create admission or
  funding. Failed edit plus begin is one composed HTTP journey; the later retry is a separate add/move.
- Admission boundary: `runCommand` still has no public whole-command Bound admission port. These descriptors do not
reserve Source work or fund a dispatch. Verify admission across the complete command.
- Growth check: check work and Source staleness, privacy and all nine add/move/begin axes at unrelated scales
  64, 512 and 4096.

## Note member

- Touches: One active Collection read, one member primary-key update, and one Collection touch. Update only the note (at most 1000 characters) or the destination, preserving the other column in that statement. A replacement locator also requires one destination check before mutation. The event subject is the Collection id. Listing rows are unchanged.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 3, plus authorization and the envelope.
- Growth check: `test/library/growth-collections.test.ts`: `Note member has constant rows and statements as collections and its Collection's members grow`. Whole-operation rows and statements are constant and blocks logarithmic at scales 1, 4 and 16, including authorization and the command envelope. Other accounts' and the curator's own other Collections and members, Access rows, receipts, outbox and write-basis rows grow by 500 x scale per partition; each probe Collection has 250 x scale members (250, 1000 and 4000). Every run uses a fresh probe and idempotency key.

## Remove member

- Touches: One active Collection read and one statement that deletes the member primary key and decrements `member_count`. The event subject is the Collection id.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 2, plus authorization and the envelope.
- Growth check: `test/library/growth-collections.test.ts`: `Remove member has constant rows and statements as collections and its Collection's members grow`. Whole-operation rows and statements are constant and blocks logarithmic at scales 1, 4 and 16, including authorization and the command envelope. Other accounts' and the curator's own other Collections and members, Access rows, receipts, outbox and write-basis rows grow by 500 x scale per partition; each probe Collection has 250 x scale members (250, 1000 and 4000). Every run uses a fresh probe and idempotency key.

## Selected occurrence removal and transfer

`POST /v1/collections/{collectionId}/members:batchRemove` accepts `{revision,memberIds}` and returns
`{collection,removed:[{memberId,deletionId,revision}]}`. `members:move` accepts the same selection plus
`destinationCollectionId`, `destinationRevision` and required `after` (null means first), returning
`{source,destination,members}`. Both use the existing Collections gate, update scope/grants, closed noncoercing JSON,
Idempotency-Key, owning partition command envelope and existing member-changed events. IDs are distinct routable
occurrence identities, with 1–100 selected occurrences. The previous per-member move remains an intra-Collection reorder.

Removal checks current original and terminal disclosure, including retained addressed rows on replay. It locks the current parent and exact selected live keys, validates the whole selection, and calls the same
retained-deletion statement as single removal. Every episode keeps its own ID, note, added time, original ordinal
and initial 720-hour owner window. All episodes share the one resulting parent revision; existing exact episode Undo
remains independent of unrelated sibling writes. The parent count, revision and source generation advance once.

Transfer requires two distinct live curated Collections with the same immutable curator and exact route. Mixed
curators/routes return 409; a same-Collection request returns 400. Native `resourceAuthorizationPage` prepares one
immutable two-resource page and applies the actual Access formula before receipt lookup. The live curator share
fence remains held through commit. Current original/terminal subject disclosure is prepared after parent authority,
releasing owning reads before subject-home visits; the transaction checks those exact immutable subject IDs.
Replay rechecks both current parent grants and any selected occurrences now in the destination before returning
stored member data. Destination anchors require the same subject readability.

One transaction locks both parents, compares both supplied revisions, checks destination capacity and all selected
source rows, and transfers the actual rows in source ordinal order. IDs, subject IDs, notes and added times survive.
There is no source deletion episode. Independent previously retained occurrences remain independent. Ordinal gap
exhaustion uses the shared bounded local ordinal planner, defers the existing unique constraint for
that transaction, then window rekeying/transfer and both parent updates commit atomically. An exhausted window instead
admits the separately authorized destination repair and returns `503` with no transfer success receipt. Source survivor order is unchanged.
Each parent advances count/revision/source generation once; destination order epoch advances once when respaced.
Per-occurrence existing events feed the native monotonic listing producer, including duplicate survivors and all
public/private combinations. No public count is written by the command.

Cost: parent and occurrence validation uses exact route/Collection/member point keys, O(selected log N), with at
most 100 selected changes and two parent keys. Subject preparation visits at most 101 distinct originals, in the
existing raw-100 helper pages. Destination placement examines at most 128 resting occurrences and allocates at most 100 selected keys; retained repair follows the bounded order-work contract above.
Retained history is never searched. `collection-batch-growth.test.ts` adds API rollback/privacy/lifecycle coverage
and native 64/512/4096 live/retained/unrelated growth at fixed batches 1 and 100, including fixed full destinations; captures use the existing inclusive
Access, receipt, custody, outbox and listing accounting with unchanged bounds and raw plans/bytes.

## Private Collection occurrence structure history

Curators of ordinary curated Collections can page the private structure stream at
`GET /v1/collections/{collectionId}/structure-history` and compare one or two addressed recorded changes at
`GET /v1/collections/{collectionId}/structure-history/compare`. The stream records successful occurrence add, note,
move, deletion, restore and same-home transfer effects inside the existing member writer transaction. A transfer
records a source removal and destination addition atomically with the same occurrence identity. Batch changes remain
separate addressed deltas. Replay, rejected writes, rollback, present-member skips and no-op notes do not add rows.

Keep at most 1,000 deltas per Collection and 16 operation groups per occurrence (at most 32 rows); cap each before/after operand at 32,768 serialized bytes.

Each delta returns its decimal `changeNo`, signed address, native operation and recorded time, exact occurrence ID, member revision, and
bounded before/after states. It does not return a Subject ID or a write operand. Subject enrichment is explicitly
`withheld`; curators can still distinguish repeated occurrences by their separate member IDs. The current
Collection read establishes current curator/account authority before and after each bounded journal read. The route
uses the existing `collection:update` action and account lifetime in both cursors and addresses. Responses are
`private, no-store`. operationIds are `collection.structure_history_list` and
`collection.structure_history_compare`, matching metadata history's `<resource>.<verb>` pair.

Pages return at most 50 deltas plus one lookahead, and comparisons read at most two selected rows. Each Collection's
head serializes its native change number; opaque cursors and addresses bind the Collection, curator account lifetime,
structure stream and retained coverage basis. Coverage distinguishes known recorded changes, pruned gaps, and
pre-installation history that remains unknown. New Collections have coverage from creation. The journal never
reconstructs an old snapshot from current ordinal keys or scans all members. Placement context stores addressed
neighbor member IDs when observed; a restored deleted occurrence reports its earlier placement as unavailable.
Physical respacing and order repair are not logical movement.

An interrupted review can resume without a live cursor. Supply both the original
`basis.throughChangeNo` as `throughChangeNo` and the last processed `changeNo` as `beforeChangeNo`.
Both are positive decimal strings. The upper bound cannot exceed the current head. The exclusive
seek uses the same index and requires current authority again. Use the returned coverage and check
consecutive numbers down to the last completed review. An intervening purge can remove a row in
the middle, even if both ends remain. Reassess the live list after a gap. A number cannot be used
for addressed comparison. [Resumption and curator checks](../../test/library/collection-structure-history.test.ts)

History endpoints are private, current-curator only and `no-store`. They recheck the current curator and active
account authority after reading the bounded journal page. Historical Subject context is explicitly withheld and raw
Subject IDs are not returned; an authorized occurrence change remains inspectable without current Subject
enrichment. Existing public Collection readers and `collection_listing_history` remain unchanged. Terminal Collection erasure
cascades its history head and changes; curator erasure removes the private head when Collection ownership is retired;
terminal member purge erases that occurrence's retained changes through its existing bounded member-delete lifecycle
path.

Cost: one current Collection authority read before and after a fixed repeatable-read journal page, at most 51 raw
rows for a page, or two indexed address reads for comparison. Append and retention use the per-Collection change
index and per-occurrence operation index. Terminal member erasure removes at most 32 retained rows; a Collection retains at
most 1,000. No foreign Subject calls or Library connection are held during external observations.
