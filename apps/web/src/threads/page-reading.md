# Compose the current thread page

[Threads](README.md)

The [page read](thread-page.ts) owns the admitted thread window.
The [page lifetime](thread-page-lifetime.md) determines whether its values
can still be shown. A private command must keep its original identity when
a page changes underneath it.

## Reading route composition

The [reading context](thread-reading-context.ts) supplies `ConversationKind` and `ThreadReviewContext` to the file route.
The owning components keep their admitted kind labels, current Subject target, exact source revision and citation
inspection behavior. Route composition does not borrow private presentation leaves or create another global entry.
The [review-context witness](../../tests/thread-review-context.test.tsx) exercises that entry.
Existing [review-context stories](../stories/community/threads/thread-review-context.stories.tsx) cover `AvailableCitation`,
`WithheldTarget` and `UnavailableTarget`.

## Browser reader integration

Threads and moderation reporter history/status use the session-owned
[browser reader lifetime boundary](../session/README.md#supported-reader-lifetime). Activity, erasure, pins,
slow mode, authoring and revision return consume its cache-only observation or pure credential-mode vocabulary.
The existing shell session hook installs the shared cache observation once; isolated mounts use their
QueryClient and browser address without requiring a Router.

Native server reads own authorization and disclosure. Equal session data and an
A/B/A account switch still retire old callbacks. Abort a superseded slow-mode
request immediately. Reject delayed focus on locale or address change.
[Reader boundary checks](../../tests/thread-reader-boundary.test.tsx) cover cache
replacement, synchronous abort, isolated hosts and returning to an old address.
The reader cannot rebuild or upgrade an uncertain command.

## Composed current thread page

The existing visit consumes `KernelClient.threads({id})['reading-page'].get` and derives its page type from that method.
A canonical opening uses the title on the current reading page. An exact reply first resolves its location, then
uses the same title check. Both paths validate the returned Thread, target and viewer before disclosing a title or
reading the publication context. An explicit cursor still requires a title check before consuming the cursor, so a
renamed discussion keeps its redirect even if the former page has expired.

The post continuation is signed for the reader, client and authentication epoch. [Continuous replies](continuous-replies.tsx)
requests one batch at a time near the end through the admitted reader's existing server function.
Check the edge on arrival and after each continuation so short and sparse windows advance without a scroll.
An anonymous continuation waits for replacement when a member connects. Check the reader, thread, opening,
board security and cursor before appending. Retire outstanding work on visit or account changes.
Keep one opening and at most four active reply windows. Preserve the original source index for each post's media,
mentions, revision and command advice. Keep up to eight earlier positions for deliberate return.
An exhausted stream has no trailing control. Name the failed read at its edge so readers can retry
loading earlier replies or more replies without confusing it with sending a draft. Offer restart on cursor expiry.
Opening an exact post uses the native locator with the current order.
The browser can restore the visible reply directly without replaying intermediate requests.

The opening identity, bounded native reply order and opaque continuation stay intact. The composed author map contains
only identities disclosed by available posts. An explicit deleted Account identity shows the localized account or
organization label without a profile link, profile picture or follow action. Missing authors remain unknown. Neither case
starts a separate Accounts request.
Erased and withheld rows gain no author, date or document fields. Board/Realm context and unrelated editor adapters
keep their existing readers. Images, mentions, review context and activity come from this page response.

The personal read still authenticates the current visitor on every request. A composed non-review page
does not need a second thread read to discover that it has no author revision votes. Review pages and
uncomposed readings request the existing proof. The server rechecks the thread ID, kind, author and available opening post
before reading a single vote. Both read flags partition the personal query, along with the exact cursor
and visible post IDs. A change of account or admission still retires the previous private result.

The thread reader consumes installed root `ReadingPageResponse` projections `documentMedia`, `mentions`,
`reviewContext` and `conversationActivity` directly. `receiveThreadDocumentMedia` binds only exact current-document
disclosures already on that page; the reader never calls `POST /v1/media/presentations`. Existing renderers adapt
exact admitted image and mention sources; the page starts no separate media or identity hydration. Review context is
passed through the thread header and is retired with the admitted page. The shared Media adapter remains for its
other consumers.

The optional `openingReferences` observation belongs only to the actual non-delegated author of a published
discussion. Historical delegate attribution stays independent of the current author's identity.
[Admit the source](opening-references.ts) only when both ordered lists, author, opening, board and
revision agree. An explicit null primary makes every link optional. Otherwise require the primary in slot zero.
An absent or inconsistent observation leaves prose edits independent of link editing. Drop this observation
with the private page on reader replacement. The [opening editor](authoring.md#linked-subjects-on-a-published-opening)
requests its first window of labels only when expanded.

Keep cancellation and removal attached to their original request until settlement.
Retire the previous route before capturing its successor. Use the composed authors
for bylines. For a visit without slug, media or Subject, account for the page and
Board context independently. Keep bylines within the 21 disclosed posts.

Exact reference IDs, source revisions and operation states gate the existing reaction, reply and watch controls.
Source currentness is separate from action availability and from `reactionsAsOf`; a null watermark supplies no
checkpoint certificate. Slow-mode advice is displayed by the existing eligibility owner without a replacement
status read, clock-based permission or command engine. Unavailable advice stays unavailable. Existing write outcomes,
idempotency operands, readback and historical-reader/browser-writing recovery keep their owners.
The existing page admission retires the composed observations with authors, media and focus on viewer, credentials,
locale, route, connection or source replacement. Anonymous SSR remains anonymous.

Use the mounted Content cases for native disclosure and growth. Keep visual
acceptance separate.

## Current-page mention reading

The final-admitted installed projection binds each document to `postId`, `threadId`, `revisionId`, `sha256` and
`pageIndex`; a page holds at most 21 documents, 32 image references and 100 mention identities. Duplicate mention
identities keep the first disclosed row. Mixed document-media availability keeps available images and readable text;
only a failed presentation read marks the page unavailable. Keep
active/concealed/erased identities, unavailable/overflow and unresolved `@` text distinct. Activity retains exact,
lower-bound, zero, null and unknown meanings. References retain exact
occurrence/page/cursor return with separate mention/link ordinals. The renderer adapts only current identities attached
to the exact admitted post revision; viewer, revision or cache changes retire output. No refill or second renderer.
Accounts admits identities.

### Cost: mounted thread page projections

- **Touches:** consume the existing ReadingPage request's document media, mention, review and activity projections;
  adapt those values locally beside the admitted posts. No separate post-media presentation or account identity request
  is started by the thread page. Existing Board/Realm context reads keep their own bounds.
- **Bound:** at most 21 disclosed posts, 32 native image references and 100 native mention identities; image and
  mention bindings check post, thread, revision, digest and the admitted page index. Source bodies and native final
  admission remain charged to Content's mounted thread-reading page operation.
- When the matching signed reader opens a new cursor or exact reply, wait for that caller's
  first connection before mounting the private reading tree. Keep the page owner, position and
  recovery controls mounted. Once the window has shown a current page, preserve its draft
  lifetime through the ordinary concealment and refresh paths. Public hydration, reader-bound
  cursors and the current page check still apply. Observe member readiness before continuation.
- **Growth check.** [Page reading](../../tests/thread-page-reading.test.ts) and
  [seeded reading](../../tests/seeded-content-reading.test.tsx) cover the four
  projections, Board advice, original-page return and absence of extra media or
  account reads. Check physical growth separately.

Avoid cancelling a successor query from an unbound continuation. Keep same-account
refresh separate from retirement on replacement. See [thread refresh and
recovery](thread-page-lifetime.md#thread-refresh-and-recovery).

Page-context media delegates to the existing document-media receiver, retaining the actual page index,
post/thread/revision/digest and declared attachment binding. Per-post mentions use the same receiver as the page
map: the first disclosed identity wins, including an unavailable identity, and only actual references in that exact
body occurrence may render. Existing media, mention, thread-reading and page-context tests retain their assertions;
the duplicate-identity rendering case and a continued-page image pin cover these concrete receiving defects.
The unified Reply action retains the post-specific accessible name in the reader. The reading region keeps private continuation cursors out of visible links.
