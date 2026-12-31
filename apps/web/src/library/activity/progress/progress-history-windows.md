# Progress history windows

Deliberate same-session Changes, Completed units and Published logs navigation uses the existing mounted private detail
reader and independent coordinate-only paths. The route loader prepares fresh visits; it does not duplicate cursor
movement reads. History navigation preserves the existing private Progress Work return intent and the single
editor/publication Stay/Leave decision. A history read never resolves an uncertain command.

Each section retains eight admitted predecessors, its current opaque cursor and one staged target. Cursors retain
the native 4096-character boundary. [Numbered pages](../../../../../../docs/design/lists.md) address retained
positions and the one native continuation. Page one omits only that section's cursor. Direct later-cursor visits
offer a reset and native directions until the reader knows the page number. Successful reads, including empty
pages, commit movement and drop the former forward branch. Failed reads keep the exact target for deliberate
Retry without changing accepted coordinates. Current refresh uses actual admitted cursors. A producer-stale cursor
adds its existing cursorless retry and restarts only that section, with a localized recovery notice.

Only deliberate eligible cursor movements carry paths. Viewer, credentials/CSRF observation, exposure/admission,
locale, session or unrelated route replacement (including equal replacement and A/B/A) retires them. Full departure
unmounts the visit. Display-only rerenders preserve it. Coordinates live in the mounted component in the existing
Router/QueryClient; no old DTO, arrays, snapshot, command, credentials or browser persistence are retained there.
Keyboard movement may focus its admitted heading once; independent focus, cancellation or replacement cancels it.

After ordinary preparation, one detail read composes four native requests: one session, one at-most-100-row changes
page, one at-most-100-row completed-units page and one at-most-100-row published-log page. Labels arrive embedded
in these native responses. One existing `nameSubjectTypes` batch names the session Subject, optional version Subject
and the log page Subjects (at most 102 inputs, with type descriptor deduplication/cache owned by that reader).
Each stale cursor adds one cursorless native retry for that section. A restarted log page reports its newest
entries. Sibling links carry only the admitted positions. Each section replaces its one page. Readers avoid
prefetch, refill, total scans and per-row requests.

Historical facts preserve raw text, unknown measures, native ordering and duplicate unit occurrences. Disclosure
identity is scoped to native page replacement. These pages imply neither totals nor terminal state nor canonical
episode identities. The canonical episode checklist, scalar/independent-measure command authority, native
authorization and private no-store remain with their existing owners.
