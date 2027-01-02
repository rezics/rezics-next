# Realm discussion activity

An organizer planning the next reading session can compare recent openings, inspect a discussion and
return to the same period. **Manage Realm → Discussion activity** opens
`/insights/participation/{realmId}`. A manager needs no report grant. A reports-only moderator keeps
[discussion reports](../README.md) and gains no access here. Both entries can appear together with
distinct names. The [2026-12-12 comparison](../../../../../ref/web/reference-structure.md#outside-references)
informs two choices. Reddit separates community activity from moderation decisions. The LINUX DO
directory puts the next conversation within reach of its date. A bounded page cannot support its posting rates.

A signed-in reader who cannot manage the Realm can open [My contributions](../../community/my-realms-lifetime.md#my-contributions)
instead. The link carries only the requested Realm and the self selection. It claims neither membership nor
visibility. The destination obtains a fresh read and exposes no activity from this report.

## Follow up

Show the selected period and its openings first. After the page controls, the **Active discussions**
heading opens the Realm by recent activity across all dates, even on an empty comparison page.
Offer separate links to questions with and without visible replies. When the place enables answers,
the second queue requires replies without a visible accepted answer.
A protected reply may qualify for this reader even when the public count is zero. Show both
observations when they differ. Incomplete coverage cannot qualify a row for either queue.
Both open the active listing with its own access check and pagination. Back restores the comparison and
focuses the same link if it survives, otherwise the heading.

Show the last observed question status beside a dated opening only when supplied for that thread.
An absent or malformed list leaves the general active link and the comparison intact. Neither the links
nor the labels count replies, measure response time or describe question status at the end of a period.

Choose **Discussions without public replies** to find openings that may need a first response. The selector
uses every dated discussion on this page in the selected period, including ordinary discussions and pins.
The public reply status reflects the latest observation across all dates. Only an exact public zero qualifies.
A positive count or lower bound confirms a public reply. Missing, withheld, ambiguous and unconfirmed
observations stay separate. No status identifies a reader or tells the organizer who has responded.

The same selector offers the existing question statuses present in the period. Choosing a reply filter
replaces the question filter. The list keeps its native order, comparison counts and page coverage.
**All discussions** restores the full list. Changing page or period clears the filter. Back from a thread
restores the filter only for the same reader, history entry, cursor and UTC period when the fresh read still
shows that thread with the same status. Otherwise the full list lets the organizer find its new status.

## What counts

Use the [Insights periods](../README.md#decisions-and-coverage). A manager selects 7 or 28 completed UTC
days and either period to see its dated rows. The default is the recent week. The address keeps `days`,
`window=previous` when selected and the opaque page cursor. Both period controls reuse the same observation.
Changing the duration or period keeps the activating button focused. Only changes to `days`, `window` and
`cursor` can keep this page mounted for the same manager and Realm. A pending read keeps its last rows,
coverage, dates and selection together. The switches stay focusable and resume accepting changes when the
read settles. Modified clicks leave the switches alone and follow normal browser behavior on links.

Refresh replaces the observation. Each row opens its thread in the current locale. While the address points
to a different page or period, the retained rows pause same-tab navigation until the new read settles.
A refresh at the same address keeps the links usable. Back rechecks the page
and returns focus to the surviving opener or heading for the same reader. The management link returns to
`/realms/{realmId}/manage` and preserves an [admitted original Realm address](../../community/realm-management/address.ts).

Count each currently readable discussion once by thread ID and first publication time. Content checks the
Realm and discussion, including member access. A delayed publication can have an older creation date. Native
order uses creation time and thread ID, so retain the supplied order, mark pins and use only `publishedAt`
to assign dates. Validate both cohorts before trusting a repeated pin. Exclude reviews, drafts, erased,
taken-down and withheld openings. A reply, edit or later pin creates no event. The page describes what
this manager can still read. Disclosure changes and index delays may change the next read.

Only a terminal first page with dates for all eligible discussions can show zero or an exact visible count.
An undated opening and an incomplete page have separate explanations. Either makes both counts minimums,
with Unknown for an empty sample. The two bars compare exact counts against the larger count. Omit both
bars for partial coverage or two empty periods. Continuations replace the page and never add observations together.
When neither period has an eligible discussion and no opening is undated in the full 56-day window,
Web follows up to three additional admitted positions. It replaces the empty addresses and reads each
with the same period and Realm. A later page still shows lower bounds. An invalid continuation
automatically returns to the first page once. A repeated cursor, changed access or a service wait stops
the turn. The comparison never estimates membership trends, response rates, readership or reach.

Use [numbered links](../../../../../docs/design/lists.md#moving-through-a-list) for known positions
and the offered continuation. An ellipsis accepts a page number within the retained range. Each
selection rereads that page with the chosen duration, period and validated Realm return. A period
switch keeps the page history. A page change resets the question filter. Keyboard focus stays on
the link during a delayed replacement, then moves to the activity heading unless the reader moved on.

A new tab or reload at an opaque cursor has no known page number. Offer a return to the first page
and any available continuation. Following the continuation makes the previous address available.
Numbering resumes at page one. Back and Forward use the exact history entry. Keep at most eight
entries with up to eight prior cursors each in memory, scoped to the reader, session generation,
locale and Realm. Refusal or closure clears this manager’s history for the Realm.

## Admission and cost

The signed-in route has a private, non-indexed head and no private loader or query payload. Each server read
uses one prepared credential, one ten-second deadline and at most three native requests. The browser
checks the visit before each address and binds the prepared reader to the Realm, locale and cursor.
Each of up to four visible reads requires its own admission. Read the exact
[Realm settings](../../../../../services/kernel/src/community/docs/settings.md#operation-readrealmsettingspage)
before and after the discussion read. Both require current readership and management of the active, owned,
writable Realm. A changed head, identity or refusal withholds the observation. These are independent reads.

One exact [publication place](../../../../../services/kernel/src/content/boards-contract.md#publication-pins)
page seeks by route, discussion policy, descending creation time and thread ID. It uses the existing
200-candidate bound, up to 20 ordinary discussions and at most five initial pins. This page requests
`includePublicReplies=1` on that discussion read. The optional projection receives only the visible
window. One [public activity batch](../../../../../services/kernel/src/content/feed-reading-contract.md#installed-conversation-activity-batch)
selects and confirms its eligible openings. The producer can retain the opening publication time at zero.
The [consumer](../../../../../services/kernel/src/content/board-public-replies.ts) checks up to two recent
candidates per thread in a single batch. A positive observation needs an anonymously readable reply and
parent chain. A missing witness leaves the status unavailable. The page rechecks reader and public opening
disclosure and confirms publication policy. It returns only `threadId` and `none`, `present` or `unavailable` for each row.
Web discards out-of-period IDs, treats a conflict with question evidence as unconfirmed and never uses a
missing reply status as a count. There is no refill, per-item activity read, new index, event store or
background work. Web projects at most 56 complete days and keeps
one applied page during replacement. No author, post body, settings content or report enters the response.
An origin or scope mismatch, account or session replacement, locale change, departure or failed replacement
retires the private rows and controls. Retry repeats the selected read.

## Acceptance

After route and locale generation, run
`bun run --cwd apps/web test src/insights/participation/native.test.ts src/insights/participation/view.test.tsx tests/realm-management.test.tsx`.
Exercise the routed `realms-management-discussion-activity--*` stories at desktop1280 and phone390.
Verify both manager-only entries, reports-only denial, keyboard focus and read reuse on both switches,
modified clicks, thread Back and the original named Realm return. In `PreviousWindow`, follow a direct
cursor, change the period and duration, then return to the prior address. Check that Back restores
the initiating link and Forward rereads the selected page. In `Sparse`, check numbered links on an
intermediate empty page and keyboard focus after the automatic replacement. Check revocation during refresh,
expired pages, long titles and retry.
