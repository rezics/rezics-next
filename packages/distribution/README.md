# Resolve packages and inspect their files

The Website, Launcher and [command-line examples](../../examples/assets/README.md) share a package
[solver](SOLVER.md) and [file transfer](ARTIFACTS.md) library. Other clients can use either part
independently. The portable entry has no installation directory, user session or platform requirements.
The optional local folder adapter needs a Node-compatible filesystem.
[Catalogue](../definitions/docs/software.md#creative-assets-and-packages) owns identity and evidence.
A host decides what it trusts, where it may install and whether it can handle the chosen versions.

Keep a [local library](LOCAL.md) of your own folders, find duplicate files and track which projects
refer to the same bytes. Prepare Catalogue drafts from [selected files and components](INTAKE.md) or
[anonymous Fab metadata](FAB.md). A [project snapshot](PROJECT.md) pins a resolved selection,
reviews license and file evidence and compares revisions. These entry points also work without a Launcher.

## Read a plan from Catalogue

```ts
import { kernelCatalogue } from '@rezics/client/distribution';
import { readPackagePlan, distributionManifest } from '@rezics/distribution';

const optional = 'recommended';
const reader = kernelCatalogue(client, { context, language: 'en', optional, signal });
const plan = await readPackagePlan(reader, {
  ids: [modId, packId],
  external: [{ packageId: gameId, version: '1.5' }],
  optional,
});
if (plan.result.lock) {
  const review = await distributionManifest(reader, plan);
  // Present the lock, any omissions, links, per-Subject terms and file locations for review.
}
```

The [typed adapter](../client/src/distribution.ts) uses the normal Subject, links and relations operations under the
caller's access. Use a fresh reader for each visit. A client with already disclosed records can
use `catalogueSnapshot(records, true)` for a closed set or omit the second argument for a partial set.
To solve from a different registry, supply its own candidates directly to [solvePackages](src/solver.ts).
No Website or Launcher request is needed in that case.

1. Choose up to eight package, package release or capability roots. An exact release must have one
   visible parent. A reverse link only suggests a candidate. The reader checks the forward statements
   and binds a version label, constraints and alternatives to the release that declared them.
2. Solve prerequisites together. Package-level descriptions, contents, compatibility, asset use and
   storefront links contribute no implied requirements. A required work such as a base game needs
   explicit evidence in `external`. A `skos:Concept` can be fulfilled through a declared provider.
3. Inspect `result.issues`, `result.skipped`, cycles, unavailable records and incomplete candidate pools.
   A resolved plan establishes a usable selection within the available evidence. Its lock pins
   package and release IDs. Recheck the selected releases and their file evidence before reuse.
4. Optionally open the [manifest](src/manifest.ts). It rechecks the selected release revisions and
   follows explicit contents and file relations once per identity. A generic asset or package reference
   stays generic. The manifest retains links, locations, licence names and pages, rights requests and
   store listings on the Subject that declared them. A partial review names omissions. Missing file
   evidence can still leave a readable location. No availability, ownership or permission is inferred.

The [Catalogue reader](src/catalogue.ts) bounds discovery to 64 records, 32 incoming windows of up to
24 candidates and 100 outgoing rows per property. The Kernel adapter budgets 160 calls
across one visit. A short Subject preview can hide later relations. The solver reads constraints
and marks previewed contents with `contentsPartial`. Manifest review reopens the chosen records
and follows the applicable contents and listing cursors, including after empty pages. A stalled
cursor or an exhausted budget leaves the affected record incomplete.
Context and definition digest must agree. A truncated, unavailable or unresolved
required property cannot certify a release. Pins on reached packages can name releases outside the
first incoming window. Use the normal paged reads to investigate an incomplete pool. The manifest
visits at most 64 records. Direct file inspection reads up to 12 linked files and 32 locations per
record. Treat all labels, URLs, licence claims and publisher version expressions as data.

## Work with a file

Use [readCatalogueFiles](src/catalogue.ts) to inspect a record and its direct files independently
of the solver. A MediaObject inside a bundle can carry an `identity` with its own SHA-256 and
size even without a download location. Recheck both against the actual member bytes.
[File evidence](src/catalogue-files.ts) keeps alternative encodings separate and
marks contradictory evidence ambiguous. A [GitHub Release reader](GITHUB.md) prepares cited native
file drafts from public metadata. Other hosts can supply ordinary HTTPS locations.
Only group complete observations with identical SHA-256 and length for [verified delivery](ARTIFACTS.md).
An explicit local action chooses the hosts, byte budget and destination. Catalogue reads never
fetch a publisher URL. The [Launcher](../../docs/capabilities/launcher/distribution.md) also checks its curated
release, platform, local state and approved sources before installing supported formats.

For an account-authorized file, use the [private reader](PRIVATE.md) with a local approval and a
scoped transport. It supports private GitHub releases, GitHub and GitLab files at exact commits,
and direct HTTPS endpoints.
