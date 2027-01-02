# Page a configured list and return to Home

[Subject pages](README.md)

A configured Type List consumes a planned member window. Keep the native
order and continuation with the correct region. A replacement page cannot
reuse another region’s results or focus.

## Configured Type List

Subject and Zone Type Lists use the same native-window presentation with the order and links supplied by each
route. The server renders the exact continuation link. Once mounted, a public or selected Realm list
can follow an empty page in place. Follow up to three further pages, checking the target, reader,
Context, node, configuration and attempted cursor before accepting its own slot. Never borrow another
region's response or navigate a preview to the full list. A terminal empty window uses the shared
`EmptyState` title as a polite status. A transport failure retains the attempted address for retry.

The shared [cover preview](../../../../../packages/ui/src/components/cover-card.tsx) mounts each row once. The
same named list snaps horizontally below the grid breakpoint and becomes a grid above it. The scroll
container has a keyboard tab stop at the narrow width. Dedicated full lists use the regular cover grid.

Native response admission retains the absolute minimum delay from the shared [Retry-After parser](../../kernel/retry-after.ts).
A preparing response can check the same address up to eight times with backoff, pausing while
hidden or offline. The [wait hook](../../../../../packages/ui/src/hooks/use-retry-wait.tsx) enables
manual recovery when the delay passes. A selected Realm binds Retry, cursor and focus to the current
reader and visit.

## Composed member continuation

Each mounted Members node retains first-admitted rows and supplied facts in native order per canonical
Subject ID. More or Retry starts at the exact native cursor. A transient failure keeps that address
and a successful explicit restart replaces the reading.

Collection and Library Members keep all explicitly revealed rows, including through duplicate-only and empty
intermediate pages. The renderer mounts at most 24 cards, the composition's maximum Members page size. [Page numbers](../../../../../docs/design/lists.md#moving-through-a-list)
select a loaded window locally. More reads from the current native frontier. Subject UUID
comparison ignores letter case. The first disclosed row owns its label, summary and facts together. Facts remain
supplied card metadata, with no derived total or authority and no extra lookups.

Follow an empty or duplicate-only page for up to three further reads. For a preparing 202, check the exact
request up to eight times, honoring the native delay and spacing checks from one to eight seconds.
**Stop checking** keeps the current entries and **Resume checking** continues from the admitted address.
Pause when hidden or offline and stop at any usable page, end, cycle or failure. The node
retains only projected cards, their facts, a canonical identity set, the current cursor and the existing bounded
cursor-cycle detector; it keeps no page bodies or traversal history and has no row/page cap. Projection and retained
data grow with explicitly disclosed rows and canonical identities. A detected cursor cycle keeps the current
reading while offering Start again. Failed restart repeats the cursor-free request; admitted restart establishes
fresh rows, facts, identities and progress. Transient/invalid responses preserve the current reading and exact
retry. Native 401/403/409 retire it before cursor-free recovery; 404 conceals the node. Reader, target, node,
configuration, initial-section, Context or locale replacement retires all local rows, status and pending effects.
Each node owns its reading independently. Existing dedicated full-list route links keep their supplied destination.

The persistent polite status announces loading during empty intermediate reads and reports the
newly visible count at completion, including zero at the end. Pending More/Retry stays focusable, ignores repeated activation, wraps, and keeps visible focus. A More
that keeps the same window retains focus until exhaustion, when focus moves to the visible end marker. A
replacement window focuses the section heading for keyboard traversal. Moved focus and retired requests cannot
reclaim it.

Completion and end messages use all launch locales. Failures keep the existing preparing, invalid, unavailable and
changed-reading meanings. Each node isolates its request-cache identity so a replacement reading cannot inherit
an old in-flight page. After the local end marker, Tab continues in document order. Observed native slot admission
deduplicates canonical identities only after enforcing the raw planned page bound.

Use [member continuation](../../../tests/member-list-continuation.test.tsx)
to check native facts, independent regions, exact retry, retirement and keyboard
exhaustion. Confirm the rendered announcement and focus in the served page.

## Platform Home

The anonymous catalogue reads the active native `/` composition once and renders its supplied `TypeList`
windows with the existing Search owner, limits and total read budget. If the public plan or its individual
lists are preparing, issue one shared read for the waiting slots, up to eight checks with backoff.
Wait for the latest required deadline. Preserve the working lists in place and never mix profiles,
templates or changed documents. A 404 is missing and a refusal stays refused. An outage or throttling
without named readiness keeps the original retry.
The active profile supplies four populations. The Visual novels section uses a `schema:VideoGame` selector with the saved
`visual-novel/all` genre filter. The Visual novels Zone reuses that selector and lists `wd:Q20631656` releases
with `visual-novel/releases`. A read for all games cannot fill a genre list. When a bounded release window
contains no eligible editions, keep its continuation available. The publisher owns active profile delivery.

The Zone retains its own admitted record and actions. A Game, Game release or asset may reuse display labels
from the already loaded public overview when subject, type, revision, definition digest and context match.
[The vocabulary gate](../../zones/subject-vocabulary.ts) checks the two planned reads before the page shows
these labels. A stale overview cannot supply release facts or replace Zone content.

`ReactionSummary` renders public totals from the planned reactions leaf and the recorded native counts page. Each total is one text node (`Like 42`) so the visible label and count stay together. Viewer reaction stays on the header actions slot. A mismatched producer, malformed counts or Retry-After wait makes that leaf unavailable without hiding supported siblings. Mixed configured TypeList recovery uses the same declared slots: a waiting books leaf keeps its own hint while recorded recipes and reactions stay in document order. Zone TypeList uses the same configured Search admission as the catalogue TypeList. The renderer reads `OverviewContext` from the context leaf and admits kinds locally so it does not import overview or threads.

Check these states and enforce the raw TypeList bound before deduplication. Composed Members use the
[canonical continuation contract](#composed-member-continuation).

[Home question lifetime](home-question-lifetime.md) covers the follow-up
state on the landing page.
