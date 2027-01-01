# Operational insights

The admitted page shares the phone section menu and desktop rail with its workspace. The direct return
link stays available beside the page title. When the visit loses access, remove its menu and private actions.

A reviewer can see which discussion reports need a decision. An author can check when a particular Book was
released or withdrawn and inspect that exact publication. These are private workspaces under the
[Realm and Studio placement decision](../../../../ref/web/rezics-structure.md#data-that-changes-a-decision).
They store no new events, audience measurements, draft activity, progress or visits.

## Replies to my writing

Open **Replies to my writing** in the Studio menu or from publication insights.
Choose Discussions or Reviews. Newest and oldest order the whole author index by creation time.
Changing order or kind starts over. Pull down at the top or choose the current tab again to
check the latest counts. Keep the observation time with the results.

Open **Filters** beside the order to choose publication dates, reply status or **Recent activity first**.
Keep the counts with the reply choices. Clearing these filters preserves the title search.
Explain the scope beside the activity checkbox. The latest known public activity comes first on
each page. The opening post counts as activity without adding a reply. Pages still follow creation order.
Keep the existing order for ties and put unknown times last.

The header finds titles on this page. Date published narrows the openings to today so far in UTC, the
most recent 7 or 28 complete UTC days, the preceding equal period or undated posts. Never infer publication
from creation or last activity. Count the reply statuses after the title and publication filters. The public
reply counts are current observations, so these dates cannot count replies made during the chosen period.

Choose a [page number](../../../../docs/design/lists.md#moving-through-a-list) to reread a known
position or follow the offered continuation. An ellipsis opens a field for a reachable page. The
highest number marks the furthest available page in this visit. A direct cursor link starts without
a known position or private choices. It offers a return to the start and any available continuation.
Following a continuation adds a way back to the prior position. Restarting at page one restores numbering.

A page change carries the title search and filters. When a page has no disclosed openings,
follow up to three more admitted positions. Replace each empty address so Back returns to the last
visible group. A rejected position returns to page one once, retaining the kind, order and private
choices of this visit. A repeated position or a requested wait stops the turn.
Keyboard navigation
focuses the first matching title or the empty result unless the reader moved on. Keep these choices
in memory for up to eight recent history entries, bound to the reader, locale, kind, order and exact
entry. A change of UTC day retires a relative publication window.

The title opens the conversation. A positive public count, including a positive lower bound, opens its replies
heading. Back checks access again and returns to that count or, if it disappeared, the same title.
Drop any filter that now hides that opening. Only an exact zero confirms no public replies. A zero lower bound
and a withheld or missing observation stay unconfirmed.

`/insights/conversations` accepts an optional `kind=discussion|review`, `order=newest|oldest` and an opaque
`cursor`. The server takes the author from its prepared session and reads one authenticated page of up to
20 openings via `author_threads.list` per address. Each new address checks the same reader before
the native request and checks the returned origin again. Browser restoration requires a fresh read.
This observation provides no individual reply target, read status, audience or record of who answered.
The publication and moderation periods below do not apply to this page.

## Decisions and coverage

The publication and report addresses take `days=7` (default) or `days=28`. The most recent period ends at midnight UTC on the server
observation date, exclusive. The preceding period is equally long and ends at the most recent start. Both starts
are inclusive. The server projects at most 56 complete days of relevant rows. Changing the duration or using
Back between durations keeps the observation and the period controls mounted. Only `days` can change within
this reading. A different Realm, Book or publication requires a new observation. Refresh rereads the selected
scope. If a response removes the focused read control, focus returns to the page heading unless the reader
has moved elsewhere. The observation time and live pending queue stay independent of the date filters.
Place the live queue after the dated records. Its **Pending now** heading links to the oldest-first
queue. The workspace menu keeps both queues reachable from the top of a long comparison.

Choose either date range to inspect its three measures, the other range's values and the dated records.
Each column counts dated events. A filing and a decision can contribute two events for one case. Pending
status never adds an event. A publication revision contributes once, including when its classification is
unknown. Mark unclassified changes on the affected range even while inspecting the other range. Show the
all-records-checked message only when neither range has unclassified changes and the history is complete.
Both ranges share one scale based on their busiest observed day. Patterns and text identify event
types. A partial column shows ≥ for a lower bound or ? for an unknown value.

The day controls form one keyboard stop. Arrows move by day or visible row, Home and End reach the first and
last days, and Enter or Space selects a date without moving focus. Select it again or use All days to clear
the filter. The list opens the exact case or publication behind each event. Selecting a day filters only the
list. The range choice and day filter live in this visit. Changing range or duration resets the day filter.
The workspace rail and phone menu mark the current destination. The page has one return to Realm moderation,
the Book picker, Studio or the chosen Book, according to its scope.

A measure with a continuation is a lower bound on currently disclosed records. An empty partial result displays
Unknown. Only a terminal, successfully checked population can display zero. Coverage describes records visible to
this reader at this read. A later event, index delay, decision, removal or loss of access can change the next
observation. No history is inferred by differencing counts. The two native Realm reads have separate snapshots.

- **Realm** enters through Manage Realm with discussion report advice. `/insights/realms/{realmId}` checks an
  active exact Realm and reads the [discussion report queue](../../../../services/kernel/src/content/README.md)
  with that Realm as the publication place. Global, reviews, reports about the Realm itself and appeals are
  excluded. Kernel applies `moderation:read_reports`, Realm disclosure and per-target inspection. Setup and
  roster permissions confer no admission. The newest page counts distinct filings by creation time, how many
  of those are still pending and moderator action or dismissal by decision time, including decisions on earlier
  filings. Withdrawals never count as moderator decisions. A separate oldest-first pending page gives a current
  queue count and the first eligible report's time and age. An empty sparse page never identifies an oldest
  case. Workbench links retain Realm, place, status and order. Each destination checks access again. Return to
  Manage Realm → Moderation or View Realm.
- **Studio** enters at `/insights/studio`. The [owner inventory](../studio/works.md#hosted-author-inventory)
  supplies a Book picker with independent native home coverage, viewer, epoch and opaque continuation.
  Identify an untitled Book or distinguish identical titles by creation time. Where that still leaves a tie,
  add a short reference. The outline includes a copyable reference to the exact version.
  `catalogueId` selects one exact owner observation and [author history](../../../../services/kernel/src/content/hosted-authoring.md#author-history).
  Only publication revisions count. The four newest changes in the 56-day span each get one first-slot
  outline read pinned to the exact catalogue, publication and source revision. A nonempty outline confirms a
  release. Only an empty terminal initial page confirms withdrawal. Other changes count toward publication
  changes and make each affected breakdown partial. `revisionId` opens the exact author outline with independently
  checked metadata, one read-only page and a way back to the same Book and duration. Withheld slots have no title
  or target. Studio owns editing. New releases and withdrawals do not relabel old immutable revisions.

## Lifetime and cost

Both routes require sign-in, forbid public caching and indexing and put no private payload in loader data.
The server prepares one session and passes one authenticated client, a shared ten-second deadline and cancellation
through native calls. Server input cannot select an acting account. The client checks the actual reader origin
against the original browser session and matches the response scope. Locale, route, session replacement (including
the same account), failed session and page departure retire the old observation. A refresh keeps approved rows
while pending. Denial or failed replacement removes them. Private browser reads bind the prepared reader
to the requested scope before reading native rows. Retry repeats the exact failed request. An expired
Studio continuation returns to page one once with the original viewer and home coverage or the exact
publication revision. A repeated cursor, service interruption or requested wait stops the turn. No
evidence, reporter identity, chapter body or native command enters the analytics result.

- Realm costs one identity GET and two report GETs, each capped at 20 raw candidates plus the native
  lookahead. Both seek by route, discussion board, creation time and report ID in opposite directions. No
  refill or enrichment runs. Duplicate report IDs within a page invalidate it. A filing and decision can each
  contribute one event, giving at most 40 dated rows. Pending observations are never added to filings.
- Studio reads at most 20 books per owner page. Book comparison costs one exact owner
  read, one 20-row history seek by route, catalogue, descending creation time and revision ID, plus at most
  four first-slot reads. The existing decoder rejects mixed catalogues and duplicate revisions. A version
  request costs one owner read, one exact metadata read and one outline page of at most 20 entries.
  All bounds include the additional native authorization and source checks in their respective owner contracts.
  An empty picker or outline page can follow up to three more native windows, one visible read at
  a time. Each has the same authorization checks and deadline. The first visible result stops the
  turn. A partial inventory stays marked and a later empty outline cannot establish withdrawal.
  Web keeps one applied result and at most one in-flight replacement. The Book picker and exact outline
  each retain up to eight prior request addresses in the visit. Their numbered buttons repeat a private
  read with the original inventory viewer and coverage binding or the exact Book revision. A direct
  entry with an unknown position uses unnumbered controls until restart.

## Acceptance

In Studio → Replies to my writing, `ResumedArchive` starts on a sparse page with an opaque cursor.
Check that the first visible page is unnumbered and returning to the start restores page numbers.
`ArchiveReturn` checks the title filter and keyboard focus across an empty page and Back from a thread.

Run `bun run --cwd apps/web test src/insights/activity.test.ts src/insights/native.test.ts src/insights/visit.test.ts src/insights/view.test.tsx`
after integrating the workspace navigation host, entry points and generated routes and messages. In Storybook,
use Studio → Insights → Operational activity at 390 and 1366 pixels. `ReleaseAndWithdrawal` exercises date and
range selection by keyboard and exact revision links. `DiscussionReports` opens a decision on an older filing
and checks that the pending queue stays independent. `SparsePendingQueue` and `OlderPublicationChanges`
cover unknown days and unclassified revisions. These stories use illustrative observations. `RoutedPeriodSwitch`
uses the generated route, a signed-in story session and illustrative native report responses to check focus,
Back and read counts. `RoutedCaseReturn` follows a report from its filing day into the exact case and
back twice. The second read withholds that filing, so focus returns to the date heading.
`RoutedAccessLost` delays the report reads, then denies access and checks removal of
private rows and actions. `AuthorRetry` checks focus after recovery. `AuthorChoosingABook` and
`ExactOutline` cover replacement and return in each private list. Verify the Book picker, chart and event
rows fit the article including their hover and focus surfaces. Check confirmed empty results and a withheld
chapter. On the integrated routes, switch accounts, revoke access and use Back. Only an admitted current
reader can see the rows, titles and private actions. Verify queue return, Book selection and explicit Studio
and Realm workspace returns.
