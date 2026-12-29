# Collection presentation and editor

A curator can choose a cover and a presentation Type while each member keeps its own
identity and facts. For [editing](collection-editor.md), follow one change back to the
[reader](#compact-collection-reading). Check the [source inventory](#current-source-inventory)
for its entry points and the [Library brief](../../areas/library.md#scope) for availability.

[Library and Collections](README.md), [Dynamic Collections](dynamic-collections.md),
[Collection source](collection-source.md), [Filtered lists](../search/filtered-lists.md),
[Scope](../../products/scope.md) and [Deletion](../accounts/deletion.md) retain membership, admission, privacy,
cost and lifecycle authority. Saved-query authoring needs its own grant.

## Compact Collection reading

Decision: ordinary and dynamic Collection readers use the shared `MemberReadingItem` for compact list/grid
reading and one explicitly opened `MemberReadingDetail` within its row or grid item. A row leads with the actual Type's
proportional thumbnail, title and at most two supplied fact values in a bounded reading width. Grid summaries
retain the same supplied context. A single visible member uses the reading width even in Grid. Details
opens below the row of covers and contains the full note, comparison evidence and copy actions. The
[exact shared visit](README.md) shows the full note before Details instead.
For [reading club schedules](collections.md#reading-club-schedules), both views show the stopping point
and date directly on the row. Reveal just that occurrence's prompt separately from Details.
Essential permission, unavailable and uncertain outcomes remain beside their actions outside the
CoverCard action row. Shared reading surfaces use whitespace and section dividers, without outlined content cards.

Default to an ordered list. Name the owner's presentation Type or mixed choice beside visibility.
Suppress repeated Type labels when every available member on the page has the named Type. Keep each
member's own cover and configured facts. On a page with multiple named Types, let the reader limit
the visible rows to one Type and restore all without renumbering positions, editing membership or
changing the native filter or its cursor. Retire the choice with this reading.

A [Subject placement link](../../../apps/web/src/library/subject-collection-journey.md) may request
`#find-subject-<uuid>` or `#find-member-<uuid>`. Match only visible, disclosed occurrences on this page.
The reader can focus each matching original position and continue explicitly to another page.
The fragment cannot grant access, change which data is read or establish absence on another page.
An exact member request never falls back to a different occurrence. An onward Subject visit uses
the existing single-occurrence return address. Sharing uses the canonical public address.

The detail retains every supplied value for the selected four properties, up to three values each, together with
full localized property labels and exact supplied item IDs. A brief summary never discards access to later values.
Identical reference labels remain separate links and copy actions by their supplied IDs; a label without a target
stays text. Following a reference carries the admitted return address and occurrence. **Copy reference link**
copies just the localized target. **Copy collection link from this item** shares the public occurrence.
Show clipboard failure beside the exact control and allow retry.

Inspect names the exact occurrence and keeps focus on the opener beside its expanded detail. Escape on the
opener collapses it. Close and Escape inside the detail return focus to that occurrence's opener. Native page/observation, address, viewer, locale, layout or row replacement
retires the detail without returning focus; a retired clipboard result changes no current reading. Filtered
projections without occurrence IDs use local display keys and return to their bounded page, without invented notes
or occurrence fragments. An unavailable occurrence may preserve its position and placeholder. Opening its detail
keeps the subject destination, facts and note concealed. Existing caller ownership continues to retire navigation-return focus effects.

The Collection reader can hide finished books on the loaded page when its current private viewer projection
confirms at least one finished occurrence. It keeps the original numbering, cursor and membership. The switch
starts off and resets when the page address, reader or confirmed projection changes. An empty filtered page
retains the switch so the reader can restore its rows.

Native confirms completion only for the exact disclosed Book or Edition and the current owner's Entry. Its
accepted `book.reading` or `book.edition` pin must resolve to an Entry state with the `completed` role in the
original Definitions release. The Collection projection carries only the positive `bookCompleted` fact. Missing
scope, legacy or unresolvable pins and unavailable evidence keep the affected rows visible. The observation
rechecks the pin with the Entry and reads the distinct original releases for up to 100 rows through the
Definitions batch outside the account read transaction. The batch checks published existence for every digest
and retrieves up to four uncached bodies per request. A row with cold evidence beyond that budget stays visible.

### Shared reading surfaces

The Collection route uses one `CollectionHeader` for curated, built-in and saved-query readers. It lays out the
Collection cover, page heading, disclosed curator and metadata, description and admitted actions. The reader supplies
those values and owns destinations, capability checks and recovery. A focusable heading remains available to
saved-query result-window navigation. `CollectionMembersStatus` presents preparation and read failures with the same
announcement semantics. Curated reload still uses its active read fence, and dynamic results keep their bounded retry
and filter feedback.

Both readers put the admitted refinement and list or grid control in the same toolbar. A rejected address has
one clear action that returns to the first window while preserving display and directory return context. An empty
later or continuable window keeps recovery with its paging controls. Filtered add, removal and state actions
use the same command group, with the exact source and current-viewer fence supplied by the reader.
The public Collection directory uses Search's public result window for admitted rows and honest sparse or empty reads.

Private reading and inventory lists use the same compact empty-result presentation for admitted windows. The owner
still distinguishes first-use, filtered and continuable empty reads and supplies recovery. Following with an
unavailable or preparing read keeps the corresponding read status visible until the observation settles.

My Collections and its saved-query section share the Collection directory row. A saved-query row supplies the
exact result address and owner rule action, while its compact identity omits membership summaries. The directory
uses the shared layout selector and preserves the current cursor when switching rows and previews.

| Reader task and callers | Existing components and migration |
| --- | --- |
| Read a Collection at `/collections/$id` as a visitor or curator, or visit a built-in or saved query | Use the shared header and member status first. Both readers already mount `CollectionReadMembers` with `MemberReadingItem` and `MemberReadingDetail`. Keep the curator workbench and its occurrence IDs, draft order, receipts and Undo with the curated editor. |
| Browse Everything or a personal label at `/library` | `ShelfEntries` and `LabelShelfEntries` use `CoverCard`, `ShelfListRow`, `ShelfTable` and the same localized title and destination selectors. The list, grid and table carry the supplied title language. The entry and label assignment keep their own identifiers, selections and writes. |
| Find a Collection at `/library/collections`, `/collections` or on a Subject | My Collections uses `CollectionBrowseList`. The public directory mounts Search's `CollectionDiscoveryCard`, and the Subject's public Collection disclosure uses `ContentItem`. The directory card retains its bounded, disclosure-checked member preview and destinations. The Subject disclosure retains its compact item, exact count evidence and independent cursor. |
| Resume work at `/library/continue` or open `/library/progress` or `/library/following` | Continue uses `CoverRow` and `CoverCard` with independently admitted resume links. Progress and Following have separate reading and recovery workspaces. They retain session identity, follow eligibility and their own read windows. |

The route-backed examples in **Lists → Collections → Collection Page** and **Lists → Collections → Saved Query
Results** exercise the shared header as an anonymous reader and a signed-in owner. **Library → Labels → Label
Shelf** shows the same private shelf item components used in the default Library. Existing page examples supply
recordings or contract-shaped fixture data.

| Receiving module | Caller and contract |
| --- | --- |
| #04 Search and results | `CollectionFilters` and `CollectionFilterFeedback` are mounted by `CollectionPage` and `DynamicCollectionPage`. A shared result-refinement surface must accept the current admitted Type, canonical filter operands and preparation/rejected-address state, and preserve layout, cursor-reset and return rules. `PublicCollectionDiscoveryWorkspace` supplies separate Search directory operands and an admitted current preview via `CollectionDiscoveryCard`. |
| #08 Import | `showcase-import-return/rows.tsx` and `inspection.tsx` already mount the shared member item and detail. Any import adoption must preserve each imported row's own identity, result or retry state, and exact return destination. |
| #01 Shared UI | Continue's `ContinueSection` and `HostedCheckpointBooks` use different paging and resume scopes. Any common book strip must keep the original exact reading targets, omit links without admitted resume access and retain focus across the existing owner-controlled pagination. |

### Reading order and curation

The [Collection research from 2026-10-31](../../research/membership-and-ownership/collection-covers.md) records how Bangumi groups
sort, display and refinement controls by the results and how YouTube distinguishes temporary playback order
from playlist edits. The curated reader keeps these controls with the items. Only the loaded page can be sorted
by title. Equal titles keep their supplied order and missing titles stay last in either direction. Original order
is the default for a new read. Temporary sorting leaves the address, cursor, occurrence numbers, return links
and editable order intact. Removing a property from the active filters starts at the first window and preserves
the remaining criteria, layout and return context.

Find on this page matches visible titles and original page numbers. It focuses the chosen occurrence, including
duplicates, without a new read. In the editor it uses the current draft positions. A reader can return to list
controls from the paging area. First page and continuation links use the supplied address and cursor.

Admitted curators enter editing from the Collection actions. The shell's workspace navigation leads to details,
members, change review when available and a guarded return to reading. The draft has one set of fields and
one save area across widths. The selected count in that area returns to the selection controls. An item number
opens a position input for keyboard and touch. Moving by number or dragging changes the draft until Save.
The first loaded occurrence on later pages stays fixed as the anchor.
The separate move-to-start and move-to-end commands keep their existing immediate write and recovery rules.
A filtered read without editable occurrence IDs offers a way to clear filters. Draft departure checks still
apply to that link and to returning from the workspace. Pending or uncertain commands retain their owners.

### Browser verification plan

Use the [Collection stories](../../../apps/web/.storybook/coverage/collections.md) for
[interface review](../../design/interface-review.md). A fixture can show the choice
and its result. Check native membership and permissions independently.

- At 390 and 1280 in light and dark themes, run `PageOrderAndReturn`, `ActualCombined` and `OwnerEdit`. Check
  the continuation address after sorting, a jump to the original number, filter removal with other criteria
  intact, and draft position changes with duplicate titles. Verify the phone workspace closes on selection,
  review and Save remain reachable, and return restores focus to the reader.
- Open `pages-library-collection-comparison--recovered-comparison` at both `desktop1280` and `phone390`
  using the toolbar. Review light and dark themes in each supported locale. Switch between list and grid. Visit
  the author from the second occurrence of the novel and return to the same entry. For fault injection open
  `pages-library-collection-comparison--same-cursor-recovery` directly. Recover the bounded page and switch
  layouts. Open each identical-title occurrence, read its full note and metadata, and open and copy both
  same-label references. Check the distinct IDs and return fragments on navigation. Copied reference links
  must omit the Collection, filters and return address.
- In the existing `pages-library-collection--signed-in`, `--grid-layout` and `--long-notes-sparse-continuation`
  PageStory/provider compositions, retain filters, cursor and return URL while switching layout. Disable scripts
  and follow both layout links, checking that the same address operands survive. Return from a reference to the
  exact occurrence; replace the reading while detail or copying is active and confirm no stale detail/focus/status.
- Use keyboard Inspect, Close and Escape in both layouts. Confirm only one detail opens, close returns to its own
  opener, all controls wrap and show focus, and long unbroken notes/references cause no horizontal overflow at 390.
  Check thumbnail proportions and the bounded row width at 1280, with permission/unavailable outcomes by actions.
## Current source inventory

- [Collection routes](../../../services/kernel/src/library/collection-routes.ts) expose
  `presentationKind`, cover source and admitted media, selected removal and transfer,
  and saved-rule reads and updates. Follow [editor operations](collection-editor.md#editor-endpoints-and-delivery-inventory)
  for their grants and limits, including the 5,000-member destination cap.
- [Collection reads](../../../services/kernel/src/library/collection-reads.ts) recheck the
  parent after resolving a cover. Check a denied owner cover separately from a pending
  fallback. [Content](collection-editor.md#existing-media-collection-cover-reference)
  owns file access.
- The released [Type presentation](../../../packages/definitions/docs/presentation.md#type-list-presentation)
  supplies the aspect and ordered properties. Trace a FULL member through the
  [fact batch](../../../services/kernel/src/library/collection-list-facts.ts). It receives
  up to 100 raw members, including repeats, and rechecks membership after foreign reads.
  A Subject summary alone cannot supply those facts.
- The [Web reader](../../../apps/web/src/library/collections/README.md#collection-occurrence-inspection)
  opens one occurrence at a time. Use the [copy handler](../../../apps/web/src/library/collections/reader/collection-member-details.tsx)
  to distinguish the target address from the return to this list.

## Ownership and required proof

Semantic owns definitions, compilation, release and native facts. Commerce owns native
Library projection, mutations, rules and generated API delivery. Content owns image
authority. Web owns the reader, editor and interface review. Check the route-backed
[filter](../../../apps/web/src/stories/lists/collections/library-collection-filters.stories.tsx)
and [editor](../../../apps/web/src/stories/library/collections/collection-editor.stories.tsx)
examples with the actual page shell. `ActualCombined` supplies `f.`, `l.` and `r.` search
parameters. `OwnerEdit` follows the curator from reading into editing. Long property
labels, `CombinedFilters`, `Details` and `Reordering` remain isolated examples.

Required outcomes include owner, other account, anonymous and suspended credentials; hidden original/member and
terminal; mixed defaults across member Type changes; override/clear and retired Type fallback; denied cover and
current ordered fallback; CAS, receipt replay, batch rollback, destination cap and cross-curator rejection;
active/removal/Undo/public-source
changes and terminal no-resurrection. Suspension uses actual invalidated bearer behavior under Library authority.
Native growth evidence uses 1/8/64 homes, extending to 4,096 where the existing source/dependency contract requires,
with unrelated population/history, duplicates and identity churn. Check the observed result against
[the relevant acceptance case](../../areas/library.capabilities.md) before claiming delivery.

## Cost

Existing Cost authorities and allowances remain unchanged. Fixed request/output caps below do not promise physical
bounds: each implementation must produce native inclusive receipts/captures for rows, removed rows, statements,
buffers, connections, keys, bytes, engine work and control probes. Charge actual worker, receipt, outbox, repair,
replay, custody and minimization work, not only the visible response or a hidden callback/planner estimate.

### Metadata/cover read and write

- Touches: Collection metadata/source/current grant and account probes; configured media and ordered member-cover
  candidates; actual Content reference/download/variant/tuple-source probes, final currentness; write receipts/events.
- Bound: existing raw pages cap at 100; preview emits at most 3 members, never a complete observation. Media reference
  batches are 1–256 natively, not an allowance increase. Release Collection before foreign homes. Incomplete ordered
  cover search stays pending under admitted source budgets; no synchronous scan of all 5,000 members to find an image.
- Growth check: 1/8/64 homes through applicable 4,096-home dependencies, denied/late readable covers, privacy changes,
  first/deep preview pages and unrelated history; include foreign visits, write rollback/replay and native receipts.

### Mixed or explicit kind

- Touches: the already authorized Collection metadata and, for a newly selected explicit kind, the active Type release.
- Bound: constant-size metadata projection; no member sweep, observation, audience evidence or retained preparation.
  Member Type hints and cover/fact producers keep their independent read and disclosure bounds.

### FULL fact batch

- Touches: one Semantic server batch over original IDs, actual terminal/type/release/property facts,
  related-item labels, native source/field/tuple Access and final currentness, including discarded enrichment.
- Bound: at most 100 originals, 4 configured properties each and 3 actual values each; these bound output, not
  examined native work. Charge all related-item/foreign probes under existing raw-key/source/page budgets;
  release before foreign-home visits. No per-row detail hydration, permission cache or allowance change.
- Growth check: native 1/8/64 through applicable 4,096 dependencies, unrelated facts/history, denied related items,
  original-to-terminal changes and readiness; capture inclusive probes/bytes and verify no fabricated empty facts.

### Selected batch remove/move

- Touches: one owning-partition command, one or two current parents/grants/CAS, 1–100 selected occurrences,
  ordinal neighbors/respace, retained deletion/Undo and actual count/listing/source/fact producers, receipts/events.
- Bound: distinct IDs 1–100; same-curator route only; destination cap 5,000 and existing ordinal bounds. Account
  for any native respace and lifecycle retention/custody work rather than claiming only 100 touched rows. Both
  parents and all producer effects commit atomically; receipt replay adds none, and failures roll back all work.
- Growth check: native small/full-cap Collections, 1/8/64-home unrelated population through applicable 4,096-source
  dependencies, CAS races, partial invalid selection, capacity/ordinal failure, replay and exact Undo/public effects.

### Saved dynamic rule

- Touches: native Collection/rule and editor scopes/gates, shared filter/release admission, complete source and
  disclosure dependencies, retained preparation/work intents, actual Publication and lifecycle/custody producers.
- Bound: existing admitted indexed source plans and page/raw100/three-preview output limits apply in their own units;
  no full-account synchronous evaluation, second Boolean engine, free workers or new allowance. Charge all rule
  invalidation, preparation, receipts and retained-copy cleanup; pending is not zero and public reads use complete output.
- Growth check: native 1/8/64 through applicable 4,096 homes, sparse rules, private fact changes, complete A/pending B,
  crash/replay, source revocation and terminal cleanup. Require finite retained progress and current safe disclosure.
