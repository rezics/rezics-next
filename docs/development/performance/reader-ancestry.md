# Reader ancestry: an exact Part path

[Runtime performance index](README.md) · [Read-path evidence](read-paths.md)

**Candidate, not mounted.** Detached commit `8527d048290b57b4523805859c11a9a5c0e56bf3` adds the owner seam
and a no-database walker regression (3 tests, 11 assertions). No schema, generated client, Web behavior or
measured latency changed. Integrate only with the current generated-declaration owner and a mounted proof.

## Owner seam and disclosure boundary

The [Reader mapper](../../../apps/web/src/books/reader/native-mapper.ts) walks the first admitted Part's
parent IDs with serial calls to the exact occurrence metadata route. Parts have no Post target and all their
titles come from the same immutable published version; a chapter encountered in the walk cannot be an ancestor.
[Content](../../../services/kernel/src/content/hosted-chapters-reads.ts) already proves the catalogue's native
disclosure before point selection and closes it again afterwards. The candidate keeps both checks on the original
retained authority and deadline, but groups all point reads inside one catalogue-home repeatable-read snapshot.
It reads one exact ordered version descriptor for the whole point phase and rejects an epoch mismatch; the
earlier catalogue selector still resolves the descriptor for admission. Each path element reuses
[exact placement selection](../../../services/kernel/src/content/hosted-chapters-version-reads.ts) to prove
immutable preorder membership and sibling position, not just that a temporal occurrence row exists. No foreign
checkout, target, language, bytes, current pointer substitution, descendant scan, partial path, or cache is added.

The new seam takes an exact release ID and first Part ID and returns that Part's inclusive path in root-first
order, with the same catalogue/release/source identities, plus read anchors. It refuses a missing native point as
not found, rejects a cross-route selector as invalid, and can return an unavailable path with no sequence or titles
for a chapter, cycle, or depth violation. The Content depth limit is 16, lower than the Reader's defensive
24-item limit. Existing draft/metadata/body/navigation routes are unchanged.

## Next mounted increment

1. Add a strict exact-only `GET /v1/hostedCatalogues/:id/occurrences/:occurrenceId/partPath?revisionId=…`.
   The path anchor is inclusive and must be a Part. Use existing registered `post:read` route metadata,
   normal request admission and deadline, session anchors and `private, no-store`. Response is the existing
   revision identity plus either a complete array of 1–16 `{occurrenceId,parentId,title}` Parts or explicit
   unavailable with no path. No privileged, fallback-to-latest, chapter metadata or new authority branch.
2. Generate the Kernel client against the integrated source. Add its exact schema to the Reader native decoder.
   Change only the chapter mapper's breadcrumb branch first: skip the call if parent is null; otherwise keep the
   exact current-or-frozen choice, validate revision, first/root parent null, all links and unique IDs, and require
   the last Part to be the admitted parent. Reuse the existing title validator and error mapping. Do not fallback
   to scalar reads after a refusal. Keep earlier chapter/neighbor failure precedence, current abort/lifetime checks,
   body digest/language pinning, and both terminal release observations. Leave Contents unchanged until qualified.

## Falsifiable checks before promotion

- With real mounted Content authority, reuse the hosted chapter fixture to publish a root-only chapter; a 3-Part
  chain; and a maximum-depth chapter with 15 Parts. Attach an unrelated private/sibling title. Compare the new
  path to scalar exact metadata for each ancestor and compare complete Reader output, session anchors and asked-for
  release IDs. Exercise anonymous and signed-in readers, older and current release after moving/retitling a Part,
  root/no request, missing Part, unrelated catalogue and cross-route selectors, and an attempted draft or chapter
  locator. Assert no titles/targets on denial. After withdrawal or concealment, compare the old exact-read outcome;
  a retained release can remain addressable when the same current catalogue disclosure still permits it.
- Pause the owner point phase before final disclosure and hide or revoke the catalogue through a real native
  operation; the path must not be returned from its old authorized snapshot. Independently update the current
  publication during the Web read; the mapper must retain its existing changed or unavailable behavior. Run a
  pool-of-one success separately to catch a nested checkout.
- In an unmeasured same-release success shape, total Kernel calls from the chapter mapper are expected to go
  from `7+d` to `7+I[d>0]`: at depths 0/1/3/15 that is 7/8/10/22 versus 7/8/8/8. Gate the exact adapter call
  sequence at those depths, separately from a native count of catalogue/permission/snapshot SQL. The new owner
  function still walks `d` exact point memberships and can hold one connection longer; measure checkout and
  transaction-occupancy cost, full HTTP p50/p95/p99 and correct outcomes from matching warm and cold fixtures
  before making any latency claim. No result exists for the unmounted call path.

## Separate depth, catalogue size, and retained history

A reduction in HTTP calls does not bound database work. In `8527d048290`, a successful `d`-Part path
does exactly `d` temporal occurrence queries inside the point phase. Each uses the
[single-ID query](../../../services/kernel/src/content/hosted-version-read-occurrence.sql) with an exact
route/catalogue/generation/occurrence prefix and a sequence upper bound, ordered newest first with
`LIMIT 1`. The [as-of index](../../../services/kernel/db/content/migrations/20261113091250_hosted_version_nodes.sql#L90)
supports that seek. Interpret a tombstone **after** selecting the newest qualifying row, never by filtering
deleted versions before the limit. This is a query-shape observation, not a measured bound on physical
index work or on all ancestry SQL.

Every Part currently also resolves its exact preorder membership and its sibling position. For each
Part, rank walks can traverse the selected preorder tree and the relevant sibling tree, so catalogue
width and versioned index-node work are separate from both logical Part depth and occurrence history.
The breadcrumb does not consume sibling rank. A narrower selector may omit this rank, but must still
prove live membership in the selected preorder root: a descendant can retain a temporal occurrence row
after its enclosing subtree was removed. Do not substitute the existing
[multi-ID occurrence query](../../../services/kernel/src/content/hosted-version-read-occurrences.sql)
without a plan comparison: `DISTINCT ON` can return one row per ID while its input scans multiple retained
versions. Likewise, one batch statement is not evidence of one index seek per ID.

Run these controls against the same baseline and mounted candidate, on the approved test hosts:

- **Depth:** open the same chapter/body in equivalent releases placed at the root and below 15 Parts
  (chapter at the 16th level). Hold reader identity, body digest/language, and catalogue width constant.
  Record internal Kernel call counts and SQL by family. In the browser, collect request timings
  ([Resource Timing](https://www.w3.org/TR/resource-timing/)) and elapsed time from open to the first
  visible, verified chapter body, not just the last network response. Report warm and cold separately.
- **Retained edits:** at fixed depth, width and body digest, vary the number of retained revisions of
  one ancestor only. Exercise both current and frozen release reads. Record statement counts by family
  and the bottom scan nodes of representative
  [`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` plans](https://www.postgresql.org/docs/18/using-explain.html):
  rows per loop and loops, rows removed, index searches when reported, and buffer hits/reads. Capture
  the occurrence and rank access separately. One emitted row is not proof of one visited row; reject a
  history-proportional scan even if the HTTP or SQL count fell. Vary sibling width independently if
  investigating the rank cost rather than mixing it into the history control.
- **Exact revision and disclosure:** reuse the
  [native depth/move/removal fixture](../../../services/kernel/test/content/hosted-version-depth-native.test.ts).
  Read an exact old publication before and after current subtree removal while catalogue disclosure still
  allows it; the old path should remain exact while the current path must not return removed titles or
  degrade to a temporal-only match. Separately remove current catalogue disclosure: even the old exact
  read must then deny without returning titles. Keep these correctness checks distinct from timing.

The mounted comparison, physical plans, and first-readable timings have not yet been recorded.
