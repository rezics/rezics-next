# Recovered reply context lifetime

In-page parent context uses only the page's already disclosed post and author summaries. Off-page context uses the
existing ordinary current parent read, after an explicit View or Retry action. A relationship supplies an address,
not permission. The result must match both the selected parent and thread exactly. Available context retains the
current author, bounded spoiler-free excerpt, licence and exact revision link; refusals, erasure, withholding and
failed reads share the existing generic unavailable state.

An available off-page preview opens the live post in a separate tab even when no revision ID was supplied.
The link uses only the locale, verified thread ID and exact post locator with its matching fragment. The ID
route resolves the current slug and the destination admits the reader and locates the post on its own page.
No source cursor or return context travels with the link. Closing the tab leaves the original reply window
and unsent writing in place. The ordinary same-tab parent jump remains available before opening a preview.

The composer keeps the local post jump and offers the exact revision of the disclosed target when supplied.
That link and the recovered off-page revision link open in a separate tab under the destination's own admission.
The writing tab keeps its mounted editor and selection. Choosing another post or **Reply to thread instead** changes the target
without copying excerpts into the draft. The reply command still addresses the post, never a pinned revision.

## Quote selected text in a reply

While a signed-in reader can reply, selecting up to 1,024 UTF-16 units of visible prose in one Post offers
**Quote in reply** alongside **Copy selection with revision link**. The explicit quote action rechecks the
selection and its exact revision. It appends a plain block quotation, an absolute link to the displayed
revision, and a paragraph for the reply in a single editor transaction. No clipboard access is needed.
The original draft stays in place. An existing reply target stays selected. Without a target the first
quotation selects its Post. The citation remains when the writer changes or clears the reply target.

Only the mounted editor can accept the insertion. A pending or unresolved submission, an unfinished edit,
an upload or a retired reading visit prevents it. A refused insertion cannot run later against a different
draft. The reader can undo the edit, revise the quotation, and decide whether to send the reply. Ordinary
local recovery, publication and destination access rules apply.

## Reader lifetime

`ThreadReading` binds its shared `ReplyParentReader` to the original thread, page read authority, disclosed posts
and authors, page admission and reader account, and the existing QueryClient's browser session observation. The
observation reads the public session cache and subscribes to its notifications, without fetching a session or
changing shared cache state. State, account and CSRF changes increment a local revision, including away/back changes
within a single React batch. Replacing the QueryClient also replaces the observation. Unknown or unavailable browser
sessions cannot become anonymous authority; signed-in browser recovery requires a known account and CSRF token
matching the page's available account identifiers. A genuine signed-out session retains public anonymous recovery.
Standalone prepared views without a QueryClient and server-rendered fixtures retain their explicit page admission;
this does not populate a browser session or grant unknown browser clients readiness.

Each queued read checks its original scope and pending ownership immediately before transport and on completion.
Retirement clears the private preview and pending ownership permanently. Returning to old account fields or page
values cannot revive that reader. A replacement scope starts closed and empty, and needs another explicit action.
An in-flight read may finish remotely, but its retired result cannot restore context. Losing the final row subscriber
clears that parent's ownership, so a late result cannot be lent to a newly subscribed row. Closing discards the
rendered excerpt; a completion while closed is discarded too. Reopening starts one current point read rather
than redisclosing a settled preview. A same-parent read still in flight is shared. Retry remains explicit. When the
focused Retry control is replaced by loading status, focus returns to that row's persistent disclosure in place;
completion never claims focus.

Effect cleanup disconnects the reader and clears its generation, previews and pending work. Strict Mode effect replay
may reconnect the same still-current scope; old connection work stays invalid. Explicit disposal and scope retirement
are irreversible, including calls to `activate` or `connect` afterward. This lifetime changes no composer, draft,
reply target, command, routing or native authorization behavior.

Cost is one constant-size cache observation per reading region and constant bookkeeping per selected parent. Normal
render and session changes make no recovery request. There is no cache-wide invalidation, polling, retry loop or
new transport protocol; the existing bounded author lookup is unchanged.

`tests/reply-context-lifetime.test.tsx` authors composed regressions for the default reading region and parent
context, using the real session cache and a deferred native-shaped parent response. Acceptance, native disclosure,
browser, Storybook and growth verification remain deferred to integration; Web typing alone does not prove them.

## Bounded page branches

`conversation-page-model.ts` indexes the retained native windows without sorting, fetching, adding inferred rows or
changing its cursor. Each row retains its supplied position. Unique current-thread IDs admit parent edges; duplicate
addresses and unrelated threads do not. A linear functional-graph pass rejects every cycle member, including self
parents and cycles longer than the display bound. Withheld or erased rows terminate ancestry without exposing body
or author details. A missing parent ends the supplied path, never establishes a root.

The exact off-page destination is a native anchor. It carries the parent ID in both the reading-page request and
the post fragment, independently of the optional preview. Opening the preview never replaces that anchor. A parent outside this page is a normal continuation. Reserve the path warning for malformed relationships and suppress self-references.

Each projection follows at most eight admitted parent links. The next exact parent at the bound remains a link.
The index uses O(N) time and space. Bounded paths and related-row lists use O(8N). Sorting sibling groups takes
at most O(N log N). Branch counts cover related replies in the same window within that bound. Native page caps
remain authoritative. No index operation invokes `ReplyParentReader` or walks another page.

The ordered list has one item per supplied post. The opening's reply entry and discussion tools follow its
content within that item. On a page without the opening they precede the list. The dock, sorting controls,
receipts and editor never add posts to the count.

On wide screens the reply bar below the opening starts a top-level reply. Choosing Reply on another post moves
the same editor below it, ahead of any children. With the editor open, the opening bar jumps to it. When
minimized, the bar resumes the same reply. Folding the target's ancestors moves the editor back to the opening
without redirecting the draft.

On phones the bar stays at the bottom of the visible viewport. Reply on a post brings its disclosed author,
short excerpt and parent link into the dock. Enlarging opens the full editor with the toolbar inside the dock.
**Minimize reply** preserves the target and draft, returning focus to the bar on phones or the originating
action on wide screens. A confirmed send returns phone focus to the entry beside the receipt.

**Reply to thread instead** keeps the editor open and addresses the same draft to the thread. The Send button
describes its destination from the current post context or the discussion title. A selected publishing identity
is shown separately. Changing the target still requires a valid publishing choice for that target. A guest can
choose the same destinations through sign-in. An exact return must still have a readable target.

`ConversationBranches` wraps the passed Post component, preserving its existing actions, body and reply callback.
The opening stays first. Replies to the opening and standalone comments share the top level. Group each child under its parent within a native window. Keep cross-window children in their own
batch with a parent link. For a complete single window, the Best order compares supplied upvotes minus downvotes
within each sibling group. Missing counts contribute zero. New and Oldest compare creation dates with undated
items last. Ties keep supplied order. Original page positions and exact anchors stay stable.
Show reply chain in the reply’s More menu opens a dialog with the nearest supplied ancestors first.
Each entry includes the public name and a short spoiler-safe excerpt on demand. When only the next branch is available, offer Reply navigation.
When the parent is the opening or immediately precedes its child, the path replaces the repeated inline excerpt.
Keep inline context for separated siblings, missing and unavailable parents, and for the reply composer.
A path can skip to the next readable top-level reply in display order among loaded replies. Neither a missing
parent nor a visual restart at the depth bound identifies a new top-level reply.

Draw each rail as one continuous path from below the
parent avatar to the last child. Intermediate curves meet the rail tangentially. A folded branch ends at its
page reply count. The full rail, every turn and the folded count share one button. Hover or keyboard focus
highlights the entire branch line. Activating any segment toggles only that branch, with no plus or minus icon.
Remeasure the visible anchors on reflow, including edits, text wrapping and image loads. Restart indentation after eight
steps or a hidden parent. Keep every keyed Post mounted through sorting and collapse. Collapse never changes
moderation, native disclosure, command state or unsent writing. Unrelated rows remain visible. The controls expose
expanded state and the IDs of the actual affected wrappers, and support Enter/Space and Left/Right.
The nearest-first parent path wraps within the phone measure; indentation never exceeds eight steps.

Decision: Collapse affects only supplied descendants reachable within eight admitted links; deeper rows stay visible
with exact continuation links, and all branches start expanded regardless of votes, blocked status or inferred totals.

When at least one readable reply branch has children, the page offers two actions. Collapse nested replies
replaces individual folds with one fold per outermost readable reply branch, leaving the opening and reply
roots visible. It skips cyclic paths and never stacks folds to extend the eight-link limit. Expand all replies
clears every local fold. Both actions keep focus on the control and preserve the return path.

Following a supplied parent or another branch reveals the local collapsed ancestors, focuses the actual post
destination and retains up to eight return points. A jump closes the path. Return reveals the origin and restores
focus to the original More button, direct path button or inline link when still mounted, otherwise to the post.
Returning to a match in loaded posts reopens the navigation dialog at that match. Local navigation
replaces only the fragment, retaining the current opaque cursor and mounted composers.
Modified clicks keep ordinary link behavior. External fragment navigation reveals a locally hidden destination.
Absent or ambiguous parents keep a localized native exact-post locator link and the existing explicit preview control;
ordinary cross-page navigation still uses the existing authoring-departure protection, with no promise of persisted drafts.

Relationship, read authority, account, session/CSRF, source and page-admission replacement clear branch presentation
and return points in place, without remounting the post editors. Parent previews keep the shared reader's existing
subscriber deduplication, explicit View/Retry and irreversible retirement. No branch action submits or retries a write.
