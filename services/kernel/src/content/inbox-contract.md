# Read the Inbox and mark notices seen

Follow [the private page](notice-inbox.ts) through [current disclosure](notice-disclosure.ts). Use the exact
notice command for one item. A bulk acknowledgement moves the seen frontier.

## Private Inbox operations

`GET /v1/accounts/{accountId}/notifications?limit=&cursor=&selection=&kind=` lists the authenticated account's inbox.
`GET /v1/accounts/{accountId}/notifications/count` returns its bounded current-visible unread summary.
`POST /v1/accounts/{accountId}/notifications:markSeen` advances its seen marker with `{ through: <notice id> }`.
`POST /v1/accounts/{accountId}/notifications/{noticeId}:markSeen` acknowledges exactly one owned item and leaves
the bulk marker unchanged.

Both POST operations require an `Idempotency-Key`. Each account and operation has its own key space.
A retained key on the original owned notice returns 204 again. Reusing it for a different owned notice
returns 422 `idempotency_conflict` without marking that notice. A fresh key binds even when the item is
already read. The request deadline covers viewer checks, checkout, locks, writing and commit.
Retry an uncertain result with the same key and notice.

The inbox is private to its account. Naming another account returns 404
for list, count and either seen action. The GET list returns newest first, using an immutable notice ordering to break
time ties. `limit` is 1–50, default 20. `selection` is `all` or `unread`, default `all`. Unread seeks the recipient home
index for unacknowledged notices newer than the seen frontier and stops after the same candidate budget. Optional
filters `reply`, `mention`, `thread_watch`, `moderation_decision`, `answer_change`, `status_change` and `discussion_view`
seek the matching ordered recipient index before the candidate cap.
For watched replies, All uses the [ordered watch notice index](../../db/content/migrations/20261228082657_inbox_thread_watch_index.sql)
and Unread uses the existing recipient unread kind index. Each watch notice adds one entry to the
ordered index. This selection identifies the delivery reason. Stopping a watch prevents future
deliveries without deleting earlier notices. It cannot substitute for current post admission.

Moderation includes the recipient's report outcomes, author decisions and appeal outcomes. Access to a receipt
is independent of access to its original target. Both selections still apply current disclosure to every result.
The opaque list cursor ([`src/tokens/list-cursor.ts`](../tokens/list-cursor.ts)) binds the account,
selection, requested kind when present, limit, current client and authentication epoch. It contains the last raw
candidate examined, so retrying an unavailable source repeats the same page. Changing either filter starts without
a cursor. An account replacement cannot reuse its old cursor.

## Disclose the current page

The page returns the current viewer, applied selection, applied kind when requested and owner-admitted actions.
Bulk `markSeen.through` is a displayed notice identity. An unread continuation omits this global action. Any kind-filtered
page offers only individual acknowledgement because a global through mark could include other kinds.

`GET` and `PUT /v1/accounts/{accountId}/notification-mutes/{threadId}` read and set the signed-in account's
exact discussion mute. The current account and a readable thread with an available opening are required to
read or set a mute. Clearing a choice after access changes updates only an existing own row. The recipient
transaction serializes this point with optional delivery for the same thread. An unmute retains its cutoff
through the notice redrive horizon. Later publications can deliver using normal preference and source checks.
Compulsory moderation producers and existing Inbox rows are independent of this send gate. Indexed retention
elects idle routes with expired cutoffs, and account erasure removes active and cleared rows in bounded pages.

`GET /v1/accounts/{accountId}/notification-mutes?limit=&cursor=` lists active choices for the current
account. It seeks at most twenty active episode IDs per page, plus one for the continuation. Its encrypted
cursor binds the account, client, authentication epoch and limit. The list rereads ordinary Thread and
opening Post authority without loading bodies. An unavailable target stays in the inventory with only
its independent mute ID and a withheld state. It carries no original thread identity, title or link.

`POST /v1/accounts/{accountId}/notification-mutes:clear` accepts that exact `muteId` and requires current
account update authority. It checks the active episode under the existing recipient and thread ordering
and retains the existing cutoff. Repeating a clear succeeds when the episode is already absent. Remuting
creates a new ID, so an older command cannot clear the replacement. Neither operation changes historical
notices, subscriptions, or required notification delivery.

Each item contains its installed kind, a current actor projection, current board/thread labels where disclosed, an
exact target action, a one-item seen action and `unread`. Current actor names come from bounded Accounts identity observations on this
request; admitted avatar summaries come independently from Content Media; deleted or unavailable actors have the explicit `Former or unavailable account` form. Moderation notices use
the `Moderation team` actor. Reply, mention, watch and saved-view candidates prove the exact source id, target,
full bounded post ancestry, thread, board and Realm using header/reference reads without reading post bodies.
For direct and watched replies, decisions on discussions and saved-view matches, `target.place` names Global or the currently admitted Realm (ID, title and nullable address). The
existing Realm head join reads the label and address in the same rounds as the visibility decision. These fields
add the size of the current Realm title and address to that row and each disclosed reply, with no per-item lookup.
No notice stores a copy. The final
target and Access witnesses are checked again before an item is returned. Moderation-decision notices require current
author ownership; moderator inspection does not grant an Inbox notice. Report outcomes require the recipient's current
reporter-owned record and never include its reason or evidence. A reporter's retained record can remain visible while
its target context is withheld. Unreadable ordinary targets are omitted without exposing their notice or target ids.

[Decision notices](notifications-contract.md#notify-a-participant-about-a-decision) also verify the
selection and place policy before and after actor composition. A selected answer adds two exact
Post metadata reads per round for the opening and selected revision. The target context checks
the current head. A status adds a private classification gate per round. Only a current status
assignment carries `target.status`, the current option label up to 80 code points. Clears open
the opening Post. The list and summary stop before a thirteenth decision candidate. The list
cursor resumes with that unexamined row and the summary signals a lower bound.

The page examines at most four times its limit (maximum 200) raw notice candidates from the selected population. Sparse pages advance across the
last candidate examined and are neither an empty Inbox nor an exhausted unread range. A dependency failure returns an error without a cursor, so retry does not skip candidates.
`GET .../count` takes at most 200 unread candidates and one extra to detect truncation. It shares the
unacknowledged recipient range with Unread, reading oldest first. The list reads newest first.
It returns `{ count, capped, basis, witness }`; `count` is at most 100, `basis` is
`current-visible-unread` when the candidate range was complete and `current-visible-lower-bound` when more raw
candidates may remain. `capped` means the returned value is a lower bound because the candidate range or 100-visible
cap was exceeded. The current-disclosure witness records the summary time. A failed source read is unavailable, never
an invented zero.

## Summarize and acknowledge unread notices

Scan at most 200 unread candidates through current disclosure and return at most 100 visible; the summary is exact only for a complete range with up to 100 visible, otherwise `capped` marks a lower bound.

Unread list selection seeks the recipient home index for unacknowledged notices newer than the seen frontier, with the existing `min(4×limit, 200)` candidate budget. Bulk mark-through is the displayed newest notice identity on this page and is omitted on unread continuation so later unseen notices cannot be marked from the loaded array.

Each Inbox list, exact-item and unread-summary visit carries one deadline through current-viewer checks, local database phases, disclosure and final viewer verification; expired unresolved local connections are discarded and rollback is never queued after expiry.

Bulk mark seen takes an owned notice id and advances the marker only forward in the same immutable inbox order.
Items at or before the marker are read; marking an older item cannot make newer seen items unread again.
The frontier stores the owned notice's immutable `(created_at, notice_id)` tuple in `notice_seen`, independently
of that notice's lifetime. Recipient writes preserve the source event, decision or resolution time to PostgreSQL
microsecond precision. PostgreSQL compares and copies that precision and uses UUIDs to break exact ties.
Public `createdAt` values show UTC milliseconds. List cursor keys retain database precision even when displayed
times match. A [delayed report outcome](../../test/content/report-outcomes-http.test.ts) at or before the
frontier is read even if its UUID is newer.
Concurrent marks atomically keep the greater tuple; replaying an equal or older mark leaves `seen_at` unchanged.
One-item acknowledgement sets `notice.acknowledged_at` once on the owned row. Concurrent replay preserves
the first timestamp. All and the exact read compute the flag from that field and the bulk tuple, without
disclosing the timestamp. Deleting a notice removes its acknowledgement. Only recipient erasure clears the bulk tuple.
Unknown or foreign notice points remain concealed with 404 even when a previous command binding still exists.

The [command binding](record-notice-seen-command.sql) keeps the owned point and a keyed token for the
notice's 180-day retention window. Its age comes from the notice's immutable creation time. The cleanup worker
[seeks expired bindings](delete-expired-notice-seen-commands.sql) within the same 1,000-row route budget as
notice deletion. [Recipient erasure](delete-account-notice-seen-commands.sql) also drains bindings in its
50-row pages. An unfinished page can leave a binding after its target disappears. The next hourly sweep
[discovers its route](notice-retention-due.sql) even if no notices remain.

Never infer unavailable history from UUIDs, scan an Inbox to reconstruct a boundary or rewrite a recipient
range to acknowledge notices.

Notices and completed thread-watch progress older than 180 days are deleted in bounded batches. Account deletion
erases the account's watches, notices and seen state through Content's existing bounded recipient-erasure pages.

After hydration, a changed ordinary source removes its notice; a still reporter-owned outcome keeps its exact action while its unavailable target is withheld.

### Current notice actor context

Retain `avatarUrl: null` for existing clients and add the closed `avatar: AvatarSummary | null` field; only the native Account observation reference and admitted Content Media can supply an avatar; identity and target availability remain independent.

[`notice-actor-context.ts`](notice-actor-context.ts) directly composes Accounts' installed
`readPublicIdentityObservations(client, ids)` export from [`access/account-data.ts`](../access/account-data.ts), backed by
[`access/public-identity-observation.sql`](../access/public-identity-observation.sql). Its source accepts 1–100 routable IDs, deduplicates route work, preserves
requested order/duplicates, omits pending/missing and returns exact deleted tombstones. Content supplies at most
50 distinct IDs and repeats identical IDs around its Media read. There is no optional host reader, profile
hydration, copied Account projection or public ids-endpoint expansion. The source reads one Account primary-key
row per distinct requested ID on each of its two observations, without operator or profile joins.

The internal active observation adds `avatarMediaId`, `nativeState` and `authnFenced` to the public identity
allowlist. These fields never enter the wire response. Every public identity field (including automation and
operator reference), native state, fence and avatar reference must match after Media work; changed, disappeared
or newly deleted actors become `Former or unavailable account`. A failed observation fails the request; it
cannot return the earlier identity or Media. Stable suspended/fenced identities can remain recognizable under
the Accounts public contract, with unavailable avatars. System actors always use `Moderation team` and null
avatar fields. Deleted tombstones never acquire a guessed name or expose their identifier as an available actor.

Only active, unfenced observations supply references to `readAvatarSummaries`. Its existing purpose, lifecycle,
erasure, collection, takedown and metadata predicates and AVIF/WebP variants establish Media admission.
Account ownership and a successful thin identity read do not admit an image. Media denial leaves a safe identity
with `avatar: null`; no image URLs or object-store keys are constructed or serialized. Each home is observed at
its own current read; this does not promise an atomic Account/Media/target snapshot.

Both mounted list and exact-notice responses use the same closed actor schema, sharing `AvatarSummarySchema`
with existing Content summaries. Exact GET retains its closed viewer/notice envelope, own-account authorization,
private no-store policy and original target action. Actor composition precedes the retained final source/target
and viewer admission. No final privacy reduction refills candidates or changes the raw cursor frontier, selected
notice order, duplicate references, unread traversal or seen writer.

## Cost current Inbox disclosure

- Touches: one registered normal HTTP admission runs the list handler; its native reads are direct source-owner calls, with no additional notification producer or effect runner. The list seeks at most `C=min(4L,200)` recipient notice keys in one query and checks the current viewer before and after disclosure. The summary reads the viewer, frontier and candidates in one read-only repeatable-read transaction and checks the viewer again after nonempty disclosure. See [one-item](#cost-exact-one-notice-acknowledgement) and [bulk](#cost-bulk-seen-frontier) costs for writes. Every eligible decision or report notice dispatches its native owner reader before actor hydration and again afterward, including duplicate notices: 15 SQL statements per author-decision proof and 16–20 per reporter proof. Each post or board context reader performs its existing initial and final native rounds, then repeats those rounds against the same keys after actor hydration. Each round groups target, Board and Realm reads by their actual home partitions, reads at most 33 post ancestors per target, retains current head/revision and security joins, and prepares/evaluates fresh Access evidence outside the checked-out source transaction. Up to 50 distinct actors use two identical bounded identity observations, before and after Media admission: at most 100 Account partition statements and 100 returned rows in total. Duplicate actor references share that work. At most 50 distinct avatar references dispatch at most 50 Media partition statements and return at most 50 summaries. Each Media key probes its exact primary row and reads its variant range; the summary admits at most 12 variants (at most 600 retained variant descriptors). The native variant slot constraint permits at most 12 live rows per image. Count index and heap work, including dead tuples, and aggregate bytes separately. There are no profile, biography, operator-expansion or raw URL reads. Homes are released independently; this composition is not one cross-home snapshot.
- Bound: `L<=50`, list candidates `C<=200`, summary retained candidates `<=201`, unique target references `<=200`, context chunks `<=100` per native home, post ancestry `<=33`, and actor identities `<=50`. An ordinary candidate is returned only when its post-hydration source context is current; a changed or denied ordinary source is omitted. Reporter-owned outcome facts remain independently readable with the exact report action when their target context is no longer available. No post bodies, report evidence, moderator statement or discarded profile field is serialized. The page contains at most `L` items; its UTF-8 size is the encoded serialized IDs, fixed summaries/actions, current actor fields and permitted titles. Intermediate Account observations retain at most two sets of 50 allowlisted identities, lifecycle/fence and avatar-reference facts; Media retains at most 50 summaries, dimensions, placeholders, focal points and at most 600 variants. Account labels and Media JSON materialized bytes remain source-sized rather than bounded by the output LIMIT. Wire bytes include repeated actor summaries for repeated notice references, even though native work is deduplicated. Intermediate materialized/retained bytes are distinct from response bytes; measure both Account observations, Media variant aggregation and final source/target rounds in whole-call costs.
- Growth check: independently grow unrelated and selected identity, post, Board/Realm and authority histories at 256/1024/4096 with fixed keys, homes, admitted byte caps and page limits. Capture actual SQL/transaction controls, prepared and evaluated Access work, physical rows, source, Account observation and Media bytes, retained and serialized UTF-8 bytes, foreign pools and registered runner phases for populated, empty, concealed, unavailable, cold and same-cursor retry paths; include strict resumed-prefix plans and exact author/report readback. The page limit is not a substitute for physical-plan evidence.

## Cost current-visible unread summary

The unread summary retains up to 201 unacknowledged notices after the current bulk-seen tuple. The 201st notice makes disclosure coverage incomplete even if its target is hidden.

- Unread and count each read one frontier point and one ordered range in the same statement. Two exclusive branches handle presence and absence of the frontier. The present branch seeks strictly above the saved tuple, including microseconds. A resumed list also seeks strictly below its cursor. Each branch limits before the final bounded ordering.
- The [partial indexes](../../db/content/migrations/20261227091417_notice_unread.sql) contain only rows with `acknowledged_at IS NULL`. Keys start with route and recipient, then optional kind, then creation time and notice ID. On these paths a range seek takes logarithmic index work followed by at most `min(4L,200)` live candidate keys for Unread or 201 for count. Exhaustion costs the seek and an end check even at zero. Bulk marks leave older keys in the indexes behind the lower bound.
- With 4,096 individually acknowledged replies and one other reply, exhausting both ranges used to require examining 8,194 recipient keys. These paths visit two live candidates in total plus seeks and end checks, even when withdrawal hides the last reply. This is logical work. Check actual plan choice, heap visibility, dead tuples, vacuum lag and blocks separately.
- At most 200 candidates enter the list's source, target, current-disclosure and Access checks. The summary omits actor hydration. The visible count is `min(visible, 100)`. Complete coverage with 101–200 visible notices has `basis=current-visible-unread` and `capped=true`. Incomplete coverage has `basis=current-visible-lower-bound` and `capped=true`, including when the visible count is zero.
- Growth check: [`test/content/notice-inbox-unread-prefix.test.ts`](../../test/content/notice-inbox-unread-prefix.test.ts) holds one disclosed reply while acknowledged and bulk-seen histories grow through 256, 1,024 and 4,096. It exercises count, Unread, filtered Unread, withdrawal and a concurrent viewer fence. [`test/content/growth-notice-inbox.test.ts`](../../test/content/growth-notice-inbox.test.ts) covers unrelated Inbox growth and exact, capped and incomplete-coverage results. [`test/content/notice-inbox-http.test.ts`](../../test/content/notice-inbox-http.test.ts) proves hidden raw rows do not inflate the visible summary. Measure all three scales and inspect the physical plans separately.

## Cost exact one-notice acknowledgement

- Current `account:read` and account-state checks precede each attempt. The local transaction checks the partition
  and [bounds server waits](bound-notice-seen-waits.sql) by the remaining budget before taking the
  [recipient lock](lock-notice-recipient.sql). This serializes a retained
  key lookup with new bindings across receipt-key rotation.
- Lock one owned notice by primary key with [FOR NO KEY UPDATE](lock-notice-acknowledgement.sql). The
  [receipt lookup](read-notice-seen-command.sql) checks at most four keyed tokens. Only a pending notice
  receives a [conditional update](acknowledge-notice.sql). The bulk frontier stays unchanged.
- A new key uses at most nine local statements including BEGIN and COMMIT. An exact retry uses seven and
  creates no tuple. Each fresh key adds one command row and three index entries. The first acknowledgement
  changes partial-index membership, preventing a HOT update. Budget a new heap version, replacement entries
  in the other applicable indexes, WAL and vacuum of obsolete entries.
- [Command coverage](../../test/content/notice-inbox-http.test.ts) includes changed-target conflicts, operation
  scope, lock expiry, concurrent marks, unchanged first timestamp, foreign ownership and retention.
  [Recipient erasure](../../test/content/account-erasure-notices.test.ts) covers both command types.

Drain old Inbox traffic before applying the [transactional migration](../../db/content/migrations/20261227091417_notice_unread.sql).
It locks the notice and receipt tables, copies timestamps by matching route, recipient and notice, removes the
old table and builds both indexes. Budget the copy and builds over retained history. Resume only with the
matching application version. The reverse migration reconstructs exact owned receipts under the same pause.

## Cost bulk seen frontier

- Reuse the same account checks, partition fence, recipient lock and key lookup. The
  [target read](lock-notice-frontier.sql) locks one owned notice `FOR SHARE` and returns its lossless
  timestamp. The [frontier upsert](advance-notice-frontier.sql) compares the full creation time and notice
  ID in PostgreSQL. A fresh key for an older tuple adds a binding and preserves the greater marker.
- A new key uses nine local statements including transaction controls. A retained retry uses seven.
  A conflict rolls back without updating the marker. Check lock waits and repeated-key cardinality per account.
- [HTTP coverage](../../test/content/notice-inbox-http.test.ts) includes concurrent marks, conflicting targets,
  older retries, delayed delivery, deadline expiry and retention of the precise frontier.
