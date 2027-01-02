# Copy and release work disclosure

[Kernel Semantic](../README.md)

## Find Editions by ISBN

The [public lookup](../isbn-editions.ts) and [Goodreads preview](../../composition/library-goodreads.ts)
share one resolver. [Seek the normalized ISBN-13](../isbn-edition-keys.sql) in active Global selections.
Each [compact assertion or adoption](../search-source-cost.md#selection-writes-and-cold-fold)
maintains this locator in the same transaction. Unselected proposals and superseded or
retracted assertions consume no keys. Hyphens do not distinguish ISBNs.

One statement probes `search_selection_pending` and seeks up to nine distinct originals in
`search_selected_isbn_edition_lookup`, ordered by route and Subject ID within the ISBN.
Skip repeated statements by seeking strictly past each original. Each hit adds one latest revision
probe. A selected ISBN statement costs one partial index entry, including during rebuild.
An expanded adoption can replace up to 32 such entries. Check index plans and physical costs
at scale before deployment.

Check at most eight originals against current Global slots, releases, public disclosure,
source fences and released canonical identity in that same snapshot. A redirect alone cannot
establish a terminal ISBN. A ninth active original leaves the answer incomplete even if only
one result survives. Pending selection anywhere also leaves the lookup incomplete, including an
empty range. Only a complete answer can establish a unique Edition or the absence of a match.
See the [lookup and import cases](../../../test/library/list-import-goodreads-http.test.ts).

## Compare released works

Check the [work and release card cost](../work-release-cards-cost.md) against the precise edition memberships and selected facts returned.

Copy-work, release-card, list-presentation and facet reads enter through one Semantic reading application installed by runtime composition. Search validation and projection are supplied through a typed evidence port; current relations, release resolution and work accounting remain native reader producers.

Work-release card fields batch selected native facts through Semantic's canonical item resolver, preserving stored statement IDs, per-fact revision/release evidence and canonical reference hashes; fields with incomplete projection evidence are unavailable, and finite limits apply to projected public statements.

Work-release comparison scalar fields use the [effective slot selection](subject-reading.md#context-slot-reads).

Release-card scalar fields resolve selected candidate provenance through Semantic's native Source readers; a taken tuple withholds the whole field, while incomplete provenance marks only that field unavailable.

For `GET /v1/subjects/{work}/links?property=schema:exampleOfWork`, readers compare up to 20 editions in
the order returned by the authorized inverse page. A wider request still returns memberships and summaries,
with `workReleaseCards.state` set to `unavailable`. Every card must match its current membership ID, property,
work and summary. A pending merge in any selected edition or an uncovered caller checkpoint prevents the
comparison from claiming freshness. The [poll](../work-release-cards-coverage.sql) checks the common session
cut once and probes each exact holder under the original request deadline.

After binding the distinct holder homes on one native snapshot, Global comparisons address up to 20 × 13
approved fields, including distribution format. Scalar slots use the selected Global batch, including compact and adopted facts. The
[ordered relation lookup](../work-release-card-relations.sql) keeps a separate 32-statement window and one
lookahead per field. In a local Context the pending-range check, per-slot inheritance, suppression, rejection
and replacement rules still apply. The projection is a locator only. Exact current relations are verified in
batches of 500, scalar provenance in batches of 256, and target summaries with their own current authorization
in batches of 256. A concealed target withholds its entire field. No co-credit enters the card's
shared summaries through that field, even when the co-credit's own page is public. Independent
disclosed fields keep their summaries. The 2 MiB response budget and evidence limits apply after
canonical projection.

[Mounted comparison visits](../../../test/semantic/relation-page-summaries.test.ts) check 4, 16, 20, 21 and
64 visible editions plus the direct work read. The growth checks use all 64 edition holders across four
homes, first as ordinary inverse summaries at 4/16/64, then as available comparisons at 1/4/16. Both
require constant statement count and at most linear row and block growth. The mixed 4/16/64 series retains
raw costs and its classification separately because the API switches responses at 21.
[Source withdrawal](../../../test/semantic/work-release-cards-source-fence-native.test.ts) removes two fields
while keeping the membership and allows independent evidence against the actual selection head.

The pure copy-work request and result vocabulary lives in `copy-work-disclosure-contract.ts`; native dependencies and the Search evidence contract live in `copy-work-reader-port.ts`. `copy-work-application.ts` owns the reading operation and exposes compatibility facades for the existing read entry points. `composition/semantic-copy-work.ts` binds the Semantic native readers and Search evidence adapter, and `runtime-defaults.ts` installs that binding before serving requests. Native current relation, release, list, facet and work accounting implementations remain their owning producers. Direct tests of those public readers install the same application as the process runtime.

`readCopyWorkDisclosure(deps, {identities, languages?})` is the native batch for
Commerce and the ordinary Subject page. It is exported with
`CopyWorkDisclosureRequest`, `CopyWorkDisclosureObservation`,
`CopyWorkDisclosureState` and `CopyWorkReference` from `semantic/index.ts`.
The released binding is `schema:exampleOfWork` on Types that currently admit
that derivation (`bf:Instance`, `rezics:AnimeRelease`, `wd:Q20631656` in the
bundled catalogue, and any later released Type that includes the same
property). Same UUID, digest, provider identifier, acquisition record, label
similarity or chronology is never membership. A multi-work edition stays
multiple work identities.

Raw input is at most 100 identities, counting duplicates before
deduplication. Selected language tags reuse the existing 1–8 UTF-8 language
bound. Each original is `available` with at most three canonical `{id, labels}`
works (complete-empty is `available` with `works: []`), or
`scope` / `withheld` / `missing` / `unsupported` / `unavailable` / `denied`.
Hidden members and unprovable partial sets do not leak undisclosed IDs,
counts or serialized keys. Four current-head locators are lookahead: a full
window is `unsupported`, never a pretended three-row complete set. Labels
come from `readSubjectSummaries` in batches of at most 256 targets. The
returned `current()` re-observes source, target and imported Source-fence
partition cuts and Access; it is not a boolean that claims a later commit is
safe.

Retain each exact imported Source-fence read cut with its taken-key
result and include every fence home in copy-work cut reconciliation and
`current()`. Source-fence takedown is permanent; a separately permitted new
tuple may supply a replacement relation without clearing the original fence.
Conflicting observations of one home make the batch unavailable, and any later
provider-field state change makes the old witness stale.

The bundled `schema:exampleOfWork` slot is single-valued, so native
writes admit one work per edition. The producer still proves a three-plus-
lookahead window so a later multi-valued release does not guess a primary
work. Identity mapping `absent` uses the requested id as the current
terminal; `pending` and `unavailable` refuse the item.
an unpublished merge mapping, a redirect on the observed terminal,
or two different partition cuts for one home during assembly answers
`unavailable` rather than a mixed old/new membership or a leaked terminal.

## Software release history

The Global inverse page for `rezics:releaseOfSoftware` with type `rezics:SoftwareRelease` and a limit
of at most 12 can include `links[].softwareRelease`. Each result carries the active Definitions digest
in `definitions` and at least one of `version` and `date`. The [projection](../software-release-history.ts)
requires a caught-up, unfiltered page and the exact membership, holder and application. Other Contexts
keep their ordinary links.

On the holder Summary authorization snapshot, bind the distinct homes and select at most 24 Global
scalar slots together. Check visibility, stored evidence and Source fences before showing a unique
selected value. Omit an unavailable or ambiguous field independently. Keep the published version text
and the exact Gregorian precision of a positive year, month or day. If optional details fail or would
take the page over 1 MiB, keep the independently authorized links within the original deadline.
The exact release owns citations. This projection makes no current release or channel decision.

## Copy and release work disclosure Cost

- Touches: at most 100 raw inputs (U distinct sources), identity mappings in
  chunks of 100, one current-head locator window of 4 Global present
  `schema:exampleOfWork` rows per source, current relation facts for those
  locators, and at most 3U summary targets in 256-id batches. At most 3U
  exact Source-fence tuples are deduplicated and read in 100-tuple batches,
  with one snapshot and retained cut per distinct tuple home. Partition
  metadata, link checkpoints and Access run per addressed home. No
  source-history enumeration, all-home scan, cross-partition SQL join or
  per-row HTTP hydration.
- Bound: N ≤ 100, U ≤ N, locators ≤ 4U, targets ≤ 3U. SQL/control/Access/
  identity/summary/byte terms follow those caps and the existing
  per-partition release rule. Rejected, duplicate, concealed and lookahead
  work are charged. Output bytes are the typed results plus selected labels.
- Growth check: `test/semantic/growth-copy-work-disclosure.test.ts` at
  64/512/4096 unrelated subjects and growing old relation history.
- Current witness acceptance: `test/semantic/copy-work-source-fence-current.test.ts`
  proves cross-home staleness after native takedown, identity-free withholding,
  and membership from a replacement imported source tuple.

`contract/index.ts` owns disclosed Subject/Cover schemas, types and summary observations; HTTP consumes them.
`readSubjectSummaries` remains the native display producer, with trusted route key, pool and Access/Actor/deadline
or pinned release/prepared checks. `summaryAuthorization` prepares related-key evidence before checkout, retaining
actor/deadline but never allow. The Library adapter binds this observation and the single Identity producer into
Library-owned capabilities. Exact epochs, pending/unavailable outcomes, authorized original/terminal anchors and
redirect errors remain native. Library orchestrates one bounded batch and final checks; display grants no authority.
Source, cover, language/profile/type and original/terminal disclosure fences retain their owners.

The deployed Kernel has one physical pool. A batch uses one final `REPEATABLE READ READ ONLY` checkout
through `withReadTransaction`, reusing that executor's scoped client if the caller already owns a snapshot.
A `pool.query` facade never qualifies as a snapshot. Independently partition-bound representative and
summary statements, native resource checks, selected Content media and exact source-tuple fences all use
that client. Authoritative partition metadata is checked for every addressed home, including empty probes;
missing/moved homes retain unavailability. Content's existing `readFences` runs on those bindings without
another checkout or copied Content SQL. There is no distributed snapshot or cross-partition row join.

The label's actual language selects among the first 12 representative-edition rows, falling back to an
unqualified representative and then the first row. Native evidence for newly selected edition keys needs
pool I/O, so an initial bounded read can release its plan, prepare those actual keys and re-read the
selection under the final snapshot. A changed selection retries with fresh preparation, with at most three
snapshot attempts under the original deadline; continuing churn answers unavailable. No planning allow or
row result is carried into the final projection. A batch without new representative keys needs no planning
retry. Caller-supplied checks that are already prepared can run in the caller's snapshot; lazy preparation
there is unavailable rather than a nested checkout.

The shared `SubjectSummary` selects `label` and optional `description` independently using the same language
rule. Both include the chosen value and its actual language. Omit `description` when no translation is
disclosed. A requested title match alone cannot skip the original language probe. A corrected imported
description retains its original supporting revision. Check its exact source fence before selecting a translation,
and recheck the stored translation and source decisions before serving a published Book card.

Images come from the current Global adoption, omitting deprecated, hidden and retracted statements.
Choose the best admitted frame for the requested placement, with preference order resolving ties.
If none is available, the chosen edition stays fixed and its cover is null. `maySeeCover` may withhold a
cover without hiding the subject. Missing or invalid routing configuration rejects before summary I/O, including empty batches.
Before dimensions, credit, placeholders or variants are copied, each selected available reference must
pass its exact source/external-ID/field-group fence in that same snapshot. A fenced image leaves any
other admitted covers eligible. The original point reader's independent cover guard remains.

Composed current-summary observations retain the actual source components, expose `available`, `absent` and
`concealed` cover outcomes, and load at most 64 requested/fallback term languages plus the Subject's original
language. Resolve exact storage keys in canonical BCP 47 spelling, including script and region case. Reserve
the explicit preferences first, then add parent tags and likely subtags within the bound. Definitions chooses
each display term. The same summary, media-reference and source-fence owners keep these components through
final disclosure. A caller may represent an unavailable optional presentation without serializing stale metadata.
Library `ViewReader` FULL display uses this producer for original/terminal authorization, identity/Source/cover fences
and language/profile/type currentness; it does not load a full Subject home.

`summary-snapshot.test.ts` authors one mixed-partition mounted `createKernel` graph regression with native
representative facts, re-encoded media, resource checks and tuple fences. A concurrent writer commits
between its final representative probe and subsequent facts. The regression observes real PostgreSQL
snapshot/backend identity and checkout lifetime, and retains hidden/missing null outcomes. It is deferred
native proof, not an executed pass in the implementation typing stage.

Global and community Context subject reads return `summary` beside `subject`. Their related subject fills retain `labels` and any redirect and add `type`, `types` and `cover`. Property definitions retain their label-only shape. Cover summaries contain media ids and authored display metadata; variant URLs are built by clients through the media route.
