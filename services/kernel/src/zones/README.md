# Zone runtime integration

[Zones](../../../../docs/capabilities/zones/README.md), [membership](../../../../docs/capabilities/zones/zone-membership.md) and
[filtered lists](../../../../docs/capabilities/search/filtered-lists.md) own behavior. The [native site journey](page-user-case-contract.md) describes
which assertions need a published page, a direct Subject or an independently authorized Collection.

Zone resource create, configure, publish, current-owner reads, mutation and platform hold/purge/takedown go through
`resource-access-port.ts` and the constructed `resource-application.ts`. `composeZoneResource`, `createKernel` and
`zoneRoutes` bind Access's public producer (`access/zone-resource-adapter.ts`) via `adapters/resource-access.ts`.
The same constructor supplies Content's image reads and claims. A resource runtime needs the complete
application. Binding Access alone does not install Content. Hosted releases use the current viewer and
reviews use the anonymous context through the Book port provided to the route.
HTTP maps admission (`requireAccount`, `If-Match`) and outcomes (status, Location, ETag, cache) onto that instance.
Parent locks, CAS, compiled page authorization, current owner fences, History enrollment and native participant
cleanup stay in `resource-head.ts` and the owner command bodies. Collection remains the separate Library port.

`http.ts` mounts `GET /v1/zones/{id}/collections`, `GET /v1/zones/{id}/subjects` and one `zone.read_page` composition in `page-runtime.ts`.
Zone membership work and mounted Collection reads go through `collection-port.ts`. `composeZoneCollection` and `zoneRoutes`
bind `library/zone-collection-adapter.ts`, which supplies `CollectionSourceLedger`, `readCollection`, `collectionReadView`
and `collectionResourceSchema`. `ZoneWorkLedger` wraps that host at call time. The mounted Collection summary route uses
the requesting Actor's current Zone `zone:read` admission, then the existing `zone_sources` gate and each Collection
owner's `readCollection` projection through the port. It returns only the currently readable summaries in configured
mount order. Hidden mounts add no output or cursor position.
Kernel supplies the same optional real Search service used by Search routes, native Access, routing key, clock
and Accounts key ring. Static documents with no planned reads take the original independent 200 path.
Source-dependent and direct-subject reads first use current Zone authority and native
`admitGroup('zone_sources')`; exposure grants no source permission.

`resolveZonePage` looks up one exact path in the authorized current configuration. `zonePageById`
uses the same projection in reverse. Both return the Zone-local page ID and primary route, or
`null` for a hidden or missing page. The native page reader checks the requested path again
before serving data. Navigation and continuation links use only primary routes.

## Callable composition

`resource-reads.ts` returns an internal, withholding-filtered descriptor from the existing Zone head alongside
its authoritative time. It never adds configuration to the public shell. `membership.ts` prepares each original
saved filter with its immutable release digest through `createSearchScopeForService`. Mounted Collections first
use actual `createCollectionSource().prepare`; Source identity comes from `readNativeCollectionScopeIdentity`,
not a Collection ID cast. Current predicates, same-statement/unknown semantics, original/terminal Access and Source
eligibility remain with these owners. Only native concealed Sources are omitted; missing evidence is unavailable.

Structural Collection discovery uses `readCanonicalSourceState` and `seekCanonicalSourceGroup`, followed by
`containsSubject` and its actual `CollectionAliasProgress`. This exposes the unfinished canonical group without
pretending that the settled-only Collection prefix proved exhaustion. Native Scope collections use `sourcePrefix`.
Catalogue UUID discovery uses `prefix`. General TypeList name and count discovery uses `orderedPrefix`
and its real typed tuples. A direct Subject target can use a Search point observation of a saved catalogue
union. An unsupported point proof falls back to the native streams and their progress.

For [Games and linked releases](../../../../docs/capabilities/zones/zone-membership.md#games-and-linked-releases),
`game-scope.ts` checks the pinned templates and resolves the exact reviewed genre. Search owns the
current type, selected relations, linked Game visibility and release year. A UUID stream coalesces
overlapping selectors and discovers at most eight keys per round. `union.ts` requests one bounded
observation for each range and another for final use. The work host reserves each batch before
dispatch, charges rejected inputs and retains its full native row bound. Only ordered locators
survive preparation. Direct destinations use the same current predicate without an index scan.

`native-list.ts` delegates a single unmounted NAME list only after proving its exact intersection
with the saved union. Search binds the native continuation to that Zone consumer. The page callback
checks the current Zone, profile, source gate and Subject summaries before Search closes its
selection. Preserve an empty checked release window's successor. The
[native journey](../../test/zones/game-genre.test.ts) covers the continuation and direct withdrawal.

For an unmounted Book catalogue, `complete-book-window.ts` can share one complete type observation with
the classification menu. Search must prove exhaustion within the slot, match the active native NAME keys
to the pinned publication, and confirm the same identities and population before disclosure. The ordered
read pays for the native window. The structural read checks the saved source, the original predicate and
any selected narrowing on every key, again on final use. Only the complete original membership feeds the
menu. Its UUID traversal cannot reorder the list. Retained pages bind to the key sets through digests and
must obtain fresh observations. Larger catalogues continue through native streaming. A reservation that
cannot cover the next operation yields readiness without a partial document.

For an exact Edition list, expand the saved union under its pinned release. A disjunct covering
all Editions and no mounts permits a [published NAME range](../../../../docs/capabilities/catalogue/book-discovery-queries.md#capacity-and-maintenance).
The ordered stream exposes only the page's IDs. Its extra key must pass the same summary,
Access and final checks before the page can issue Next. The private position keeps the last
displayed tuple as the next opening. Store the previous opening separately for replay, so a
reader can reopen a middle page without consuming its successor. A changed publication or
identity generation invalidates the old continuation.

A Work range or direct literary form needs the ordered Scope reader. The catalogue point
observation can prove type and exact classifications only. Send the entire selected predicate
through the same saved union and each authorized mount. Multiple character ranges cost one
predicate with one leaf per range. They add no source streams or per-row reads. The fixed
list still supplies the menu. A streaming result supplies no exact Hero total.

After final confirmation, the [configured Hero list](../../../../docs/capabilities/zones/reading.md#hero-statistics) can carry `zoneStatistic: { count, relation: 'exact' }`.
Books count the whole authorized selection across the complete NAME population, even when only a preview
is displayed. Editions require a saved disjunct covering the type, an exhausted first range and a current canonical
summary for every original. Each response obtains fresh proof. Streaming unions, page lengths and retained
positions provide no total. An exact zero requires the same complete observation as a positive count.

`union.ts` discovers every source through a common covered watermark, merges only that settled range and tests
current OR membership. One unfinished canonical group retains its actual owner progress before the frontier;
independent native true can settle OR within the completely discovered range. Partial discovery retains only
the next source ordinal, bounded merged keys and common minimum coverage, so a small page can finish discovering
all 32 sources across bounded requests without an owner-cursor vector. MemberSource is an essential
conjunct of the Zone union. Locators for complete reads survive a later read's preparation. Before disclosure,
positive witnesses and current Zone/profile/source authority are checked again. No permission or truth vector is
retained. Native Collection evidence hints stay request-local and are checked again by that owner.

`page-work.ts` stores disposable bounded page locators in `zones.page_preparation`, not another Zone configuration
or membership table. Thirty-two keyed slots per Zone/viewer bound simultaneous retained requests; each row has
a 1,048,576-byte ceiling (including full native tuples for 128 output slots and bounded discovery). Source/configuration/lifecycle changes remove those rows in the Zone transaction; eviction
and unusable cursors restart ordinary authorization. Accounts alone supplies encryption and the existing search
profile: eight keys, 4,864 unpadded base64url characters, fifteen minutes for every viewer. Stable route, viewer,
Zone and body bind AAD; mutable basis, generation and retained revision are encrypted position keys. Owner cursors,
allow vectors and proofs never enter the public token. There is no new token lifetime or worker.

A changed retained frontier yields private/no-store `202 {next}`. Complete common pages plus the safe Zone shell
yield 200. Unready or impossible/no-progress work yields standard 503 with Retry-After and no partial document.
An admitted source-free direct target is concealed 404. The separate mounted Collection GET is a finite summary
list, not the Zone's UUID Subject union.

## Event timelines

[EventTimeline](../../../../packages/composition/reads.md#event-timelines) uses the existing
configured page and `zone_sources` gates. [The adapter](event-timeline.ts) calls the
[Search Event reader](../search/docs/events.md) under the same actor and deadline.
Search owns order, disclosure, statements, relation checks and pagination.

For saved filters, prepare the Zone membership reader with no mounts. Prove each candidate
against the disjunction of the current saved predicates, including closing checks. For one
Collection, pass only the admitted mount to Search for native Library selection and revalidation.
Never merge the other source family into either result. The broader Zone membership rule still
applies to direct Subject routes.

Bind the Zone consumer to the revision, route, document, reader profile and selection. Revalidate
the Zone before publishing a result or continuation. A retained preparation becomes the normal
Zone `202 {next}`. An unproven source or invalid result withholds the page. Send only the
[public event window](../../../../docs/capabilities/zones/reading.md#event-timelines) to the reader.

## Asset discovery

The [configured TypeList contract](../../../../packages/composition/reads.md#asset-discovery)
uses the normal Zone route, selection, native sort and list cursor. `membership.ts` intersects the
saved-source union with the explicit asset type and original list predicate. The version query
uses that same Zone union and a single `rezics:versionOfAsset` predicate for the current root IDs.
Mounted collections retain their independent membership checks. Only admitted roots, versions
and public facts participate. Creators, tools and files require exact readable Subject summaries.

`asset-discovery.ts` takes at most 12 roots and one window of 12 versions per turn. A version
criterion can require more work. The retained frontier carries the next native seek and at most
one matching version locator per root. A sparse empty root window advances with 202 while more
roots remain. The issued page keeps at most 24 version locators for a fresh replay. Reopen both
memberships and recheck the Zone, release, generation, exact facts and both summary observations
before disclosure. Only an unmounted initial read that exhausts both streams can certify counts.
On other pages an absent choice says nothing about later windows.

`search/asset-list-evidence.ts` takes a fixed allowance up front. Each of the opening and closing
projections has at most 256 subject/property ranges, 32 selected facts per range and 256 facts
in total. Each range reads one extra key to detect overflow. Root and version fields share one
indexed batch. A second batch reads formats only on admitted MediaObjects. Current public
statement selection and provenance use the same bounded native reader as Book classifications.
A limit overrun or missing readiness yields the normal unavailable response. The reservation
covers both passes and leaves the source-stream allowance unchanged. The common 128-slot page
budget includes the authored category count and five menus of 12 choices besides the list rows.

## Mounted Collection summary list

The cursor uses the default list profile and binds method, Zone, viewer and limit. Its locator is the last
disclosed Collection ID plus current Zone and lifecycle revisions; each request re-reads every configured mount
through the bound Collection read port. Only a native `not_found` is omitted. Other owner errors,
including unavailable reads with their original Retry-After, abort the whole response. A first and final Zone
basis read and two serial source passes revalidate mount configuration, visibility, owner activity, Collection
permissions and safe summaries before returning `{collections,next}`. No Collection members, owner predicates or
hidden source ordinals are read or retained.

Decision: the mounted Zone Collection route keeps the native `ZoneCollectionPublicView` vocabulary by statically
wrapping the existing Library schema; generated declarations and client helpers use that same route type.

### Cost

- The Zone has at most 16 configured mounts. Each pass reads at most 16 owner summaries; the full request makes
  at most 32 serial `readCollection` calls, two Zone basis reads and one gate admission. Each Zone basis performs
  one `zone:read` check and its own read-only Zone transaction; current Zone-head and owner-account verification
  remain within those reads.
- There are at most 16 output slots. The response byte cost is the selected existing Collection projections,
  the `{collections,next}` envelope and one cursor. The default cursor has three position keys and remains under
  the existing 4,096-character cap. Neither rows nor token positions include hidden mount IDs or ordinals.
- The Zone holds no checkout across owner calls. Each Collection keeps its documented Access, presentation and
  currentness bounds; no member, history or owner-index scan is added.

## Owner dependencies and verification boundary

Search has native ordered preparation and orderedPrefix bodies. They restore/capture complete observations, validate privacy-reduction coverage and currentness, read bounded ordered rows, verify native hits and revalidate before return. Collection input additionally requires a complete bounded population and current membership. Missing source or privacy evidence and unaffordable work still produce readiness; this implementation does not prove every ordered journey.

Ordinary `createKernel` binds the native Content cover/tuple lifecycle so Zone summary reads work without identity
participants. `GET /v1/zones/{id}/subjects` is mounted from `page-runtime.ts`. It reuses `createZoneReads().page`,
`zone_sources` admission, `createZoneMembership`/`advanceZoneUnion`/`revalidateZoneUnion` and
`readSubjectSummaryObservation`, with the default list-cursor profile, predecessor replay and `409 stale_cursor`
for expired or incompatible tokens. The Zone reader restarts that stale token once under current authority.
Missing current summaries are unavailable, never omitted. TypeList membership and `zoneObservedReadKey` stay in
that same runtime so Search does not import Zones and restricted observations cannot leak into a global Search
dispatch. Generated OpenAPI and the installed client remain promotion outputs. The native Subject GET design is
owned by [Zones](../../../../docs/capabilities/zones/README.md#routes-and-native-declarations) and
[Zone membership](../../../../docs/capabilities/zones/zone-membership.md).

Native takedown and release (`:takedown`, `:releaseTakedown`) withhold and restore exact configuration pointers
under `moderation:takedown`; configuration edits rebind live decisions to moved elements and retain superseded or
removed originals in restricted custody; configuration reads with a live decision are owner-only (`takedown.ts`).
Platform `:hold`/`:releaseHold`/`:purge` commit hold and cleanup intent on Global Context (`zone:purge`);
`purgeZonePage` is the bounded worker. Terminal account erasure and explicit platform disposal
use `lockZoneHead`/`compareAndSetZone`; a live hold defers the locator and does not clear withholding.
After the parent lock, Semantic issues cleanup admission through `admitZoneCleanup` and runs Access grant pages
through `advanceZoneCleanupGrants`. Terminal grant drain binds the original committed `access.erasure` version and
time and captured primary-owner evidence. The Zone CAS saves its separate grant cursor in the same transaction
until both stores complete, independently of
[History receiving](../history/docs/zones.md#zone-receipts-outbox-events-and-current-closure-boundary). A personal Trash transition never admits a grant drain or payload purge. Zone cleanup follows the
[adopted branch contract](../../../../docs/capabilities/zones/lifecycle.md#deletion-restoration-withholding-and-durable-cleanup).
Native, growth and browser acceptance for six-surface walks, source publication, privacy repair, withholding,
purge, account cleanup and default-world outcomes remain unproved; helper setup and type evidence do not establish
them. Full Content order-scope and History durable-work composition remain open.

## Authored names

Every create and full replacement requires a supported `primaryLanguage` and its authored name in
`ZoneConfiguration`. Other translations are optional. `validateZoneConfiguration` checks the complete
configuration. Definition starters retain their own eight-name format under `validateZoneStarter`.
Native commands keep ordinary authorization, sealed replay, CAS and one-partition writes.
Public metadata and directory entries always carry `primaryLanguage`, with `null` when the
language is withheld. Zone readers and owner surfaces share `pickZoneName` over disclosed maps.

The naming journey is authored in `test/zones/naming.test.ts` using the existing real resource fixture.
Its native execution, growth evidence, browser interaction and captures remain deferred; workspace typing
alone does not establish native behavior.
