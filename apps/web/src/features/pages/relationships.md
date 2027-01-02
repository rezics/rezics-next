# Follow a work relationship and return

[Subject pages](README.md)

A reader can inspect a connection, browse a group or open a related work.
Keep selection and return with the original source. Privacy and spoiler choices
must stay in force on a restored view.

## Unknown totals

A preview with no disclosed rows can still have later entries. A pinned outgoing relation
without an exact total needs its own complete, unfiltered zero read before the page describes
the Subject as title-only. Keep Connections discoverable on a sparse Person and open the
native windows only on request. A Global Package can request its existing outgoing two-level
graph even with an empty preview. Keep its truncation notice and the preview's own version
expressions. An empty preview alone cannot establish the graph result.

An open [group](relation-stream.tsx) with no visible result follows up to three admitted continuations,
as does the public inverse list. Each group replaces its empty position. The next visible item keeps
the current page number and returns to the exact admitted cursor. Concrete evidence and saved row
returns keep their requested window. Changing the viewer, query or group retires outstanding reads.
Rate limits, refused or malformed results and repeated positions stop the turn. A fresh continuation
after the bound remains available as a deliberate next step.

The [Subject view loader](subject-frame-model.ts) fills a selected, released Contents or Editions list
for books and manga before returning the composed window. A selected Global collection list uses
its own bounded endpoint. These reads stop at the first row or after three more native windows,
without selecting among unrequested groups or following a different Context or release.
The overview is read once. The general relationship reader handles its own continuations.

The [Connections window](subject-connections-window.ts) keeps eight addresses per group.
One visible turn can follow three concealed-only addresses per group. At most three groups can be open.
Each successor is an ordinary bounded read for that group. It checks the same Subject, release,
stream and Context before using a new cursor. A fingerprinted return, a partial source or a failure
stays at the requested address. Numbering counts the admitted visible pages.
For an uninterrupted forward walk it also stores one cursor checkpoint per group to detect
cycles longer than that history. Invalid continuations offer a restart for their own stream.
A [numbered page](../../../../../docs/design/lists.md#moving-through-a-list) can reopen any retained
address for the selected group. Commit the new position only after admission. Revisiting an address
resets the checkpoint so its successor can be read again. Direct links with unknown rank keep their
native recovery actions. Cast links retain the current grouping and the bounded history before their target.

## Work relation region returns

Subject return parsing, bounds and URL composition live in the non-rendering `subject-visit-return.ts`
leaf, consumed by the application facade and `subject-visit-navigation.ts`. The existing composition installer
installs the [Semantic render port](subject-page-render-binding.ts).
The Subject leaf remains the sole navigation implementation; retain the saved Search export details through that
leaf, without a module-global navigation facade that ordinary URL helpers require to be initialized first.

Retain the supported same-work Subject address and a single-hop opener, with stream/node and separate
browse/evidence focus; a replaced or no-longer-admitted reading offers an explicit restart. A new graph hop carries only
its own current opener, never the previous visit chain. An incoming (inverse) assertion keeps the opener of the stream
it was reached through and does not flip that stream.

Finite work-region returns preserve Realm, node, property, direction and cursor; admit them only when the
fragment matches that selected native relation, then consume focus on the reading where it arrived.

Expose the existing overview and exact native region through `showcase-work/index.ts`; select only the
requested node/property/direction/current cursor, and leave finite route grammar and outer composition with
Web.

### Public grouped reading

`WorkFranchiseReading` is the supported component; the retained `WorkFranchiseOverview` placement uses that same
function. `selectWorkFranchiseRegion(page, selection)` receives the acknowledged `SubjectPageData` from
`loadSubjectPage` and `{node, property, direction, cursor?}`. It returns `{page, window, continuation}` for that exact
native composition node, including unsuccessful windows; a missing or mismatched node/property/direction/cursor or
borrowed continuation returns `undefined`. `window.rows` and original assertions retain their supplied identity and
order. Identical targets remain distinct assertions. A shared read key does not transfer node continuation ownership.

Web imports those exports plus `subjectBody` and `loadSubjectPage` from the public entry. For example, acquire
`loadSubjectPage(client, subject, 'relations', locale, {realm, authorization, continuation: {node: 'sequels', cursor}})`;
select `{node: 'sequels', property: 'wdt:P155', direction: 'forward', cursor}` on its `kind: 'page'` result. Mount
`WorkFranchiseReading` with `page`, that `selection`, `reading: subjectBody(page)`, released `definitions`, `locale`,
`readerSpoiler`, `link`, validated `returnTo`/`currentHref`, and `onContinue`. Keep the existing `OverviewContext`
provider bound to that same page's Subject, selected Context/population, requested Realm/reader, release digest,
reader preferences and installed value/evidence presentation. These typed internal projections are trusted;
selection is not another authorization decision or a Subject reader.

`onContinue` receives only this node's `{node,cursor: window.next}` while its existing return lease remains current.
Web owns acquisition of the successor through `loadSubjectPage`, the acknowledged requested-reader binding and
mounting its exact selection; no query field or independent Connections cursor substitutes for that native handoff.
The component never fetches or prefetches. The first resolved browser session binds to the prepared reading,
even if it arrives after subscription. A reader-bound page still requires its matching reader. A public page
keeps its original anonymous read. Later source, release, selection or browser reader changes retire callbacks
and disclosures in the same stack, including a credential change for the same person. Equal replacement consumes
old focus intent and A/B/A cannot revive it. Missing selections show the current heading and restart. Independent
drafts and unknown commands retain their owners. Web admits only the selected native relation and matching
work-region fragment, then mounts that page and selection in the existing reader.

### Group bounds and states

The overview retains twelve assertions total, at most three per stream, allocated round-robin. A selected region
renders at most its actual admitted `window.limit` (the native paged relation cap is twelve, possibly lower), without
multiplying limits across groups. Failed, refused, concealed, absent/unrequested (204), complete-empty, unsupported,
not-caught-up and truncated streams keep separate presentations. A failed stream never erases an admitted sibling.
In the overview, a ready group links its heading to the corresponding direction in Connections. Read the
destination type alongside its title, including in the link name when a book and adaptation share a title.
The evidence disclosure identifies each end and the direction, then shows citations. Keep the original
property, assertion, release and revision together under Technical details. Spoiler gates cover the
whole association and its evidence; selected continuation behind undisclosed associations has its own reveal gate.
Reading grants neither editing nor inspection authority.

Work is O(N + W + Q + R): N is the supplied composition's at most 256 nodes/16 distinct reads, W the admitted finite
relation rows, Q their released bounded qualifier/reference parts and R the disclosed related batch. No target
hydration, history expansion or engine change is added. For UTF-8 bytes, use the actual native envelope, not a row
count or string length: B = bytes(JSON.stringify(page)). Its ceiling composes envelope framing/metadata, the at most
65,536-byte composition, released catalogue projection (within the native 4 MiB release), and each distinct native
leaf's own response bound. The Semantic link assertion contribution for a window of L admitted rows is
`L × (273A + 257S + F)`, using the native sixteen qualifiers, sixteen references of sixteen parts, 256 related-ID
budget, admitted Snak byte bound A, disclosed-summary bound S and fixed framing F. Aggregate 16-read/128-slot
admission does not itself bound bytes or backend examined rows; the [native presentation contract](../../../../../services/kernel/src/presentation/README.md#cost)
and [Semantic response bound](../../../../../services/kernel/src/semantic/README.md) retain those authorities.
The component retains the supplied page, creates one selected-window array, and performs zero native reads.

Both Subject Work placements pass optional spoiler preparation, treating the shared `defaultReader` as
unprepared. Undefined renders conservatively; the first actual setting binds the existing reading outside its
source/address generation, including the context's reader preferences and supplemental row keys. Native rows,
manual disclosure, evidence and pending callbacks remain on that reading.
Exact browse/evidence return intent waits for preparation before deciding whether its current control exists; it
never reveals a hidden association. Later actual preference replacement retires the source, including A/B/A, as do
the existing source, session, release and selection replacements.

Check [prepared relationship reading](../../../tests/work-franchise-prepared-reading.test.tsx)
in both placements. Inspect browse and evidence focus after preparation,
manual collapse and replacement of a terminal identity.

The overview keeps the current grouped relation renderer at its existing placement. Web composes its target,
Connections and value-inspection addresses through `subjectVisitReturn`; the receiving route validates the same
address it consumes. Realm survives on overview and finite-view returns; Connections retains its own exact native
cursor/history. A finite route carries the selected node/property/direction and current cursor to the same native
selected-region consumer. Its fragment is admitted only for that node and stream. No cursor is transplanted from a
composition window into the independent Connections reader. Empty,
unavailable, historical and withheld streams keep their own current state and their own selected-stream entry.

`WorkRelation` hands back the mounted browse link or evidence summary. Returning to evidence focuses its summary
without reopening disclosure. The locator includes the original holder/assertion, stream/node, spoiler preference,
release and revision; these identify focus intent and confer no permission. Current native admission still decides
whether that control exists. Missing rows, changed release/revision or spoiler preference focus the region heading
and expose restart. Focus is consumed once for an actual address visit, so source replacement and A/B/A cannot
replay an old locator. Equal successful replacement remounts row disclosure. Browser credential/cache observation
uses the existing shared `browserObservation` and address lease; a retired source cannot rebind itself to recovery.
A return observed while that lease is retired is consumed on that reading, even if its control could not mount;
fresh equal rows cannot later inherit that focus intent.

Connections keeps its existing bounded history and exact reading checks. Target and inspection links retain that
window plus the validated work-region opener. A replacement of the mounted source consumes the prior URL intent
and requires restart before reading again, rather than replaying its old continuation. No new native call, grouping
model, evidence renderer, continuation host, source projection or inferred target is introduced by the outer journey.
