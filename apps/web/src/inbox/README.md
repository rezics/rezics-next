# Inbox

**Decision:** Inbox consumes the installed session query and browser observation through a consumer-owned shell port bound at the inbox route and app shell. The adapter binds `sessionQuery`, `useSession` and `browserObservation` from the session public entry (`session/index.ts`). One `adapters/shell.ts` owns that binding and the React provider; a same-basename `.tsx` is not kept because both emit `shell.js`. Count, page and acknowledgement keys stay on that observation; the port does not start another fetch or cache. The shell receives UnreadBadge from the Inbox feature entry. Inbox routes import their page and response policy from the owning modules so the common shell entry only exports its own interface. Fewest tests: pin the shared session query key, public session bindings and unread-count prefix; keep the existing inbox suites.

**Decision:** Inbox page, acknowledgement and unread-count recovery consume explicit `InboxAmbient` (`now`, `id`, `timer`). `Date.now`, `crypto.randomUUID` and `setTimeout` live only in the named browser/server adapters; root composition binds `createPerformanceAmbient()`. Acknowledgement identities, absolute Retry-After deadlines, current-viewer retirement and deliberate retry stay unchanged. Existing inbox suites pin this by passing the clock; no extra stories. React providers live in `adapters/ambient-view.tsx` so Bun transpile does not collide with `adapters/ambient.ts`.

**Cost:** One process-wide adapter. No extra native round-trips. Count coalescing still shares one observation per viewer episode. Retry-After is observed once as an absolute deadline; expiry enables the retry control and does not fetch.

Eliminated ambient sites: Inbox page acknowledgement keys, retry admission, observation recovery and unread-count query admission. Remaining adapter sites: `inbox/adapters/ambient.ts` (clock, UUID, timer) and `inbox/adapters/ambient-view.tsx` (route-bound provider).

Inbox reads the signed-in account's private `GET /v1/accounts/{accountId}/notifications` page. The native response is
the disclosure boundary: each closed item supplies its current actor and target state, owner summary, allowed open
identity, one-item mark-seen identity and unread state. The reader sends All or Unread, an optional kind
and the page size. The opaque cursor binds that scope, the current viewer, client/authn currentness and page size.
Changing either filter restarts without a cursor. Previous and browser return re-admit the exact filter and cursor.
An account mismatch at the page boundary retires the list and all row commands. Each admitted response
supplies the current viewer, applied filters and page actions. Kind-filtered pages allow explicit
individual acknowledgement, hide the separate achievement notices, and use the same account unread summary. The Web
page uses a default limit of 20 and carries the opaque continuation unchanged. A malformed or unknown item fails the
whole page. After an empty admission, follow up to three fresh continuations while visible and online. Keep the
filter and displayed page number. Stop at a row, a repeat, a failure or the end. Keep direct addresses,
returns, Previous and a page emptied by acknowledgement in place. Only an empty first page of All without
a kind or a continuation can describe the entire Inbox as caught up. Keep Retry and Back to latest separate
when an older page fails. Retry stays in the same keyboard position as Next.

Count pages from the latest page. Offer direct jumps to the latest page and recent addresses in the current
filter. Next starts with the single native continuation. Skipped addresses share the eight-address limit. A direct visit to an opaque address has no known page number.
Keep at most eight previous addresses and the current page number during a visit to a source, detail or setting.
This private same-tab trail contains no rows and never enters the URL. Every jump requests a fresh page.

Explain once beside the achievement heading that Unread and paging apply only to notifications.
The achievement list belongs to the current viewer. Each title opens the saved proof for that key, version and proof ID.
Keep the definition, contribution references and exact times on the proof page. The link to all achievements
remains available on an admitted empty notice list. Denied and failed reads expose neither notices nor links.
A departure to proof or inventory retains the same viewer-bound Inbox filter and cursor as a notice return.
The separate achievement read restores focus to the original proof link or to All achievements if that notice
has disappeared. Back to inbox uses history only from the captured proof entry with a current receipt.

The browser performs no actor or target hydration for an Inbox page. It uses owner summaries instead of fetching post
bodies. Withheld actors are shown neutrally and withheld target titles or IDs are not rendered. A reporter outcome may
still open its admitted report-status destination with withheld target context. Open actions use only the supported
native identity and Content's public `threadLocation` on `thread-reading-context`; supplied URLs are never executed.
When native disclosure names both a thread and a board, the row shows both current titles while opening only the
admitted thread-post destination.

Unread-count returns are private, `no-store` and scoped to the immutable current viewer. Concurrent count consumers
for that viewer episode share one coalesced native count query, independently of page and acknowledgement custody.
On return from a notice or its source, refresh a previously ready summary alongside the list, even within its
normal cache lifetime. A new arrival can be outside this window and a withdrawn reply can disappear.
Use the shared count read and keep its retry deadline. A confirmed read in Unread already updates the count.

Reading the page or opening a destination does not acknowledge notices. A chosen unread notice has an explicit
keyboard-reachable action which acknowledges only that notice. Use the native page action only when admitted.
The cutoff is the newest displayed notice, including that notice and all older ones across pages. New arrivals
stay unread. Offer Mark all as read only without a cursor. An older page, even on direct entry with no history,
names the displayed notices and older ones. A kind filter never permits bulk acknowledgement. Unread with a next
cursor permits individual actions only. Distinguish retrying the original range from retrying one notice or
reloading the current page. Each command uses its original account, identity and
idempotency key for an explicit retry; an uncertain result does not change unread rows or subtract from the badge. The badge preserves the native basis,
capped state and disclosure witness, and lower bounds are labelled as lower bounds. The Inbox page shows the same
viewer-scoped native summary. If a ready exact count falls below the unread rows on a settled page, read the
count once while visible. Keep a deliberate retry on failure or a continuing mismatch. Only another summary read can supply the total. A valid Retry-After is stored once as an
absolute wait on the current viewer; expiry enables that retry and does not fetch. Count, page and acknowledgement
waits stay independent. A failed or zero summary does not hide the loaded page or invent mark-seen authority.

Inbox list rows and notice details share the actor visual and use UTC for the exact event time. Keep a
compact age and the full accessible event time. When the same visible actor, handle, event and source
repeat across days, replace the age with the calendar date. Add a UTC clock only for same-day repeats.
For replies show the current Global or Realm source.
Use the same Realm address as the discussion. Without an address, shorten the Realm ID among visible
places and show the full reference in Details. Use a short discussion reference for ambiguous sources
and a short post reference for same-second ties within one discussion. Keep references out of routing.
Show the kind when it adds information to the actor and
summary. For a generic reply, mention or watch event, lead with the admitted discussion title and
pair the localized event with the actor. Keep specific owner summaries as headings. Show the unread dot
beside the avatar and the group unread count beside the conversation title. A named system source needs
no missing-account warning. Keep withheld identities anonymous. Notice Details, Back to Inbox and the
admitted destination use keyboard-reachable links with 44 px targets.
List and detail acknowledgement share the same 44 px control, reading, pending and retry labels, and announced wait.
The original list or exact-notice owner still admits the action and keeps its uncertain command. A withdrawn or
unavailable detail keeps the same Back link and current filter coordinates.

The notice detail opens one installed exact-notice read for the current viewer and retains the originating filter
and cursor for Back. A failed read retries only that notice. The detail uses the existing private acknowledgement
boundary, keeps the original idempotency key after an unknown result and retires the callback when the detail closes
or the viewer or credential changes. Opening a detail or its destination leaves the unread state alone.
A same-tab visit from Details to its source or preference stays in the router for fresh admission on Back.
The detail shows one current status. Only a confirmed write can replace Unread with Marked as read.
If a confirmed detail acknowledgement removes the notice from Unread,
announce the confirmation on return. Absence alone cannot establish that it was read.

Inbox shows the native reason and links optional kinds to the exact switch in Settings Notifications. Returning
re-admits the same Inbox filter and cursor and focuses the original row's preference link when still available.
The header's general notification settings link uses the same private same-tab return path from a ready page.
After fresh admission, return focus to that link without selecting a row or reporting a missing notice.
The thread watch toggle remains on its existing thread page and board subscription management remains in Settings
Watches. The list and Details offer the same private discussion mute for an admitted discussion action. The point read
runs on expansion and on explicit status checks. A change hands focus to Check mute status.
A lost response prompts one read of the same admitted discussion while the control is visible and online.
Only a fresh read can offer another change. Muted discussions opens the [Settings inventory](../settings/notifications.md#muted-discussions).
Back from a row reopens the control and checks the discussion again if still admitted. Back to Details
reads the exact notice again. Expanding the control there checks the current choice.
Muting gates future optional delivery without acknowledging an existing notice or changing the account's unread summary calculation.

**Decision:** Inbox publishes the same Library consumer port and adapter as Settings so the web-performance/web-library pair has one typed Collection/Shelf contract. Inbox pages do not mount Collection privacy or Shelf editors; `/settings` composition binds `adapters/library.ts` and `adapters/library-view.tsx`.

**Decision:** Page reads and target navigation never imply acknowledgement; only the selected-item command or the
owner-admitted displayed boundary may mark notices read. Unread continuation does not admit bulk mark-through.

Answers, Status and Saved views filter either native selection. An accepted answer opens the selected
reply revision. Details separately opens the current reply. Retain the same-tab Inbox return on
the exact revision, even if that version has since become unavailable. A clear, status decision or [saved view match](../community/realm-catalogue-navigation.md#saved-discussion-views)
opens the first post. A reply, approval or accepted answer can trigger the first match within
180 days of publication. Keep the delivery reason independent of the trigger. Use only the current
`target.status` for a status label and keep saved view names and criteria private. Each kind uses
the same exact Settings target, Post return and individual acknowledgement as replies.

Inbox groups replies, mentions, thread-watch notices and these three kinds when they match the same exact
thread on the current page. Each expandable group shows its loaded unread count. A collapsed group previews
the first unread actor and summary in native order, falling back to the first member when all are read.
Use the Mention filter icon beside the total when any loaded group member has an unread mention.
Do not attribute that mention to the preview actor or reorder the group. Expanding replaces
the preview with the individual rows without another read. Each link retains its full accessible context.
A row omits the visible context only when the group title or the row summary already says it. Board names
and distinct thread titles remain visible. The original notice destinations
and individual acknowledgements stay inside the group. Returning from any member reopens its group and restores
the unread action or, on a read notice, the admitted source link. The account unread summary continues to
use its own native observation.

First unread starts on All. Next unread follows displayed order on the current page in either selection,
including filtered results. Highlight the returned unread row for touch users.
They reveal only the selected conversation, focus its notice and leave filters, acknowledgement and paging
alone. The end message describes this page only. After keyboard acknowledgement, focus stays with the
surviving row unless the reader moved elsewhere. An exact detail visit can reuse the private return receipt
for Back and focus its originating detail link after a fresh read. Keep that receipt through one trip from Details to a
source or preference and back to the same detail history entry. A different entry or further navigation
retires the receipt. Direct visits keep the address-based Back link.

On the Unread list, a focused Mark as read or row retry button keeps keyboard focus while pending. When the
confirmed notice leaves the refreshed page, focus moves to the first surviving Mark as read button that was
visible after it in the list, then the preceding visible unread action or the heading. Match the notice
ID after a group dissolves. A confirmed read in Details can also resume at its captured neighbour.
Touch activation highlights the next row without moving keyboard focus. Keep closed groups closed.
Moving focus, using the pointer or leaving the current viewer or page cancels the handoff. Command and refresh
failures keep their existing recovery controls. A second acknowledgement requires another activation.

**Decision:** Native All/Unread and an optional kind are part of the Inbox page identity. Duplicate notice IDs on one page keep native order
and the latest details; a successful page replaces the retained window rather than accumulating earlier rows.

**Decision:** Count Retry-After is observed once as an absolute deadline on the current Inbox viewer; expiry enables
the page retry control and does not schedule a fetch. The shell badge stays a compact unknown-or-count indicator.

**Decision:** Unread-count setup failures return a private, serializable unavailable result at the server-function
boundary. Truncated native coverage retains lower-bound counts from zero through 100; non-truncated capping at 100
keeps the `current-visible-unread` basis.

**Decision:** A validated native acknowledgement is consumed even when later page or unread-count refresh fails. Those
failed observations are current-read recovery with a deliberate reload. They do not reopen the original command or
label the last loaded notices as a current page.

**Decision:** Inbox list and detail share one local actor presenter for available, withheld and system labels and
identity fallbacks. The closed native actor includes an additive avatar summary with `avatarUrl: null`; presentation
uses only an admitted variant for that actor. The list, conversation summary and detail keep the same name
and valid handle, with the handle alone when the name is absent. The notice opens its admitted destination.
The actor label does not add a profile link. Use `AccountAvatar` with the admitted ID and visible label for
the same fallback as the public byline, including after an image error. Withheld, system and unnamed senders
keep their owner label and event icon. Never derive letters from an opaque ID or use a stored profile URL.

**Decision:** Inbox decodes Content’s closed actor including that additive avatar summary, keeps presentation on owner
labels, coalesces one count per viewer episode, and records installed `thread_watch` for phone and desktop return.

Back reads the original selection and opaque cursor again. Store the departed row’s viewport top only in the
existing private same-tab receipt. After the fresh window admits the same notice, keep focus on its current
action, reveal the conversation and restore the row’s position. Compensate once for layout movement
before paint if the scroll offset and focus are still owned by that return. Show the return message
after the action in that row so it cannot push the list down. A changed viewport can require revealing the
control instead. Keyboard, pointer, wheel or focus input during the return takes precedence over restoration.
Do not retain a DOM node or replay the previous response. The originating post history entry
alone shows Back to inbox or Back to notification. Keep this return out of the public discussion URL.
A changed session or a different entry cannot borrow it.

If the notice is absent from the fresh window, Inbox
announces the changed result at the heading and offers a deliberate first-page refresh. This also covers an
ordinary reply that Content has withdrawn. Reopening its saved Notice Details address makes a fresh exact read.
A native 404 leaves the unavailable message and Back link to that same window. Opening either surface sends
no acknowledgement.

**Decision:** Inbox consumes Content's public `threadLocation`; destination cases stay on the existing inbox-read,
inbox-native-triage, inbox-notice-detail and notifications-inbox suites.

**Decision:** Pin this journey with the existing inbox-read, inbox-page, inbox-native-triage, inbox-notice-detail,
inbox-session-authority, inbox-pagination, notifications-inbox and recorded-responses suites plus the consumption
stories and native-notifications.host; landing is those tests with changed-workspace typing. Fewest tests: keep those
suites, complete the native fixture/journey, and add one browser-work pin at 64/512/4096 rather than a second suite.

**Decision:** Native All/Unread, lower-bound badge, one-item and admitted-range acknowledgement, keyboard return,
unknown-command recovery, failed observation after receipt, and viewer/credential replacement stay on those suites.
The decoder is the capture path for current actor, thread/board titles and additive avatar summaries. Native SQL
examined rows stay with Content `growth-notice-inbox`; composed Inbox reports request, retained-row and cursor-byte
bounds and links that producer evidence.

**Cost:** Each Inbox page dispatches one private list request for at most 20 items and zero actor/target requests.
An empty initial or forward page can make three further serial reads with the same size limit. Next,
Previous and browser return each issue a fresh native page read at the selected exact address; a query admission ID
prevents an earlier cached response from substituting for that read. Pagination retains at most eight prior addresses,
each paired with All/Unread and its mounted viewer episode, plus one current address and one return receipt. The native
cursor bound is 4,096 UTF-16 code units: those ten retained cursors contribute at most 80 KiB of cursor payload;
selection, episode and native notice-key metadata are fixed-size. At most one 20-row response body is readable,
including during a pending or transiently failed direction; the eight prior bodies are never retained. A successful
continuation replaces the prior page, so the view retains at most 20 notices; during a pending or failed continuation
it retains only the prior 20-row window. Concurrent unread-count consumers for one viewer episode share one coalesced
native observation, independently of the selected page. A chosen or bulk acknowledgement dispatches one native command,
followed by the existing deliberate badge/list invalidation. A completed command stays consumed when that follow-up
observation fails; the page offers a current read, not another command. Sequential visits release the previous page and
callbacks; the browser growth check varies unrelated notice population and visits independently at 64, 512 and 4,096
while checking request, retained-row and materialized-byte bounds, including discarded candidates outside the 20-row
window. Nested native disclosure and acknowledgement examined-work stay with Content
([current inbox disclosure](../../../../services/kernel/src/content/inbox-contract.md#cost-current-inbox-disclosure),
[notification inbox projection](../../../../services/kernel/src/content/notifications-contract.md#cost-notification-inbox-projection),
[growth-notice-inbox](../../../../services/kernel/test/content/growth-notice-inbox.test.ts)
list/disclosure/unread cases); composed Inbox work keeps the original command and read counts in diagnostic output and
names Content's constant-row / logarithmic-block / 80-candidate list and 201-key unread window. Native database and
Access history growth are owned by Content, not inferred from browser requests.

Account integration follows Settings' [composed capability contract](../settings/account-safety.md#composed-account-capabilities).
Inbox does not import Accounts Profile pages or request implementations. Its notification account identity remains the
immutable current viewer, independent of a managed Profile selection; account navigation never acknowledges a notice.
The existing Inbox runtime, browser and growth walks remain their sole evidence owners.

## Content capability boundary

Inbox owns `InboxContentPort` in `ports/content.ts`: native actor and destination presentation inputs, localized thread
destination construction, the shared Realm reference, sign-in prompt and Content media-failure projection.
The `/inbox` route supplies
`inboxContent` from `adapters/presentation.tsx`; server read and unread-count entrypoints bind the matching
`adapters/content.ts` implementation. Inbox page, detail and actor presenters consume required capabilities and do not
import `media/kernel`, `threads/write-prompts`, `threads/thread-href` or Content upload behavior. The presentation
adapter binds initials from `@rezics/ui/avatar-initials`.

Content retains the `MediaProblem` class and translates it through public `media/content-failure.ts`. Inbox retains its
native page envelope, actor and destination identity checks, owner labels, mark-seen authority and notice summary.
`threads/thread-reading-context.ts` formats only the admitted thread destination through the Inbox adapter. The route's
initial presenter and sign-in prompt remain Content-owned. Native response shapes and admitted media behavior are
preserved. An admitted geographic subscription notice links to its current Subject or discussion and uses
the area-subscription preference. The Inbox does not request browser location.

| Concern          | Inbox-owned work                                                                                          | Nested owner work                                                                                               |
| ---------------- | --------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Actor and notice | Decode current native actor/target disclosure, apply owner labels, keep item and acknowledgement identity | Content supplies initials and prompt presentation; stored profile media never becomes admitted media            |
| Destination      | Validate native open identity against current target disclosure and choose the supported route family     | Content `threadLocation` formats admitted thread/post identity; the Inbox adapter never consumes a response URL |
| Failure          | Keep the serializable Inbox unavailable/read envelope and retry deadline                                  | Content recognizes `MediaProblem` and projects status, problem and headers                                      |
| Native growth    | Own one bounded current page, read state and acknowledgement lifecycle                                    | Kernel/Content own native disclosure and command examined-work in the linked producer documents                 |

**Decision:** Settings and Inbox own the Content ports; route composition binds Content adapters; only pure upload
lifecycle and identity vocabulary is shared.

**Boundary result:** The web-performance baseline drops the same 17 records documented in Settings: 8 `media/kernel`,
4 `threads/upload`, 2 `threads/initials`, 2 `threads/write-prompts` and 1 `threads/thread-href`. Forty-three baseline
records remain. Module-edge, SCC and reachable import-closure deltas are 0; the existing web-performance-to-web-content
dependency remains. No module cycle or baseline growth was introduced. Runtime/native/browser and growth evidence is
deferred to the post-landing verifier.

The actor, destination and adapter behavior remains covered by inbox-native-triage, inbox-notice-detail,
inbox-list-rows, inbox-read, inbox-watch, inbox-session-authority, pagination and recorded-response suites. Landing
checks the Web workspace's two official TypeScript programs; native, browser and root acceptance remain with
integration.

## Completing an exact notice

When a keyboard or assistive-technology activation starts on the focused Mark as read button, the button holds
focus while the command is pending and suppresses repeat activation. On confirmation the detail moves focus to
the admitted destination, or to Back to Inbox with the original filters and cursor when the notice has no
destination. The handoff requires the same button to still hold focus in the current detail. Pointer activation
and moving focus while waiting leave the reader in control. Following the link takes a separate activation.
[Interaction research](../../../../docs/research/communities/notifications.md)

## Watched replies

[Watched replies](./watched-replies.ts) uses the [native Inbox selection](../../../../services/kernel/src/content/inbox-contract.md#private-inbox-operations)
with `kind=thread_watch` and either All or Unread. It shows delivered replies,
including those that predate a later unwatch. Direct reply and mention notices
for the same post have independent identities. No read of today’s watch inventory
or post body is needed. Keep the Inbox unread summary account-wide.

Open the first available unread watch reply on this page. On return, re-admit
the filter and cursor, expand the current conversation and focus that notice.
Use the exact post action from this page, current Global or Realm context and
short post references for ties within one second. Offer the next unread reply
in that conversation in displayed order. **Next discussion** reveals the next
group with an unread reply on this page. Neither action acknowledges anything.
Use the native continuation for older deliveries. Never compose a page count
into a total or permit a through mark in this filter.
[Why separate watch delivery?](../../../../docs/research/product-visits/replydesk.md)

## Scanning and filtering notices

Inbox owns one notification list. All and Unread form a connected group with exactly one active choice.
Activating the selected choice leaves it selected. Narrow either selection by delivery kind.
Activating the selected kind again removes that filter. Use the [native selection](../../../../services/kernel/src/content/inbox-contract.md)
across the full Inbox so an older outcome remains findable even after it has been read.
Keep the applied choice and existing rows visible while the first page of a new filter loads. Show foreground
progress and preserve filter focus. Retained rows cannot authorize writes, discussion controls or links to a
detail with the pending address. A failed filter replacement drops those rows. A denial retires the page.

The title opens only the admitted destination. Mark as read and Options sit beside the notice. Both controls
are named and described by the notice. Keep all ordinary reading space available for the title and context.
Options opens a dialog with the reason for delivery, Notification details and any relevant settings.
Dismissing the dialog returns focus to that notice’s Options button. In Details, pair the summary
with its current context. Name the destination from the admitted action, including report status when the
underlying content is withheld.
A grouped discussion exposes its title and loaded unread state on the disclosure itself. The row preference
link names the exact Settings switch in its accessible label. In Details, the switch label itself is the link.
Keep admitted discussion controls separate. Opening Options does not read mute state. Returning from
Settings or Notification details reopens the group and Options before restoring focus to the original link.

The [December 2 notification review](../../../../docs/research/communities/notifications.md) distinguishes
GitHub's read and done actions and records Master UI's keyboard continuation at phone and desktop widths.
Keep explicit acknowledgement and the next visible action in REZICS. Exercise the routed Mixed and Keyboard
Return examples and the delayed Unread test. Check a withheld target and a report that can still open its status.
