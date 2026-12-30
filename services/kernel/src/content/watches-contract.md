# Watch publications and return to a discussion

Separate a [watch](watch-management.ts) from a [saved reading position](thread-reading-position.ts), unread
state, a [private Realm view](discussion-views.md) and a private Favorite. Reopening an item must still pass current access.

## Publication watches and private management

`GET /v1/publication-places/{placeId}/watch?kind=discussion|review` is a private `no-store` read. It returns
`placeId`, `accountId`, the current `viewer` state (`watching`, `revision`), current `actions.watch`,
`actions.unwatch` and `actions.replace` advice, and a native source position. It checks actual account ownership, account read and
update authority and the selected policy's current disclosure twice. A changed observation returns 409.
Concealed or unknown sources return 404. An admitted missing watch state returns revision zero.

One account keeps one watch per place and publication kind. A watching viewer without `scope` watches
the whole place. A Realm discussion watch can instead cover any of 1–32 direct assignment options.
Its private `scope` contains `policyRevision`, `choices` (each with `choiceId`, `fieldName` and `name`)
and `incomplete`. When some choices are unavailable, return only visible choices and set `incomplete`.
A null scope means no choice can be disclosed. Keep the watch removable and suppress only its
unavailable matches. Personal watch state stays out of public discussion lists and notification preferences.

[Resolve an option](board-watch-choice.ts) using the private directory grant, current Realm read access
and published discussion policy. This includes a protected Realm while the reader has access. Each
Subject in the selected path must still be disclosed to the reader and publicly. Local labels follow
the Realm's audience. Renames keep the same option ID. Removing and recreating a label creates a
fresh ID. A parent selection only matches a direct assignment to that parent. Approval fields cannot
be assigned at first publication and cannot be watched for new openings.

### Cost private publication watch

- **Touches:** three current account read admissions, two account update preparations/evaluations,
  two exact account-home watch key reads, two point policy resolutions and two original policy reads, including each reader's nested
  Board/Realm/Access/Accounts work and internal disclosure rechecks. Charge every pool, runner,
  preparation, indexed prefix, retained body, copy and serialization separately from command work.
- **Bound:** two selected watch rows at most, no inventory or publication scan, two bounded native
  Board presentations and a constant-sized DTO (IDs, boolean, integer revision, three closed advice
  values and source position). A scoped watch adds one bounded observation of up to 32 visible
  choices between the account-home reads. Each observation checks the gate twice and the original Realm
  and policy twice. At most 8 fields and 64 options supply all paths. Their union of up to 64 distinct
  Subjects passes current summaries for the caller and the public plus their final verification. The visible label bounds are
  80 characters for the field and 512 for the option. Existing native account, Board and Semantic costs apply.
- **Growth check:** [`board-watch-page-journey.test.ts`](../../test/content/board-watch-page-journey.test.ts) independently grows unrelated account watches, Board
  subscribers, tombstones/rewatches, publications and Access/Accounts history at 256/1024/4096. It asserts the
  initial/final Board and selected-watch reads, nested Access preparations/evaluations, retained DTO, copy and
  serialized bytes, and indexed physical work. The Access and Accounts fixture makes 15 indexed account
  lookups and 136 indexed grant lookups (36 candidate and 100 final formula probes). The growth check counts
  actual PostgreSQL index loops at each scale before allowing one additional level per descent. This allowance
  applies only to that fixture's logarithmic block series. The row, statement and byte bounds stay constant.

## Update a publication watch

Publication watch PUT sets `watching` with `expectedRevision`. For selected discussions send
`selection: {choiceIds, policyRevision}` with `watching: true`. Supply the complete set of 1–32 distinct
IDs and the observed policy revision. The command sorts the IDs before comparing the watch and binding
the receipt. It checks the exact directory grant, Realm, policy and all referenced Subjects before
accepting a set or replaying a receipt. Any change between active scopes requires `replace: true`.
Switch to all discussions by omitting `selection` and setting both booleans true. Stop by sending
`watching: false` and the watch revision alone. An empty selection is invalid.

[Write the watch and its enrollment keys together](board-watch-write.sql). Adding Releases to Bugs
preserves the watch ID, creation time and Bugs enrollment. Releases starts at the command time.
Removing and adding Bugs again starts a fresh Bugs enrollment, even if Releases continued throughout.
Disjoint replacements, including a switch to or from the whole place, start a new watch identity
and cutoff. Every scope change advances the watch revision. A stopped row retains its revision and
clears every enrollment. Management requires `kind=thread|publication`. An unavailable row retains
only its personal removal identity and subscription metadata.
Private watch methods refuse an operator acting as a different account, even with a cursor from that account.
Inventory retains each active watch episode and native target observation through final disclosure. A missing or concealed target stays privately removable.
Native watch receipts and private change events enroll their account owner in shared history erasure; the permanent
command-kind assignments are `content.board.watch=8` and `content.watch.remove=9`.

Shared History registers only these two receipts and their two v1 private events as exact no-response and
no-projection dispositions; source, owner association, account barrier, effects settlement and open-consumer proofs
still gate payload minimization, while applied receipt replay metadata and current watch commands remain unchanged.
The one-time registry digest change reopens pending History work at its existing bounded cadence.
`publication_activity` is independent of `thread_watch`, optional, default-on, in-app only, without historical backfill.

Opening fanout uses 20 recipients per durable page, matching the native Inbox's default presentation page.

| Consumer | Mounted operation | Result |
| --- | --- | --- |
| Publication watch | `GET /v1/publication-places/{placeId}/watch?kind=discussion\|review` | Current personal watch state and advice |
| Publication watch | `PUT /v1/publication-places/{placeId}/watch?kind=discussion\|review`, `{watching,expectedRevision,selection?,replace?}` and `Idempotency-Key` | Confirmed state and revision, or 409 for a stale revision. Retry reauthorizes before receipt lookup. |
| Watch settings | `GET /v1/accounts/{accountId}/watches?kind=thread\|publication&limit=&cursor=` | `{viewer,actions,items,next}`, limit 1–20, default 20, oldest first in the selected owner's range |
| Watch settings | `DELETE /v1/accounts/{accountId}/watches/{watchId}?kind=thread\|publication`, `{expectedRevision}` and `Idempotency-Key` | `{removed:true}`, including an already absent own identity |
| Inbox | `notifications.list` with `publication_activity` | Exact thread and post with current native disclosure |

A thread watch management row has revision 1 for its unique edge. Publication watch state retains a CAS
tombstone. Rewatching rotates its identity and creation cutoff. Listing and removal send no notice.

Each management page names the current owner as `viewer`, supplies page-level `actions.remove` from one
account:update observation taken at admission and again before the final owner fence, and repeats the command
identity needed for removal on every row. Concealed rows omit target identity, title and destination. Advice is not
command authorization; `removeWatch` still reauthorizes. Changed advice during the read is an unavailable dependency.

## Read or remove a watch in Settings

The native reader is
`listWatches(deps: WatchDependencies & ContentCommandDependencies, actor: Actor, accountId: string, input: {kind: WatchManagementKind; limit?: number; cursor?: string}, deadline: number): Promise<WatchManagementPage>`;
`WatchManagementItem` is the closed union of available thread items, available publication items and unavailable items,
each with `command`; `WatchManagementPage` is `{viewer,actions,items,next}`.
Web imports `createKernelClient(origin: string, options?: KernelClientOptions): KernelClient` from `@rezics/client`;
options are `{fetch?, headers?, session?, onSession?}`. The generated inventory contract uses
`client.accounts({accountId}).watches.get({query: {kind, limit?, cursor?}})`;
removal is `client.accounts({accountId}).watches({watchId}).delete({expectedRevision}, {query: {kind}, headers: {'idempotency-key': key}})`.
Use the generated [watch management types](../../../../packages/client/src/kernel/content/schemas.d.ts).
Keep a separate client and session per viewer. Encode the idempotency key as a JSON string containing
the UUID. Preserve the native problem `code`, `retryable`, `request_id` and `Retry-After`. Retry a transient
list failure with the same kind and cursor. Restart without a cursor after expiry or invalidation. Advance
only after a successful response.

An available item has `id`, `kind` (`thread` or `publication`), `revision`, `createdAt`, `state`, `resourceId`,
`title`, `place: {placeId,title}` and `command`. The place identifies the Realm or Global Context. Global
has a null place title. Preserve nullable titles and their 1,024-character bound.
[Settings](../../../../apps/web/src/settings/watch-native.ts) links a thread by `resourceId` and a publication
by `place.placeId`. An available scoped publication includes its private `scope`. Settings lists the
visible choices and links to their exact IDs with `match=any` for multiple options. A partly visible
watch still allows explicit replacement or removal. The place supplies no removal authority.

[Watch management](watch-management.ts) observes a thread or the underlying Board for a publication,
then discloses the current Realm if the place requires it. A thread uses its retained finalizer after that
lookup. A publication rechecks the original Board and validates the Realm again at final disclosure.
Keep both rounds’ original identity, partition, epoch, title, visibility, security revision, availability,
place and Realm evidence. A changed visible witness or an unavailable item becoming visible requires
a retry. If the target or place disappears, discard the observed labels and return an unavailable item.

Denied and absent resources both return `{id,kind,revision,createdAt,state:'unavailable',command}`. They contain no
resource identity, title, author, place, Realm label, owner, destination or denial reason; `command` is the owned
subscription identity after a ban. Concurrent removal skips the row and advances its raw key. Sparse or empty pages
can continue; there is no request refill. Encrypted
cursors bind viewer, selection, page size, client, operator, authentication epoch and actor-home partition generation,
retaining database microsecond keys. Native self-account authority precedes cursor parsing and new receipt lookups.

## Deliver one opening notice

The opening's `publication_choices` starts with the directly assigned IDs at immediate or delayed first
publication. Each reclassification intersects that set with the new choices. The set can only shrink.
Moving a discussion from Books to Music creates no Music notification. Moving it back cannot restore
the old Books delivery. Editing a different field preserves the surviving Books assignment.

[Delivery](board-watch-notices.ts) checks the recipient's exact directory grant and
[standing Realm read access](reads.ts) before and after resolving the current options. A protected
Realm ban or loss of read access suppresses the pending notice even when the directory grant survives.
Delivery also requires standing Subject access and current post access. At least one identical option must survive
the original publication, the recipient's eligibility checks, the last source observation and the
[active enrollment check](board-watch-active.sql). An enrollment must predate publication. Matching
several options yields one recipient decision. Later changes leave finalized Inbox items intact.
The generic notice discloses its current discussion through the ordinary Inbox checks and carries no historical field labels.

`registerContent` mounts `content_board_watch_notice` through `contentNoticeEffects` with the default worker's native
Access. It checks the exact original publication partition/epoch/position/event identity in the outbox and current
first post, thread and publication revision. Delayed first publication counts. Historical imports, ordinary revisions
and restores do not emit this original publication. A source refusal commits completed work so restoration cannot
reopen it. Candidate timestamps retain database precision. Range checkouts end before recipient Access. Current
source/board/thread/Realm/place eligibility precedes the delivered preference/finalization path, which additionally
locks the live personal edge and suppresses an already sent reply, mention, thread or subscribed-view notice from that source. All optional
finalizers serialize on the same recipient/source advisory transaction key, and opening notices check
for a prior [saved-view or publication delivery](notifications-contract.md#notify-a-participant-about-a-decision). Refusals
remain final across preference changes. The account-home watch and its inverse enrollment keys
change atomically. Erasure includes board tombstones and cascades to every enrollment key.
Retention includes board source progress. [Saved views](discussion-views.md#new-publication-alerts)
share the opening's work row with an independent cursor. Later reply, approval and answer events
can qualify a view. They have their own progress and never rerun the Board watch pass.
A verified later event can reach a withdrawn source before it has any work row. Record
that refusal under its event identity and the original opening's retention cutoff.
A replay with a mismatched outbox record cannot create or close work.
The finalizer's current native account point also fences suspension/authentication fencing committed after the
released source Access checks. This is independent of the optional preference; required moderation remains on its
existing mandatory path.

### Cost board state and self-removal

- Touches: shared current account authority, current board disclosure for read/set-true, an actor-home PK state read,
  at most one watch mutation plus its bounded enrollment changes, and the native `runCommand` envelope
  for writes. Stopping or removing a watch needs no fresh classification permission.
  A choice enrollment or replay also checks the exact gate, prepares current Realm and Subject access,
  reads the selected policy, and verifies the same policy revision, Realm and up to 64 Subject originals
  in the write snapshot. Authority and receipt costs include these dependencies on each attempt.
- Bound: read is `Q_self + Q_board + Q_point`; set is `Q_self + Q_board + C + 2*Q_point`; removal is
  `Q_self + C + 2*Q_point`. Add the option observation to a scoped read and the enrollment
  proof above to a scoped write. The write statement updates one watch, deletes up to 32 old
  enrollment keys and tries up to 32 inserts. Conflicting retained keys keep their start time.
  `C` includes the actual
  shared authorization, time, transaction controls, partition, receipt, outbox, history account guards/locators and write basis. Retry reauthorizes,
  reads its receipt and skips the body. No-op/retry has nonzero cost. Each mutation maintains a fixed set of indexes.
- Growth check: [`board-watch-growth.test.ts`](../../test/content/board-watch-growth.test.ts) runs the real mounted read and same-key set retry at 256/1024/4096
  subscriptions alongside both management selections and durable delivery. Each native operation owns a separate
  bounded capture at all three scales, on a fresh instance of the same connected fixture; their costs remain
  additive. This preserves the harness's fixed telemetry ceiling without dropping native plan evidence.

### Cost selected management page

- Touches: current shared `account:read` and home epoch at entry, two `account:update` advice observations, one
  actor-home indexed range, an ordinary native `readThread` or `readBoard` plus an exact current source-row read for
  each examined key, then a second ordinary native disclosure and exact source-row read for each retained key after
  all first-pass hydration, followed by the same account, session and home checks. Each source-row read returns at
  most one active episode and preserves its resource, creation time and revision; the page stores compact native
  context witnesses, not first-post bodies or copied Realm authority.
For each disclosed thread, charge the current Realm read for a non-Global place (`Q_place`) and
  the retained thread finalizer (`Q_thread_recheck`). The latter includes the exact chain, first Post,
  original Board recheck, current Access checks and citations. A concealed thread skips the place read.
  A concealed place skips finalization. For a publication, charge the selected Board observation,
  non-Global Realm read and retained Board confirmation in each round. Include the extra final check
  (`Q_publication_final`) for each retained publication with a current presentation, including any
  repeated Realm and Board observation. For a scoped publication, each round and the retained final
  confirmation also pay for [one scope observation](#cost-private-publication-watch), so at most
  R+2P such observations contribute to the page. Each item carries at most 32 disclosed choices.
  If every option is hidden, return a privately removable unavailable row.
- Bound: `Q_self + Q_home + 2*Q_update + Q_range(R) + R*(Q_native_initial + Q_episode) + P*(Q_native_final + Q_episode) + (R+P)*(Q_place + Q_thread_recheck) + P*Q_publication_final + Q_self_final + Q_home_final`.
  R ≤ 100 examined keys and P ≤ 20 retained. For publication management `Q_thread_recheck` is zero and
  the ordinary Board confirmations belong in `Q_native`. For threads `Q_publication_final` is zero.
  `Q_range` is one statement over at most 100 subscription rows. Each `Q_episode` reads at most one row
  in one statement. `Q_update` prepares and evaluates `account:update` once for the page per round.
  Include actual reader preparation, evaluation and transaction controls. Release each checkout between
  calls. Separate pools do not share an atomic snapshot. A failure returns no partial page or cursor.
  Retrying pays for dispatched work again. GET starts no runner. Removals use the command receipt and
  History phases below. Memory is O(R+P+D) for the native reader limits D. Return at most 20 compact
  items with place metadata, viewer and action advice and a cursor of at most 4,096 characters.
  Never refill or query all partitions.

- Growth check: `board-watch-growth.test.ts` executes both mounted selections at 256/1024/4096 with fixed selected
  identities, homes and page limits while separately seeding unrelated identities, selected identity rows, selected
  post revision history and expired selected/unrelated Access grants. Captures retain actual SQL, transaction
  controls, physical rows/blocks, pool background work and request/response bytes; the fixture also counts Access
  preparations/evaluations and materialized DTO, retained item and serialized UTF-8 bytes. It repeats an unavailable
  read with the exact same cursor, rejects large scans of watch, revision and grant histories, and records zero
  registered runner phases for these direct calls.

### Cost native command envelope used above

- Touches: `runCommand` → `boundedRead`/`mintTime`, `resourceAuthorization.prepare`, the process-local command
  gate, [`command/read-receipt.sql`](../command/read-receipt.sql), the owning body, `guardHistoryAccounts`, [`command/fence.sql`](../command/fence.sql) or [`command/no-effect-fence.sql`](../command/no-effect-fence.sql), and
  `recordCommandHistory`/[`history/adapters/record.sql`](../history/adapters/record.sql). The watch authority anchor's validation callback performs zero SQL;
  shared Access preparation and its actual permission formula remain charged. Prepare each external
  observation before checkout and verify its original evidence in the transaction. The native process gate performs no SQL and admits at most 64 waiting requests.
- Bound: per successful attempt, excluding the separately charged domain body and shared Access, data statements
  are `3 + 2*A + (1+E)`: one time mint, one receipt lookup, one commit fence, two seal statements for each distinct
  history account A≤64, and one history insert per receipt/event artifact (E≤1). History seal statements seek/upsert
  exactly A keys and read exactly A phase points; the history inserts write at most `(1+E)*A` locator rows. The
  mutating fence reads/updates one partition and writes one event, one write-basis row and one receipt; no-effect
  instead reads one partition and writes one receipt. Receipt lookup seeks only the native retained key-version
  candidates R, not a principal's historical receipts (the version codec is one byte, R≤256). The owning body adds
  one subscription point plus one bounded write including the enrollment changes above. A matched receipt skips the
  body, history guards, commit fence and locator writes, but retains time mint, shared authorization and lookup.
  The current native executor emits BEGIN twice, three SET LOCAL controls and COMMIT for a successful write,
  in addition to the time mint's BEGIN/SET LOCAL/COMMIT; replay omits the final SET LOCAL. Charge failed attempts'
  controls/ROLLBACK and all their dispatched reads too. Native contention retries multiply the per-attempt work
  by their actual count under the original request deadline; this journey introduces no new retries or deadline.
  Memory adds O(A+R) to the shared Access dependency budget D.
- Growth check: the native journey includes first-time same-state commands, exact receipt retries and removal of
  unavailable entries for both selections; statement/control and physical costs include this real executor rather
  than an injected command port or a fitted allowance.

### Cost board-opening page

- Touches: `readOpening` runs one partition point and one exact envelope/thread/post/revision query. Its native
  envelope has at most `MAX_COMMAND_EVENTS=1000` events. `loadPage` runs BEGIN, partition fence, work INSERT, work lock,
  a [bounded merge](board-watch-recipients.sql) of recipient ranges and COMMIT. Advancing runs BEGIN,
  partition fence, progress UPDATE and COMMIT. A single board range can skip an arbitrary prefix of
  unrelated selections. Seek the index for whole-place watches and one active choice index range for each
  surviving ID. Each seek starts after the same timestamp and watch ID and ends before publication.
  With B≤20 and S≤32 surviving options, at most (S+1)×B keys enter the merge, at most 660 overall.
  Group by watch and keep its earliest key in the current window before applying B. Each range
  has distinct watches, so an omitted key has at least B earlier watches in that range.
  Recheck each returned watch's exact account and Board prefix of up to 32 enrollment keys
  (at most 640 overall) for all surviving matches, including later ones beyond the seek limits.
  A later key for the same watch still advances the cursor. Skip its recipient work when an earlier
  matching enrollment survives. If that enrollment disappeared, the durable recipient/source
  decision still prevents redelivery. At most S keys per scoped recipient can advance over all pages.
- Bound: fixed work is eight data statements and four transaction controls, one bounded original-envelope range,
  three original source points, up to two revision restriction probes, three load progress/fence points,
  two advance/fence points and the bounded merge above. Per recipient charge the current source,
  `postReadableByAccount` and the delivered finalizer. Scoped recipients additionally require one
  scope observation as above. Workers check the exact account grant and standing Realm access twice,
  with one verified public summary read and at most 64 standing Subject decisions, without a synthetic client.
  Finalization uses BEGIN/COMMIT and at most nine data statements: partition fence, recipient/source advisory lock, previous decision, terminal
  account, account/preferences join, active edge, three-kind notice overlap, decision INSERT and notice INSERT.
  Those statements touch at most eleven original rows plus one enrollment prefix of up to 32 keys.
  Duplicates, unavailable and suppressed recipients retain all
  dispatched work. Native post disclosure expands to two released snapshots (each BEGIN/COMMIT plus partition),
  two chains (thread, at most H=33 posts, selected revision) and at most H+3 native
  `accountStandingCheck` invocations (thread, posts and the Realm twice for a Realm publication). Each post point
  joins its current revision and optional moderation decision. Thread and revision points are unique-key reads. Shared Access's
  dependencies and query/control statements remain charged through those original callees.
  Thus each step is `Q_fixed + B*(Q_subscription + Q_current_authority + Q_delivery) + D*Q_dependency`, with the
  fixed/load/advance, raw candidate/active point, exact source/native disclosure and remaining finalization expansions
  above. No suppressed path is charged zero or assigned a fitted allowance. Memory is O((S+1+32)×B+D), with one fixed
  30-second deadline per page. Persisted exact raw keys keep progress monotone across unavailable/removed rows.
  A withdrawn source closes an existing work row with one additional point UPDATE in the load transaction and
  skips its recipient range and advance transaction; restoration cannot resume the old partially processed opening.
- Growth check: the same journey executes two native pages per fresh original publication at 256/1024/4096 with
  unchanged B/P/D, an unrelated choice prefix, positive, preference-suppressed, self-suppressed and missing
  recipients. [The mounted Realm journey](../../test/content/publication-place-controls.test.ts) covers
  overlapping edits, staggered cutoffs across a page boundary, moves, protected Realm and directory grant loss,
  retirement and self-removal. Physical costs for 32 overlapping options remain unmeasured. The growth fixture captures physical
  rows/blocks/statements/bytes and transaction controls, rejects large watch-table sequential scans and checks sparse
  durable progress. Connected tests replay the default registered effect and preserve refusal after preference reset.

### Cost board erasure and retention

- Touches: the durable account erasure's final stage selects/deletes at most 50 board rows including tombstones.
  Compatibility cleanup and source retention share the existing 1000-row total budget with other notice work.
- Bound: one data statement plus the existing BEGIN, partition fence and COMMIT; at most 50 selected and 50 deleted
  original rows, with at most 32 indexed enrollment deletions per watch, 1,600 per durable page.
  The larger shared cleanup budget allows up to 32,000 enrollment deletions if all 1,000 rows are
  active scoped watches. Retention uses its separate work keys. Each finite page releases its checkout
  before continuing.
- Growth check: the same three-scale native journey erases 50 original board rows, including tombstones, per
  measured step using the actual erasure participant's page method. Connected outcomes exhaust cleanup and replay
  prior publication after removal.

## Remove or restore a personal discussion item

Clearing a saved position, unread marker or named Realm list withdraws the current row into
[account Trash](../../../../docs/capabilities/accounts/deletion.md). An active-only index frees
the slot immediately. Clear and deadline expiry keep the private inputs. Reuse the original save
authority on restore, including current post or Realm checks. A replacement in that slot blocks
restoration. Never disclose stored targets through Trash preview. Account cleanup drains up to 50
exact row identities per transaction, including inactive versions.

## Private discussion positions

`PUT /v1/threads/{id}/reading-position` saves one explicit post for the acting account, or clears it with
`postId: null`. The matching GET returns `none`, `saved` with a current post ID, or `restart` for a readable thread
whose saved post is unavailable. Opening a thread never saves a position. Account erasure removes the same rows.

`GET /v1/me/thread-reading-positions` lists those positions in ascending thread ID order. It returns private,
no-store `{items, next}` pages. Each item contains the thread ID, nullable title, discussion or review kind and
a saved or restart position. The list omits inaccessible threads and openings. A withheld post or ancestor
leaves only restart. If an author deleted a public parent, an otherwise readable reply can remain
reachable through its placeholder. Both disclosure rounds must agree on that ancestry and the exact
metadata read must still admit the reply and its current revision. A deleted opening or target cannot
qualify this way. Opening the thread or [locating the post](thread-reading-contract.md#linked-post-location) checks access again.

Omit the cursor on the first request. Continue with `next` until null, including after a short or empty page.
The encrypted cursor binds the account, client, delegation, authentication epoch, home partition epoch and page
size. Invalid, expired or mismatched cursors return 400 `invalid_cursor`. The page exposes no total or timestamps.

The account range seeks strictly after the last examined thread in the active `(route, account_id, thread_id)`
index. Selection and final confirmation each read at most eight rows and one lookahead. Two native header
rounds batch the selected threads, publication places, openings and up to 33 post levels per saved target.
They compare current disclosure witnesses without loading post bodies. Only the account and returned threads
contribute session anchors. The account owner and session fence are checked before returning the page.

## Private unread markers

`GET /v1/threads/{id}/read-frontier` observes a signed-in reader's explicit boundary. A marker
`from` a post starts there. A marker `through` a post starts strictly after its native creation
timestamp and ID. A readable opening is required. The response distinguishes no marker, restart after
a lost source, a disclosed next post, more replies to examine and a currently exhausted range.

`GET /v1/me/thread-read-frontiers` selects four account keys in thread ID order with one lookahead.
The encrypted continuation binds viewer, client, delegation, authentication epoch, page size and home
epoch. A bounded seek per selected marker takes at most 20 successors and one lookahead in one native
snapshot. Both endpoints use the position reader's two disclosure rounds over at most 168 opening and
post references before deduplication. A sparse window with more candidates uses the existing encrypted
thread posts continuation after the examined range. No concealed ID or timestamp is returned as a key.
The list omits unreadable openings and never refills. A readable candidate that changes between
the two rounds requires a fresh request. The exact [Post metadata read](./reads.ts) checks any
protected target that needs a buyer benefit and any candidate below an erased public parent. This
adds at most one point read per such target, even if both conditions apply. Page grants and bodies
are excluded. The reader checks the selected marker versions, owner and current session before
returning private, uncached results.

`PUT /v1/threads/{id}/read-frontier` takes `expectedVersion` and a nullable `mark`. The first write uses
a null version. Clear sends a null mark. A stale observation returns 409. The saved reading position,
Inbox, watches and progress have independent lifecycles. An ordinary read never advances any of them.

## Private Realm lists

`GET /v1/me/discussion-lists` returns up to eight personal slot numbers, versions and names. Only an
explicit `slot` selection resolves its one to four ordered Realm IDs. Each active head must survive a
second current Community read with the same revision. Missing or changed sources leave an unavailable
position. The response includes no stored Realm labels. A changed list version invalidates the selection.
The [Following panel](../../../../apps/web/src/library/following-reading/mixed-reading.md) additionally
requires a current Realm follow before showing a source. A stored ID grants no authority to read it.

`PUT /v1/me/discussion-lists` takes a slot, expected version and either a complete list or null to
delete. A new list uses a null version. A name is trimmed and contains 1–64 Unicode characters.
IDs must be distinct and currently readable on save. Removing a list does not require access to its
former sources. Replacing a different version returns 409.

Both private commands use account update authorization, owner-scoped command receipts and the account
erasure fence. Changes assign a fresh version and emit an empty owner event. Exact retries retain
the original command identity. The bounded account cleanup includes both tables and their history.

## Private favorites

[Favorites](private-favorites.md) is a private built-in Collection. Content owns its unique memberships, personal notes, ordering and explicit sharing of individual saves.
