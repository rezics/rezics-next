# Serve a page of book discoveries

[Books discovery](book-discovery.md)

Use the list’s [published meaning](book-discovery.md#what-each-list-measures) to select the source and order. Carry those choices through the cursor, access check and return path.

## A bounded native page

Keep the configured page on `POST /v1/zones/{id}:readPage`. Evolve the shared registry, validation,
planner, Zone reader, generated client and [visit parser](../../../apps/web/src/zones/visit.ts) together.
The [request contract](../../../services/kernel/src/zones/contract.ts) accepts a
[selection](../../../packages/composition/src/list-selection.ts) with up to 16 group choices and
16 exact term filters. Each choice names a declared [list or feed](../../../packages/composition/reads.md#list-tabs-and-work-filters)
by ID. Each filter names an active non-geographic Work-only list,
a keyword or genre property, a scheme and a Concept. Combine the filters with the list's
fixed predicate. Keep order and source in the saved configuration.

A Work list can also select [character ranges](../../../packages/composition/reads.md#list-tabs-and-work-filters)
in `selection.characterBands`. On **All light novels**, choosing 100–200K and 500K–1M includes
100,000–199,999 and 500,000–999,999 characters. A 650,000-character Work after a window of
350,000-character Works must remain reachable. Apply the alternatives in one native predicate
before ordering and pagination. Follow the source's continuation even when a window is empty.
A missing count cannot match an active range. **Any** removes only the reader's character
constraint. **Clear filters** removes that list's exact terms as well. Keep the literary form,
other fixed constraints, the active tab and sibling choices.

Each classification property has eight shortcuts.
Reserve places for selected terms that still have an eligible Work in that list. Match the exact
property, scheme and Concept. Use native Concept and scheme order within each priority and display
the retained terms in that same native order. Bind this choice to the prepared read. A selection
alone supplies neither a witness nor a label. If a term has no remaining witness or more than
eight terms of one property are selected, allow removal of unlisted terms without revealing
an old name, a count or an inferred label.

When two current shortcuts in one property share a label, give them separate option numbers
in list order. Readers can expand each option to compare its scheme and Concept IDs. The number
is local to this response. Only the native identities select or remove a term.

When a well-formed selection can no longer open a configured route, keep the ordinary missing
or error response. Let the reader explicitly clear the filters, tabs, continuation and focus
from that same address. Never infer which term failed, confirm the route exists or silently
substitute an unfiltered list. A temporary outage retains the scoped retry.

The records below also describe proposed summaries and rankings. Their presence here does
not grant a wire field or permission to publish.

| Record | Identity | Contents |
| --- | --- | --- |
| Saved section | Zone, route and stable node ID | Released source and list references, tab keys, fixed filters, permitted orders and destination |
| Editorial entry | Section and stable entry ID, or the owning Collection occurrence ID | Exact resource reference, position, optional effective day and localized rationale |
| Reader selection | Route, section and list key | Declared tab, typed filters and order. A continuation is valid only for this exact selection. |
| Classification group | List observation, property, scheme and Concept ID | Current labels, exact filter target, optional certified work count and optional cover reference |
| Ranked result | List observation, metric version, period and result identity | Ordered work, tag, occurrence or review reference and permitted evidence for that row |

1. **Configuration** validates result kind, fixed predicate, order and maximum rows together.
   Pick at most one scheduled entry per day and reject overlap at save. An empty or withdrawn daily pick disappears. Store no copied titles, cover URLs,
   readership totals, review bodies or calculated membership in the Zone.
   In the [editor](../../../apps/web/src/zones/book-editorial-editor.tsx), search for a Work, browse a
   page of public book Collections or enter an exact ID. The Featured picker can narrow Collections
   to the chosen Work. A guide also accepts a same-site chapter address. Keep only the catalogue
   and occurrence from the address. Clear both before replacing a linked Work. The visitor read
   checks the current published chapter and its association with that Work. A selection in the
   editor makes no promise about what a visitor can read.
2. **Reader selection** chooses one declared tab per group and admitted filter values for the
   selected list. Server validation binds them to the current route, section and release. Reject an
   incompatible value or unsupported sort before querying. A client cannot supply a different
   source, arbitrary grouping property, time interval, threshold, query program or viewer identity.
3. **Execution** intersects with B, selects the correct result unit and orders the full population.
   Search owns indexed membership and list order. Content supplies published occurrences, review
   eligibility and Rating figures. Library supplies authorized curated entries. Batch current
   labels and media from their owners. Keep owner-specific bodies behind their exact reader actions.
4. **Result** binds each slot to its list and selected order. Return disclosed identities, labels,
   evidence for displayed facts, the reporting cut where applicable, and an opaque continuation
   only when supported. Retain generation, privacy, release, source and viewer bindings server-side
   or in the owner's protected cursor. Keep claims out of the URL. Use the same authority on replay.
5. **Navigation** preserves independent tabs, applied filters, locale, list position and focus.
   Switching one tab resets that list's continuation. Keep valid sibling intent, reauthorizing each
   read. A changed aggregate generation restarts its list. Back and reload re-read current results
   before restoring focus. For a themed Collection match the editorial entry, Collection and
   membership occurrence together, even if another entry displays the same Work. These references
   can only locate a link in the fresh page. If the item vanished, focus its section and announce the change. A
   withdrawn destination loses its link, count, image and explanatory copy together. A persisted
   departure removes the rendered Books list and open sample before the document freezes. On
   restoration keep them hidden during the fresh read. If it stalls, Retry uses the same scoped
   address, including the selection, continuation and focus locator.

   Opening a Work, Edition, chapter or review in the current tab leaves a single focus hint on
   that browser history entry. Opening a chapter from a successful sample uses the same pinned
   reader destination and returns to its list title. On Back the list consumes the hint and
   matches the section, row and exact destination against fresh links. If an ordinary Work,
   Edition or Game disappears, the [one-entry hint](../../../apps/web/src/zones/reading-origin.ts)
   can focus the next surviving member of that list, then the previous one. Announce the
   missing row even when a neighbor survives. Repeated placements, editorial choices and
   chapters require an exact occurrence. A changed release cannot focus a replacement
   chapter. Without a match, use the surviving section or page.
   The hint carries no title, body or permission. Other tabs and copied links keep the normal
   public address, including the explicit Work return when available.

   The overview, details and other tabs of a Zone Subject carry the same issuing list through
   one `via` value. The [Zone reader](../../../apps/web/src/zones/zone-read.ts) accepts one same-language,
   same-Zone configured route. After a missing member it checks that route against freshly
   disclosed navigation with the original credential mode. The response remains a missing page.
   It can offer a return to the list without naming the missing member or trusting its old contents.
   If the reader cannot establish that navigation, the page offers only ordinary recovery.
   A persisted departure hides the previous member and any list return, including a link from
   an initial missing page. Restoring that document requires fresh navigation evidence.

   The [Books list](../../../apps/web/src/zones/book-page.tsx) uses the opening occurrence when returning
   to a new serial. A completed list that lacks the original item shows a visible notice. On a
   later page the reader can reopen the first window with the same filters. A pending or failed
   section keeps its own retry state. Rechecking a mounted list leaves the reader's focus in place.

[Classification shortcuts](../../../services/kernel/src/zones/book-classification.ts) keep witness
identities during preparation. The page verifies their current membership, statements, labels and
generation after the other page reads, within the original work allocation. When a retained
window loses a confirmed row, the reader restarts from the first window with the same selection.
A missing summary or undecided membership alone cannot establish withdrawal.

Use the [Zone page outcomes](../zones/zone-membership.md#native-routes-and-disclosure) as a unit.
A complete empty result is meaningful. A source-free section, an optional decoration and a required
ordered list have different dependencies. A progressing preparation returns 202 with continuation.
A blocked or failed required read keeps its native refusal or retry response. A successful page
cannot silently omit that ordered read. A withheld or unknown target stays concealed. Refresh under
unchanged authority follows the [shared pending states](../../design/lists.md#keep-loaded-content-visible-during-updates).
Clear affected content immediately on known withdrawal or viewer change. Keep successful responses
private and uncached.

### Capacity and maintenance

The [read planner](../../../packages/composition/src/reads.ts) allows 16 distinct reads and 128 output
slots. It walks the selected child of each tab group. A feed references a Book TypeList outside
the tabs and accepts 1–12 rows. New Serials, Updated, Latest Chapters and Recent Reviews each charge two slots
per row. The [Zone reader](../../../services/kernel/src/zones/page-runtime.ts) also reserves 16 slots for
the count-free classification menu when a catalogue is present. Among active non-geographic
Work-only lists, prefer `works`, then a paged list, then the first tab, selected filter target
or active feed source in document order. Switching Game tabs beside an ordinary Work preview
leaves that preview without a classification menu.

This example uses a six-work source and the most expensive active tab in each group. The menu
adds one request-local read to the nine Composition reads, for ten reads in total. The table
describes static allocation only. It cannot establish runtime cost, admission or a usable population.

| Region | Composition reads | Slots |
| --- | ---: | ---: |
| Source list and classification menu | 1 | 6 + 16 |
| Five featured works with Collection links and one daily pick | 2 | 5 + 5 + 1 |
| Updated with chapter targets | 1 | 12 × 2 |
| Latest Chapters with associated works | 1 | 6 × 2 |
| Active completed chart | 1 | 12 |
| Two Collections with six occurrences each | 1 | 2 × 7 |
| Guide with four chapters and three other works | 1 | 7 + 4 |
| Recent Reviews and works | 1 | 3 × 2 |
| **Total** | **9** | **112** |

The source list's displayed length does not bound its population. The current
[ordered reads](../../../services/kernel/src/zones/book-orders.ts) require a complete population
of at most 64 works for first listing or completion orders and at most 20 for hosted release
or serial-start orders. [Reviews](../../../services/kernel/src/zones/book-reviews.ts) have their own
candidate and preparation limits. Refuse an unsupported population. Never rank a visible prefix
as if it represented the entire Zone.

The [configured name list](../../../services/kernel/src/zones/complete-book-window.ts) has a direct plan for
a small published Book population without Collection mounts. Search must exhaust the published type
keys and actual name order in the same generation. It checks the rank and native Subject anchors again
on final use. These five candidate observations per Book share the existing ordered slot. A twelve-row
page has at most 75 keys, so this proof can cover at most fifteen Books, including a later page. Other
limits on bytes, identities, pairs and classification work can stop it earlier. This is a bound on the
whole indexed type before applying any saved filter.

The menu predicate and the selected predicate run over the same current grants, identities and
statement witnesses. Only the selected predicate narrows the ordered results. A retained cursor
carries no permission. If the direct proof cannot cover the entire type, the general source still
needs its own bounded evidence. An unproved read must retain progress or report unavailability.

An Edition list without mounts or extra filters can seek one range when a released saved
predicate includes every Edition. A two-row page with four Editions would otherwise require
twenty observations for the full set, exceeding the fifteen-key allowance.
The [Edition index](../../../services/kernel/src/search/type-edition-name.sql) adds one B-tree
entry per published Edition under the existing type writer. A title, visibility or type change
updates that entry with its publication revision. No reader owns a copy.

For P slots each of two snapshots seeks at most P + 1 keys after the last displayed name and
ID, then checks their Subject anchors and canonical identities. The native NAME query must
agree on the displayed keys. It includes the extra when P ≥ 2. At P = 1 the two rank reads
and their anchors cover the extra, leaving one engine key. This costs at most
`4(P + 1) + min(P + 1, 2P - 1)` candidate observations, including every reread. Each seek
costs one index descent plus the bounded range. The reader must have a current summary for
every key, including the extra, before receiving a continuation. Reopening an issued page
uses its opening tuple under the same publication and fresh disclosure checks. Only an
exhausted first range can certify the total. [Three tied pages](../../../services/kernel/test/zones/book-page.test.ts)
exercise the one-slot boundary, replay and invalidation after an earlier insertion.

Use existing direct indexes where affordable. Otherwise prepare ordered results with the
[shared work limits](../search/filtered-list-cost.md#preparation-and-index-maintenance). Required logical keys
for new projections, within each owning partition, are as follows.

- Bind each result to the normalized admitted list, release, policy version, audience, reporting
  cut and source generation. Seek by that binding, sort tuple and stable identity. Enforce unique
  identities per result. Maintain reverse dependencies by source identity and affected result.
- Keep tag support unique by binding, property, scheme, Concept and canonical Work. Multiple
  supporting statements must survive removal of one witness. For approved readership, deduplicate
  by window, target and account across all supporting works. Removing one support changes the
  count only when the last support disappears. Keep contribution cleanup indexed by account and
  expiry. Never store reader identities in public Search documents or Zone configuration.
- Index chapter events by stream and occurrence, with ordered access by Work, release time
  descending and event key. Maintain separate cross-work event and latest-per-work orders.
  Index completion by status, comparable date descending and Work ID. Rank a review by opening
  publication time and thread ID. Replay publication events idempotently from exact revisions.
- Budget a build against the complete eligible input, including tag associations, distinct
  reader contributions, affected group supports, releases and withdrawals. A popular tag can
  touch many works. Never expand that fan-out in a page request or a single source transaction.
  Partition work into bounded resumable steps, including removal, correction and expiry. Retain
  the previous generation only while safe under the owner freshness rules. Invalidate unsafe
  membership, exclusions, order, counts, covers and cursors before disclosing anything.
  Prove currentness for the whole population, including records outside the visible prefix.
- Before enabling a plan, its owner must show physical key order, measured seeks, total build
  and cleanup work, bounded bytes and finite progress at the [three growth scales](../search/filtered-list-cost.md#three-scale-checks).
  Reject unsupported plans before enumeration. Existing exposure grants and cost ceilings stand.
