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
