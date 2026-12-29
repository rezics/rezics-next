# Progress index windows

Progress window history retains native opaque cursor coordinates for the current viewer, locale, and exact predicate.
This covers the owner-wide list, an exact Subject, and one typed state, mode, or profile filter. Filter changes start
at the first page. The address validation and cursor semantics are defined in
[Owner-wide progress discovery](../../../../../../docs/capabilities/library/progress-discovery.md).

An admitted visit retains at most eight predecessor coordinates, its current coordinate and one staged target in the existing QueryClient. A coordinate is either the first page (`null`) or one opaque cursor no longer than the existing 4096-character address boundary. Only a successful exact current native read commits a staged move. More stages only the returned native `next`; Previous rereads the exact retained predecessor; First reads without a cursor and clears the path after admission. A failed target remains staged for deliberate Retry. A direct later-cursor entry has no inferred predecessor. An admitted empty page replaces the current page, terminal empty pages keep backward movement, and empty pages with `next` remain traversable.

The stored window state contains coordinates and movement identity only. It contains no rows, session snapshots, labels, editor state, credentials, return authority or commands. Only the current native page supplies rows. A deliberate session link may carry the coordinates through the existing private Progress return context. Returning reads the saved address again; only that exact admitted result may restore the selected session. If it no longer contains the same session identity, existing first-page and current-work recovery remains available. A full departure or new runtime starts without predecessor coordinates.

Decision: window history identity is the installed router history key (`state.key` or `__TSR_key`) with href fallback.
Absent optional window fields are omitted rather than assigned `undefined`.

Each current window costs one native list read and the existing bounded presentation. The discovery page asks for 20
rows. The Subject-only read requests `view=FULL` for Subject summaries and `presentation=FULL` for the
saved units on the same page. Only the accepted historical presentation can label a saved amount. It does
not authorize a new recording. An empty filtered page with an exact selected Subject
may use one Subject point read. A stale non-first cursor adds one cursorless native page read with the same filter and
restarts the path at its first coordinate. A session return costs one fresh list read at the saved coordinate, plus
the same bounded presentation and conditional Subject point read. No per-session list hydration is needed.

## List and selected-session presentation

Supplied work/version identity and start time lead each session. Discovery groups work, typed filters and Apply
in one disclosure. Starting a session has its own disclosure. On a first, empty active list for an exact
work that supports [audiobook time](../../../../../../docs/capabilities/library/progress-measures.md#listening-and-percent),
show the Active filter in its summary and open Start tracking for a reader who can create. The work remains
selected. A separate page-based start in Reader keeps its original chapter source. Signed-in list recovery
keeps the selected filters and distinguishes unavailable from empty. Discovery follows read authority independently of
permission to create a session. Only the
admitted page supplies rows. Recording choices use the shared labelled select, and native details remain
inspectable without placing mode IDs or permission diagnostics in the normal reading path.

When an exact hosted source is available, opening that chapter sits beside the session actions. Return links
follow the actions and retain their original caller and page coordinates.

Selected sessions group the saved value, replacement amount or deliberate clear, review and recovery by native
unit. Independent refresh replaces untouched drafts with the newer saved values and retains local amount/clear
choices. History stays a separate observation surface; neither refresh nor opening history settles an uncertain
command. Review uses the captured command and existing credential lifetime. No unit conversion, inferred total,
completion inference or new producer method is introduced.

Decision: this presentation's source-only review uses stable manual mounted page/session stories, preserving existing
regression sources for the dev verifier; typing, tests, browser acceptance, builds and captures are deferred.

## Progress row activation

The read-only progress track and amount share the primary session link's pointer area. The actions menu retains
its own hit area and keyboard operation.

For mounted acceptance, open the ordinary signed-in Progress index with an openable Book session at 40 of 100
pages and its actions menu available. Record the row's exact session ID and primary link URL.

- At 390 × 844 with touch and 1280 × 900 with a mouse, activate the visible track and then the displayed amount
  on separate visits. Use the viewport coordinates of the displayed elements. Each gesture opens the actual
  primary link and the detail for the recorded session ID.
- At both sizes, activate the actions trigger. The menu opens on the same index URL with the session state intact.
- On the index, Tab to the primary link and press Enter to reach the same detail. Tab to the actions trigger on
  another visit, open it with Enter, then use Escape to dismiss it and return focus to the trigger.

## Row identity and historical units

Rows show the supplied version title, or localized Unavailable when that identity is withheld, and the localized
started datetime in ContentItem metadata. A null version choice is omitted. A missing unit label keeps the human
unavailable-unit wording and accessible mode/unit details; the stored amount and position keep their original
meaning. Do not invent a percentage, total, rescaling or unit conversion for historical data. The standalone Next
anchor retains its opaque cursor. These requirements belong to
the complete current-source Progress index journey; detail, helper, profile, Labels and buyer readers retain their
independent owners and acceptance.
