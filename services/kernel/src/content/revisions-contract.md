# Read Post revisions and apply deletion

Choose between [revision headers](post-history-metadata.ts) and the exact document body. Recheck the current
Post, ancestors and container for each. Keep reversible removal separate from terminal purge.

## Native post history selection

Ordinary Post read access belongs to the Post and its current container/account admission, so every
immutable revision inherits it and anonymous reads of a public Post include history. A keyed exact-revision policy may
remove only the public eligibility floor or hard-deny all metadata and bytes; hard denial survives author, writer,
buyer and Book grants. Private drafts keep their existing author policy. Direct, history, Book and fixed-edition reads
recheck the selected revision, exact URLs never substitute a different revision, and moderation reversal changes only
the exact policy state while retaining decision evidence, stored bytes, Book pins and accepted orders.

`listPostRevisions(dependencies, threadId, postId, context, cursor?, limit?)` retains its existing
`entries`, `nextCursor` and `anchor` interface and adds the exact disclosed `posts`, source `anchors`,
current `currentHead` and retained `revalidate()` check. The mounted
`GET /v1/posts/{id}/revisions` consumes those exact posts directly and adds a closed native `page`
envelope. The top-level response remains `{ revisions, next, page }`, default 20, with limits 1–100;
the existing `revisions` and `next` fields and separate exact revision route, including
`editionIdentity=true`, keep their meanings.

Keep the `revisions`/`next` contract and put current history context in a closed `page`; historical scores use only each exact revision's stored vote citation and a currently readable question and Subject.

The existing signed cursor still binds the post, thread, viewer, epoch and ascending
`(recorded_at, revision_id)` frontier. [`history-page.ts`](history-page.ts) orchestrates one selection through
`pageRevisionCandidates`; it is not a store or a second disclosure authority. Selection examines
at most `limit + 1` native revision keys. Each key uses the original native post, ancestry, board,
Realm and Access disclosure, and retains that disclosure's original observations for final
revalidation. Each revalidation prepares fresh Access evidence for the retained Post, ancestry
and Board and clears cached Realm evidence. A later head or container must not become a new
baseline. Initial, selected and final partition epochs must agree.
Mounted full History stops before admitting more canonical revision bytes than one maximum-size
native document (2 MiB). The raw row limit remains an upper bound. Denied and erased keys consume
raw slots without charging a body. A readable body that would cross the byte bound starts the next
page. The signed cursor remains the last consumed raw key, and both final passes recheck the original
authority of the readable revision that caused the cut. A page filled exactly to the bound stops before
another candidate read. Direct callers of `listPostRevisions` retain the row-only default.
Exact keys must belong to the selected post and thread. Bodies are never obtained from a head in
place of a selected revision. A current erased post returns empty history under its native authority.
Empty and sparse selections still revalidate the source; denied or changed sources withhold all
rows and session headers. Every successful native anchor contributes to the existing session header.

[`history-page-context.ts`](history-page-context.ts) adds the current viewer, conversation, board/place, current head,
navigation and current action advice alongside the selected history. Immutable `authorId` and
`subjectIds` remain on each revision; current account names and handles are separate bounded
summaries, and unresolved identities stay concealed. Conversation author plus historical and
current-head authors total at most `p+2`; document mentions add at most 100 deduplicated account
keys. Account discovery accepts 100 IDs per call, so the at most 202 combined keys use at most
three owner batches. Subject summaries retain the page-wide four-key limit. Current Media
presentations are requested in chunks of at most 32 IDs, with at most 32 references per revision
and 3,200 distinct IDs at `p=100`. Review pages read at most 100 distinct recorded question IDs;
each score retains its exact citation (question ID, units, vote revision, including zero) and the
currently readable question meaning and scale. The author's latest vote is not attached. A missing
citation or concealed question/Subject is explicitly unavailable. Current action advice references
the conversation and actual current head only; selected historical revisions receive no command
or reaction advice. The exact revision route, `editionIdentity=true`, and Web's historical reader
lifetime remain compatible.

The page rechecks the retained Content source, exact selected revisions, conversation and board
after owner enrichment. Account, Subject, question and Media reads use their existing owner
authorities and are rechecked before serialization; independent homes do not form a global atomic
snapshot. Required native source or authorization changes withhold the page and session header.
Optional dependency failures use concealed/unavailable states and expose same-input-cursor retry;
they do not become positive cache entries or confirmed absence. Successful reads are private and
no-store and do not change heads, replies, reactions or review votes.

### Metadata-only revision headers

Studio and column history use additive `GET /v1/posts/{id}/revision-headers`
(`post.history_metadata`); exact bodies remain a separate fetch. The closed response is
`{ revisions: PostRevisionHeader[], next: string | null }`, default 20, limit 1–100.
Each header contains `postId`, `threadId`, `revisionId`, `sha256`, `recordedAt`, immutable
`authorId`, exact stored `licence` and `subjectIds`, conversation `kind` and
`documentKind` (`opening` or `reply`). `recordedAt` is the selected revision's native
recorded timestamp with PostgreSQL microseconds preserved. These are available revision
headers, never body DTOs: no `body` member, null/placeholder document, account name,
handle, current title, current-head substitution or owner enrichment. Kind and document
kind describe the containing conversation and Post; they do not imply a historical title.

[`post-history-metadata.ts`](post-history-metadata.ts) binds the existing `pageRevisionCandidates` keyset to
`readPostMetadata`, including original source observations, native Post ancestry,
Board/Realm/Access authority and retained final checks. No canonical document is selected,
parsed or loaded, including for the initial current-head check. Authorship grants no read
permission. An erased/unreadable current source returns not found with no session header;
an erased/hidden historical key emits no header. Every examined key consumes its raw
slot, so an empty page can carry `next`. The frontier is the last examined key, never
the last visible header or the lookahead key. There is one range request, no refill.

Continuation uses the existing signed cursor with its own `content.revision-headers`
operation and binds Post, thread, viewer, partition epoch and ascending
`(recorded_at, revision_id)` boundary. Full-history and header cursors are not
interchangeable. A changed viewer, Post, thread, epoch, invalid signature or expired
cursor is invalid input. The same cursor can retry the same raw boundary. All exact
admitted revisions and the original source are revalidated before returning headers,
continuation or session anchors, including empty/sparse pages. A changed native source,
container or authority withholds the entire result. Success is private and no-store.
Neither the full history response nor the exact-body route changes.

Cost: one containing-thread locator, one source metadata observation, one raw keyset
snapshot examining at most `p+1` keys (`p<=100`), at most `p` exact metadata observations,
one retained final read per admitted revision and one retained final source read. Each
native observation/final read retains the existing depth bound (Post plus at most 32
reply ancestors), independently anchored Board/Realm and prepared Access bounds and
releases all checkouts. There is no cross-home atomic snapshot. Memory and output are
O(p) header metadata; each header has at most 128 Subject IDs and a 128-character licence,
with no document bytes or foreign display records. Retry repeats bounded read work and
writes no receipts, revisions or head state. No history census or body scan occurs.

[Metadata cases](../../test/content/post-history-metadata.test.ts) require an author to page
21 revisions as 20/1 with exact IDs, digests and timestamps, bounded raw selection and
zero body-bearing revision probes; an independent exact-body fetch returns the selected
old manuscript after the head changes. Anonymous/other-account readers see only native
admitted metadata; protected containers still deny the author without Access and no
viewer receives private names. Erased historical keys produce empty-but-continuable
pages and advance the raw frontier without refill; cursors reject another projection,
viewer, Post and epoch. Head, container, authority or partition changes during selection
withhold all headers and session state, including an empty page.

### Cost composed native history page

- Touches: the existing route/post locator and raw revision keyset; root plus exact native
  disclosure with retained Content, Board, Realm, Access and session/partition observations; and
  two current conversation/board reads around hydration. Each full native observation retains its
  existing Content/Access terms (`3d+33` Content statements and `2d+5` prepared Access evaluations
  for `d<=33` ancestry posts). Each retained evaluation prepares current Access evidence within
  the original request deadline. The raw selection adds four statements including controls. Enrichment
  adds up to `A=ceil(I/100)<=3` Account discovery batches for `I<=202` identities, with each
  Account owner call retaining its two account snapshots, exact handle-claim checks and deduplicated
  avatar/agent lookups; at most four keys use one Semantic Subject summary observation; `M<=3200`
  media IDs use `ceil(M/32)<=100` Media owner calls; and `q<=p` distinct review questions use the
  Rating question reader and its current authority check. Current action advice covers at most two
  refs. These nested Account, Semantic, Media, Rating and action terms use their own pools, homes,
  controls and Access preparation; no foreign dependency is prepared while a Content checkout is
  retained. Reads write no receipts, reactions, revisions or retry state.
- Bound: `p<=100`, at most `p+1` raw revision keys including lookahead, no refill, and at most 32
  ancestors per exact Content disclosure. The source, selected keys and any authorized byte-cut key
  are rechecked after enrichment, including empty pages. Admitted revisions total at most 2 MiB of
  canonical UTF-8 bytes. Document JSON escaping is bounded at six output bytes per source byte, for
  at most 12 MiB of body JSON before bounded metadata. The native disclosure may temporarily read and
  parse one additional 2 MiB body to discover the cut, then re-read that exact revision in each final
  authority pass. The page retains only the cut's authority witness. The byte bound describes payload
  and does not price parsed document heap, independently read current bodies or serialization copies.
  Revision metadata adds at most
  8 KiB per row; displayed identities are at most `p+2` authors and 100 mentions, Subjects at most
  four summaries/128 KiB, review context at most `p` entries/8 KiB each, and Media at most 3,200
  reference states with available descriptors capped at 16 MiB. The response guard caps the complete
  serialized JSON at the sum of these body and reference bounds plus a 1 MiB envelope. Each native revision retains at most 128 Subject
  and 32 Media references; each identity batch admits 100 IDs and every pool/home operation keeps
  its owner limit. Denied or changed required sources withhold accumulated bodies; optional
  dependency failure returns unavailable fields and the same cursor. Snapshots release normally or
  roll back and evict on failed rollback.
- Growth check: [`test/content/history-page.test.ts`](../../test/content/history-page.test.ts) covers the mounted 20/21 journey, exact IDs,
  current head versus selected rows, viewer context, no-store/session headers, exact and
  `editionIdentity=true` callers, unchanged command state, source-change withholding and same-cursor
  retry. [`test/content/history-body-budget.test.ts`](../../test/content/history-body-budget.test.ts) checks a hidden large revision's raw slot, the cut
  before a maximum-size visible body, that body's progress on the next page, no body reads past the cut,
  and exact continuation after a source change. Independently
  capture native 256/1024/4096 growth at fixed
  admitted keys/homes/payload for unrelated posts, selected-post history, authority, identity and
  Media, across all pools and runner phases, including cold/retry/empty/denied/revoked/withheld
  paths and exact readback. It must also record physical examined rows, UTF-8/serialized bytes and
  statement/transaction controls, and prove strict route/post/revision plus identity-byIds plans
including residual joins and selected-history depth.

## Deletion

Published deleted posts remain in thread pages as `removed: true` with `body: null`. Their history is empty and
exact revision routes return 404 immediately. Replies retain their parent and order. Deleting the opening post
preserves the thread and replies; thread disclosure returns `title: null` until the opening post is restored.

Posts, including thread opening posts and reviews, are soft-deleted and restorable. An author uses
`DELETE /v1/posts/{id}` with an `Idempotency-Key` and the existing `post:erase` owner permission. Success and an
authorized replay return 204 with the stored session position. One tombstone records `deleted_at`, raises the post's
security revision and emits the ID-only `com.rezics.content.post.erased.v1` event. Bodies, digests and search text
remain stored but unreadable throughout the restore window.

`POST /v1/posts/{id}:restore` requires an `Idempotency-Key`, the native author and `post:erase`. Before 30 days have
elapsed it returns 204, restores the same revisions, raises the security revision and emits
`com.rezics.content.post.restored.v1` with `postId` and `securityRevision`. At the 30-day boundary, after purge starts,
or for another account it returns the same 404 as an unknown post. A review whose slot holds another live review
returns 409 `conflict`, optionally with `existingThreadId` using the same standard problem extension as creation.
After the genuine native uniqueness failure has rolled back and discovery abort has resolved,
`readCurrentRestorationConflict(deps: ContentReadDependencies, postId: string, context: ReadContext)` returns
`Promise<{ existingThreadId: string } | null>`. It reads only the original opening review's immutable author/board/subject
metadata under fresh native `post:erase` authority and restoration eligibility, then reuses [`live-review-read.sql`](live-review-read.sql)'s
bounded author/board/subject probe. Its result is data until a fresh ordinary `readThread` with the actual request
actor and fixed deadline independently permits disclosure and matches that original identity. The existing native
source-subject guard (`prepareEditionSubject`) also checks the pinned subject before and after the thread read.
Each home is released
before foreign authority preparation; ordinary scope, subject, board, Realm, ancestor and source fences remain
in force. Hidden, revoked or disappeared destinations omit the extension; typed native unavailability can still fail
the request. Null means unknown, not absence or authority. Replies never manufacture an opening-review hint.
The HTTP route supplies its real native Access and token dependencies; consumers need no new route or claims.
Author reply candidates are rebuilt from retained creation metadata by the restored event; author thread,
board and subject thread candidates and reaction totals are retained, and current disclosure re-admits their content
at once.

The durable hourly `content.collection.hourly` sweep visits the fixed 4096 partitions, at most eight concurrently.
Media collection uses two limited index branches on each of the partition's 16 exact routes, selecting at most
3,200 candidates for a batch of at most 100. `COLLECTION_BOUNDS` records the composed ceilings: at most 300
buffered candidates, 200 sequential command phases and 100 sequential storage prefix deletions per step.

Retain only the oldest batch after each route merge; this lowers the host buffer bound while preserving
selection order, expiry and claim fencing. A committed collection fence also denies first completion and receipt
replay, so neither can revive the reservation while prefix deletion is interrupted.
Each partition visits its 16 routes. [`page-deleted-posts.sql`](page-deleted-posts.sql) selects at most 100 expired posts per durable step through
`post_deleted_page_idx(route,deleted_at,post_id)`. Each post gets an irreversible purge fence before its revision
pages, so restore cannot race cleanup. `clearErasedPostRevisions` clears bodies, SHA-256 digests and search text together
in existing [`null-erased-revisions.sql`](null-erased-revisions.sql) pages of 100, releasing the connection between pages. Completion removes the
post from the partial selection index. Each revision page is a durable step whose stored output preserves the cursor
after a worker crash. A lost step retries unfinished work; a duplicate erased event before expiry or
after completion changes nothing. No available post is changed. The purge's selection has constant statements and
at most 100 rows per page; body work is linear in affected revisions, without rescanning completed posts.

Moderation `:erase` routes and account author-erasure workflows retain their immediate, irreversible cleanup.
Reaction and vote clears change an answer in its slot rather than delete a record. Reports retain identifiers and
decisions. Media and authored documents behind grants still erase immediately. Reversible deletion and
legal holds for those paths need separate decisions. [Knowledge](knowledge-contract.md) owns its own hold guards.

Media owners erase their own media with `DELETE /v1/media/{id}` and an `Idempotency-Key`. The route requires the current
media owner and denies collection-pending media; success and authorized replay return 204 with the stored session
position.

## Authored field documents

An authored field document stores the editor's canonical document body, SPDX licence and BCP 47 language in
`content.authored_field`, beside the subject's route. Its row binds the body to the semantic subject, candidate and
revision, and records the acting account as `author_account_id`. `appendAuthoredField` requires a current execute command:
without an anchor, its authorization resource must be the subject; with an anchor, the anchor must carry the subject's
route and be declared by the command's live parent creation, without comparing the authorization resource to the subject.
The row stores the declared anchor, or null for an anchorless append. It returns the document `{ id, digest }` for semantic
to store as the statement value.
The semantic command emits `com.rezics.content.authored-field.created.v1` with the document, subject, candidate and author IDs
in the same transaction. Append also initializes the `content.authored_field.owner` Access role for the author at that
command's authorization time; it carries `document:erase`.
Documents are text-only until subject-field media claims exist; image and media nodes are refused.

### Original source history enrollment

`readAuthoredFieldHistorySource(tx, documentId)` in [`authored-fields-history.ts`](authored-fields-history.ts) is an internal data port returning
the actual immutable native `{ kind: 'contribution', subjectId, candidateId, revision, documentId }`. It reads only
the exact authored row's id, subject, candidate and original revision, validates the current command home, routed
tuple and positive safe revision, and includes retained erased metadata. It reads no body, author or private profile.
It grants no permission. Missing metadata returns `null`, which is never historical completeness or no-copies evidence;
row retention follows Content's existing owner policy, with no historical UUID or body search.

Semantic owns the outer native command containing `appendAuthoredField`. It collects all actual new, old and current
contribution references from its native source snapshots and the returned append `id`, then calls
`declareCommandRecordSources(tx, sources)` exactly once before any native history serialization. The helper is optional
when Semantic already has the actual tuple. Append retains exactly `{ id, digest }`, its direct SQL and owner grants;
neither append nor nested purge hooks declare sources. A command copying more than 16 distinct sources needs resolution
by Semantic and Accounts; callers must never truncate references or raise the shared limit silently.

Content's standalone `eraseAuthoredField` owns its own declaration. After current `document:erase` admission and an
exact native author check, it obtains that document's original metadata and declares the single source before mutation
or serialization. Permanent command-kind ID 2000 binds `content.authored_field.erase` to the native shared-history sink.
Its author association is separate from the automatic verified actor/principal/human/delegate associations supplied by
Access. The actual serializers enroll the generated receipt and outbox locators; the public result and event gain no proof
property. Replay uses the existing authorized receipt path; an unchanged tombstone rolls back the entire attempt.

Source declarations associate ownership only: they confer no source validity, disclosure or maintenance authority,
historical completeness or erasure acknowledgement. Old or foreign custody, active work and other resource coverage
remain partial and unknown. Other Content post, thread, media and lifecycle records are not contribution/Context/Zone
sources; a referenced Context or invented semantic candidate cannot enroll them.

Cost per operation:

- **Touches:** The helper reads one exact metadata point in the current home. Standalone erase also probes the exact
  author key, declares one source and one author's receipt/event scope, then performs the existing exact erase and
  native receipt/outbox writes with their generated locator associations.
- **Bound:** Fixed keys and statements; at most one metadata row and one source, with indexed O(log R) work as unrelated
  rows grow. No source/history scan, body read, cross-home query or dependency fanout.
- **Growth check:** Existing [`test/content/authored-fields.test.ts`](../../test/content/authored-fields.test.ts) covers the authored primary-key population;
  [`test/content/authored-fields-history.test.ts`](../../test/content/authored-fields-history.test.ts) adds focused original-tuple and outer-declaration controls. No new
  growth campaign or complete custody claim is made.

### Reads and author erasure

Author-erasure receipt evidence uses `nativeReceiptKeyCandidates` with the original command kind,
account principal and raw key; every caller-owned workflow and growth pool retains the same dedicated fixture
ring as initiation. Receipt-free fixture transaction wrappers explicitly bind that ring before invoking native
receipt readers; pool configuration alone does not bind a wrapper. Point erasure keeps discovery receipt preflight
and actual-command scope currentness in separate native transactions. SQL observations retain the exact driver text;
expectations for Reylo `.run()` use its Standard Query text, including dispatch comments. Tests assert one scope
observation in each phase, the original receipt operands, exact committed receipts and bounded cleanup; fixture
repairs alone establish no production erasure defect.

One [author workflow](erasure-workflow.ts) runs under the native ID of the original requested event.
DBOS owns scheduling, execution, cancellation, terminal status, result and recovery. Content
stores one [private checkpoint](author-erasure-checkpoint.ts) per operation, limited to 16 KiB.
It contains the logical prefix and counters, denial flag, cleanup position, up to 100 pending
revision IDs, up to 32 pending media IDs and the last confirmed deletion. The checkpoint
cannot authorize a decision or prove completion. Only an authorized status read with the
matching native workflow may use the counters before the single progress event.

On the active partition, [Work](../work/author-erasure-execution.ts) compares the running
step's SDK owner token with the pending execution under lock. The pinned SDK's
`internal/context` supplies that token. Require an open initial writer, the same restore
domain and no recorded output for this step. Lock the original operation and compare
the checkpoint version before advancing. A replacement executor, cancellation or
retirement serializes with each guarded transaction. A late callback cannot advance
a replacement's cursor. The source and first decision have separate recovery boundaries.
The remaining logical loop and the cleanup loop each occupy one registered step.
[Drain existing executions on their original SDK application version](../../docs/worker.md#roll-out-a-release) when changing this sequence.

For each page of up to 100 posts within the original upper bound, restore the initiator
and enforce current Access. Commit counters and continuation with tombstones, events and
the exact command receipt. A rollback leaves the previous version. A lost reply reloads
the committed version. On denial or a receipt replay that skips the command body, recheck
the version, exact ordered IDs, receipt and every tombstone. Only the matching committed
page counts. A refusal adds one decision, freezes the preceding prefix and stops selection.
Fail on ambiguous evidence. After the barrier clean only that committed prefix, then
return the named permission failure (code 7) on refusal.

Each revision page and each revision's owned media retain independent command receipts
and events. [Save](author-erasure-turn.ts) after at most 32 commands, at a page boundary,
before a purge or after the successful prefix of a failed block. Re-seek only the current
receipted page. A recovered command can save alone before another failure. Release the
connection before deleting one immutable media prefix. A lost storage reply may repeat
that prefix. Reacquire the guard before acknowledging `purged` or `already_absent` for
that exact ID. Only `purged` permits suppressing another deletion of the same ID.
A fenced purge cannot advance. Step cancellation and ownership conflicts escape the
turn retry loop. Exhaustion leaves a native failure (sanitized code 13) and never
implies that cleanup succeeded. The [execution model](../../../../docs/development/performance/launch-costs.md#an-author-removes-their-own-posts)
prices retries, restarts and the remaining callback occupancy.

Authenticated `GET /v1/threads/{id}` adds the private optional envelope field
`authorErasure: { authorId: string, mayErase: boolean }`. Anonymous reads omit it. The acting account supplies
`authorId`; no request selector, displayed post, ownership flag or Global staff role supplies this admission.
Reaction-count privacy still withholds reactor identities; it does not treat that viewer `authorId` as a leak.
[`test/content/reaction-counts-http.test.ts`](../../test/content/reaction-counts-http.test.ts) drops only that field before scanning for other accounts, and its
post-page count growth uses cost-folded capture so Access nested plan notices stay inside the 32MiB telemetry cap.
[`author-erasure-admission.ts`](author-erasure-admission.ts) reuses [`read-first-erasure-post.sql`](read-first-erasure-post.sql)'s two same-thread/same-author indexed prefix
seeks, then current native Access `post:erase` on the actual first selected post. It binds native read time,
clock, deadline and account lifetime, releasing each connection before consulting an independent anchor.
No selected post or an actual permission denial yields false. Unavailable/deadline failures propagate as 503.

The ordinary thread and its complete containing chain must be readable before selection. `reads.ts` retains the
original observations and Access checks across admission and repeats final thread/container disclosure afterwards;
a removed, hidden or changed container cannot disclose either body or admission. Missing and invisible remain
identical 404. The response exposes no selected post ID, authored bytes, upper tuple or count through admission.
This presentation value grants no command capability: the existing author-scope POST and every workflow step
continue to check their own current authority.

- **Touches:** Ordinary thread/container disclosure, at most two indexed author-prefix seeks and Access on one
  selected post, followed by the same final disclosure; fixed response fields, zero writes/receipts/effects/workflows.
- **Bound:** O(log R) index work at fixed chain/membership bounds, constant rows and statements independent of
  author history. Original physical erasure bounds remain unchanged.
- **Growth check:** `test/content/author-erasure-admission-http.test.ts` grows two histories by 4, 16 and 64 replies
  over an unrelated population of 256 authored Posts. Keep the actor and opening fixed and verify the latest
  endpoint at each scale. Charge the whole native read including Access.

`readAuthoredField` is a low-level exact storage read that includes erased tombstones and must never serve as a public
handler. Disclosure follows the current semantic candidate, as it does for imported documents; a document ID by itself
does not authorize disclosure.

`eraseAuthoredField` requires account admission and `document:erase` on the document at the command's authorization time.

Authored-field mutation preserves Access's current-account `AuthenticationError` for suspended actors before
target concealment; missing and non-author document targets still answer not found.
It runs in the document's partition, clears the body and marks the row erased, while retaining its identity and digest.
Only the author receives this owner permission. A repeat succeeds without another erased event. Moderation is separate:
moderators end a harmful field's disclosure with native candidate hide or takedown, so its body is no longer served.

`GET /v1/documents/{id}` serves an authored field document only while its stored semantic candidate is disclosed and
the subject passes the current `subject:read` check. Its response identifies `origin: account`, the author account and
the document licence. Erased authored documents, like missing or undisclosed documents, answer not found. The matching
`DELETE /v1/documents/{id}` requires an `Idempotency-Key` and the author's `document:erase` permission; a successful
deletion and authorized replay return 204 with the stored session position.

### Ordinary record physical purge

`purgeAuthoredFieldForDeletedRecord(tx, authority)` is the adopted internal Content port for ordinary deleted
semantic records. It consumes the same opaque `RecordPurgeAuthority` as shared-history minimization, from
`semantic/record-purge-authority.ts`. Content itself calls `lockRecordPurgeAuthoritySource` inside the current
source command. A structural payload, serialized authority, author identity, account deletion time or
`document:erase` permission cannot authorize this maintenance operation.

Semantic owns issuance and the native lifecycle lock: the real committed deletion, original tuple, generation,
source version and deletion transaction, its thirty-day deadline, and current hold, takedown and restoration
state at the current command T. Its source lock and progress must serialize hold, restore and generation
changes, including refusal of ordinary restoration after expiry or irreversible purge. Takedown alone is not
ordinary deletion. Content never reads Semantic lifecycle SQL or infers eligibility from an earlier issuance.
Until Semantic supplies the native issuer, reader and lock, those original-module functions throw unavailable;
the declarations alone confer no permission and this hook cannot purge through that seam.

After that native lock, Content locks exactly one routed `authored_field` and compares its stored subject,
candidate and revision. It clears physical `body` bytes and sets `availability = erased`, preserving the original
digest, licence, language and reference skeleton. `authored_field_purge` records the exact source binding and
deletion generation in that same transaction, alongside the source owner's progress. A pre-existing author or
account tombstone also needs that live source validation and binding; its absence of bytes alone is no completion
evidence. Existing author erasure and account erasure semantics are unchanged.

`null` means ineligible source or no exact binding and authorizes no custody acknowledgement. `already-purged`
requires the exact native tombstone, physical NULL bytes and the verified source generation; a mismatched stored
generation or source binding returns no completion. `purged` requires the physical transition and binding in this
transaction. Rollback loses both Content changes; source exceptions, dependency failures and unknown outcomes
propagate. This is Content body custody only: shared-history copies, receiving custody and consumer closure belong
to their owners. Neither return state claims global cleanup. The writer rejects image and media nodes, so this port
has no attached-media acknowledgement; future media support needs an actual Content custody source.

Cost per operation:

- **Touches:** Semantic's exact native source lock; one exact authored row lock and one exact optional custody
  binding read; at most one body transition and one binding insert in that source home.
- **Bound:** Fixed keys, rows and statements; O(log R) indexed work as unrelated records grow. No source-history
  walk, JSON scan, foreign-home SQL or cross-home transaction.
- **Growth check:** The existing `test/content/authored-fields.test.ts` “authored document append and read”
  covers the authored primary-key population. The purge adds one primary-key binding lookup and insert.
  `test/content/authored-field-retention.test.ts` supplies focused custody controls, not a new growth campaign
  or proof that the still-unavailable native source lifecycle has landed.
