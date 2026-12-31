# Read Post revisions and apply deletion

Choose between [revision headers](post-history-metadata.ts) and the exact document body. Recheck the current
Post, ancestors and container for each. Keep reversible removal separate from terminal purge.

## Interactive pilot audience

A Thread created for the interactive pilot retains its audience for its entire lifetime. A public Realm,
a detached presentation, a text-only reply or a historical revision cannot widen that audience. In addition
to ordinary native access, the reader and any delegating principal each need a direct Global
`interactive_post_read` grant. Wildcard grants do not qualify. Running a package needs separate admission.

[Content reads](reads.ts) check the [pilot audience](interactive-audience.ts) before disclosure and
on revalidation. This includes Thread titles, drafts, search results, media, notifications, saved positions
and retained case references. Exclude pilot Threads from public activity counts and shared pin positions,
Book and edition sources, Realm rules and Subject introductions. Search uses the author's separately
submitted text. Only an available authorized Post revision can return its exact presentation descriptor.
Native reads never return executable bytes or storage URLs.

The [native reading test](../../test/content/thread-reading-page-native.test.ts) covers a protected Realm
becoming public, text-only replies, inbox and position reads, and direct grant withdrawal.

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
`DELETE /v1/posts/{id}` with an `Idempotency-Key` and the existing `post:delete` owner permission. Success and an
authorized replay return 204 with the stored session position. One tombstone records `deleted_at`, raises the post's
security revision and emits the ID-only `com.rezics.content.post.erased.v1` event. Bodies, digests and search text
remain stored at both Trash stages. Ordinary lists and exact-history routes withhold the original immediately.
The private owner preview uses the current Trash episode and content controls. An applicable moderation case has
its own [audited inspection path](reports-contract.md#restricted-originals).

`POST /v1/posts/{id}:restore` requires an `Idempotency-Key`, the native author and `post:delete`. During the
30-day window the command consumes the active Trash item atomically, returns 204, restores the same revisions,
raises the security revision and emits `com.rezics.content.post.restored.v1`. After clear or expiry, during a hold,
or for another account it returns the same 404 as an unknown post. A review whose slot holds another live review
returns 409 `conflict`, optionally with `existingThreadId` using the same standard problem extension as creation.
After the genuine native uniqueness failure has rolled back and discovery abort has resolved,
`readCurrentRestorationConflict(deps: ContentReadDependencies, postId: string, context: ReadContext)` returns
`Promise<{ existingThreadId: string } | null>`. It reads only the original opening review's immutable author/board/subject
metadata under fresh native `post:delete` authority and restoration eligibility, then reuses [`live-review-read.sql`](live-review-read.sql)'s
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

The deadline and clear marker govern self-service only. Expiry has no cleanup job. Manual clear and expiry
leave identical placeholders, ancestry, votes, links, media and original content intact. Repeating a withdrawal
cannot renew a closed episode. Only an independent terminal account disposition can set a Post purge marker.
[Post cleanup](erased-post-cleanup.ts) rejects other events and requires that stored marker even on redelivery.
An authored withdrawal cannot supply it. [Media lifecycle](media-contract.md#media-trash) applies separately.

## Authored field documents

An authored field document stores the editor's canonical document body, SPDX licence and BCP 47 language in
`content.authored_field`, beside the subject's route. Its row binds the body to the semantic subject, candidate and
revision, and records the acting account as `author_account_id`. Account erasure clears that attribution on
both retained and erased fields. `AuthoredFieldView.authorAccountId` and the public document's `author` then
return `null`. `appendAuthoredField` requires a current execute command:
without an anchor, its authorization resource must be the subject; with an anchor, the anchor must carry the subject's
route and be declared by the command's live parent creation, without comparing the authorization resource to the subject.
The row stores the declared anchor, or null for an anchorless append. It returns the document `{ id, digest }` for semantic
to store as the statement value.
The semantic command emits `com.rezics.content.authored-field.created.v1` with the document, subject, candidate and author IDs
in the same transaction. The contribution owns disclosure of its underlying document.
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
when Semantic already has the actual tuple. Append retains exactly `{ id, digest }`, and its direct SQL.
Only the outer command declares sources. A command copying more than 16 distinct sources needs resolution
by Semantic and Accounts; callers must never truncate references or raise the shared limit silently.

Source declarations associate ownership only: they confer no source validity, disclosure or maintenance authority,
historical completeness or erasure acknowledgement. Old or foreign custody, active work and other resource coverage
remain partial and unknown. Other Content post, thread, media and lifecycle records are not contribution/Context/Zone
sources; a referenced Context or invented semantic candidate cannot enroll them.

Cost per operation:

- **Touches:** One exact metadata lookup in the current home.
- **Bound:** Constant rows and statements, logarithmic index blocks.
- **Checks:** [Native history source tests](../../test/content/authored-fields-history.test.ts).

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
It contains the committed prefix, progress counters and denial flag. It cannot authorize a decision or prove
completion. Only an authorized status read with the
matching native workflow may use the counters before the single progress event.

On the active partition, [Work](../work/author-erasure-execution.ts) compares the running
step's SDK owner token with the pending execution under lock. The pinned SDK's
`internal/context` supplies that token. Require an open initial writer, the same restore
domain and no recorded output for this step. Lock the original operation and compare
the checkpoint version before advancing. A replacement executor, cancellation or
retirement serializes with each guarded transaction. A late callback cannot advance
a replacement's cursor. The source and first decision have separate recovery boundaries.
The remaining page loop occupies one registered step.
[Drain existing executions on their original SDK application version](../../docs/worker.md#roll-out-a-release) when changing this sequence.

For each page of up to 100 posts within the original upper bound, restore the initiator
and enforce current Access. Commit counters and continuation with tombstones, events and
the exact command receipt. A rollback leaves the previous version. A lost reply reloads
the committed version. On denial or a receipt replay that skips the command body, recheck
the version, exact ordered IDs and receipt. Restoring a committed post cannot invalidate that receipt.
A refusal adds one decision, freezes the preceding prefix and reports permission failure (code 7).

`POST /v1/threads/{id}:trash` only accepts the current account's own author ID. A page registers each newly
withdrawn Post and its deletion identity in the source transaction. `processedPosts` counts authorized selections,
`movedPosts` counts actual withdrawals and `steps` counts page decisions. Already withdrawn Posts retain the
earlier deadline and clear state. The operation never counts revisions, traverses media or enqueues disposal.
[Execution cost](../../../../docs/development/performance/launch-costs.md#an-author-removes-their-own-posts)
depends on selected posts and authorization work.

Authenticated `GET /v1/threads/{id}` adds the private optional envelope field
`authorErasure: { authorId: string, mayErase: boolean }`. Anonymous reads omit it. The acting account supplies
`authorId`; no request selector, displayed post, ownership flag or Global staff role supplies this admission.
Reaction-count privacy still withholds reactor identities; it does not treat that viewer `authorId` as a leak.
[`test/content/reaction-counts-http.test.ts`](../../test/content/reaction-counts-http.test.ts) drops only that field before scanning for other accounts, and its
post-page count growth uses cost-folded capture so Access nested plan notices stay inside the 32MiB telemetry cap.
[`author-erasure-admission.ts`](author-erasure-admission.ts) reuses [`read-first-erasure-post.sql`](read-first-erasure-post.sql)'s two same-thread/same-author indexed prefix
seeks, then current native Access `post:delete` on the actual first selected post. It binds native read time,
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
  author history.
- **Growth check:** `test/content/author-erasure-admission-http.test.ts` grows two histories by 4, 16 and 64 replies
  over an unrelated population of 256 authored Posts. Keep the actor and opening fixed and verify the latest
  endpoint at each scale. Charge the whole native read including Access.

`readAuthoredField` is a low-level exact storage read that includes erased tombstones and must never serve as a public
handler. Disclosure follows the current semantic candidate, as it does for imported documents; a document ID by itself
does not authorize disclosure.

`GET /v1/documents/{id}` serves an authored document only while its semantic candidate is disclosed and
the subject passes current `subject:read`. A document has no independent deletion grant or endpoint.
Contribution withdrawal, authorized shared history and candidate takedown each follow Semantic policy.
The account-erasure participant alone may dispose of otherwise eligible private authored bytes.
