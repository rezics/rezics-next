# Reading, writing and restoring discussions

See [thread authoring and reading](../src/threads/README.md) for the mounted interface.
A composed thread, an exact revision and a history window have different sources of media and context.
Use [reporting and decisions](moderation.md) for moderation and [the media guide](media.md) for transport.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Global discussions and authoring

`/<locale>/discussions` reads a single page from the Global publication place. The current sort and opaque cursor
remain in the address. Realm Home shows its own discussion feed. Each row links to the exact conversation and
uses the supplied opening excerpt and engagement data.

Signed-in readers open `/<locale>/discussions/new/<placeId>` to start a discussion in Global or a Realm. A Subject
discussion, question or review opens `/<locale>/subjects/<id>/publish/<placeId>/<kind>` with current native
publication advice. The composer retains the admitted destination and primary Subject. Submission uses
`POST /v1/threads` with the publication place. The [Content owner](../../../services/kernel/src/content/discussions-contract.md#realm-subject-discussion)
defines the publication contract.

## Thread page (`/<locale>/threads/<id>`)

The anonymous reader requests one `GET /v1/threads/{id}/reading-page`. It supplies the opening post,
a bounded reply window, authors, reaction counts and document references. A Realm thread also reads its
Realm context. An explicit slug and cursor may require a thread lookup before consuming that cursor.
A post anchor may need a location read. The reader renders the admitted documents locally.

`tests/request-cost.test.ts` checks the anonymous reader and Realm request budget.
`tests/reactions-cost.test.ts` holds the reply window fixed while earlier history and counts grow.

## Thread personal state

Signed-in reads bind the composed page to its viewer. The reader rejects an unexpected account.
The signed-out page offers sign-in for replies. `tests/thread-personal.test.ts` covers account state,
composed reactions, revision votes and cancellation without a reaction lookup for each visible post.

## Thread page mentions

The reading page supplies mention references and current identities. `tests/thread-document-mentions.test.ts`
checks that those references belong to the visible posts. An exact historical revision can instead resolve
up to 100 distinct account IDs in document order through one optional public read. `tests/mentions.test.ts`
covers that bound, missing accounts and cancellation of exact-handle lookups. The Thread media stories
exercise mention display and composer submission in the browser.

## Discussion context

The conversation header links to its current publication place. A Realm discussion returns to the exact Realm,
and a Global discussion returns to Discussions. A separately admitted Subject return can restore the reader's
original Subject view.

## Thread subjects

- **Touches:** when using [the bounded Subject reader](../src/threads/subjects.ts), the first four IDs of `subjectIds` each get one `GET /v1/subjects/<id>` K read, started
  together with the identity read once the thread has loaded. The cover summary, types and labels of that read feed
  `Cover` (`sharedRatio` for the strip) and the title; a read that fails leaves that subject out of the strip
- **Bound:** ≤4 K per page view whatever the number of attached subjects (at most 128 ids); no D, R or A; work is O(1)
- **Growth check:** `tests/threads-subjects-cost.test.ts`: a thread page reads at most four of its subjects, together,
  whatever the number attached

## Page authors

A Thread reading page includes the visible post authors. The reader does not fetch each profile.
The discussion list batches distinct current authors once per page. Hidden posts and replaced sessions
cannot contribute stale names. See [thread reads](../tests/threads-read.test.ts),
[continuation](../tests/thread-reading.test.ts) and [discussion journeys](../tests/native/native-discussion.host.test.ts).

## Reaction

- **Touches:** One `PUT` or `DELETE` `/v1/{threads|posts}/<id>/reaction`/K after the session read. `PUT` sends
  `{ kind }` and each new intent sends a new `Idempotency-Key`; uncertain retries retain the original actor, target,
  desired kind and key. Recovery locks other choices until a current point read reconciles the slot and projected
  counts, including after a conflict or an older replay receipt. Session/target replacement retires recovery.
- **Decision:** Recovery is explicit and local to the mounted visit; a failed reconciliation retries only the read.
- **Bound:** Ordinary change ≤1 K, ≤1 D; recovery ≤3 K and ≤2 D (one write plus at most two point reads),
  independent of reaction count. `REACTION_RECOVERY_READS` records the producer bounds: thread/post 1, Subject 2.
- **Growth check:** `tests/reactions-cost.test.ts`: `setting or clearing a reaction stays within its bound as s grows`

## Thread reading

Global and Realm readers share [publication reading and return](../src/threads/navigation.md#publication-reading-and-return).
Open a conversation by its current publication place. Older board feed behavior is [historical](evidence.md#board-syndication).

Canonical thread links retain `?post=<id>#post-<id>` through both redirects. A linked post takes precedence over a
supplied cursor: one private native `post.locate` read supplies an encrypted predecessor cursor, then the existing post
page independently admits current content. There is no page scan or exact-body fallback. An unavailable or
foreign-thread link shows the ordinary first page with neutral recovery to the thread beginning; a withdrawal after
location shows only the ordinary reader's current result and the same recovery. Next drops the locator. Query and
caller identities include the linked post so navigation cannot reuse another anchor's page.
`thread-page.ts` owns the locator request.

The optional locator adds one kernel request to the ordinary thread page bound. Its producer bound is two exact
native post disclosures (ancestry capped at 33 each) plus one target key and one predecessor, followed by the existing
page's at most 200 candidates and at most 100 returned posts. `POST_LOCATION_BOUNDS` records the producer constants;
composition is `2 * nativePostRead + 2 indexed keys + ordinaryThreadPage`, independent of the target's page number.
Focused destination coverage is `tests/thread-post-location.test.tsx`.

The slug route composes `threads/thread-reading.tsx` with its native post/header regions and one composer across
parent selection/cancellation. Replies render command results and refresh the existing private personal read.
Reactions, reports, edits, history and restoration retain their command paths. Current bodies never fall back to
history; citations stay revision-specific and only the signed-in author gets a current-vote comparison. Fragment
targets and signed continuation retain their route/navigation owner. Filtered empty pages retain continuation.
The shared document measure and site media routes integrate readable content. Phone cards use the available width.
Desktop About uses only a supplied nonempty Realm summary, otherwise the column stays centered. The existing board/
Realm and batch identity reads supply context; absent rules/images are omitted and identity uses honest fallbacks.
Rendering is linear in the returned page and adds no data requests.

`src/stories/community/threads/thread-reading.mdx` holds the complete Pattern docs/behaviors. Pages reuse them inside `AppShell`.
Both use `phone390`/`desktop1280` and existing locale/theme globals. The shared stories cover signed-in and signed-out
reading, rich documents with edited and unedited posts, community context, an existing recorded reply relationship,
parent selection/cancellation, deleted and withheld posts, a deleted organization byline with readable posts, own edit,
both recorded history versions, reporting, loading, unavailable and current denial states. These are review inputs;
typing alone establishes no native or visual pass.

### Current document images

`threads/document-media.ts` is Web's sole document image consumer. It exports `loadDocumentMedia(client, ids,
authorization?)`, `DocumentImagePresentation`, `DocumentMediaPage`, `DocumentMediaRead` and the re-exported
`NativeDocumentImage({ image, alt, locale })`. The declared native source is `POST /v1/media/presentations`, with
strict `{ ids: string[] }`, at most 32 unique original IDs, and a closed `{ images }` response.
[Content owns presentation](../../../services/kernel/src/content/media-presentation.ts). An absent source,
failed request or invalid response stays unavailable. A missing image reveals nothing about the original
or the viewer's rights.

The [composed thread reader](../src/threads/page-reading.md#composed-current-thread-page) consumes `documentMedia`
on the reading page. It sends no separate media presentation request. A page has at most 21 documents,
32 image references and 100 mention identities. Bind each disclosure to the same post, thread, revision,
document digest and page index. Keep the readable text and available images when other images are
unavailable or over the limit. No refill, per-image lookup or automatic retry. Local edits and new replies
need an ordinary page refresh before their own images can be disclosed. Keep credentials out of page data.

The ordinary post's existing Web `DocumentBody` wrapper receives an explicit `NativeDocumentImage` callback. Only
actual returned derivative formats, widths and dimensions select `picture`/`img` sources through `coverSrc`. There
are no original, external or object-store image sources and no rendering-time reads. Missing or failed images retain
their accessible alternative; delivered credit remains visible after a byte failure. The Worker download route
retains independent current media authorization, and media metadata grants no document or paid-content rights.
Exact revisions, history and editions can reuse these same exports with their own independent document authority.

Review `src/stories/community/threads/thread-media.stories.tsx`: `pages-community-thread--available`,
`pages-community-thread--unavailable`, `pages-community-thread--overflow` and
`pages-community-thread--image-failure`. These mount the actual thread reading region and post component in
the existing AppShell, using normal 390/1280 light/dark globals. They are constructed interface DTO examples using
the existing recorded derivative asset, not native disclosure or visual approval. The focused acceptance lives in

`tests/document-media.test.ts`.

## Start a thread

- **Touches:** One `POST /v1/threads`/K after the session read; send the published thread draft and stable idempotency
  key
- **Bound:** ≤1 K write, ≤1 D; work is linear in the draft, which the kernel caps at 2 MiB
- **Growth check:** `tests/posting.test.ts`: `a signed-in member starts a thread from its board and lands on it` records
  the single write

## Reply

The thread page follows the adopted [targeted reply slice](../../../docs/research/communities/discussions.md).
Reply to this post selects its identity and focuses the existing composer. Cancel clears the target and keeps the
draft. After a known refusal, selecting a different target, cancelling, or changing an attempted draft starts a new
command intent; retrying an unchanged draft preserves its parent, body, media and idempotency key. An uncertain post
retains the original command and key. A changed draft, session or target must be restored before that command can be
retried; only a known refusal permits a different intent. Controls cannot change a pending intent.
The returned post identity is rendered once, with neutral reply context. A loaded parent links to its local slot,
including its tombstone; an unloaded parent has no link or copied text. Deleted and withheld parents never supply
preview text. Removed replies retain their own parent context too.

Target selection adds no reads: one O(page limit) identity map serves all reply contexts. The existing reply command
sends the optional `parentId` through `replyToThread` to `POST /v1/threads/{id}/posts`; native current authorization,
same-thread validation and the 32-parent ancestry bound remain authoritative. No ancestry fetch is introduced.
The focused outcomes are in `tests/thread-replies.test.ts`. The reusable `Patterns/Community/Thread replies` folder
documents selection, cancellation, retry, refusal and unloaded/deleted/withheld context. Review the same story IDs
at phone390 and desktop1280 through viewport, locale and theme globals.

- **Touches:** One `POST /v1/threads/<id>/posts`/K after the session read; render the post returned by the kernel
  without rereading the thread
- **Bound:** ≤1 K write, ≤1 D; work is linear in the draft, which the kernel caps at 2 MiB
- **Growth check:** `tests/posting.test.ts`: `a signed-in member replies to a thread and sees the reply` records the
  single write

## Editing, deleting and restoring a post

An edit submits one conditional revision. A stale head may add a read of that post to offer the current
revision without losing the draft. Deleting preserves the thread slot. Restore uses a separate command key
that remains stable across an uncertain response. The [writing checks](../tests/posting.test.ts) and
[Undo checks](../tests/post-delete.test.ts) cover those requests and conflict paths.

## Reply image

The existing Editor upload callback uses `media-upload-recovery.ts` for both the composer and inline revision editor.
Its mounted, at-most-32-entry map retains only the original File, immutable thread/container or future board/key,
actual signed-in subject/session CSRF identity and the reservation ID returned by `UploadRefusal.mediaId`. Editor Retry
uses [the original reservation](media.md#resume-a-known-reservation) when available. Read its state
first and send the original file only if bytes are still needed.
A failure before reservation supplies no ID. Never guess an ID or silently reserve again.
A target or session change invalidates the old upload. Ask the author to remove or reselect the file.
The native service retains its 24-hour abandoned-object collection window. Rejection requires
a deliberate fresh file selection. Success, Editor dismissal/abort and unmount release pending entries and abort work.

After native `media_unavailable`, the draft keeps its text, alternative text, title, subject/citation selections, target
and command key. Processing, rejected, erased, missing/inaccessible, already-used and unknown statuses remain distinct.
Unknown status retains the actual draft ID and blocks Send/Save. Check again calls one private server function for at
most 32 unique actual draft IDs through the existing uploader-only native metadata reader; it sends no post command.
Reading available metadata never grants claimability. Publishing still requires a separate action and the current
native validator. Denied/closed writes do not trigger metadata reads. No presentation DTO, media catalogue, document
reader fallback, persisted draft, bearer cache or new Editor implementation participates in recovery.

See `tests/thread-media-recovery.test.ts` for the recovery cases. Review the actual Page ID
`pages-community-thread--reply-media-unknown` and existing `pages-community-thread--reply-media-unavailable`.
The existing target lifetime Patterns remain `patterns-community-thread-replies--selected`, `--cancelled` and `--retry`.
Web owns ordinary phone390/desktop1280 light/dark review and screenshots through the existing globals.

- **Touches:** One site `POST /media` per image for the original target. A future-thread 409 can add
  one reservation for the current known container. Without a disclosed or already known container, stop.
  Reuse the original command on an uncertain outcome.
- **Bound:** Each reserve is 1 K. Each byte PUT uses at most 2 K and 1 R. Each attempt observes at most
  32 states at 1 K each. Each website request adds at most 1 D before token refresh. Start at 250 ms,
  double the backoff to at most 2 seconds and stop by 60 seconds. A published message has at most 32
  media IDs. A reply or thread create remains one K write.
- [Copied images](../tests/composer-reupload.test.ts) cover paste and ownership in new and edited posts.
  [Upload recovery](../tests/thread-upload.test.ts) and [media recovery](../tests/thread-media-recovery.test.ts)
  cover reservation reuse, retirement and unavailable reads. [Opening image cost](../tests/new-thread-media-cost.test.ts)
  covers the request bound as stored media grows.

## Exact recorded revision (`/posts/{id}/revisions/{revisionId}`)

History version links address the returned post and revision IDs. The read-only page uses that exact native GET,
then one current thread GET for its actual back-link identity and, for an opening post, a differing-head notice.
Neither today's document nor its subject/vote references replace the recorded revision. Current refusal discards
all previously readable content; missing, removed and withheld responses stay neutral without an inferred reason.
Dependency problems offer an explicit fresh retry. Route entries and retries bypass cached revision data; responses
are private/no-store, and the existing shell supplies locale/canonical routing and one header search.

[The exact reader](../src/threads/exact-revision.ts) makes one revision read and one thread point read.
It can add at most two public account batches for the author and mentions, one document media batch and
one Realm read to identify adopted rules on a published text post. Only the exact Realm's current rules
selection establishes adoption. No parent, history, directory or per-reference requests run. Independent subject labels have no
admitted batch-summary transport here, so provenance retains stable recorded IDs without links. Immutable citations
need no private vote read. `Patterns/Community/Exact revision` and its Page stories share the product reading region;
constructed native DTO examples do not establish native acceptance. The two focused outcomes live in
`tests/exact-revision.test.ts`.

### Document images in exact revisions and history

[Exact revision media](../src/threads/exact-revision-media.ts) uses the shared `loadDocumentMedia` reader
for at most one batch of declared, referenced IDs. [History](../src/threads/post-history-context.ts) instead
uses its page's current `media` projection, keeping only available summaries. Both readers supply
`NativeDocumentImage` through `DocumentBody`. An unavailable image retains its accessible alternative
and says nothing about erasure, permission or ownership.
The canonical native presentation contains only original ID, container ID, digest, dimensions, actual AVIF/WebP
variants, placeholder, focal point and native credit. Select only returned variants through `coverSrc`; the
authorized Worker download remains the final media authority. No guessed derivative, original, external URL,
per-image GET, renderer fetch, retry or refill belongs in these consumers. Paid content and an author's current vote
do not supply generic post or image authority.

`revisionDocumentImageIds` selects at most 32 distinct original IDs from available bodies on the delivered page,
intersecting each body's image references with that revision's own declared `mediaIds`. Withheld/erased bodies,
unused declarations, current-head substitutions and other history pages contribute nothing. Overflow images stay
unavailable. Each independent history request still asks for 20 revisions with the original cursor and does not
drain subsequent pages. The existing exact resource and thread reads, native before/final document disclosure,
immutable provenance and current author/mention disclosure remain independent of media.

The named acceptance journey and focused current-denial/page-bound cases are in `tests/exact-revision.test.ts`.
Review the unavailable-image Page at
`pages-community-exact-revision--document-media-unavailable`, from `src/stories/community/publishing-and-revisions/exact-revision.stories.tsx`, using
the normal phone390/desktop1280 and light/dark globals. Its DTO is constructed; it proves neither native media
authorization nor visual approval.

## Deletion

The service owning the content also owns soft deletion, restoration and purge.
References to deleted, withheld or unavailable records render with `Tombstone`; a withheld part renders with
`Withheld`, leaving the other fields visible. A deleted or withheld page answers 404, following
[the SEO policy](../../../docs/capabilities/search/seo.md). Sitemaps drop the URL at the next export; they never authorize page disclosure.
Warm HTML and validators require [current public rendering](../../../docs/capabilities/search/seo.md#public-html-cache) before reuse; a TTL never authorizes withdrawn content.
Restore and Undo use the native author's restore route. Its 204 confirms the write, while the existing current
thread-page read alone supplies body, title, author, media and placement. Pre-command page cache entries are retired
before that read, so navigation cannot reuse their old bodies after a failed refresh. A failed read after 204 offers a read retry;
it does not repeat the confirmed write or reveal an earlier local body. An uncertain restore retains its original
key and checks the current native tombstone before a deliberate retry. Session, actor or target changes retire the
local intent and any pending disclosure. A private refresh must identify the current session actor; missing or
mismatched actor data stays unavailable. Delete immediately substitutes a byte-free placeholder, then reads the
current owner tombstone for its actual deadline. Until that read succeeds, the deadline is explicitly unknown;
the browser clock never creates it. Native author, permission, expiry, purge and takedown rules remain authoritative.
A restore conflict links to an existing review only when the native optional `existingThreadId` is supplied; other
conflicts offer a generic current-state refresh.

`pages-community-thread-reading--restorable-post` and `patterns-community-thread-reading--restorable-post` add a
constructed native owner tombstone with a fixed source deadline to the same reading region. The fixture establishes
presentation only, without claiming a successful native restore. Existing `--deleted-post`, `--withheld-post` and
`--current-denial` states remain review inputs. The focused `tests/thread-undo-current-read.test.ts` covers withheld,
erased, missing, denied and unavailable reads after restore; a native deadline versus a fake browser clock; read
retry after a known write; original-key retry after uncertainty; and optional native review hints.

### Delete and restore current read

- Touches: one native command per explicit intent, followed after 204 by one existing fixed thread-page read at the
  current cursor and credential mode. That page retains its established identity, context and media batches. A read
  retry sends no write. An uncertain command retry first reads the current page and writes with the original key only
  when that page still supplies an eligible native tombstone.
- Bound: one visible page per read, no continuation drain, ancestry traversal, extra exact-body reader or per-post
  request. The native reader continues to own current authorization and source fences.
- Growth check: focused consumer cases cover read and write separation. Measure native growth separately.

## Author erasure in a thread

`threads/author-erasure-entry.tsx` is the narrow author action region mounted by `ThreadReading`. Opening its
explanation and closing it leave the existing composer, reply target and draft mounted. Confirmation explains that
only the acting account's posts and revisions in this thread are selected, physical cleanup is asynchronous and
irreversible, and neither other authors' posts nor the account are deleted. Single-post deletion and restoration
keep their existing native paths.

Like the composer, an in-flight erasure intent stays mounted but hidden/inert during a transient personal-query gap;
reloading personal permissions cannot discard an uncertain request's key. Operation hydration retains its refresh budget.
An uncertain intent remains scoped to the same thread and actor across a temporary session gap; changing either starts a
new intent.
Same-author session recovery keeps the open confirmation and original key; explicit retry uses current credentials.

Opening or explicitly refreshing the region makes one current generated `threads({id}).get(options)` read through
`readThreadAuthorErasureAdmission`, the safe server-side BFF session and private/no-store responses. No read runs
on render, per post or in an operation polling loop, and no bearer reaches the browser. The exact producer-owned
optional envelope field is `authorErasure: {authorId: string, mayErase: boolean}` from Kernel's
`content/schemas.ts` `ThreadResponseSchema` and `content/author-erasure-admission.ts`. The parser narrows the
existing generated response through `unknown`, checks the exact thread and session subject and allowlists only
this field. Absence, malformed data or mismatched identity remains unavailable; ownership/edit/delete flags
cannot supply admission. Native signed-out, denied and unavailable responses keep their separate presentation.

Admission is bound to the current thread, personal viewer identity and open region. Closing or changing that
scope discards late reads; each refresh clears the old value before requesting a replacement. A denied or
mismatched refresh clears presentation authority. The separately held uncertain command intent/key survives a
transient personal-query gap or admission failure and can be explicitly retried with its original request. Every
native POST still checks current `post:erase`; a true presentation read is never sent as proof.

- **Touches:** One existing generated thread GET per explicit open/refresh and ordinary safe session preparation;
  no lists, counts, per-post reads or new transport.
- **Bound:** Fixed native fields, one in-flight result per interaction and constant local state; no upfront total.
- **Growth check:** The producer's focused native admission suite owns indexed statement/row growth. Consumer
  tests cover missing/mismatched fields and late results after close, thread/account change and refresh refusal.

The binding consumes the generated `threads({id}).$erase.post({authorId}, options)` and
`operations({id}).get(options)` methods, after inspection of Content's `operations.ts`, `operation-contract.ts` and
mounted `moderation-routes.ts`. The POST server function uses the ordinary server session and CSRF preparation,
derives the author exclusively from that session's subject and passes its credential to native Content. One explicit
intent retains its key after an uncertain enqueue response. Only a valid 202 with the matching native selection and
an actual operation name can open `/operations/{id}`. A successful enqueue is not completed cleanup. A lost or
malformed response keeps the original request available for explicit retry.

The authenticated operation route uses a private, no-store native GET. Rendering allowlists native AIP-151 metadata
`processedPosts`, `erasedRevisions` and `steps`, and the terminal response or RPC error code. It never renders native
error text/details, authored bodies or workflow logs. Zero reported progress is labelled queued/waiting for progress;
positive native counters indicate running. These labels describe the DTO's reported progress, without claiming an
unexposed workflow scheduler state. Only native `done` plus its successful response establishes completion. Terminal
permission denial, source changes and dependency failures have fixed, useful copy. An inaccessible or unavailable
current read removes previous progress rather than implying success or displaying stale counts.

Opening the route costs one authenticated operation point read. It performs at most four further point reads, two
seconds apart while visible, stopping on terminal state or read failure, then exposes **Check again**. Hidden time
does not spend the refresh budget. Each manual check reads the same ID once; no thread/post enumeration, upfront
total, percentage, automatic enqueue retry or client workflow restoration is involved. Native Content alone restores
the initiating account and checks each cleanup step. Rendering is constant in the three supplied counters.

Review the mounted journey in Community / Authoring / Author Erasure Page. Open More actions after the reply
composer. Current Admission Available and Enqueue Lost Response lead to the receipt. The latter keeps a draft
through an exact retry. Current Admission Denied and Current Admission Unavailable separate refusal from an
unknown permission. Running Counters reaches manual refresh. Compare Terminal Permission Denial with Completed
and Unavailable Read. A readable receipt links to the source by ID because the opening title may have been erased.
An inaccessible read shows no source link or counters.

The stories simulate admission, acknowledgement and status reads. After completion, Back to thread mounts
the same discussion with erased placeholders and no original title or bodies. Only a native read can establish
the actual result and current thread visibility. The fixtures cannot establish authorization or physical cleanup.
The author-erasure tests cover generated-client calls, session and CSRF checks, refusal, counters, refresh
bounds and recovery of the original intent.
