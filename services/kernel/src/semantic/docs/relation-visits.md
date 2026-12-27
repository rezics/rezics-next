# Current relation and graph reads

[Kernel Semantic](../README.md)

For the selected properties and actual graph fanout, charge external and current disclosure as well as the relation range. [Detailed limits](../current-relations-cost.md).

## Bounded current relation visits

The public `search-source.ts` producer exposes `conceptBrowse` and `readConceptStatements` from the same
native relation source; Search binds them through its own Semantic source port.

`currentRelationFacts` is the native authority used by forward and inverse relation pages. It resolves only supplied
candidate keys, then the mounted page reader rechecks current statement, revision, disclosure and target state before
returning the page. Compact facts use exact slot and statement keys; expanded candidates retain the bounded native
selection reader. The route-leading fact index is installed in the normal semantic schema and the forward migration.

Compact relation facts use route, Subject, slot and statement key seeks; inverse keys without a slot use the existing route/Subject/statement index, and the core schema dump remains core-only.

Relation-growth fixtures validate full subjects against released Definitions with pointer-rich failures, pass statement-only fragments to `itemFacts`, and create their anchor through real Access authorization so native command-history evidence is bound; relation counts, read budgets and disclosure assertions stay unchanged.

Related rows keep the original key and an authorized one-hop survivor summary. Probe unknown identities,
then unseen targets on the same snapshot. Both ends must be visible. Only Summary supplies labels.

Graph links and ordinary lists use [one continuation binding](../link-page-binding.ts). The
[timed encrypted cursor](../link-cursor.ts) covers the reader, moderator scope, direction, Subject,
Context, release, languages, property, type, filter and inverse qualifier. The epoch must match.
Page size can change when opening a graph branch. Raw positions can include withheld keys.
Each resume rechecks current Access and disclosure. A key whose JSON string exceeds 96 bytes
uses the exact statement and endpoint with its sort-key digest. For a long property in a
cross-property page, the encrypted position also carries the unique projection locator. On resume
look up at most two projection keys, then one owner or moderator locator if necessary. Reject
a missing or changed position as stale. [Graph Context](../../../test/semantic/graph-context.test.ts) tests accepted
continuations and rejects a changed language. [Graph summaries](../../../test/semantic/graph-summaries.test.ts)
compare the native batch with the wrapped authorization path on the same 501 nodes and 500 edges.

The derived read budget, SQL controls, byte inputs, partition checkouts and plan-evidence case are documented in
[current-relations-cost.md](../current-relations-cost.md). Verify the plans on the native database.

## Context relation page

Let V be the candidate limit (page size, or four times that with a type filter). The
[shared merge](../link-window.ts) consumes at most B = V + 64 distinct keys. A backward
window keeps B = V. A qualified Character visit keeps B = V = 20. Each present range
reads at most B + 1 keys before any cross-layer sort. Global alone can use V + 1 live
keys. The Context merge keeps at most B + 1 winners out of two ranges. For the same
key a present Context relation wins even if it suppresses Global. A relay tombstone
does not override. Non-relation keys in the forward range cost a slot and never mask
a relation. Compare the existing C order, other UUID (including NIL) and statement UUID.
For cross-property inverse reads the property replaces the order key.

An account adds one [private window](../private-links.sql) of at most B + 1 undisclosed
locators, within the owner's range or across owners under the moderator grant. Check only
those locators against current adoption heads, candidate lifecycle and visible endpoints.
Four partial indexes cover both moderator directions and both cross-property audiences.
Each undisclosed record adds three index entries, two moderator and one owner cross-property.
The caller merges up to 2(B + 1) rows with O(B log B) comparison work.
Each equal tuple advances once. The earlier of the selection and raw boundaries governs
progress. Never consume the first unreturned match. Even an empty window can carry
`next`. Exhaustion requires no remaining candidate in any input.

A Context detail property uses V = 12 and B = 76, plus the separate twelve Global
diagnostics. Keep every current preview position ahead of deprecated alternatives.
Only exhaustion proves spare room. Start the dedicated stream at the beginning.
The [aggregate rule](../aggregate-disclosure.md) applies even on a caught-up page.

- Native cursor regression: `test/semantic/links-projection.test.ts`: `native relation seeks merge equal keys, skip suppressions and exhaust every cursor and filter`. Command and Access regression: `test/semantic/links.test.ts`: `command-created community suppressions preserve forward and inverse page continuations`.
- Growth check: `test/semantic/growth-reads.test.ts`: `semantic covering reads use unforced indexed access as their populations grow` captures both native directions, Global and community overlays, and first and middle pages.
- Growth check: `test/semantic/context-relations.test.ts`: `a Context relation page examines rows bounded by the page and the Context's own changes in its range`, scales `[16, 128, 1024]` Context changes outside the page's property range; forward and inverse page rows stay flat.

## View-count read

`GET /v1/subjects/:id/counts` reads the subject's exact internal inbound and outbound relation counters by property, then sums them by the active release's relation group. Stored counters do not prove current source and target disclosure, so the public response omits the optional `properties` and `groups` fields until bounded current proof is available. Its `content` field is `null` until the content service supplies thread, review and public-collection counts; content fills that field. The response names relation properties and groups, not presentation views.

- Touches: the subject's counter rows (one range per direction), the subject probe and authorization.
- Bound: rows O(properties with relations) ≤ release properties; independent of relation count.
- Growth check: `test/semantic/view-counts.test.ts`: `the view-count read costs the same whatever the subject's relation count`. This measures the internal counter ranges with positive totals independently of public omission.

## Client type representation

- Touches: the complete mounted route/schema types, materialized as named client groups before Eden derives method types, and the exactly derived subject-read alias used by Web. The existing proxy, session handling, headers and custom methods remain unchanged.
- Bound: compiler work follows the fixed mounted route/schema surface; no per-request work, SQL or runtime graph is added. Every mounted group, route and native response type remains available.
- Growth check: `packages/client/tests/client.test.ts`: `the derived subjects group keeps native counts and routes contributed by other modules`, the existing positive and negative client type contracts, and the full root typecheck against generated declarations.

## Inverse page

Apply the range limits above, one pending-merge probe for scanned holders and the shared
summary reads for admitted rows. For i returned holders, summary fill adds O(i × (labels + 65))
rows and O(i × (labels + 65) log N) blocks in bounded per-partition reads. Authorization remains
per related Subject. Omit undisclosed rows and unproved counts. No separate count sample runs.

- [Incoming-credit checks](../../../test/semantic/growth-current-credit-pages.test.ts) hold the unrelated catalogue
  fixed while credited holders grow from 64 to 512 to 4,096. The [joint growth check](../../../test/semantic/growth-inverse-pages.test.ts)
  also adds 500 unrelated Books per holder. Each test opens the first author page and follows encrypted
  continuations to the translator midpoint at every scale. Both 25-credit windows compare canonical
  ids, order, current statement ids, roles and parts.

For each exact Subject and revision point the home test applies to the requested route. The stored
route must equal that value. Keeping the additional range off the indexed column lets PostgreSQL
use the full point key even when many unrelated holders share a route. A wrong home must return no
identity or label. The representative-edition lookup still seeks by holder, Context, property and
filter in display order. For a batch it reads [up to 12 ordered keys](../summaries-representative-editions.sql)
per holder before resolving each full primary key to its slot on the same snapshot. Empty holders need
no payload reads, and the response keeps the source order across equal ordering values and targets.

Image and publication date slots use descriptive statement heads, including expansion markers.
Representative editions use relation slots. At each stage of an inverse credit read, the most
recent operation for a slot proves only the statement with that exact ID. A different
[credit in the same slot](../../../test/semantic/links-qualified.test.ts) retains its own bounded
lookup. Page validation and final statement resolution read their own heads independently.
An expansion still requires the selected adoption, and current disclosure and source checks
apply to both paths.

Each pending-merge poll addresses the distinct scanned holder IDs by their own route and partition in one
bounded snapshot. The pending set is read again after a wait. It never supplies an authorization decision
or a cached answer across polls. A pending move still requires a new page read and current issuer and audience
checks. [Merge and revocation tests](../../../test/semantic/freshness-evidence.test.ts) cover a retry across two
homes and authority loss during a wait. [Character credit visits](../../../test/community/character-credit-http.test.ts)
hold the approved evidence and page size fixed while the number of visible works grows from one to eight.
Each settled visit reads pending members once, regardless of the number of holder homes.

## Forward relation page

The bounded holder ranges above supply candidates for current proofs. Shared summaries
cover admitted page targets. Unresolved values carry a null summary. Omit targets without
a visible summary and omit unproved counts.

- Bound: summary statement cost is O(partitions touched), using the shared summary read's bounded statement multiplier; rows and blocks grow with the page and the bounded summary projection. Access authorization retains its existing per-related-subject cost.
- Growth check: `test/semantic/relation-page-summaries.test.ts`: `a relation page's summaries are bounded by partitions touched`.

## Graph read

The graph encrypts a truncated branch using the same [page selection](../link-page-binding.ts)
as the receiving link or relation reader. The release, property, direction and requested
languages must still match when the visitor resumes. The next page runs its own current
Access and disclosure checks. See the [Global graph continuation test](../../../test/semantic/graph-context.test.ts).

- Touches: for each depth, one index range of at most `limit + 1` rows per `(node, property, direction)`, batched into one statement per partition, plus one count probe per expansion. Every forward and inverse range, including recursive walk branches, and both count probes are pinned to Global. Community projection rows cannot change graph membership, truncation counts or continuation pages. A batched visibility/type read per discovered partition retains the existing traversal frontier. After releasing the traversal connection, the bounded node set uses `readSubjectSummaries`, allowing Access to prepare evidence through the pool. It receives the active release, the whole parsed language list and current related-subject authorization, including for representative editions. Each node carries `summary`; `type` and `label` copy `summary.type` and `summary.label.value` (an absent label copies as the empty string).
- Bound: at most eight explicit properties, two directions, depth two, 25 rows per expansion and 500 emitted edges. The anchor plus at most 500 discovered nodes means at most 501 summary inputs, split into **at most two chunks of 256 ids**. The shared primitive still rejects more than 256 input ids. Graph traversal rows remain O(min(500, (p × l)²)); summary rows add O(i × (labels + 65)) for i ≤ 501, with the bounded image and representative probes in the [Cost table](../README.md#cost). Summary statements are O(fixed chunks × (subject partitions + edition partitions + media partitions)); access checks retain their separately documented evidence costs. Traversal and summary reads use the unforced planner. Cost is independent of graph size beyond these bounds.
- Disclosure: missing, hidden, taken-down and unauthorized nodes have no summary and are omitted together with incident edges and their truncation entries. Nodes disconnected from the anchor after disclosure are omitted too; if the anchor loses disclosure during filling, all three arrays are empty. Filtering retains the original node, edge and truncation ordering and never refills a page or increases a budget. Counts and continuation cursors of retained expansions keep their existing semantics. Covers use current content availability and the shared private-statement and language-selection rules; unavailable or unreadable selected editions and media yield a null cover.
- Growth check: `test/semantic/graph-read.test.ts`: `a graph read costs the same whatever the size of the graph beyond its bounds`; indexed runtime plan check: `test/semantic/graph-read.test.ts`: `graph and summary covering reads use unforced indexed access as their populations grow`; isolation regression: `test/semantic/graph-context.test.ts`: `the Global graph excludes community-only forward and inverse relations and counts`.
- API and measured chunk check: `test/semantic/graph-summaries.test.ts`: `graph nodes carry the shared current display summary`, `undisclosed graph nodes disclose no summary or attached edges`, and `bounded graph summary filling preserves the shared 256 ID limit`.
