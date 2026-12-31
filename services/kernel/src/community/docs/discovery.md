# Browse listed Realms and rank public activity

[Kernel Community](../README.md)

Use [the directory](../realm-directory.ts) for All and [the ranked reader](../discovery.ts) for Popular and Trending. See [original discussion evidence](discussion-publication.md) for qualification, retraction and repair. [Search](../realm-discovery.ts) uses separate native source keys.

## Resolve known Realms

Send `{ ids: [realmId, ...] }` to the read-only `POST /v1/realms:labels` for 1–20 distinct Realm IDs.
The private response contains `{ realms: [{ id, title, address, summary }] }` in request order.
Match by ID. Missing or unreadable Realms leave gaps. Only a current address claim supplies an
address, otherwise it is null. Summary uses the 160-code-point plain discovery description.
A follow or rating supplies only a candidate key. Guests and authenticated readers receive the
same current `realm:read`, protected ban and lifecycle checks as the viewer resource.

The [label reader](../realm-labels.ts) prepares Access once and checks at most 20 routed keys on
one repeatable snapshot. Count the native account, membership and grant work, exact partition
guards, Realm and current revision seeks, protected bans for the reader and any principal, and
up to 20 active address claims. Unreadable keys consume the same window without refill. The
[Work question directory](../../rating/docs/questions.md#find-a-work-question-across-realms)
shares this reader and its snapshot. Physical growth remains unmeasured.

## Preview a Realm

Use `GET /v1/realms/:realmId/preview` or `GET /v1/realmAddresses/:address/preview` for the public introduction
of an active listed or unlisted Realm. Both return exactly `{realmId,address,title,publicDescription,visibility,discoverability,joinPolicy}`.
The ID form works without a current address. The named form requires the active claim and matching revision.
Hidden or removed Realms, stale names and a protected ban on the reader or their principal return 404.
Responses are private and uncached. A preview grants no access to Realm content, Home, labels or actions.
Unlisting controls discovery of the Realm itself. An unlisted public Realm still opens by link and its
published content can identify its host in feeds and Search.

The [shared reader](../realm-preview.ts) observes current Realm heads, eligibility and active address claims
in one repeatable snapshot. A direct lookup uses one Realm key and at most two address claim reads.
Directory and Search evaluate this same introduction as a guest. Their public cards stay the same across
readers, including a banned account. They never apply the reader's private grants. Protected cards use the
explicit `publicDescription`, including an empty value, and always omit media. Only public Realms can supply
their ordinary summary and selected avatar.

## Public Realm discovery

The Realm directory uses `GET /v1/realms/discovery?sort=all` to browse active, listed Realms with
an anonymously disclosable introduction.
Zero-activity and newly created Realms qualify under the same disclosure rules. The directory seeks
`realm_directory_public_page` in `(route, realm_id)` order and examines at most `min(limit,20)` candidates.
The partial index includes active, listed Realm rows. Hidden, unlisted and removed Realms do not
consume the page budget or advance the continuation.
The authenticated, encrypted continuation binds the normalized limit, last examined identity and its
partition epoch. Suppressed Realm identities are confidential even when they advance the cursor.
An expired continuation or changed partition epoch requires a first-page restart. A candidate that
loses current admission can leave a sparse or empty page with a continuation. The existing batched
anonymous Realm checks and exact head, lifecycle, address and selected-avatar revalidation own
card disclosure.

Popular ranks originally qualified public discussion starts in the previous 30 complete UTC days. Trending ranks
the previous complete UTC day. Both order count descending, then Realm ID ascending, and omit zero.
Membership, unique people, views, votes, replies, edits and reviews contribute nothing. Qualification requires
an available published discussion and root, a published board and an active, listed, publicly readable Realm
at creation. Changing visibility or discoverability starts a fresh ranking epoch without backfill.

The public API contract is `GET /v1/realms/discovery?sort=all|popular|trending&cursor=…&limit=…`, with the closed response
`{realms:[{realmId,address,name,description,visibility,joinPolicy,avatar:RealmPresentationImage|null}],next:string|null}`. IDs are native routed IDs, address is the current active claim or null, name is the
current Realm title, and description collapses whitespace, trims and truncates the permitted text to 160 Unicode
characters. Public Realm cards can show the current Realm revision's selected `presentation.avatarMediaId`, resolved through
Content's native `readRealmPresentationImages` as anonymous with `bannerMediaId:null`. The exact shared
`RealmPresentationImage` type/schema belongs to `content/realm-media.ts`: only the native available same-Realm,
matching-purpose derivative summary is returned. Unset, erased, hidden or unavailable optional images yield null;
no owner/profile fallback, original URL, hotlink, hidden media identity or permission is returned. No count, score,
account ID or target content is returned. Query limit is 1–100, default 20; a page examines at most `min(limit,20)` rank
candidates, allowing sparse or empty results with continuation. There is one indexed rank seek and no refill loop.
Consumers deduplicate Realm IDs because retractions can reorder candidates between pages.

Each examined candidate has fixed native media point work for at most one selected avatar; an unset slot makes no
media call. The first Realm snapshot is released before invoking the original media authority. Final anonymous
Realm and source checks must still pass, and the Realm head, Context pointer, claimed address and presentation
must match the first binding before returning the image or card. A changed binding is omitted without retry or
refill. An unreadable or removed Realm is omitted even when its optional image is null. There is no per-row HTTP,
banner enrichment, member-count read, private membership read or additional media authority. Existing ranking,
original qualification, completed-day windows, source generations and expiry gates are unchanged.

Ranked continuation uses the authenticated, encrypted cursor bound to sort, normalized limit, definition version, completed UTC
cutoff, current partition/publication epoch and the last examined count/Realm ID. A day or epoch change uses
`stale_cursor`; invalid signatures and query changes use `invalid_cursor`. An omitted limit and explicit 20 bind
identically. An invalid or expired cursor requires a first-page restart. Counts stay exact bigint decimal
strings internally and remain confidential along with suppressed identities.

Derived storage belongs on one explicit routed discovery anchor: Realm/public-epoch totals, at most 31 current day
buckets per board, native source-version deduplication, guarded pending generation, two indexed rank orders and an
indexed due frontier. Each write uses one home through the ordinary command executor under committed native source
authority, after releasing the source anchor. Retraction/restoration uses only the original contribution and its
current epoch/version. Replays and reordered delivery cannot double count or reset fences. Board invalidation
subtracts at most 31 buckets per bounded step. Only actual application or native recovery may clear its exact fence;
pending or mismatched generations never serve. Expiry consumes at most 50 indexed due keys per scheduled step on
the shared worker, at kernel authoritative time. Overdue ranks are withheld. There are no Realm, board, thread,
history or table sweeps, deployment scans or historical backfills.

Ranked candidate reads require current anonymous Realm read authority, active public listed state and current publication and source gates. Bearer privileges never widen this
check. Point reads are grouped by actual home in released per-partition snapshots; current heads, lifecycle,
publication and source gates are rechecked before serialization. Unavailable authority or deadline produces the
native error. A removed container never falls back to Global, and classification keeps its Context pointer.

**Implementation.** `discovery.ts` installs the bounded signed page reader, `discovery-projection.ts` consumes
at most 50 committed source records per step, and `discovery-expiry.ts` consumes at most 50 indexed due keys.
The [source page](../discovery-source-changes.sql) seeks and orders by the numeric generation in the
`(route, realm_id, generation)` primary key. Decimal strings carry the exact frontier between calls. The
[native pagination test](../../../test/community/discovery-source.test.ts) follows 101 visibility changes across
three pages and checks every predecessor. Each source record uses its own aggregate command with at most 31
board buckets. The designated derived anchor is route 0, partition 0. Its publication epoch advances on source
epoch changes. Current and final native owner reads
use anonymous batched Access decisions and independent Realm source gates, never the requesting bearer's grants.
Original board buckets remain separate from board publication, so restoring a board never changes a start's day.
Original qualification establishes the published-board baseline until a committed board fact overrides it. Derived
settlement uses the exact caught-up native head, including initial settlement and epoch changes without gate records.
The consumer never resolves or clears source fences. It serves only an exact applied-generation match to a settled
native source head. The [Community worker](composition.md#background-work) coalesces committed wakes by Realm and runs
one catch-up page per turn. Expiry handles one page per UTC minute. Old thread/bucket caches expire by exact indexed keys;
old-epoch board gates have separate bounded cleanup. Current-epoch board gates remain available without rescanning
threads. An overdue aggregate is suppressed until its indexed rollover runs.

**Producer integration.** The consumer reads the committed source log and current gate through the original
`discovery-source.ts` implementations. Content owns original qualification, source versions, guarded mutation
outcomes and exact fence recovery. The Community wake retains the producer's closed `{realmId,realmEpoch}` schema;
it starts a committed-log read. [Native discovery coverage](../../../test/community/discovery-native.test.ts)
includes media upload, processing and selection, image summaries, optional source failure and retry,
changed final selection, privacy and same-cursor continuation for one candidate. Independently verify
worker execution, lifecycle removal, plans and physical growth.

## Realm discovery invalidation

Realm creation, revision, address, visibility, discoverability and lifecycle writes emit native events keyed by Realm ID. A direct
invalidation carries the exact Realm and original log position. Address activation can originate in the address
partition. Shared Context, avatar media, exposure and imported source-fence changes open bounded obligations.
The inverse indexes and durable frontier advance one page of Realm keys at a time and acknowledge the obligation
only after its Realm wakes commit. Search owns generation, result hydration and index acceptance.

The dependency consumer validates direct Realm wakes and completes its own history receipt in
[effect admission](../../events/README.md#effect-owner-admission). A direct wake already identifies the Realm,
so it creates no dependency frontier or DBOS job for that subscriber. The wake remains in the native log for
Search and every other consumer. Only a fresh, matching slot can complete at admission. Previously queued
generic deliveries retain their original handler and evidence requirements. Context, media, exposure and
source-fence scopes open an exact native obligation and wake its worker before the slot completes.
The worker advances at most 50 raw keys per turn. An indexed recovery page of up to 50 pending obligations
moves past already queued keys, so a waiting prefix cannot hide another home. An incomplete dependency
waits for the next minute. A draining frontier continues immediately.
[Frontier delivery tests](../../../test/community/realm-discovery-frontier-effects.test.ts) cover direct relay
pages, replay after a lost checkpoint, siblings at one log position and a previously queued delivery.

## Public Realm discovery source

`realmDiscoverySource` supplies exact reads, ordered partition pages and a retained-candidate census to Search.
Each candidate is keyed by its native `(route, realm_id)`. A bounded page examines up to 100 keys and its next
key is the last examined native identity. The census includes removed and otherwise ineligible Realms. Public
hydration requires a currently admitted listed introduction, the exact Realm revision and a settled source gate. A claimed address is included only while its native claim resolves to that Realm. A Realm
without a current address can still be discovered and opened by ID.

Each retained Realm has one source-tuple witness at its exact current head. A revision change advances the
witness generation and queues affected inverse edges, with pending work's original producer epoch and source
position. An explicit complete witness is required even for an empty tuple set. Imported producers supply their
authoritative tuple keys. The native authored producer only supplies empty provenance for native Realm revisions
it owns. A missing or stale witness makes the affected operation unavailable until refreshed.

A direct Realm change needs one retained identity. Shared dependencies use any selected Context and avatar,
exposure and tuple inverse indexes, with no Realm inventory scan on the source write. Each frontier handles up to
50 raw keys per command page. A tuple witness admits up to 50 tuples and repairs at most 50 edge rows per step.
Exact Search hydration operates on at most 100 selected keys, then reobserves the same Realm heads and read
authority after media work. Growth in unrelated Realms and historical revisions must leave these bounds stable.

## Search Realm entry presentation

Both the directory and Search presentation include `visibility` and `joinPolicy` from the observed revision.
They disclose the general rules even if no introduction was written. They carry no membership, invitation or
application state. `realm-discovery-entry.ts` adds the current address, viewer actions and avatar where
permitted. Every displayed identity and follow target is the exact Realm ID.
Protected results link only to the introduction with `entry: 'preview'`. They skip viewer actions, media and
Library. Public results use `realm.home` and `realm.join` for advice. Only open enrollment may offer direct
joining. Library supplies the viewer's current follow status on public cards. A missing optional producer yields unavailable advice. Search rechecks the same public
and viewer evidence before disclosure.

Each observation admits at most 100 Realm keys, one batched viewer-action read and at most one selected avatar
per Realm. It releases owner snapshots before Access, Library and media operations. A fresh owner round drops
a changed Realm. A Realm with an active address opens at its named route. Other readable Realms open by UUID.

## Realm sitemap

`GET /v1/sitemap/realms` returns each active, listed public Realm admitted as an anonymous reader, even when the request
carries an authenticated credential. Each item has `id`, `lastModified` and
`canonicalDestination: { kind: 'realm', realmId, address }`. An exact active Realm address claim supplies the
address. Realms without an address return null and use the UUID route. A non-null head address with a missing
or stale claim suppresses the entry until the claim settles. The consumer builds the locale-specific URL.

The page uses the opaque list cursor and increasing `(route, realm_id)` order. It examines at most `4 * limit`
candidates for limits up to 1,000, advancing through skipped candidates. The latest Realm head or most recent
board source time determines `lastModified`. Each candidate uses exact same-home reads and current anonymous
Access. The independently routed claim read releases its connection before a final source check compares the
Realm lifecycle and exact head.
