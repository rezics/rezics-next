# Import VNDB records, tags and readings

The [ordinary CLI](providers.md) accepts public COPY archives. The selected development seed also
uses current reviewed catalogue dependencies. A private export uses the [Library caller](#private-list-preview)
and its own consent, review and retention rules.

A `vN` work is a game. An `rN` release keeps its own Subject and links to verified works.
[Review an existing game](graph.md#bind-two-reviewed-game-identifiers) before importing its second
identifier. Visual-novel classification has a separate reviewed genre decision.

## Pin the capture

[Archive acquisition](../src/providers/vndb/vndb-snapshot.ts) checks one `TIMESTAMP` file of at most
64 bytes, in calendar-valid UTC `YYYY-MM-DD HH:MM:SS+00` format with an optional trailing newline.
The snapshot digest covers ordered member identities and content digests. Retain it with the verified
timestamp and seal observation bodies with the normalized projection. Without a valid date, emit
neither positive nor zero-vote observations. A replacement archive cannot redate pending work.
Use the [development pin](../../../docs/development/local-stack.md#cross-media-dump-cache)
for the selected journey.

[Materialize](../src/providers/vndb/vndb-materialization.ts) the complete admitted set before
publishing in pages of 16. A damaged or changed input cannot replace the baseline.
Continue selected `entry_meta` scans from the last consumed byte, with pages of at most
100,000 rows or 64 MiB. A stalled page is a gap. See [snapshot recovery](recovery.md#resume-before-sealing).

## Selected VNDB releases

[Release preparation](../src/dev-fixtures/showcase/vndb/showcase-vndb-releases.ts) takes development
status and release state codes from the bound reviewed inventory. Verify current Scheme and Concept
URLs, `skos:inScheme` and source fences independently for each status, platform and medium.
Read them again on unchanged input. A retired Concept withholds only its binding.
Keep one source status per Work and one date and state per Release on their exact identities.

[Release fidelity](../src/dev-fixtures/showcase/vndb/vndb-release-fidelity.ts) bounds selection
at 64 releases, 64 Work endpoints, 512 memberships, supersession depth eight and 128 reported gaps.
The source pass has a separate page budget per table. The selected title list admits up to 64 rows
in 64 KiB per Release. Preserve a single language and barcode fact per Release when present.
Keep minimum-age diagnostics within 32 characters and producer and parent direction intact.
Producer and subsidiary joins cost O((V + P + R) log S) for selected visual novels, producers
and releases against S source records. Check [changed classifications and reopen](../tests/showcase-vndb-releases.test.ts).

## Reviewed VNDB tags and character vocabulary

Follow [reviewed binding admission](vocabulary.md#verify-a-dependency) before publishing any membership.
The [COPY limits](../src/providers/vndb/vndb-tables.ts) and [tag planner](../src/dev-fixtures/showcase/showcase-tags.ts)
apply before narrowing to already reviewed Concepts.

1. Count distinct qualifying tag IDs, up to 256 per Work and 1,024 associations overall.
   Repeated ballots count once. If a Work exceeds its limit or its rows are cut off by the shared
   projection, withhold that Work's membership refresh. Preserve previous managed candidates and
   keep independent facts writable.
2. Select up to 512 dictionary tags and 1,024 parent edges. Scan `tags_parents` for the selected
   frontier only, up to eight levels plus a final root or overflow check. Unrelated rows do not
   consume selection capacity. Missing, conflicting, cyclic, malformed, cross-category or too-deep
   ancestry withholds dependent associations.
3. Keep the child, parent, category, exact source path and `main` flag as source evidence.
   Propose `skos:broader` on the child with both dictionary URLs and the exact `tags_parents`
   row fragment. Put ODbL evidence in source metadata. Keep `main` out of native qualifiers
   and summary rights out of fact proposals.
4. Independently accept, adopt and reread each parent before Work membership. Only a reviewed
   Subject 404 counts as missing. A denial or other read failure stops dependent publication.
   Review by Concept target. Follow public relation pages to check every adopted assertion.
   Retire only managed selections using a complete current inventory or exact unresolved associations.
   Preserve editorial ranks and source fences on every [refresh](publication.md#accept-and-adopt-independently).

[Character vocabulary](../src/dev-fixtures/showcase/showcase-character-vocabulary.ts) keeps traits,
appearance roles and blood types in separate Schemes. Require current parent relationships,
exact appearance rows and independently current endpoints. Preserve spoiler levels separately
from roles. Exclude `lie=true`, unsupported roles and unsupported gender variants.
Bound the selection to 64 Works, 512 traits, 256 parent edges and depth 12. In the
[character projection](../../../packages/conversion/src/cross-media-entities.ts), allow 64 names
and 64 aliases, 4 KiB and 1,500 code points per string, 64 KiB per record and 259 commands.

[Tag reopen](../tests/showcase-tags.test.ts) · [Cross-provider cases](../tests/showcase-cross-provider-tags.test.ts)
· [Native public tags](../../kernel/test/imports/vndb-public-tags.test.ts) · [Character controls](../tests/showcase-character-vocabulary.test.ts)

## Check a current weight

Only the exact Kana `/vn` response for that Work and tag can supply the source rating. Seal its
decimal token, endpoint, digest and citation. Use [Semantic's weight contract](../../kernel/src/semantic/docs/import-values.md#released-source-weighted-classification-tags).
Exclude individual votes, notes and user IDs. A source aggregate cannot supply a native vote,
confidence, rank or publication decision.

[Rating acquisition](../src/dev-fixtures/showcase/vndb/showcase-vndb-tag-ratings.ts) admits at most
96 selected Works, 512 bound tags across them and 256 per Work. Per response allow at most 512 tags,
64 KiB and 3.5 seconds. The run allows 6 MiB and 120 seconds. Pending replay uses sealed evidence
without reacquisition. Incomplete Kana input withholds only the weight refresh. Keep any prior weights.
Up to 256 memberships and 256 weights share the [private plan and request limits](writes.md#freeze-a-record-plan).

## Dated VNDB Work-tag observations

The [capture contract](../../../packages/definitions/src/vndb-work-tag-snapshot.ts) accepts an explicitly supplied
anonymous public Work-tag aggregate. Supply version `1`, the exact Work ID independently selected for intake,
the Work Tags URL, the calendar date of the capture and the licensed VNDB attribution. The result carries an
immutable evidence digest and the `captured` provenance state. The digest identifies the supplied document.

`capture: "display"` retains the source's three ordered spoiler modes and exact positive-ballot counts. A direct
row's visible weight may round to `0.0`. `capture: "primary-tree"` accepts a complete ancestor closure with explicit
primary parents and exact direct aggregates from the same capture. It retains direct scores, uses the mean of
immediate child scores for inherited branches, and applies spoiler visibility after scoring. Counts belong to
direct source rows. The public catalogue entity importer continues to use the separate current Kana weight
contract. Only the supplied capture carries the exact positive-ballot count.
The reader uses one local JSON document and returns its dated Work-tag reading projection. [Data licence](https://vndb.org/d17#4)
and [source display rules](https://code.blicky.net/yorhel/vndb/src/commit/d6ed06b44589564426bd6f6ec40e86710793c6bb/lib/VNWeb/VN/Page.pm#L924).

```sh
bun services/importer/src/providers/vndb/vndb-work-tag-snapshot.ts v17 .temp/vndb-v17-tag-capture.json
```

[The local reader](../src/providers/vndb/vndb-work-tag-snapshot.ts) limits the document to 160 KiB
and each display mode or tree to 512 rows. Exclude individual ballots and user records.

## Credit a creator

[Staff selection](../src/dev-fixtures/showcase/vndb/vndb-staff-credits.ts) admits up to eight Works
and 64 credit rows. Keep the exact `staff_alias` selected by `aid`. Relationship notes remain
provenance and cannot become `P1932` credited names. Preserve up to 64 aliases of 200 characters.
[Credit publication](../src/dev-fixtures/showcase/vndb/showcase-vndb-credits.ts) reserves one
Scheme and up to 511 role Concepts. It uses the remaining command capacity after ordinary conversion.

Coalesce grouped source rows only if all admitted operands agree. One row retains its own digest.
For distinct rows hash the sorted unique whole-row digests. Conflicting endpoints, roles or aliases
remain invalid-row gaps. Edition grouping cannot establish order, part or edition identity.
[Credit evidence](../tests/showcase-vndb-credits.test.ts)

## Private list preview

Use the [personal client](../src/dev-fixtures/showcase/showcase-personal-list.ts) with explicit
preview, review and apply. [Library](../../../docs/capabilities/library/import-vndb.md) owns matching, consent,
visibility and native cleanup. Report only the actual upload ID and row count. Missing private input
is unavailable. Never infer activity or export the underlying list.

Each invocation adds one addressed request. Each command stores one stable intent key and original
bounded operands in the private journal. Retry those operands after a deadline or form edit.
The journal's retention is independent of the native 24-hour upload lifetime.
Selecting a different target adds one authenticated Entry read. Saving review adds one retained
page of at most eight rows. Reread current preview and FULL Library with explicit language and
`no-store`. One page of at most eight entries returns status, Progress and counted votes without
per-row requests. Reads create no votes and renew no source retention.
[Reopen and deletion](../tests/showcase-personal-list.test.ts) · [Native return](../../kernel/test/library/list-import-vndb-http.test.ts)
