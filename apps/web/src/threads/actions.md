# Act on a thread and resume reading

[Threads](README.md)

Personal reading state, reply permission, moderation and notification eligibility
have separate owners. While the current page may display advice, each action still
needs the current caller. Follow [command lifetime](post-command-lifetime.md) for
recovery after a lost reply.

## Private discussion position

A signed-in reader can save a currently readable post from Post details or the numbered reply chain.
The saved place is marked on the post, with Resume reading by the discussion title. The title stays quiet
until a current account read confirms a destination. Resume rechecks the position before navigating through
the usual draft departure decision. A changed or missing destination requires another choice. Clear is in
Discussion controls and next to a lost position. Content owns one point record per account and thread. An explicit save, including an intentional rewind, replaces
the previous position in commit order. Reads and writes use current thread and post disclosure. If the anchor is
withheld or removed, the reader can restart at the admitted thread opening. Reading or saving never changes
notification state, watches, follows, public activity or Library progress. The record is private and follows
account erasure. A single position read or update uses one account/thread key and bounded existing disclosure
of the selected post and its ancestry.

If the reader loses access, the dialog discards both page histories. A session lookup failure before a
save or clear leaves the server command unsent. A timeout after dispatch can leave delivery uncertain.
Offer an uncertain save retry only at the original post. An uncertain clear belongs to the discussion.
Retry preserves the same post, action and idempotency key, including when a retry encounters a rate limit
or a temporary session lookup failure. Once the write is acknowledged,
a failed refresh needs only a new read. Changing the viewer or leaving the page retires the request.

The Global discussion list and Discussion controls in the opening post’s More menu offer the same private list of saved places. A signed-in reader
can open it to resume a discussion or review across publication places. The list is opt-in and uses a current
account read. A saved place grants no access. A hidden thread supplies no entry. If only the saved post is lost,
the remaining entry leads back to the opening. A sparse page can still offer a next page. Opening the list
neither saves a new position nor advances one. There are no unread counts or implied read receipts.

## Unread markers

Open Post details from More to save a position, mark everything through that post as read or mark the
post itself as the point to read next. Open Discussion controls from the opening post’s More menu to
recheck, jump to the first readable unread post or clear the marker. These are explicit account actions. Scrolling, loading and visiting a post leave the marker,
saved place, watches, notifications and Library progress alone.

On a Realm selection, a Subject or a discussion Board, choose **Unread posts** on a result.
The [row](discussion-unread.tsx) reads only that discussion’s marker on demand. It offers the first
readable unread post, a continuation after a sparse window or a restart for a lost marker. Confirmed
exhaustion and a missing marker have separate messages. The jump rechecks the marker and destination
before navigating and keeps the original listing, filters and cursor. Dismissing the control discards
the private result. Only the discussion itself offers marker changes.

Open Saved discussions and choose Unread markers to find marked conversations, including ones without a
saved place. A page examines four markers. Discussions with a confirmed next post come first on this
page. A hidden opening drops the entry. A lost
marker offers a restart. A sparse reply window offers a continuation without claiming the reader is
caught up. Opening another page or switching tabs makes a new private read.

Each tab keeps its own title phrase and position filter during this visit. Filter the visible page
immediately. When no row matches after typing settles or an empty page has a continuation, check up to
three further pages automatically. Keep the input mounted. Retire pending reads on an edit and recheck
from the original page address when the new phrase could match a skipped row. Honor an explicit return
to a previous page. [**Find next match**](../../../../docs/research/product-visits/threadfind.md) is
for continuing past a match or beyond that limit. **Stop** interrupts the search. **Retry** reads
the interrupted or failed page first. Switching tabs keeps the page address but reads its contents again. Closing the dialog or losing access clears both searches
and their histories of up to eight prior cursors each. Search terms never enter a link or request.

The [account marker](../../../../services/kernel/src/content/watches-contract.md#private-unread-markers) has a
version. A different browser can replace it. The post control sends the version it observed and offers
the exact request again after uncertain delivery. A conflicting write refreshes the control. Before a
jump the server checks the current destination again. No action creates a public read receipt.

## Thread watch

A publication watch covers new discussions in the selected Realm or Global. A thread watch covers later published
replies and separately enabled answer and controlled status changes in that thread. The conversation bell
opens Discussion notifications. About watching links to the optional account switches. An opted-in reply
author can also receive an acceptance without starting a watch. Each kind requires readable activity.
Both controls link to the localized Settings sections for managing watches and choosing notification preferences.
Stopping one watch leaves the other intact. Publication changes use the original revision and command key for
exact retries. Show the acknowledgement separately when a read fails or differs from its revision or state.
Only a current read supplies the displayed state and advice for a new action.
A failed status read alone says nothing about whether a change was requested.

A signed-in reader can watch one currently readable thread for replies. Watching grants no
read access and sends no email. Open the bell beside the title to see the current state and the
admitted action. Closing the panel preserves an unresolved command within that visit. After a confirmed change, a page
that supplies watch advice refreshes it once before offering the opposite action. Keep the panel open
and preserve the keyboard destination. Offer **Check watch options** on unavailable or failed advice.
The mounted control reads private state only for the current thread and viewer session.
It uses a no-store read outside SSR/shared caches and retires the result when its target, access or credentials change.
The generated native GET returns exactly `{watching}`; PUT and DELETE return 204. Each command freezes the thread,
viewer/session stamp, original credential owner and requested state. There is no revision, command-key receipt or
version lock. A 204 confirms the requested operation at its response. After an unknown response, check the current status once while visible.
A point read cannot confirm the earlier request or authorize its inverse. The original action remains an
explicit retry. A failed recovery read retains the uncertain request for retry. There is no automatic write retry.
Known refusals offer honest access/unavailable feedback; a fresh status read precedes another toggle.
The existing in-memory browser session observation retires state synchronously on account, credentials or readiness
replacement, including away/back. Target, admitted source, access loss and unmount also irreversibly retire the visit.
A late import checks its original dispatch fence and never obtains replacement credentials. Retirement revokes local
results, not remote execution. One initial private read per admitted visit and one active operation use constant state;
there is no polling, account inventory, browser watch registry or watch read during SSR.
Anonymous readers keep the page and receive sign-in guidance without a private watch read. Notification settings remain
the authority for in-app preferences.

After an uncertain change, both controls name the requested action and show any freshly observed status separately.
A status read alone keeps the exact retry and cannot authorize the opposite action. Failed reads drop the previous
observation. When the thread status differs from the page baseline after a refusal or explicit discard, the reader
can refresh the existing page guidance before making another change.

The [watch adapter](thread-watch-native.ts) loads the
[transport](thread-watch-transport.ts) for the current session. Protect writes with
CSRF and reject results after replacement. [Settings](../settings/notifications.md#watches)
owns the watch list and removal. The Inbox separately handles delivery.

## Shared post actions

Below each post, `FeedActionBar` uses the installed counts and viewer slot. The score pill shares
`ThreadReactions`' serialized queue. Keep chips and picker, with admitted counts and signed scores in
compact accessible names. Dense replies use the plain pill. Keep refresh, reader lifetime, reply intent,
author edits and erasure, history, licence and provenance. Report stays in overflow.
`PostActions.extraEntries` supplies unavailable mute and hide entries.

Copy and signed Share use the public Thread URL with matching `post` and fragment. The
[native locator](../../../../services/kernel/src/content/thread-reading-contract.md#linked-post-location) admits the reply
and binds its cursor to the recipient. After mount, check the focused reply next frame and on pending
`pageshow`. Correct only an offscreen reply. Stop on input, navigation, withdrawal or focus change.
Revision history owns its restoration.

For browser acceptance, use a published ordinary discussion and a configured Q&A Board, each with a
distinctive reply beyond page one. Copy the reply from More actions as its author and as a second account.
Both links carry the current Thread address, the reply ID in `post` and the matching fragment. The query
contains only `post`. Open each link cold in a fresh tab under the other account with an empty client cache.
The reader reaches the exact reply without manual paging. After withdrawal, reopen the same link as the
non-author and verify the unavailable-reply message and the link to the discussion's readable beginning.
The separate accepted-answer card continues to open the selected exact revision.

An uncertain report keeps its original body, sender, credential and idempotency key in the `PostActions`
owner; its recovery region offers deliberate retry or discard without echoing the private report text.

Public-profile contribution actions consume Threads through `threads/contract/contribution-actions.ts` and
the bound adapters on `threads/index.ts`. ThreadWatch, ThreadReactions and PostComposer remain the one watch,
reaction and reply engines; the profile host does not import those implementations.

Work Library actions navigate to the existing Subject Library slot; post actions create no Library mutation
or mount read. Browser share/copy results belong to the current session/source visit. The board owner consumes the
exported port as described in [feed actions](../features/feed/README.md#card-actions), retaining pins and slow mode.
Board reply actions show only a safe admitted exact or lower-bound count, with the exact localized operand in the
accessible name and the existing reply destination. Lower bounds retain a trailing `+`; missing, unsupported,
negative and unsafe counts remain unavailable, and prepared fixtures do not establish native delivery.

## Reply moderation

A discussion can remain readable after its moderators stop new replies. See the
[reply controls](reply-lock.md) for the public reason, review, reopening and draft recovery.

## Publication pins

Pin advice and writes use the current publication place. The
[publication controls](../community/realm-community/publication-controls.tsx) bind the selected thread and
admitted pin generation to the exact Realm visit.

## Accepted answers

Each Realm and Global has an independent [answer policy](../../../../services/kernel/src/content/reviews-contract.md#accepted-answers).
The signed-in reading page indicates whether this particular discussion allows answer selection. Only there does the client request a private
selection witness. An opening author or moderator can select, replace or clear an answer only when that
witness supplies `canChange` for the same opening revision, security revision and answer selection. The command uses the exact
reply revision and current selection. An acknowledgement, conflict or lost response triggers one visible read
for that visit. Only an acknowledgement and a new matching selection confirm the change. A denied command,
server wait or failed read leaves explicit recovery. A fresh choice always needs a new command. The
confirmed selection links to the exact revision. The [Content owner](../../../../services/kernel/src/content/README.md)
defines admission and moderation.

## Publication slow mode

New-thread and reply composers show applicable posting intervals and known waits. Missing advice stays silent. An
admitted moderator can change the place's interval. The [slow-mode contract](slow-mode.md) records eligibility,
private caller retirement and refusal recovery. The publication place owns the read and command.

## Author erasure caller lifetime

The mounted author-erasure entry binds its admission and command to the current thread, viewer, signed-in session,
CSRF token and component lifetime. It reads the existing session query cache without adding a session request. Cache
notifications through Web's shared browser observation record equal successful replacement, invalidation, fetching,
readiness, account and token transitions before React can batch the visible render. The actual browser address,
router departure and locale also bind the mounted visit; leaving and returning cannot revive its callbacks.
Target changes and unmount retire the old visit.

Admission results are private to that visit. A queued command checks the original visit before and after its async
server-function import and immediately before starting transport. It captures the visit's CSRF token before that
boundary, so it cannot borrow a replacement session. Synchronous duplicate confirmation is suppressed. Confirmation
and the immutable request/key remain available when the secondary action closes and reopens; an uncertain response
can retry only that exact request with its original actor and credential. Decision: explicit same-actor recovery
creates a current callback attempt while retaining the original command, including after credential replacement;
replacement QueryClients and departed browser visits retain uncertainty without dispatching recovery. Loader advice
is only the original visit's seed; replacing its source requires an actual current admission read. A retired caller never presents late admission/progress,
changes replacement state, calls success/navigation callbacks or claims the remote command was cancelled or not
applied.

The operation route binds loader data and displayed progress to the operation id and current authenticated viewer.
Account, readiness, CSRF, route, source or read replacement withholds old private counters and requires an actual
current read before they can reappear. Session hydration does not remount a valid visit or restore its four-read
foreground budget. Automatic reads remain visible-tab-only and capped at four; terminal operations and refusals stop
automatic refresh. Explicit manual recovery remains available for a nonterminal unavailable result, and a late read
cannot update a replacement visit or replenish its budget. A caller read failure stays unavailable rather than
claiming completion.
