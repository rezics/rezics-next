# Reading across followed Realms

The Realm tab at `/library/following?kind=realm` offers an optional reading panel. A reader can choose up to
four current Realm follows and page through their discussions together. Opening the panel, changing a choice
and applying a named selection never load discussions. Changing the selection clears results and page history.

Show readable discussions first. Keep per-Realm destinations and paging details together after
the feed. If a source fails, its cursor expires or there is nothing to read, put the source panel
first so the reader can recover. Sorting and filtering act on this window.

[Read across two followed Realms](https://storybook.rezics.dev/?path=/story/pages-library-following--across-realms)
uses the Following route and synthetic service records. One Realm has no discussions. The other
has a populated board. The [overlapping pages example](https://storybook.rezics.dev/?path=/story/pages-library-following-reading--overlapping-pages)
isolates independent continuation and retry when one source fails.

## Authority and lifetime

The panel belongs to one private Following visit. Its choices come from active FULL rows with a disclosed Realm
target and a matching destination. An optional `lists` component receives `MixedRealmSelection`. It can call
`setSelected(ids, resolved)` with fresh authorized names for followed Realms outside the current window. The setter
accepts the whole selection or returns false without replacing the current one. Stored names have no authority.

Every explicit load prepares the current session and checks the reader, locale and personal library admission.
For each ID, `readFollowedRealm` checks the current viewer's FULL follow, owner, type, identity and destination
against the active native Realm. The viewer's publication place reader independently decides which discussions
are readable. A follow grants no membership or access. The response is private and uncached.

Closing the panel or replacing its account, admission, session token, locale or FULL window discards the visit
and aborts its request. A late response cannot replace a newer selection. The panel keeps its results in memory
and writes no private storage. Links open in a separate tab so the selection and position remain available.
Thread links carry the originating Realm discussion directory as their return destination.

## My private lists

Open My private lists to read up to eight names from the current account. Opening one name resolves
its version and up to four Realm identities. The server checks each current FULL follow against Community
before displaying a title. A missing or unfollowed Realm leaves a numbered position without a name or ID.
Applying the available subset changes the local checkboxes only. The saved list stays intact until the reader
explicitly confirms a replacement. Loading discussions remains a separate action.

During this visit the panel remembers previously resolved IDs by list slot, version and position solely to
withdraw stale results. Refreshing the list directory or opening another name preserves this association.
Reopening the same version removes old titles and discussions for any source now withheld or renamed.
Changing versions discards the old association. Only the current response can supply names or choices.

Save as new list picks the first free slot. A replacement uses the visible list version and the checked
Realms, including when renaming an unchanged selection. Confirm the name and exact membership before saving.
Deletion keeps follows and the current reading window. A concurrent edit requires a refresh. On an
uncertain write the reader may retry the same version, payload and idempotency key or refresh to inspect
current state. These operations use the [private account inventory](../../../../../services/kernel/src/content/watches-contract.md#private-realm-lists).
Only confirmed lists persist. No list name or selection is added to a URL or browser storage.

## Filter the current view

After a read, **Filter this view** narrows a window by a shared phrase. Each readable Realm also
has its own exclusion phrase and option to hide rows marked as pinned. The [filter](mixed-filters.tsx)
compares each phrase separately with the admitted title and safe excerpt. It folds case, compatible
Unicode forms and whitespace. Matches never cross those fields. Only the current window contributes to
the count. An empty match leaves all paging, source status, retry and directory controls available.
A later window may include a discussion without its earlier pin marker.

These are display choices for the current selection. Paging, refresh and a transient failure keep them.
A failed source shows no rule or previous title. A confirmed withdrawal from the selection drops the
affected rule. A new selection, applying a saved list or closing the reading panel clears all filters.
The browser does not send the phrases to the server, store them or put them in the address. A persisted
departure closes the private panel before the document freezes. Filtering never changes the saved
list, native cursors, follows or notification preferences.

## Windows and recovery

The sources run concurrently with a five-second deadline each. Each contributes at most one newest-first
page of up to five discussions. The first page also includes its visible pins. An opening must have an available
thread and post in the requested place. Only the title, safe document excerpt, creation time, pin status and
identifying links reach the list. Repeated pins appear once. Within the current window the panel orders
openings by creation time (newest first by default, or oldest first) with thread and Realm IDs as stable tie breakers. Different windows
can overlap in time. Order follows the same selection lifetime as the shared phrase and never changes the source cursors. The panel derives no totals or global cursor.

**Older discussions** uses each readable source's own next cursor. A sparse or empty page with a continuation
can still advance. A source at the end only refreshes its FULL follow and current Realm for the directory
links. It contributes no further openings. An unavailable source stays at its failed position as the others
advance. The separate next-page link for each Realm still opens its native discussion directory.

**Previous page** rereads the preceding positions under current access. The panel remembers up to eight
steps. Each step stores one opaque cursor, first-page marker or end marker per selected slot. History
contains no identities, labels, openings or grants. It stays in this visit and never enters browser storage
or the address bar. **Latest** discards history and rereads every first page. The native `invalid_cursor`
response for a continuation replaces the affected source with a numbered slot and offers **Latest**.
The panel never silently restarts a source.

Refresh rereads the current positions. A failed source retains its numbered slot and loses its previous
title, links and openings. Retry requests just that source at the same position and keeps other successful
pages in place. If the reader envelope is refused or mismatched the panel retires all selected results.
A transport failure on a single retry clears only that source. A change to a title or follow invalidates a previous list preview,
including a late response from a concurrent open. A retry after an uncertain write retains the original
intent and key through temporary unavailability. Loss of reader admission clears the entire visit.
An expired credential, a refused session token, a different follow owner, account suspension or platform
closure cancels the batch and retires the panel until a fresh Following window arrives. An ordinary refusal
for one Realm still leaves the other sources available.
