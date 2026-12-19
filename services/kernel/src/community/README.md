# Community

A Realm is the routed identity for a community. It owns its public address, revisions, readership, membership,
publication and governance. Zones are a separate product family with their own native identity and authority.
[Zone contract](../../../../docs/zones.md)

## Fixed-home Book publication authority

Current Realm lifecycle and revision changes and Realm ban writes advance their routed home's publication
authority epoch in the same native transaction. Content records Realm homes only when the exact target
read traverses that ancestry, then compares and locks those recorded homes during final Book activation. This
invalidation does not replace Community's current read decision or create a cross-home permission transaction.
Decision: `realm_member` inserts, interval/role updates and deletions advance the same logical home's publication
authority epoch in that transaction; rollback retains the prior basis and unrelated homes stay unchanged.

## Declaration and ambient operands

`createCommunityDeclaration(ambient)` exposes work, events, membership/participation and effects;
`createCommunityHttpDeclaration(ambient)` adds routes, viewer permissions and native container actions. Workers use
the first only. Both take `CommunityAmbient.deadlineNow`; domain time remains an explicit `KernelClock`.
Decision: mounted route schemas and header names (`problemSchema`, `SitemapQuerySchema`, Realm Home board query/page,
`IDEMPOTENCY_HEADER`, and `SESSION_HEADER`) come directly from their public owning modules, so HTTP and fresh worker
authorization mount the same Community route inventory without waiting for mutable runtime domain ports.
Contracts own vocabulary/literals, core owns deadline rules, application owns use cases and adapters own clocks,
effects and Access factories. Composition binds `ensureCommunityApplication` with `systemCommunityAmbient`;
tests may supply a fixed ambient. Membership, participation, publication, container/Realm/Board/settings reads,
claim review, discovery projection/expiry and own-Realm reads retain supplied clocks. `deadlineFor` inherits request
work's deadline and accepts its clock operand.

Decision: ordinary Kernel defaults and native preloads enter Community through `composeCommunityApplication` before
route construction. `createKernel` remains the low-level mount: catalogue and HTTP callers first install owner
composition, which binds Content's existing Realm image schema before Community response factories run. Repeated
default composition reuses the bound ambient; each Kernel mount still supplies its own deadline clock.
Decision: isolated identity work children use `installNativeHistoryPreload()` before `composeWorkApplication()` so
cold worker authorization keeps the same Content-owned schema binding.

Decision: Realm board fixtures pass one dedicated `testReceiptKeys()` ring to both `createKernel` and the native
worker's `WorkerConfig.receiptKeys`, keeping genuine receipt verification in force through membership publication
and cleanup.

`adapters/index.ts` also exports `createRealmScopeEvidence`. Its producer contract in `contract/index.ts` borrows
the caller's released snapshot and accounted exact-point executor. The original Realm binding, native read
eligibility and current ban plans retain their keys, Source bounds and native time. Publication confers no authority;
Realm and Zone identity are distinct. Content's installed Realm application consumes these observations.

Domain clocks are required wherever a native reader has an authoritative time operand. `systemCommunityClock`
is the ambient clock. Realm eligibility checks the active identity, exact revision, lifecycle witness and ban
precedence at Access's decision time. Claim approval and Realm read eligibility use the public Community Access
entry. The default worker shares the same ambient, and Kernel construction reuses receipt keys already installed
on its command pool. Realm creation uses `preparePage` for platform authority. A supplied catalogue choice
adds `context:read` on the same trusted attempt.

## Related Realms and Subject discussion sources

The Subject Discussion directory presents currently readable Realms that have adopted the exact Subject. It seeks
the existing inverse publication candidates at the Subject home by `(route, subject_id, realm_id)` and merges any
explicitly configured Realm identities. These sources supply only potential identity keys. Every returned title and flag relies on the Realm's native read and the
current adopted publication of that exact Subject. Withdrawal, removal, a protected Realm ban and current Subject
concealment retire their content from the next read. The directory continues from an encrypted viewer-, Subject-,
limit- and epoch-bound key and may return a sparse page. An unpublished candidate or tombstone contributes no
Realm metadata. Existing publication projection supplies cross-home discovery coverage.

One revision at the Subject home records up to four Realm-wide discussion sources and an independent optional
official Realm designation for that Subject. Editors with current Global `context:adopt` can change the settings
through `PUT /v1/subjects/:id/community-realms/config`. Writes check the exact Subject and every newly configured
Realm's current adoption and read authority. Each command carries the observed settings revision and an idempotency
key. A stale revision refuses instead of replacing concurrent work. Editorial steering supplies the official
designation, so adopting a Subject in a Realm never creates an official designation or a feed opt-in by itself.
An official Realm need not be a discussion source. Use a Realm-wide source where the Realm is dedicated to this
Subject. A Realm with several topics contributes directly attached posts through ordinary Content indexing.

The public `GET /v1/subjects/:id/community-realms` returns a page of Realm identities, titles and both editorial
flags. Management reads return the current settings revision and disclose only currently admitted configured
identity keys, with an explicit withheld state for any other slots. Content's feed reads the dedicated sources
from the exact settings row and checks current native adoption and Realm disclosure for each selected source.
Content retains the current publication-place, inherited audience and item-level disclosure checks for feed cards.

**Cost.** Directory defaults to six and accepts at most ten returned Realms. One route-prefixed seek reads at most
`2 × limit + 1` candidate keys. Admission checks run at most four at a time. Each observed key uses one ordinary
adoption read. Realm eligibility checks the viewer and any ban in the snapshot and again after release. The title
comes from that second check. The publication and Realm head must still match the original container binding.
A dedicated source read seeks the one settings row, observes at most four Realm adoptions, and rechecks the
Subject and settings revision. It does not enumerate Realm inventory or infer a publication relation from a
native role. The mounted regression covers unauthorized writes, distinct activation and official flags, protected sources, exact retry,
stale revision and relationship withdrawal. The [Character journey](../../test/community/character-reuse-http.test.ts)
checks the same cited Subject before adoption, with two independent Realms and after withdrawal.
The [source withdrawal case](../../test/community/character-reuse-source-http.test.ts) checks that a retracted
source disappears even with projection workers paused. The [growth check](../../test/community/growth-character-reuse.test.ts)
holds the Character, first linked work and first Realm fixed as communities, inbound references, revisions,
discussion posts and reaction slots grow independently. The [concurrent editing test](../../test/community/character-edit-race-http.test.ts)
races two reviewed selections against the same Global head while guests read Global and inherited facts and the
Realm owner reads a local selection. It repeats the same decisions with 4,096 more publications and references,
counts every scheduled read and verifies the public facts after both the winner and the independent recovery.
The default case schedules 24 offers at 25 ms intervals. Set `REZICS_CHARACTER_READERSHIP=1` on its managed
Kernel check to schedule 360 offers at 10 ms intervals with equal shares for the three readings and 12 reader
permits. In that diagnostic the two writers start one third of the way through the schedule. The receipt
separates dispatch delay, completed service time, elapsed wall time, reader permit occupancy and process CPU.
Process CPU covers the test and mounted application. PostgreSQL and worker CPU remain outside that number.
The provisional 100 ms diagnostic budget is separate from public network qualification.

The growth check measures the mounted `POST /v1/pages:read` alongside current Subject detail, the first
admitted Realm and one inbound credit. Each axis adds 64, 512 and 4,096 rows after the same leading keys.
Within that axis the selected facts, language and requested window stay fixed. Completed axes stay at 4,096.
Requests, response bytes, SQL calls and examined rows must remain bounded independently of unrelated inventory.
Index blocks may grow logarithmically. The first repetition identifies the largest physical reads, including any
sequential scans at small populations.

The conflict diagnostic reports exact Character and other revision counts, publications, incoming links, events
and unresolved Realm provenance witnesses on both sides of an edit. It checks the two user projection cursors,
failed workflows and pending user work separately from scheduled maintenance. The extra Realm rows share the
Character partition by default. Repeat with `REZICS_CHARACTER_REALMS=adjacent` to put their ownership on one
different partition while retaining the same link destination and inventory. Compare the pending witnesses,
actual retries and command phases before attributing a slowdown to shared editing.

## Public Realm discovery

The Realm directory uses `GET /v1/realms/discovery?sort=all` to browse active, explicitly public
Realms that pass current anonymous Realm read authorization.
Zero-activity and newly created Realms qualify under the same disclosure rules. The directory seeks
`realm_directory_public_page` in `(route, realm_id)` order and examines at most `min(limit,20)` candidates.
The partial index includes active, explicitly public Realm rows. Protected and removed Realms do not
consume the page budget or advance the continuation.
The authenticated, encrypted continuation binds the normalized limit, last examined identity and its
partition epoch. Suppressed Realm identities are confidential even when they advance the cursor.
An expired continuation or changed partition epoch requires a first-page restart. A candidate that
loses current admission can leave a sparse or empty page with a continuation. The existing batched
anonymous Realm checks and exact head, lifecycle, address and selected-avatar revalidation own
card disclosure.

Popular ranks originally qualified public discussion starts in the previous 30 complete UTC days. Trending ranks
the previous complete UTC day; it measures recent volume. Both order count descending, then Realm ID ascending,
and omit zero. Membership, unique people, views, votes, replies, edits and reviews contribute nothing. A start
qualifies only at its original authoritative creation time: discussion thread and root available and published,
published board and active explicitly public Realm with anonymous read authority. Making private activity
public later never qualifies it. Returning from protected visibility starts a new public epoch without backfill.

The public API contract is `GET /v1/realms/discovery?sort=all|popular|trending&cursor=…&limit=…`, with the closed response
`{realms:[{realmId,address,name,description,avatar:RealmPresentationImage|null}],next:string|null}`. IDs are native routed IDs, address is the current active claim or null, name is the
current Realm title, and description collapses whitespace, trims and truncates the current summary to 160 Unicode
characters. Avatar is only the current Realm revision's selected `presentation.avatarMediaId`, resolved through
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
identically. The old signed format remains readable within its original lifetime. Counts stay exact bigint decimal
strings internally and are confidential along with suppressed identities in newly issued cursors.

Derived storage belongs on one explicit routed discovery anchor: Realm/public-epoch totals, at most 31 current day
buckets per board, native source-version deduplication, guarded pending generation, two indexed rank orders and an
indexed due frontier. Each write uses one home through the ordinary command executor under committed native source
authority, after releasing the source anchor. Retraction/restoration uses only the original contribution and its
current epoch/version. Replays and reordered delivery cannot double count or reset fences. Board invalidation
subtracts at most 31 buckets per bounded step. Only actual application or native recovery may clear its exact fence;
pending or mismatched generations never serve. Expiry consumes at most 50 indexed due keys per scheduled step on
the shared worker, at kernel authoritative time. Overdue ranks are withheld. There are no Realm, board, thread,
history or table sweeps, deployment scans or historical backfills.

Candidate reads require current anonymous Realm read authority, active public state, and current publication and source gates. Bearer privileges never widen this
check. Point reads are grouped by actual home in released per-partition snapshots; current heads, lifecycle,
publication and source gates are rechecked before serialization. Unavailable authority or deadline produces the
native error. A removed container never falls back to Global, and classification keeps its Context pointer.

**Implementation.** `discovery.ts` installs the bounded signed page reader, `discovery-projection.ts` consumes
at most 50 committed source records per step, and `discovery-expiry.ts` consumes at most 50 indexed due keys.
The [source page](./discovery-source-changes.sql) seeks and orders by the numeric generation in the
`(route, realm_id, generation)` primary key. Decimal strings carry the exact frontier between calls. The
[native pagination test](../../test/community/discovery-source.test.ts) follows 101 visibility changes across
three pages and checks every predecessor. Each source record uses its own aggregate command with at most 31
board buckets. The designated derived anchor is route 0, partition 0. Its publication epoch advances on source
epoch changes. Current and final native owner reads
use anonymous batched Access decisions and independent Realm source gates, never the requesting bearer's grants.
Original board buckets remain separate from board publication, so restoring a board never changes a start's day.
Original qualification establishes the published-board baseline until a committed board fact overrides it. Derived
settlement uses the exact caught-up native head, including initial settlement and epoch changes without gate records.
The consumer never resolves or clears source fences. It serves only an exact applied-generation match to a settled
native source head. The shared Community worker registers wake-driven catch-up and minute-scheduled due work;
continuations are durable and each history remains bounded. Old thread/bucket caches expire by exact indexed keys;
old-epoch board gates have separate bounded cleanup. Current-epoch board gates remain available without rescanning
threads. An overdue aggregate is suppressed until its indexed rollover runs.

**Producer integration.** The consumer reads the committed source log and current gate through the original
`discovery-source.ts` implementations. Content owns original qualification, source versions, guarded mutation
outcomes and exact fence recovery. The Community wake retains the producer's closed `{realmId,realmEpoch}` schema;
it only starts a committed-log read. No provisional producer declarations or alternate source coordinator remain.
The native fixture in `test/community/discovery-native.test.ts` covers the integrated path. Runtime, physical,
native worker, lifecycle-removal and growth proof remain integration obligations; compiler typing alone establishes
none of them. The focused discovery test additionally exercises ordinary Realm media upload/processing/selection,
actual native image summaries, optional source failure and retry, changed final selection and privacy, and the same
one-candidate continuation. These are source integration cases; this change makes no additional native cost or
physical-proof claim.

The adopted design evidence is [Realm discovery research](../../../../docs/research/content-realm-discovery-design.md).
Its proposed `items` envelope is superseded here by the kernel resource-plural `realms` envelope.

## Realm discovery invalidation

Realm creation, revision, address, visibility and lifecycle writes emit native events keyed by Realm ID. A direct
invalidation carries the exact Realm and original log position. Address activation can originate in the address
partition. Shared Context, avatar media, exposure and imported source-fence changes open bounded obligations.
The inverse indexes and durable frontier advance one page of Realm keys at a time and acknowledge the obligation
only after its Realm wakes commit. Search owns generation, result hydration and index acceptance.

The dependency consumer validates direct Realm wakes and completes its own history receipt in
[effect admission](../events/README.md#effect-owner-admission). A direct wake already identifies the Realm,
so it creates no dependency frontier or DBOS job for that subscriber. The wake remains in the native log for
Search and every other consumer. Existing deliveries still run their original handler. Context, media, exposure
and source-fence scopes retain their durable workflow and exact frontier. Malformed data cannot qualify.
`test/community/realm-discovery-frontier-effects.test.ts` checks two direct relay pages, a mixed replay, an
interrupted admission and an already queued delivery.

## Exact publication preparation

`GET /v1/realms/:realmId/publications/:subjectId/preparation` is private operational inspection for an existing
publisher. It returns `{preparation}` with the selected Realm/host titles and identities, the disclosed original
and current terminal Subject references, the exact native current decision or `null`, supported command destinations
and their expected head/quoted `If-Match`, and the current account/client/authentication epoch. Its operation is
`publication.prepare`, its action is actual `realm:publish`, and its resource type is `community.realm`.
Anonymous, denied and unknown selections use the same `not_found` response. Management, Context editorial power,
membership and public-read success confer no publication authority. Both ordinary Realm and host disclosure remain
required. Orphaned, removed, erased or unreadable sources cannot supply preparation.

A Realm must have a selected Context before it can adopt, withdraw or reject a Subject. Both preparation
observations require that choice. Without it, preparation returns `not_found` before Subject inspection.
Viewer actions omit `realm:publish` while the choice is absent or governance is read-only. The existing
batched Realm and head lookup supplies that restriction. Commands and cross-home intents require a
configured active Realm at authorization, including replay. They still enforce the governance lock,
current publication grant, Subject readability and exact decision head.

The resource never consults receipts, creates keys, writes state or repairs projections. `current:null` means the
selected native slot has no decision; an unavailable partition or required Subject reference is an error instead.
An existing head returns only `publicationId`, actual `adopt|withdraw|reject` and `decidedAt`, without its author,
private grants or predecessor chain. Any existing head supplies publish/replacement, withdrawal and rejection
destinations; no head supplies only creation. These are advice for the ordinary mounted commands, which still
reauthorize and enforce their existing preconditions and exact replay rules. A changed head is never a receipt.
`recovery:{requestIdentity:"unknown",replay:"original-command"}` remains explicit even when the observed verdict
matches a lost request. Preserve that request's original method, body, key and expected head for an explicit replay.

Decision: cap the serialized and retained selected publication review at 128 KiB UTF-8, project original and terminal Semantic summaries in one observation, and independently report an optional label or complete cover as unavailable when its full meaning cannot fit; never truncate attribution or legal text.

The resource keeps the selected original Subject for the native publication slot and every command, and discloses its independently readable terminal reference separately. It projects both selected identities from one bounded Semantic summary observation and returns independent label and cover outcomes for each. A hidden, rejected, erased or fenced cover never contributes its media identifier or rights metadata. Realm and host titles also use explicit available/unavailable outcomes. This is not a Subject picker, history, public shelf or a complete rendered publisher interface.

Preparation releases the Realm snapshot before Semantic's reference owner runs. The latter independently checks at
most the original and one terminal reference, then repeats those exact references with newly prepared Access
evidence. A second redirect is unsettled. Final Realm observation freshly checks publication authority, disclosure,
the exact source identities/heads/lifecycle/ownership, the selected publication decision and native home
epoch/position. Any changed binding withholds the result without retry. Each reference has its own native home
component; these are independent observations, never a global atomic snapshot. Successful reads record those actual
components through the existing session-token mechanism, without inventing a command result. Operational responses
use `Cache-Control: private, no-store` and no ETag. Public adopted-publication GET, its representation and ETag stay
unchanged; terminal decisions remain absent there.

### Operation: publication.prepare

- **Touches:** One normal registered HTTP admission and two read-only RR Realm snapshots, each with BEGIN, SET LOCAL
  statement_timeout, one native partition probe, authoritative read time, current Access verification, one exact
  preparation query and COMMIT (or ROLLBACK). Initial checks prepare `realm:publish` and `realm:read`; final checks repeat them. Each original/terminal reference round prepares `subject:read` outside
  checkout and uses Semantic's RR reference owner. The unique original/terminal Subject keys receive one released
  Semantic summary observation: active release, representative selection and summary reads by addressed home,
  Content cover metadata reads by media home, and exact source-tuple fences in chunks of 100. A changed representative
  plan releases its snapshot, prepares the newly selected key and retries under the same deadline; at most three
  summary snapshots run.
  Final summary verification repeats Access preparation and checks actual partition epoch/position observations in a
  new RR snapshot. No receipt, mutation, publication writer, HTTP subrequest or list cursor is used.
- **Bound:** Realm and publication SQL touch one Realm, its exact revision, and zero or
  one selected publication head. Reference reads probe at most two exact `(route,subject_id)` keys and their latest
  redirect rows. The presentation observation admits at most 64 requested/fallback language keys plus each unique
  Subject's original language, at most 12 representative locators and one selected edition per unique key; each
  complete cover summary uses Semantic's `CoverSummaryValueSchema` and Content's existing import contract. Each
  available title or label admits at most 4096 characters and 25 KiB encoded JSON; each complete selected cover is
  at most 12 KiB. The complete `{preparation}` response is capped at 128 KiB serialized UTF-8, including fixed
  decision/command fields. If aggregate optional details exceed that cap, the producer marks whole optional label
  or cover outcomes unavailable and preserves every remaining complete value. Summary SQL may inspect current
  selected fact rows and each metadata read batches by physical home; returned-row counts do not prove a physical
  scan bound. Access, Auth, source-fence, transaction and serialized JSON costs remain charged to their owners and
  repeated final checks.
- **Growth check:** `test/community/publication-preparation.test.ts` covers current label plus empty cover, optional
  presentation unavailability, source change during hydration, absent/adopted/terminal heads, exact replay after a
  discarded response, stale head, non-publisher management/membership, hidden/unknown Subjects and failed reference
  dependencies. `test/community/publication-preparation-projection.test.ts` covers indexed unique-id projection at
  1/10/20 supplied summaries, multibyte labels and complete credit, and whole-cover fallback. The installed receiver
  covers the same supplied populations and response byte ceiling. Controller acceptance still owns
  populated/concealed media cases, Realm/caller revocation, exact
  media-source replacement races, strict full-prefix plans and connected 256/1024/4096 growth. It must independently
  grow unrelated and selected source/identity/authority histories with fixed keys, homes and admitted byte caps, and
  capture physical rows, UTF-8/serialized bytes, transactions, preparations/evaluations, pools and registered runner
  phases for empty, denied, revoked, retry, cold-release and withheld paths. A fixture failure is zero native evidence.

## Realm home publication shelf

`GET /v1/realms/:realmId/publicationShelf` continues a window of twelve adopted heads.
A configured [Realm home](#realm-home-page) uses the same reader for its first window.

`createRealmHomePublicationReader` in `realm-home-publications.ts` composes one ordinary publication raw window
with Semantic's actual `readSubjectSummaryObservation`. Each item keeps its exact `publication` alongside its
current `summary`, including the native language choice and cover reference. The optional query fields are
`cursor`, `languages` (at most sixteen preferences) and `category`. The window size is fixed.

Without a category the response is `{items,next}`. This form accepts ordinary publication cursors issued
for the same Realm, viewer, limit of twelve and placement epoch. With a category the response is
`{category: {id,key},items,next}`. The key selects a rule on the disclosed Semantic summary.

- `characters` requires `type === 'wd:Q95074'`.
- `works` requires `type === 'schema:CreativeWork'` or `types.includes('schema:CreativeWork')`.
- `concepts` requires `type === 'skos:Concept'`.

Only current adoptions by this Realm are eligible. The released type hierarchy includes Books and
Story Arcs under Works. A Concept's scheme does not qualify as a Concept. References from a discussion,
a shared Context or adoption by a different Realm cannot put a Subject on this shelf. Reading a shelf
confers no right to follow, publish or manage. A client can show the three choices for a configured
Realm without fetching the shelves. There are no category totals or additional reads for a menu.

The reader applies the match within the selected window in publication order. An empty page can have a
continuation. The encrypted category cursor advances past the last examined head, including a concealed
Subject. It binds the exact key, Realm, viewer, limit and placement epoch. Changing the category or
switching between ordinary and category pages requires a fresh start. Discussion lists use separate cursors.
Responses use `Cache-Control: private, no-store`.

Publication selects once and releases its connection before Semantic runs. `preparePublicationPage` retains the
original Realm lifecycle/head binding and the exact selected publication heads. Its final `current()`
reprepares native Realm and Subject decisions outside the origin connection and checks those exact keys and the
original container binding. A replacement publication of the same Subject invalidates the earlier selection.
Semantic retains independent native `(partition,epoch,position)` components for every home actually read: release,
Subjects, representative editions, media and source fences. Its final check compares each component in its native
domain and rechecks disclosure. Components are neither combined into a global version nor compared across homes.
Changed evidence produces a retryable failure with the caller's original cursor; it cannot certify stale text/media.

Concealed/missing Subjects are omitted with the raw frontier retained, without refill or an unavailable-row count.
Failed hydration propagates its native failure rather than a successful empty page. An absent active Semantic
release fails preparation when summaries are needed. A window with no admitted Subjects skips Semantic
entirely and still rechecks the original Realm binding. A readable Realm without a Context returns
`{items: [], next: null}` for the ordinary list and shelf without seeking publication heads. A recognized
category requires a readable, configured Realm and its stored identity. A missing identity or inaccessible
Realm returns 404. Unknown keys and cursors for a different selection return 400. A configured shelf keeps
its identity and followers even when empty. Shelf exhaustion never certifies the complete Realm population.

### Cost

- **Touches:** One publication raw seek of at most 13 heads, up to 12 initial exact head/disclosure reads, and one
  released container observation; finalization prepares fresh native Realm/Subject Access checks, reads up to 12
  exact heads and rechecks the original container. A category request reads its one routed identity at
  selection and again at finalization. Semantic deduplicates selected identities, groups each native
  batch by home, and uses its existing maximum three representative-plan attempts. Each attempt resolves the active
  release, exact Subject/current labels, image/original-language slots, representative-edition selection, native
  media references and source fences. Preparation executes before snapshots. Final Semantic equality performs both metadata batches (`partitionReadClients` and `readPartitions`) for
  participating homes and rechecks admitted Subject/edition disclosure. Charge preparation and all three possible
  representative-plan attempts, including unsuccessful dispatched statements and failed rollback attempts. All these operations use
  the supplied Kernel pool, including Access preparation/verification and partition dispatch; there is no HTTP or
  direct membership, ban, member-count, board or presentation reader in this shelf. Nested Access membership/ban
  work remains chargeable. Native executor/Access
  retries retain their own controls and the original deadline. Empty selection skips both Semantic rounds.
  Denial conceals the source. Missing preparation, failed dependencies and changed sources propagate
  failure without another raw selection.
- **Bound:** Twelve limits selected keys, not examined rows or bytes. Publication seeks use
  `(route,realm_id,published_at,subject_id)` and exact heads `(route,realm_id,subject_id)`; Semantic uses its native
  per-home requested full keys and slot/source protocols. Source-specific histories, label-language aggregation,
  representative selection, media variants/credit and nested Access work retain their producer bounds. In
  particular the current summary port aggregates every current label language for each selected Subject: no fixed
  response/source byte or retained-memory ceiling follows from twelve keys. Source strings, JSON escaping,
  materialized rows, maps and serialization copies must be included before certifying the full home bound.
  The Semantic owner extension needed for that certification is a bounded current display-label/reference read
  with admitted UTF-8 payload/dependency limits, preserving the existing language choice and cover fields.
- **Growth check:** Focused shelf scenarios cover actual mounted native empty/populated reads, raw continuation,
  disclosure, exact-head replacement, changed source witnesses and dependency failure/retry. Physical-prefix
  evidence, all participating pool/runner costs at256/1024/4096, independent history/label/media growth and nested
  Performance review remain required for the complete home. No measured constant-work or byte ceiling is claimed
  by a small emitted page.

## Realm home page

`GET /v1/realms/{realmId}/home` mounts the closed `RealmHomePageSchema`. It returns the ordinary Realm
representation, community presentation, recent discussions, a separate publications page, and viewer actions.
Anonymous readers receive anonymous viewer state and sign-in advice. Authenticated readers receive current
Realm readability, exact membership episode and participation, and enter/manage/leave advice. Only an independently
authorized command can change membership or publication.

A discussion-only Realm carries `contextId: null` on the Realm and its presentation. Home reads its
discussion place and returns an empty publication page without selecting publications, a category or
Semantic summaries. A first Context selection changes the head and invalidates an in-flight Home read.
An explicitly selected reading schedule checks the referenced editions independently.

The initial home selects bounded recent discussions and, when configured, a publication window. It retains the admitted
Realm revision and lifecycle, native membership and owner source, and exact original publication and discussion
sources. After optional presentation and summaries hydrate, the owner reauthorizes and checks the original
observations before disclosure. Source changes produce the retryable native problem. Required permission denial
conceals the Realm; optional media, count and rules retain their existing unavailable states.
The address belongs to the Realm revision, so an address write changes the same witness as other head updates.

Native source phases release their connections before separately preparing Access or visiting another owner. One
viewer observation has two Realm snapshot rounds, with one exact membership query per authenticated round and
conditional owner-source reads for leave advice. Home and My Realms omit the separate presentation join
advice query and decision. The viewer observation still checks the exact membership episode, participation,
management and leave authority. Publication and recent discussions retain their own selected key
limits, exact currentness checks and continuation protocols. Native growth evidence remains separate from the
focused mounted behavior. The response uses `Cache-Control: private, no-store`.

## Public Realm discovery source

`realmDiscoverySource` supplies exact reads, ordered partition pages and a retained-candidate census to Search.
Each candidate is keyed by its native `(route, realm_id)`. A bounded page examines up to 100 keys and its next
key is the last examined native identity. The census includes removed and otherwise ineligible Realms. Public
hydration requires current anonymous Realm read authority, active public state, the exact Realm revision and a
settled source gate. A claimed address is included only while its native claim resolves to that Realm. A Realm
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

## Realm commands and reads

`POST /v1/realms` creates a community with a title, visibility and optional summary and votes. It always
requires `realm:create` at the platform root. The authenticated creator and idempotency key determine the
route. The first revision, Access roles, discussion and review policies, and receipt commit together.
Omit `contextId` to run the Realm without a catalogue. The Realm and settings return `contextId: null`.
There is no editorial read, Context discovery dependency or category to follow.

`PATCH /v1/realms/{realmId}` requires `realm:manage`, writable governance and the exact head in `If-Match`.
Omitting `contextId` preserves the previous choice, including null. An organizer can change the title or
address while the selected Context is unavailable. That Context keeps its identity.

The optional `appIds` list replaces the Realm's ordered launcher with up to four distinct lowercase
UUIDv4 app IDs. Send `[]` to clear it. An omitted list and an address change each retain the previous
order. The receipt binds the supplied list and order. Realm responses including `home.realm` omit an
empty selection. The revision stores only these IDs, separately from appearance and reading meetings.
The existing head seek reads them with no additional checkout or cross-service dependency.

A selection grants no permissions, access to Realm data or sign-in consent. An unresolved ID can stay
selected. Web and Auth must verify public listing availability before offering a launch. The launcher
stores no URLs, display metadata, membership or app credentials.

On either command, a supplied `contextId` must be a routed UUID for a live, readable Context. This includes
an explicit selection of Global. The command checks the anchor and `context:read` on the same trusted
attempt as its primary authorization, before Realm checkout and on every retry. The earlier evidence
deadline bounds both checks. Null and malformed input are invalid. A missing or denied selection fails
without a write. The first selection creates all three [shelf identities](#realm-home-publication-shelf)
in the transaction that installs the new head. Each ID uses the Realm's route, the Realm ID and
`realm-category:<key>`, preserving the original Characters address. Renames and later Context selections
retain the identities and their followers. A configured Realm cannot clear its choice. Configuration
alone grants no publication authority and adopts no Subject.

PostgreSQL binds the routed Realm, revision, visibility and choice in one deferred foreign key. Its generated
array keys compare even when both choices are null. Realm identity and creation provenance are immutable.
Revisions are append-only. Titles accept 1–1024 Unicode characters and summaries at most 4096. Address and
metadata changes share a revision head. A retry with the same actor, key and operands reuses the receipt
after current authorization. HTTP returns the representation only while that revision is still current.

`PUT /v1/realms/{realmId}/address` requires `realm:manage`, writable governance, `If-Match` and `Idempotency-Key`.
It uses Access's ASCII handle normalization. A live or reserved account handle blocks an address unless the claimant
owns that account or its organization. The address partition records a pending claim, the Realm partition compares
and advances the revision head, and the address partition activates the claim. The command reserves the prior address
for 30 days. Pending claims expire after 30 minutes. Each step is separately receipted so a retry can resume using
the original operands and current Realm authorization. The address registry stores the Realm UUID directly.

`GET /v1/realmAddresses/{address}` resolves an active claim, then checks ordinary `realm:read` and matches the
Realm's current address to the resolved name. Missing, stale, protected and removed destinations are concealed from
callers without current readership. A Realm with a claimed address still uses the same UUID for following,
publishing, membership, reports and settings.

`community.realm.owner` and `community.realm.moderator` grant `realm:read`, `realm:restore`, `realm:ban`,
`realm:publish` and `moderation:takedown`. Owners also have `realm:manage` and `access:grant`.
Publishing a Subject requires a configured catalogue in addition to publication authority.
The takedown action applies to threads and posts in that Realm. The standing role grants
active accounts `realm:participate`; `community.realm.member` grants both `realm:read`
and `realm:participate` through the Realm's `member` group. `realmReadEligibility`
supplies public read eligibility only while the current Realm is public.
`readRealm(deps, actor, realmId, { deadline })` performs the head read inside that
eligibility verification at Access's authoritative T. A protected Realm requires a
native `realm:read` grant; denied and missing reads both return null.

The native `realmReadEligibility` and `realmParticipationAnchor` callbacks supply optional
`ResourceEligibilityOptions.work` producers to the existing Access/Source ledger. Realm preparation reserves its
exact container binding read and pool wait. Verification reserves the current Realm and head, the current binding
and at most two protected-read ban probes for the actor and delegating principal. Public Realms do not dispatch
the ban plan. Participation preparation constructs identity data without I/O, and verification dispatches one
native Realm read. The SQL and schema derivations are adjacent in `eligibility-access-work.ts`.

These declarations admit work only. Every verification still uses Access's supplied
authoritative T, current lifecycle/head/binding comparisons and ordinary grant and
denial formula. Receipts belong to one callback context/result and charge dispatched
plan bounds even on empty results; successful receipts release only undispatched
branches, unused projection bytes and unused empty seeks. Failure or timeout retains the full envelope.
No membership, actor, authentication, scope or general formula accounting is supplied
by these resource callbacks; those remain Access's independent producers. Unsupported
identity/time variants have no bound and are refused before callback IO. Focused
callback admission coverage lives in `test/community/eligibility-access-work.test.ts`.

The `community.realm` resource in `POST /v1/viewerActions` checks the same protected-read veto.
A ban covering either the actor or the delegating principal at the batch instant removes the protected
Realm key before Access projects operations. Its result is the same per-resource `not_found` as a
missing Realm, even with an independent grant or pending membership removal. Public reads retain their
ordinary floor. The single batch statement checks up to 100 exact Realm heads and at most two temporal
ban keys per Realm. Its work envelope includes each negative probe and the two account IDs once per batch.
Read-only governance suppresses `realm:manage` advice, including settings and address changes, as well
as `realm:publish`. An independently authorized settings read still reports its read-only snapshot.

`createRealmParticipationCheck({ pool, access })` checks `realm:participate` and the
independent `realm:read` anchor at one T. The read anchor ensures that the standing
participation grant cannot expose a protected Realm to a non-member. The
`GET /v1/realms/{realmId}/participation` route returns 204 when both checks pass, 403
when a readable Realm denies participation and the ordinary 404 when the Realm cannot
be read. A `realm_ban` denial applies to `realm:participate` even when the Realm is public.

`ensureRealmMemberGrant(tx, { realmId })` installs the identity role grant for the Realm's
`member` group only while that Realm is protected. It is idempotent and requires the
current command to target that exact Realm. `updateRealm` calls it after moving the head
when the new visibility is protected, in the same transaction as `realm.updated`.

A protected join mints its command time before restoring current consent. A competing
join with a later time can install the shared group role first. On the first collision
with the exact role interval or open key during that installation, the command rolls
back and starts a new attempt at a fresh time under its original deadline. The retry
must restore the initiator, authorize the operation, and verify the ban, reservation
and transition proof again. A second conflict or lost authority refuses publication.
[Membership checks](../../test/community/membership.test.ts) exercise reverse commit
order, consent loss, a future interval and exact receipt replay.

The native membership `roleReader.work` and `roleReader.batchWork` implement Access's
optional six-axis work producer contract at the existing role SQL dispatches. They
support routed pairs at finite ISO instants; batch supports unique pairs for at most
two human accounts, each within the existing membership inverse limit. Other shapes
return an unknown bound, so metered Access refuses before invoking the callback.
An empty batch has no native dispatch; a missing Realm still charges the dispatched
plan and its empty seek. The adjacent derivation in `membership-access-work.ts` bounds
native anchor probes, finite relational intermediates and the closed parameter/range
projection. Native rows retain their dispatch charge even when no proof is returned;
completed receipts use the actual native projection bytes and empty-seek evidence.

Receipts belong to one exact callback context and returned object, are consumed once,
and contain no permission or retained client. Each metered invocation needs a fresh
context object, including calls at the same T; reuse is unknown before dispatch.
Ordinary callers retain their existing input and result behavior. The content worker's
existing lazy wrapper forwards the original producers by identity after Access is
constructed, without a pool read or an eager membership factory. Absent configuration
provides no producer. Focused accounting and forwarding cases live in
`test/community/membership-access-work.test.ts`; native physical growth proof remains
with the existing membership acceptance.

When Accounts reuses the current live membership reservation for another join or
owner add, publication confirms the exact current membership by its open-key index
and records the fresh transition proof without changing the interval or emitting
another membership event. A different reservation does not satisfy the operation.
Authorization and the current-ban check still apply.

`PUT /v1/realms/{realmId}/bans/{accountId}` opens a Realm-owned ban record and
`realm_ban` identity denials for `realm:join` and `realm:participate` at the command's T.
An optional `expiresAt` is an absolute UTC timestamp with milliseconds and must be strictly after T.
The record and both denials share `[T, expiresAt)`. Omitting the end leaves the episode indefinite.
The response returns the original episode's end or `null`, including on receipt replay.
`banAccount` requires `realm:ban` on that Realm. Owners and moderators carry that action.
A target holding the Realm's owner or moderator resource role is refused with 409 and
must have the role removed first. Removal acceptance and delayed publication repeat this
guard at their own authoritative T, so a role granted while removal is queued protects
the current membership. From T, a protected Realm's read eligibility checks
one indexed current-ban key for the actor and, when delegated, the principal, in one
statement in its own partition, and refuses every grant if either account is banned.
The Realm, carried Realm ID, boards, threads, posts and publications are hidden
even while removal is pending or an independent read grant remains. Public reads still
answer exactly as for an anonymous reader. A read identity denial would also veto public
eligibility, so protected reads consult the ban record instead. Self-join checks Realm visibility first and returns
`404 not_found` for a concealed protected Realm. A banned self-join on a readable public Realm and an authorized
owner's add of a banned target return `403 forbidden`. Join and add-member acceptance and membership publication
refuse a currently banned target without writing an operation, membership, grant or follow. At the scheduled end or
after an early unban, the Realm's ordinary admission rules apply. Exact protection and admission reads use the
same half-open interval at authoritative T. Expiry needs no worker and does not restore membership or issue grants.
An existing member is removed by Accounts' native leave workflow: publish closes the
Realm interval before release clears the account's inverse slot and any membership-created
follow of the Realm in the same account-partition command. Explicit and Library follows
retain their existing intent. The join step checks its exact inverse reservation before
creating a follow, so delayed delivery cannot recreate an edge for the removed reservation.
The workflow is keyed by the ban. It may still finish against its original reservation after expiry or early unban.
Its operation commits the moderator as initiator (see Durable initiators
below), and each step needs that moderator's own `realm:ban` on the Realm; the member's
permission is irrelevant. A non-member starts no workflow. Retrying a receipted
ban resumes enqueueing with the same durable key.

`DELETE /v1/realms/{realmId}/bans/{accountId}` requires the same action and ends both
denials in the record's transaction. Both mutations use `Idempotency-Key`. An elapsed episode is retained as
history and never emits an unban event. Management confirms the admitted opening transaction UUID as
`expectedEpisode`. A different or elapsed episode returns conflict before either denial changes. The same
committed exact request replays its receipt, and independent API callers may omit the episode for an
account-current DELETE. Unban never
restores membership. Independent grants remain intact and become readable on the next
request with the original bearer, without rejoining or regranting.
`GET /v1/realms/{realmId}/bans` requires `realm:ban` and returns
current records with their expiry. Finite episodes come first, by earliest end and then Account ID, followed by
indefinite episodes ordered by Account ID. Its review envelope is described below. A record's `actor` is null once the moderator's account is erased. Denials stay on the Realm; content writes must check
Realm participation directly, and public reads remain open.

The Realm home exposes Realm ban management through these native endpoints. Its personal current-ban list
is also the current `realm:ban` authority check, independent of membership or cached role labels. Each page
requests 20 records and keeps the native continuation; unavailable or denied reads never become empty lists.
The ban response's non-null `workflowId` means removal was queued, not completed. The list supplies no removal
completion status, so refreshing it cannot prove settlement. Unban permits later admission under the Realm's
ordinary rules without restoring membership or changing follows; existing removal work may still be pending.
A role-conflict response asks for genuine owner/moderator role removal before another ban attempt.

### Current ban review page

`listBans` remains the producer for `GET /v1/realms/{realmId}/bans`. Existing `items` and `next` consumers keep
the native record fields and the nullable `expiresAt`. The unban advice carries the immutable opening
transaction UUID of the observed ban. `account` and `moderator` present only Accounts' current bounded public identity
projection. A concealed/deleted/missing identity has the label `Account`, the operational account key and no
link; the ban remains visible. A native null actor stays null, including after moderator erasure. No biography,
operator identity, authentication state, private profile or former handle enters presentation. Accounts continues
to decide disclosure; Realm moderation never broadens its public identity projection.

Decision: `selectedAccountId` is an optional exact current observation independent of list continuation; context
requires ordinary Realm readership, and a changed observation withholds the whole page for exact retry.

The default limit is 20, maximum 100. `selected` is `not-requested`, `current` with the actual current ban, or
`absent` with the exact account key and its permitted presentation. Absence is operational absence after native
ban admission, including after unban. The effective instant and internal transaction identity qualify the current
episode; expiry or replacement during hydration cannot substitute a new reason or moderator. The finite seek
starts above the observation time in `realm_ban_expiry`; the separate indefinite seek uses `realm_ban_current`.
There is no receipt/history lookup. The selection does not enter cursor binding and never moves the raw window or `next`. Continuations bind
Realm, limit, viewer, client, delegation, authentication epoch, native partition epoch and Realm lifecycle
and source epochs. Invalid or stale cursors retain the native typed errors. Retry uses exactly the same cursor and
selected key; an explicit restart omits the cursor. No count is inferred from exhaustion.

`viewer.unban` identifies `realm.unban`, its actual `realm:ban` action and Realm resource. Its viewer binding
includes account, client, delegation and authentication epoch. Each row's `unban` identifies that exact account
and observed effective instant for confirmation. This advice is a current observation, never a permission token
or optimistic mutation. The existing command always reauthorizes. A failed required read returns a native error,
never a successful empty page or uncertain permission. `removal.state:unavailable` explicitly means this read
cannot establish workflow completion; the ban receipt remains the only existing workflow-reference disclosure.
Unban restores neither membership nor grants. Reading never retries a write or generates an idempotency key.

`context` is `available` with the Realm title only when ordinary readership permits it, or `concealed`. Source failure withholds the page. Realm lifecycle and heads, raw page including
lookahead, optional exact selection, caller standing/session epoch, permitted identities and ordinary read
observations are checked again after hydration. Empty pages use the same final protocol. Preparation releases
all foreign homes before Realm checkout. This is a sequence of current native observations across homes, not an
atomic cross-home snapshot. A later command still needs a new inspection and its normal native admission.

The existing Web reader/control and its caller lifetime retain list, selected-write uncertainty and cursor
recovery. `ban-review-page-schemas.ts` owns the mounted `realm.bans` response/query and exports
`BanReviewPage`, `BanReviewPageItem`, `BanReviewIdentity` and `BanReviewPageQuery`. Installed client delivery
must carry this mounted declaration through the normal generator; these source exports alone do not publish
the installed contract. `test/community/ban-review-page.test.ts` covers populated, erased identity, empty/current
absence, unavailable and intervening change outcomes. Rendered review belongs to the existing Web owner.
The private-name fallback reference is `legacy-final:apps/web/features/realm/roster.ts`; refusal/exact receipt
references are `legacy-final:apps/web/features/realm-appeal/{ban-read,reading}.ts`. The other behavior reference
is `apps/web/features/realms/{realm-members.tsx,data/membership-preconditions.ts}` in the older Rezics checkout.
These supply user behavior only; current native commands retain authority.

Publication uses the normal native generator; consumers derive the response and query from the installed `realm.bans` route, rather than maintaining a forked DTO.

#### Cost: current ban selection and inspection

- Touches: each successful read retains its initial and final Realm/host source, raw window, optional exact
  selected episode and caller state through both observation rounds. Two Realm snapshots each run BEGIN/COMMIT;
  a failed snapshot charges its dispatched reads and ROLLBACK/release. Four native read-time preparations cover
  the initial/final Realm checks and two optional context rounds; `releaseOperationalTime` removes only a WeakMap
  entry and executes zero SQL. Six independent Access checks prepare fresh clock/deadline and candidate state,
  then evaluate their native formulae. The mounted x-rate-limit stage costs one counter statement. The GET does
  not invoke a worker, receipt lookup, command fence or membership writer; only the separate ban/unban command
  charges its actual registered runner and removal phases.
- Bound: with page limit p<=100 and selection flag s in {0,1}, the reader statement expression is
  `34+2s+2I+b1+b2+sum_i(3+d_i+k_i+V_i)` across six Access checks. Here I is the actual count of distinct routed
  identity queries over global chunks of at most 100 keys in each of two rounds; b1 and b2 are the protected
  delegated-ban probes in the two context rounds; d<=1, k<=2 and V<=1000k are the admitted assignment, inverse
  and matching-group proof work for each check. The maximal admitted expression is 12,478 reader statements,
  source-derived rather than a measured ceiling. Mounted SQL adds the one rate counter and actual authentication
  reads (one Account read, or three statements when `requested_by` is present), with JWKS/network and serialization
  bytes retained separately. Each raw round examines at most p+1 current keys and p+1 exact temporal payload
  keys, plus the optional selected pair; both rounds together are 2(p+1+s) pairs, independent of closed history.
  Payload reason admits 1024 Unicode scalars (4096 UTF-8 or 6146 escaped JSON-string bytes), and the cursor admits
  4096 wire bytes. The reader compares the whole raw window and never fills from history or retries a command.
- Growth check: `test/community/ban-review-page.test.ts` pins mounted bounds and readback; native physical
  selection plans and independent retained-history growth are in `test/community/ban-review-page-growth.test.ts`.

Decision: create production Auth with the captured Auth pool before its handler is constructed; each cold growth request receives a fresh verifier/cache.

#### Cost: ban identities and currentness

- Touches: each of two real `readPublicIdentities` rounds materializes the exact routed current identities for
  the page, lookahead and optional selection. The keys are split into global chunks of at most 100, so one route
  can occur in multiple chunks. Two caller-state reads retain the full Account/session observations; both Access
  rounds retain delegation, assignments, grants, roles, fences and group proofs. The native Auth verifier and its
  database use the pool supplied when the fixture constructs the handler; the growth fixture captures that pool
  through a second `GrowthDatabase` around the same awaited request. Each database is catalog-validated alone,
  then foreground costs are added per invocation before repetition summaries. No broad account lookup, profile
  history scan, membership reader or workflow-status probe is added.
- Bound: before deduplication u<=2p+2<=202; for each observation round, I is the sum of distinct routes present
  in each actual global chunk and I<=u. Thus identity SQL is 2I across both rounds, not the sum of per-home
  ceilings. Each full dependency row admits 26,624 JSON UTF-8 bytes; two retained rows per key cost at most
  2u*26,624 = 10,756,096 bytes before route maps, canonical copies and final projection. Output omits
  authentication/operator fields. Bound every copied display name, handle, label, repeated moderator and reason
  at source limits; JSON escaping is included. The 12 MiB response cap applies after materialization and does not
  cap peak allocation. Keep cumulative dependency, map/canonical, serialized response and wire bytes as separate
  terms, including the permitted full Realm observations and cold JWKS response; do not infer them from
  `responseBytes` alone.
- Growth check: `test/community/ban-review-page.test.ts` uses native Accounts and failure/change barriers;
  `test/community/ban-review-page-growth.test.ts` fixes represented homes and text while growing unrelated and
  historical bans, unrelated native identities and closed authority intervals. It captures the production Auth
  pool around the same awaited mounted request, validates each database catalog separately, adds both captures
  before repetition summaries, and retains database, serialized HTTP and cold JWKS byte costs. The installed
  identity producer reads the current Account key directly; it does not traverse former profile or handle history.
  All native identity and authority plans retain missing-plan refusal.

#### Optional context cost

Each of two context observations prepares and verifies ordinary Realm readership, compares current lifecycle and
head, then loads the exact title if admitted. The existing protected-ban probes use at most two fixed accounts.
The optional response carries one title of at most 1,024 Unicode characters, subject to the existing response byte
budget. The final moderation page retains its original selection and withholds a changed witness. Native growth
and persona coverage belong to `test/community/ban-review-page*.test.ts`.

## Realm ownership continuity

Access owns explicit owner roles, the last-holder leave guard, candidate ordering and erasure succession.
Self-leave acceptance in `join.ts` first completes ordinary full Access admission, then locks the native Realm
ownership source in its existing command effect. At that command's authoritative time, `resourceRoleHeld` probes
the admitted actor's direct `community.realm.owner` key solely to select `assertRealmOwnerMayLeave`. This data
never authorizes the action. Non-owners retain ordinary leave; an explicit owner needs another current open-ended
explicit owner. A scheduled expiring owner, an inferred administrator or action copies cannot supply continuity.
The existing `createRealmMembership.publish` writer repeats this sequence before a new self-leave close, under
its current restored initiator admission and its own command time. Authenticated legacy self-leave uses the same
boundary; moderator removal and account erasure keep their independent native obligations. Receipt replays still
reauthorize first and return the committed result without performing the new-effect guard again.

The native ownership error is preserved through `communityProblem` for the central HTTP mapper. Access owns the
required `RealmLastOwnerError extends ResourceAccessWriteDeniedError` export from `access/realm-ownership.ts`
and the central `PROBLEMS.realm_last_owner` definition/mapping. Those declarations are absent in this base:
the existing guard refuses generically until Access delivers them. The leave response schema binds the original
catalogue's discriminator when present, retaining the old conflict alternative without duplicating the catalogue
or manufacturing an error. The required specific response is HTTP 409, code `realm_last_owner`, title
`Realm Ownership Transfer Required`, type `https://rezics.com/problems/realm_last_owner`, `retryable:false`,
`effect_status:not_applied` and the standard `request_id`, with no owner, grant or evidence extensions. Missing
source/target, denial and source unavailability retain native generic errors. This source binding and compiler
typing do not establish native acceptance or delivery of the missing HTTP producer.

Recovery uses the existing `/access/{resourceId}` interface to grant another eligible native owner before retrying
leave. There is no delivered HTTP/UI for the native `createGrantCommands.transferRealmOwner` helper, and leave
never grants or transfers ownership automatically. Focused native outcomes are in `test/community/owner-leave.test.ts`;
the original membership and transition acceptance remains required at integration.

Per new self-leave effect, acceptance and publication each add one exact native initialization-row lock and one
direct owner-key probe. Only an explicit owner adds the guard's repeated lock of that same row and its one native
statement containing two indexed EXISTS probes (target and one open-ended remaining owner). Thus a non-owner
adds two statements and an owner four, each with constant result rows and logarithmic indexed key work. There is
no count, scan, membership expansion or additional command. Existing SERIALIZABLE retries retain the source lock
through commit and recheck concurrent grant changes; receipt returns add none of this work.

Content does not infer ownership from membership, Global grants or unavailable candidate evidence. Succession is
Realm-only. A successor's native grant and the Realm resource's returned owned-or-orphaned decision must commit
in the same Realm-home transaction. The account-erasure participant remains the sole orchestrator and ACK writer;
a Content transaction result alone never acknowledges account erasure.

The existing Realm identity stores `ownership_state`, `orphaned_at` and `claim_eligible_at`, independently of its
classification Context and Global subject identity. Orphaning keeps ordinary public/authorized reads and discussion
participation. `RealmView` exposes `ownershipState`, `orphanedAt`, `claimEligibleAt` and `governanceReadOnly`.
`realmGovernanceAuthorization` consumes existing Access admission and locks the current native Realm/head before
receipt replay or mutation. An orphaned Realm keeps its metadata, vote configuration and publications
read-only even for an independently granted or Global actor. The check never grants an action or changes a role.
The locked identity serializes governance against the actual succession transaction and preserves removal's
separate lifecycle check.

`requestRealmClaim(deps, actor, realmId, { idempotencyKey, deadline })` uses ordinary `realm:participate` admission and an
independent current `realm:read` check. It accepts only an orphan whose original `orphaned_at + 720 hours` has
elapsed at authoritative command time. The database preserves that deadline during orphan retries. A native
request is unique per Realm, original orphan instant and requester. While it is pending, a fresh idempotency key
returns the same request without another event. A withdrawn request remains the one request for that episode.
A new request can be submitted during a later orphan episode after its own original waiting period.
A successful request returns `pending`. Approval requires a genuine platform decision establishing a native Access owner.

`POST /v1/realms/{realmId}/claimRequests` mounts this command as `realm.claim_request`, using the existing
`realm:participate` action and its independent read admission. It requires an account, `Idempotency-Key` and a
strictly empty JSON object. A 202 response is the native `RealmClaimRequest` directly: `realmId`, `requestId`,
`state: 'pending'`, `orphanedAt`, `claimEligibleAt` and `requestedAt`, with UTC date-time strings. The ordinary
command deadline, receipt/session transport and problem responses apply. This operational route introduces no
resource-grant declaration. A 409 requires a current-source refresh; it does not shorten or restart the original
waiting period. Approval remains a separate platform authority and is not exposed by this request route.

`readOwnRealmClaim({pool, access, clock?}, actor, {realmId, requestId?}, {deadline})` in
`realm-claim-status.ts` returns `RealmClaimStatus | null`. The closed status contains `realmId`, `requestId`,
`state: 'pending' | 'approved' | 'withdrawn'`, the stored original `orphanedAt` and `requestedAt`, nullable
`approvedAt`, and `currentEpisode`. A withdrawn result also carries the original `withdrawnAt`.
Dates are normalized to UTC ISO only for disclosure. Episode identity retains native precision.
The actual authenticated account must equal the stored claimant. Current ordinary `realm:read`,
`realm:participate` admission apply before the request read and again before disclosure.
Removed, hidden or denied containers return 404; unavailable native authority remains a typed failure.

`GET /v1/realms/{realmId}/claimRequests/mine` reads only the current native orphan episode's exact
`(route, realm_id, orphaned_at, account_id)` key. A null `claimRequest` means known point absence after current
admission, including an active Realm with no current orphan episode. The static route precedes
`GET /v1/realms/{realmId}/claimRequests/{requestId}`, which returns the claimant's exact `claimRequest`.
Both results include current Realm continuity and new-claim advice. Missing, unrelated and unreadable receipts
share 404. Neither route lists history.
An obsolete receipt can have `currentEpisode: false`; approved is an original request fact,
never current ownership or management authority. These reads neither reset the thirty-day clock nor resubmit.
Accounts retains sole approval authority, source locking and account-erasure disposition remain unchanged, and
the read adds no durable payload, event or locator.

Each read uses one locating snapshot and two admitted snapshots, each with one native partition key, one
active Realm binding and one continuity key. Each admitted snapshot starts with one request point read
using the existing `(route, realm_id, request_id)` primary key or `(route, realm_id, orphaned_at, account_id)`
unique key. Exact readback of an older request can also read the current unique key for request advice.
Each admission prepares three ordinary Access decisions on released anchors and evaluates them at one native read time. Final disclosure repeats both source and authority; changed bindings, episode or receipt return
typed unavailability. Rows and statements are constant, with logarithmic indexed key work plus bounded native
Access work. No history, account-wide enumeration or new index is needed. Focused native outcomes live in
`test/community/realm-claim-status.test.ts`; physical, growth, replay and erasure proof remains deferred.

The approval source is `lockRealmClaimApprovalSource(tx, {realmId, requestId})`. It locks the actual current
Realm/head and exact routed `realm_claim_request`, retaining the original `orphaned_at`, `claim_eligible_at`,
`account_id` and `requested_at`. Only an active, pending, same-episode request after the original 720-hour deadline
qualifies at the native command time. Private object identity binds the frozen source to this exact live transaction;
copying its fields or carrying it to another command does not carry source custody. Missing rows return null;
stale, premature or replaced sources conflict. `applyRealmClaimApproval` rechecks those locks and the claimant's
real native owner role through Access's `resourceRoleHeld`, then clears the Realm orphan fields and marks this
request `approved` with command-time `approved_at` in that same transaction. It returns the original orphan instant.
It writes no Access grants and exposes no second approval command.

`POST /v1/realms/{realmId}/claimRequests/{requestId}:approve` delegates to Accounts' sole `approveRealmClaim`
command and returns `{claim:{realmId,requestId,claimantAccountId,state:'owned',orphanedAt,approvedAt}}`.
The delivered Accounts command checks current DIRECT Global `realm:approve_claim` before receipt replay, prepares
current claimant admission and writes the real owner grant. Source locking belongs to the new effect after receipt handling, allowing
a successful replay after its own state change. Resource-only event payloads do not remove actor, principal or
claimant custody: the native command owner must declare their actual associations through shared-history facilities.
The route consumes its exact public approval result directly; it does not invent command metadata or a second
approval operation. No role gains approval or restoration actions through this seam.

### Claimant withdrawal

`POST /v1/realms/{realmId}/claimRequests/{requestId}:withdraw` uses the authenticated claimant's existing
`realm:participate`, current Realm read admission before receipt replay. It accepts
an `Idempotency-Key` and no request body. It locks the same native Realm/head and exact routed request as
approval, in that order. It can transition only this claimant's pending request in the still-current orphan
episode. A foreign or missing request is concealed as 404. Approval, withdrawal with another key, or episode
replacement makes the attempted edit conflict. An authorized matching retry returns the original withdrawal
receipt, including the original request and episode identifiers and authoritative withdrawal time.

The transition writes one terminal state and its outbox event. Its receipt and event attach the claimant
and actual command identities through shared History. Realm ownership and Access grants keep their current values. Pending review no longer includes the request, and reviewer inspection keeps its existing projection.
Claimant `mine` and exact reads retain the withdrawn receipt under the existing admission and erasure policy.
The fresh request stays blocked for the original episode, including after refresh. The effect uses fixed Realm,
host and request points, one conditional write and the existing bounded receipt and event bundle.

### Ownership succession

`lockRealmOwnershipSource(tx, realmId)` locks the existing continuity fields, including a removed Realm for mechanical
cleanup. `applyRealmOwnershipSuccession(tx, source, erasedAccountId)` itself calls Accounts'
`readAppliedRealmErasureSuccession(tx,{realmId,accountId})`; no caller decision, timestamp or structural proof is
accepted. Accounts owns verification of the actual applied erasure root, tombstone, candidate, grant and source
binding. A missing applied result remains unavailable. The state update preserves an existing orphan episode at
PostgreSQL timestamp precision and verifies the exact 720-hour relation. A newly orphaned instant comes from the
original immutable Access erasure root; a genuine successor grant returns owned state with null orphan fields.
`eraseAccountRealmOwnership` in the existing membership-erasure module consumes the delivered Accounts
`createRealmOwnershipCommands` constructor. Its native `erasureSuccessionAuthorization` prepares and releases the
immutable account root before Realm checkout; the body calls `applyErasureSuccession(tx)`, which invokes this
Content state port before returning in the same writer. The exact native `readAppliedRealmErasureSuccession`
implementation replaces the provisional reader. Pending results retain the membership producer's owner locator;
terminal replay returns the original operation without minting a new applied proof or resetting the orphan episode.
The delivered `member_locator` schema and native projector feed the default Community membership page.
The registered participant supplies installed worker Access, its trusted clock and one finite page deadline;
the page composes this segment before membership cleanup and locator retirement. Pending segments retain their
locator, skip ordinary membership cleanup and resume through the existing bounded coordinator and cursor wrap.
Ordinary non-owner memberships require Accounts' exact owner-at-root or durable-replay qualification before
deciding whether to call the segment. The required constructor port is
`qualifyErasureSuccession({resource,accountId},{deadline}): Promise<'owner-or-replay'|'not-owner'>`.
It must read the committed erasure root, release account checkout before Realm checkout, and throw on unavailable
sources; its result is selection only and never replaces native command authorization. It matches durable replay
to the same root as the exact owner interval. Decision: only a qualified non-owner takes ordinary cleanup; missing
root or role evidence fails closed and retains the locator, and authorization denial is never non-ownership.
`account_erasure_progress` is orchestration only; neither role loss nor a final ACK supplies succession authority.
The existing Community participant remains the sole coordinator and ACK writer. Native default-path readiness still
requires executed registered-path acceptance; authored composition alone does not establish it. Domain ownership
and the Cost budgets below remain unchanged and unmeasured here.

Claim requests are held in the Realm home. A request point touches one native identity/head, one full requester
key and a bounded receipt/event bundle, without enumerating members, requests or grants. The claim-requested
event extends the existing party locator: it point-reads the full Realm/request key, releases that connection,
then registers requester custody in the account home under the existing erasure fence. The existing Community
records eraser deletes the exact request under the committed account-erasure obligation. A late event uses the
same eraser and resolves its existing late-item obligation; replay reads current attribution and cannot recreate
a deleted request or locator. The account-erasure participant remains the sole ACK writer.

## Realm transition publication proof

Decision: native Realm membership fixtures sign in with the registered email and password, then use the registered Auth callback with S256 PKCE, state, nonce, resource and materialized consent; they verify the session cookie before authorization.

Every positive native membership publication requires the fresh Access transition returned by inverse reservation.
Stable reservation and transition generation are separate. Under the Realm row lock the transaction writes
membership (or confirms the same live reservation), its native receipt response and an immutable
`realm_membership_proof` keyed by Realm, member and generation. The receipt binds the original operation, generation,
stable reservation, outcome and publication transaction. Publication, cancellation and terminalization name the exact
receipt storage key selected by the command executor. `authority.readTransition(client, transition)` returns
`RealmMembershipProof | null` only for this exact committed source. A closed or unrelated generation cannot publish;
a queued old writer encounters the already committed proof slot and refuses. Raw native receipt replay retains its
original digest and result.

`cancel(transition, key)` is an exact mechanical compensation command. It serializes against publication and returns
its committed publication if publication won; otherwise it commits immutable cancellation. An existing live member
is never erased to manufacture terminal absence. Ordinary `terminalize` and terminal inverse release keep their
existing authoritative rules. Cancellation consumption retains the inverse; compensation must separately commit
ordinary absence-only terminalization before terminal release. When supplied its exact generation, ordinary
terminalization also records its cancellation proof in that same transaction. The shared Accounts workflow releases
the source checkout before consuming proof on the account anchor. Publication retains the membership and inverse.

The deployment-only `certifyLegacy(transition, key)` requires adopted stable provenance under the stopped-old-writer
barrier. It certifies an exact native live or terminal source receipt, not a missing source. The normal Accounts host
registers its bounded, persisted coordinator; see [Access's transition protocol](../access/README.md#realm-transition-coordination-and-deletion-entry).
Both migrations are required before new writers start. New-generation source proofs name the full native receipt
primary key. Legacy certification instead has only its old source transaction identity; Core currently lacks a
bounded lookup for that identity. Legacy reconciliation must not be deployed until the Core owner supplies that
lookup. Transition migrations do not alter Core receipt machinery. Source proofs remain physical-custody obligations
pending real erasure producers; this protocol supplies deletion entry, not participant completion.

Cost: one active Realm lock, current membership/ban/authorization probes, one generation proof and exact receipt
binding per publication/cancellation; constant rows/statements/output with logarithmic index blocks. The native
64/512/4096 growth series in `test/access/growth-realm-membership-transition.test.ts` includes the shared workflow,
Access consumers, source proofs, transaction controls and DBOS work.

Decision: the measured Community growth fixture runs Accounts' existing reserve, recovery, publication and exact
finalization ports with the returned current transition. Publication proofs bind the command executor's selected
receipt storage key, so source acknowledgement reads the receipt under the same dedicated ring.

## Realm participation and following

The Realm home exposes membership and following as independent actions. Public self-join and manager add-member
return `202 { workflowId }`. Protected Realms require manager admission via `POST /v1/realms/{realmId}/members`.
The durable join step can add the corresponding Realm follow. An explicit unfollow takes precedence over an
implied follow when a later join settles. Leaving or manager removal preserves the existing follow. A ban can remove a membership-implied follow without altering an explicit follow.
Roles alone create neither membership nor a My Realms entry.

The first protected joins can reach publication in reverse permission-time order. A losing first installation
of the shared member role retries the whole command once on its exact grant constraint, under the original
deadline. The retry restores current initiator consent, membership, grants and ban checks. A persistent conflict
or revoked permission still refuses publication. Ban publication and its receipt replay pass the actual Realm
and publication transaction to [Accounts](../access/README.md#membership-work) for follow cleanup.
[Native role races](../../test/community/membership.test.ts) and
[protected membership visits](../../test/community/membership-publication-authority.test.ts) exercise the grant,
terminal release, replay and independent explicit follow.

After accepted self-join or leave, Web refreshes `GET /v1/realms/{realmId}/members/me` and
`GET /v1/realms/{realmId}/participation` at most four times per refresh. An unsettled result retains a pending
state and a manual read retry. Settlement refreshes My Realms and the independent Realm follow read.
Following uses `GET/PUT/DELETE /v1/follows/{realmId}` through Library.

## My Realms current inventory

`GET /v1/me/realms` (`account.realms`) retains the account inverse, page20, scan-page20,
raw80 budget and account/operation/partition-epoch cursor. A raw key is consumed only after its
Realm-home confirmation succeeds. Selection snapshots release before native Realm observations;
no account transaction covers another home's calls. The final observation compares the exact
reservation, membership publication transaction and interval, Realm revision/lifecycle and partition epoch.
A changed selected source returns `transaction_retry_exhausted`; the client retries the same cursor.
Registration and legacy-cut completeness use Accounts' `requireMembershipInverseReady`, including
empty pages, rather than treating an empty inverse as readiness.

Decision: omit concealed memberships after bounded selection, consistent with the ordinary own-membership
read; never refill the disclosed page or retain its previously readable name or presentation.

Each disclosed item retains `realmId`, `name`, `role: member` and adds a closed `current` projection:
description, optional avatar/banner, Realm destination, current membership
start and independently checked participation. Realm entry uses `readRealm` with its real resource eligibility.
Presentation uses `readCommunityPresentations`, grouped by native partition, including that owner's source and
optional media checks. An optional absent image is `none`; an unavailable optional producer is `unavailable`.
Operational errors fail the page and preserve the caller's continuation. No cached description or image fallback
is permitted. No count, rank, join, follow, owner or administrator status is inferred.

`createRealmViewerObservation(deps: Pick<OwnRealmsDependencies, 'pool' | 'access' | 'clock'>)`
is exported from `own-realms-viewer.ts`. Its returned async function takes
`{ actor: Actor, realmId: string, deadline: number, selected?: OwnRealmMembership }` and returns
`null` for concealment or `{ current, finish() }`. `current` carries the actual Realm, native
Realm revision/lifecycle/partition source references, selected reservation/publication/interval,
ordinary readability, participation and action advice. `finish()` re-prepares native Access and returns
those actual final values, or null for concealment; changed readable source, episode or advice throws
`transaction_retry_exhausted`. Comparison values and the original selection are captured privately.
The first advice round must still match the locating read's original Realm head; a concurrent
revision cannot refresh that witness. `finish()` performs a second complete ordinary `readRealm`
before the final source round, returning null on concealment and refusing a changed readable head.
An assembler must finish after its dependent observations and serialize the final values. This is a
released observation protocol, not an atomic cross-home snapshot or a command reservation.

The mounted closed DTO remains `ownRealmsResponseSchema` in `schemas.ts`, with reusable
`realmViewerActionSchema` and `realmViewerActionsSchema`. `current.viewer.membership` includes the
native reservation and publication transaction, so a rejoin is a distinct episode. `current.actions`
is current advice with `enter`, `manage`, and `leave`: available method/path/body/expectedStatus,
prohibited reason, or a specific unavailable reason. Management requires native `realm:manage`,
ordinary Realm readership and writable native governance. Leave checks the mounted
writer's actual `realm:join` action on the exact Realm and selected current membership. Direct native
ownership data only selects the command invariant; it never supplies permission. No presentation join
literal, Account role prefix, follow or Collection authority is consumed.

Decision: report `unavailable: last_explicit_holder` for a sole current owner; retain DELETE advice for a permitted owner and the SERIALIZABLE command guard.

Protocol examples (IDs stand for exact native returned IDs): a member has available enter and DELETE
membership advice, prohibited manage, and its reservation/publication pair; an authorized owner member
has available GET settings advice and the specific unavailable leave variant. An empty inventory is
`{ items: [], next: null }`; concealed selected rows are omitted without refill. Failed dependencies
remain failed requests, never an empty inventory. Revocation returns the native authentication/Access
failure or conceals the entry; readable source or episode change returns the retry problem and retains
the caller's original cursor. Optional image unavailability remains independent of supported actions.

Realm Home installs this factory through its existing reader. Publisher445 receives the closed mounted schema and
source handoff for the existing Web receiver; official installed output remains a separate prerequisite.

### Cost

- **Touches:** Let R be consumed inverse candidates, F fetched candidates (including the optional unconsumed
  lookahead), S selected memberships and H represented native partitions. Accounts performs initial/final readiness
  and partition checks plus at most four released scan transactions. Inverse traversal uses the physical
  `(route, account_id, kind = realm, group_id > after)` prefix and full-key ordering. Every confirmation uses
  `(route, realm_id, account_id)` with `upper_inf(valid)` before the exact Realm head and revision joins. There
  are R selection and S final membership observations, each with its own partition/control round. Hydration adds two complete ordinary Realm reads, two viewer source rounds and two
  independently timed participation checks per initially readable selected item. Each source round prepares/evaluates ordinary
  Realm read, plain manage, plain join (leave) on native resources, with one
  released REPEATABLE READ transaction, authoritative time, partition read, Realm head, exact lifecycle
  binding, exact membership episode and, when leave is authorized, five native direct-role key probes. For an
  explicit owner with leave authority, the initial and final rounds also run the one-row holder observation at that
  same T and retain the current owner's transaction ID as its exact source witness.
  A denied manage skips host evaluation; a non-member skips ownership probes. Preparation is outside
  the source checkout, including every native Access actor/account/client/delegator/consent dependency. Each home composes
  one native presentation batch: two Realm/membership/ban/Access snapshots, two native count reads per
  visible Realm, exact rules hydration and up to two media sources per Realm. Discarded count/rules still cost work.
  Nested Access prepares, account/session checks, container bindings, native membership proofs, ban checks and
  optional media/currentness are charged to their producers, including denied, empty, changed and retry attempts.
- **Bound:** F <= 80, R <= F, S <= 20, H <= S. Account selection/finalization has at most six transactions,
  twelve readiness/partition data statements, four inverse statements and twelve BEGIN/COMMIT controls:
  28 local statements in total. Confirmation has at most
  100 released snapshots, 100 partition reads, 100 full-key membership/head statements and 200 controls; each
  statement addresses at most one open interval, head and exact revision. Each of R+S confirmations
  contributes four statements, including its two transaction controls, up to 400 in total. Failed attempts repeat these terms,
  never increase F to fill disclosure. Viewer hydration adds at most 40 owner holder statements for S <= 20,
  one initial and one final statement per selected owner with leave authority. Each target is a current exact-key
  lookup through `resource_role_grant_point_lookup`; the other-holder probe uses the current-only
  `realm_owner_continuity` GiST predicate (`valid @> T` and `upper_inf(valid)`), not a LIMIT-only claim. Each
  result materializes one row and a 36-byte source transaction ID. Presentation and Access retain their native
  admitted bounds; this is not a fitted ceiling on their physical work. Realm producers admit 1024 title and 4096 summary code points: at most
  4096/16384 UTF-8 source bytes, 6144/24576 JSON string-content bytes with JSON.stringify escaping, and 4096/16384
  bytes of UTF-16 character storage, before object overhead and each retained copy. Twenty items therefore admit
  409600 source bytes or 614400 JSON text bytes for these two fields alone. UUIDs add 36 ASCII bytes per occurrence;
  dates and enum punctuation are fixed. Image summaries admit two slots and twelve variants per slot. The existing ordinary media
  producer guards thumbhash at 32 raw bytes before base64 encoding (44 ASCII bytes) and accepts
  only a seven-byte hexadecimal average color; invalid optional metadata is null. This is the
  shared settings producer, not another My Realms media producer. Variant fields retain that
  producer's descriptor admission bounds; credit is null and performs no credit-account lookup.
  Optional rules and media still have separate source snapshots and intermediate copies. Their full wire/bind,
  retained-memory, executor/control/fence, warm/cold release and runner terms remain unproved; do not substitute the
  output size or a LIMIT for those bounds. Viewer hydration adds at most 40 source transactions and 80 BEGIN/COMMIT controls,
  40 time reads, 40 partition reads, 40 Realm head reads, 40 Realm bindings, 40 membership statements
  and 200 direct-role probes, plus at most 40 owner holder statements. Each source binding materializes at most one Realm and no
  publication (subject is null); role probes materialize at most five rows per round and each owner holder result
  carries one exact source transaction ID. Two source records,
  two membership records, two bounded advice records and one private source/episode copy are retained
  per handle, in addition to the native presentation's materialized and retained bytes. The owner source ID is
  retained in the initial and final private records and in one serialized source comparison, but never enters the
  mounted DTO. Source references
  contain only fixed UUIDs, integer placement and decimal lifecycle versions; advice paths are bounded
  by one UUID and fixed operation text. Each item serializes three advice variants and one selected
  reservation/publication pair. Permission preparation/evaluation retains the native producer's physical
  row and byte terms, rather than replacing them with these output caps. No authority pool is held across
  presentation, participation or a foreign read. This engine creates no new command or runner work; completed
  membership transitions retain all work in their native producers.
- **Growth check:** The existing inventory suite retains native page20/21, stale inverse, leave, account cursor
  rejection and growth cases. `own-realms-current.test.ts` adds the installed client, current title/description,
  empty and incomplete-cut recovery, stable Realm identity, actual leave/rejoin and removed-Realm concealment.
  Complete three-scale 256/1024/4096 coverage of independent histories, sparse/raw80, provisional/stale/retry,
  image replacement, final credential/authority races and all participating pools/runner phases remains in the
  continuation. No growth pass or complete nested physical bound is asserted by this partial delivery.

## Account erasure

The account-partition `party_locator` projects the committing ban, membership-operation and curator-verdict
events. The migration backfills existing records. Each locator names the source's exact owner-partition key;
source rows remain authoritative. Each locator effect locks the account's `community.erasure_fence` row in the
same transaction as its locator write. A pre-close locator is visible to later pages; a post-close effect writes no
locator, records an Access late item, minimizes its source and resolves the late item after that source commit. The
community participant closes the fence before paging. Each locator effect adds one locked point read, or one insert
for an account's first locator; closing the fence is one statement. Erasure runs as the platform under the committed
community erasure obligation, without restoring an initiator or holding a connection or transaction across
partitions.

`eraseAccountCommunityRecordsPage` reads at most 50 locator keys and applies these dispositions:

- Delete bans against the erased account: its identity can never return or be reused. Access owns its denials.
- Set the actor of bans issued by the account to null, preserving the ban. Empty reasons immediately when the ban
  began at least 183 days before the account's erasure T. More recent reasons are the single retention exception:
  store `community.realm_ban`, field `reason`, purpose complaint handling under Regulation (EU) 2022/2065,
  Article 20, expiry each ban's start plus 183 days. `reasonsKeptUntil` reports the latest expiry on a page;
  the participant folds it across pages.
- For terminal membership workflows, null every operation field naming the account and erase client, scopes,
  requested-by and authentication/delegation details. Read the workflow's current DBOS status using its committed
  creation id, and use `TERMINAL_WORKFLOW_STATUSES` from `work/retention.ts`. Known non-terminal workflows remain
  pending, with their operation and locator unchanged.
- A membership operation with no workflow history is pending until it is strictly older than the one-hour
  `MEMBERSHIP_OPERATION_ENQUEUE_GRACE_MS`. Evaluate this grace at each page's authoritative processing time,
  so a later page can finish pending work while the account's erasure T remains fixed.
- Set curator verdict actors to null, preserving their verdicts.

The creating request commits the membership operation and enqueues its workflow before answering. Its request
is bounded by `DEFAULT_REQUEST_DEADLINE_MS`, far below one hour. Workflow retention deletes only terminal
workflows, at least seven days after completion. A row without history past the grace therefore either finished
long ago or was never enqueued. A later enqueue can only come from an idempotent retry of the creating command
or a ban resuming removal with its durable key. `loadOperation` refuses operations whose account or actor fields
are null, so authorization fails closed before any reservation.

Handled locator rows are deleted except `ban_actor`, which stays until the reason expiry purge handles it.
`purgeAccountBanReasonsPage` seeks at most 50 `ban_actor` keys due at or before `asOf`, ordered by `due_at`.
It empties each reason at that ban's own expiry, leaves the ban in place, removes the locator and reports the
earliest remaining expiry as `nextDueAt`.

The tombstone consumer closes the account's locator fence before paging memberships, archived revisions,
community records and notices, then waits for Rating's own tombstone purge. Notice pages use `pending` to
request the next page, including the board and discussion stages for an empty inbox. A terminal Notice page
settles that cursor. Membership and record pages can leave unresolved work after their cursor ends.
The Rating producer can still be running on its own queue when the consumer reaches its first check.
On the first miss, Community stores `phase_pending` and a due time five seconds after the command's
authoritative time. The step cursor and receipt commit that same time. After a lost reply or restart,
the successor waits only for the remaining interval. Further misses and other unresolved phases
wait ten minutes. Advancing to proof clears the pending marker and cursor. Both the Rating step and
final proof read [native completion](../rating/erasure-status-read.sql) again. Acknowledgement still
requires that evidence.
The governance queue holds the next page until
its delay expires and schedules each ban-reason purge at its own due time. The preceding page can finish
as soon as its successor is durable. Repeating the handoff uses the same workflow ID and keeps the first
scheduled time. The purge checks the owner clock again before touching retained data.
Before acknowledgement the participant probes the member and
revision locators, party locators, inbox notices, seen marker and unresolved late-item frontier. It allows only
`ban_actor` locators whose reason is covered by the one retention exception. An account with no located community
rows and no prior vote is acknowledged as `community: none`; otherwise it is `community: erased`. Replayed
tombstones resume the same account-and-phase workflow IDs and the acknowledgement is idempotent. Late locator
effects after fence closure minimize their source and resolve their own late item; the consumer repeats its proof
until that work is visible as resolved.

The participant retains only ban reasons from the last 183 days, for complaints by the banned person. The single
exception is `community.realm_ban.reason`, with purpose “Ban reasons kept for complaints by the banned person,
open six months after each ban” and the latest retained ban's own expiry. Each ban reason is emptied at its own
183-day expiry; the ban row and Access denial remain. An acknowledgement records only this participant's outcome
and exception. It does not imply that the account-wide erasure is complete while other participants or the global
effects frontier remain pending.

Memberships are closed and erased. Archived revision text is erased; current revisions and creator IDs remain under
item 5 of `docs/deletion.md`. Bans against the account are deleted. The account is removed from bans it issued,
membership operations and curator verdicts. The recent ban reason above is the only Community retention exception.

### Community account-erasure phases and cost

| Phase                             | Touches and bound                                                                                                                                                                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fence close                       | One locked account-key read and one fence update in the account's partition. Each locator effect adds one locked account-key read, or one first-account insert.                                                                           |
| Memberships                       | The membership producer's bounded page plus one account-partition progress-row read and update. Total work is linear in this account's Realm membership data.                                                                             |
| Archived revisions                | At most 50 account-partition revision locator keys per page, owner-partition archive clears, and one account-partition locator cleanup and progress update. Total work is linear in the account's archived revisions.                     |
| Community records                 | At most 50 account-partition party locator keys per page and one source point update or delete per key; membership operations add one operation-key read and one DBOS status read. Growth stays independent of unrelated Realms' records. |
| Notices                           | The notice producer's bounded inbox page plus one account-partition progress-row read and update. Total work is linear in this account's notices and seen state.                                                                          |
| Rating wait                       | The rating completion read uses constant indexed probes; no rating rows are copied or purged by Community.                                                                                                                                |
| Locator proof and acknowledgement | Constant locator existence probes, one account-partition progress update and one Access acknowledgement command.                                                                                                                          |
| Ban-reason expiry                 | At most 50 due `ban_actor` locator keys per page, one owner-partition reason clear per key, then locator removal and one earliest-expiry indexed seek. Total work is linear in this account's retained reasons.                           |

Each workflow step commits one bounded command per partition and releases its connection before crossing partitions or
waiting. Progress is keyed by the account in its home partition. Total work is linear in that account's own
community, rating and notice data; no step scans unrelated Realms or account histories.

## Realm home shelf

[Realm home](#realm-home-page) shows a preview of three discussions. The full list at
`GET /v1/publication-places/{realmId}/threads?kind=discussion` has its own cursor. Configured Realms
also have a [publication shelf](#realm-home-publication-shelf). An empty window with a continuation
may have more results. Continuation denial, dependency failure and expired cursors have distinct
visible states. Only an explicit reload restarts a list. Cursors retain their original credential
mode and native viewer binding.

A transient read failure retains the admitted window and cursor. Retry repeats the failed request, including a
first-page refresh when the retained window is exhausted; only its successful response replaces that window.
Denial clears the old disclosure, and Realm or session retirement hides it.

Curation in a configured Realm uses `POST /v1/realms/{realmId}/publications` with `{subjectId}`,
or the existing `:withdraw` and `:reject` commands. Native `realm:publish` and Subject readability
authorize each command, including receipt replay.
Membership, `realm:manage`, ownership elsewhere and Context editorial authority never substitute for that check.
Loaded publication IDs supply current-head CAS; returned decision heads permit an explicit republish during the
visit. An uncertain reply retains the exact action, subject, expected head and request key for retry. A native
409/412 reads that subject's currently adopted head once and requires an explicit decision before retry with a new
key. A withdrawn, rejected or unreadable head is not exposed by the existing point read; the interface offers a
truthful reload state instead of inventing a head or silently overwriting another curator's decision.

A confirmed decision updates the same subject on this Realm shelf. It never changes Global identity, ownership,
facts or Context grants. A selected Subject page follows the
[Realm Context rules](../../../../docs/subject-pages.md#realm-context).

## Following Realm destinations

Library receives one bounded Community batch for the selected followed Realm UUIDs. The batch reads exact
Realm heads and their revisions. Addressed rows check active claims in a released address-anchor batch before
the final viewer-action transaction rechecks Realm head, lifecycle version and address. A Realm without an
address uses its UUID route. Missing, inaccessible, stale or changed targets remain unavailable. Current
Realm readership determines destination disclosure and the available actions.

## Realm sitemap

`GET /v1/sitemap/realms` returns each active public Realm admitted as an anonymous reader, even when the request
carries an authenticated credential. Each item has `id`, `lastModified` and
`canonicalDestination: { kind: 'realm', realmId, address }`. An exact active Realm address claim supplies the
address. Realms without an address return null and use the UUID route. A non-null head address with a missing
or stale claim suppresses the entry until the claim settles. The consumer builds the locale-specific URL.

The page uses the opaque list cursor and increasing `(route, realm_id)` order. It examines at most `4 * limit`
candidates for limits up to 1,000, advancing through skipped candidates. The latest Realm head or most recent
board source time determines `lastModified`. Each candidate uses exact same-home reads and current anonymous
Access. The independently routed claim read releases its connection before a final source check compares the
Realm lifecycle and exact head.

## Realm setup and settings

The creation form submits metadata to `POST /v1/realms`. Organizers can choose a catalogue Context during
creation or later in settings. Only an explicit selection sends `contextId`. Realm settings also own the
address and presentation writes. Each step uses the returned Realm UUID and the current head as
`If-Match` where applicable. An uncertain response retains its command key and operands for replay.
When a command definitively conflicts, Web refreshes the current head and asks the user to review the retained
input before retrying with a new key.

## Cost

| Operation                                                    | Touches                                                                                                                                                                                                                                                                                           | Bound                                                                                                                                                                                                          | Growth check                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Approve Realm claim source/state                             | One current Realm/head lock, one exact routed request lock, one native owner-role point read and two conditional updates in the same Realm command; Accounts separately owns bounded authorization/grant/receipt/history work.                                                                    | Constant rows and statements; indexed seeks in Realm, request and native grant indexes; no requester, member or history enumeration.                                                                           | Focused source identity, rollback, real approval and replay cases in `test/community/realm-orphan-continuity.test.ts`; physical growth proof remains deferred.                                                                                                                                                                                      |
| Apply Realm erasure continuity                               | Native constructor preparation on the released account root; one Realm/head lock including removed lifecycle, the Accounts-owned exact applied-result read and one conditional Realm update retaining the original episode.                                                                       | Constant Content rows and statements per Realm; no membership, grant, account-progress or history scan. Accounts owns its bounded candidate/frontier preparation.                                              | Original-root, native segment rollback and stable-orphan retry cases in `test/community/realm-orphan-continuity.test.ts`; `test/community/growth-realm-erasure-continuity.test.ts`: “Realm erasure continuity stays bounded at 256, 1024 and 4096 unrelated rows and retained revisions”; default membership producer integration remains deferred. |
| Claim or change Realm address                                | One handle check, separate address-partition reservation, Realm revision compare-and-set, claim activation and prior-address reservation.                                                                                                                                                         | Constant exact keys per phase.                                                                                                                                                                                 | `test/community/growth-realm-address*.test.ts`                                                                                                                                                                                                                                                                                                      |
| Resolve Realm address                                        | One active address claim and current Realm authorization and head read.                                                                                                                                                                                                                           | Constant exact keys; index seeks grow logarithmically.                                                                                                                                                         | `test/community/growth-realm-address.test.ts`                                                                                                                                                                                                                                                                                                       |
| Create Realm                                                 | Global creation authority, then atomic Realm, revision, roles, receipt and policies. A supplied choice adds live Context authorization and three categories.                                                                                                                                      | Constant writes and bounded Access.                                                                                                                                                                            | `test/community/growth-realm.test.ts`                                                                                                                                                                                                                                                                                                               |
| Update Realm                                                 | Realm authorization, revision insert and exact head compare-and-set. An explicit choice adds Context evidence, anchor and Access verification. First selection adds three categories.                                                                                                             | Constant rows and statements; logarithmic blocks in the Realm partition, plus bounded Access checks.                                                                                                           | `test/community/growth-realm.test.ts`: “Realm ${operation} stays bounded across growth scales ${scales.join(', ')}”.                                                                                                                                                                                                                                |
| Read Realm                                                   | Exact Realm head read during public eligibility; protected reads also evaluate the native `realm:read` grant.                                                                                                                                                                                     | Constant domain rows and statements; logarithmic blocks, plus bounded Access checks for protected reads.                                                                                                       | `test/community/growth-realm.test.ts`: “Realm ${operation} stays bounded across growth scales ${scales.join(', ')}”.                                                                                                                                                                                                                                |
| Publish, withdraw or reject a publication                    | Admission and Realm authorization; exact subject-slot and current-head reads; one append-only publication record and slot/head change in the Realm partition, with receipt.                                                                                                                       | Constant rows and statements per command; logarithmic blocks in Realm and subject indexes.                                                                                                                     | `test/community/growth-publication.test.ts`: “publication writes and pages stay within their bound across growth scales ${scales.join(', ')}”.                                                                                                                                                                                                      |
| Read or list publications                                    | Read one subject's current publication slot/history or keyset-page a fixed limit of Realm publications, with the corresponding exact Realm and subject reads.                                                                                                                                     | Constant rows for a point read; linear rows in page limit for a list; logarithmic blocks in the relevant indexes.                                                                                              | `test/community/growth-publication.test.ts`: “publication writes and pages stay within their bound across growth scales ${scales.join(', ')}”.                                                                                                                                                                                                      |
| List Realms adopting a Subject                               | Seek the Subject directory and its configuration. Read one publication per candidate including the current authorized Realm title, then recheck the Subject and settings.                                                                                                                         | At most twice the page limit in candidate checks plus one lookahead key. Constant rows and statements at fixed limit and logarithmic blocks in the relevant indexes.                                           | `test/community/growth-character-reuse.test.ts`: “one Character, one visible Realm and one linked work retain fixed read cost under independent growth”.                                                                                                                                                                                            |
| Publish membership, read terminal or change, or prove a role | Publish reads the Realm and opens or closes one membership interval, with at most one terminal insert. Terminal/change reads use one primary-key point read; role proof uses two membership index seeks and the Realm existence point.                                                            | Constant rows and statements per operation; logarithmic blocks in Realm membership indexes, plus bounded Access.                                                                                               | `test/community/growth-membership.test.ts`: “publish, terminal reads and role proofs stay within their bound as Realms and members grow”.                                                                                                                                                                                                           |
| Read current Realm membership                                | One unique `realm_member_open` index point read filtered at T; closed history does not widen the lookup.                                                                                                                                                                                          | One row and statement; logarithmic blocks in the Realm's membership history, including closed intervals.                                                                                                       | `test/community/growth-membership-history.test.ts`: “current membership is one index point read as the same account and Realm accumulate closed intervals”.                                                                                                                                                                                         |
| List own Realms                                              | Bounded account inverse, released Realm confirmation, current read/presentation hydration and final episode checks; see My Realms current inventory.                                                                                                                                              | Raw80/selected20; nested owner work and remaining growth obligations are listed in that subsection.                                                                                                            | `test/community/own-realms.test.ts`, `test/community/own-realms-current.test.ts`.                                                                                                                                                                                                                                                                   |
| List Realm sitemap                                           | At most four candidates per requested item, Realm head and policy reads, anonymous Access, and one independently routed active address check where present.                                                                                                                                       | Fixed work per candidate and logarithmic indexed seeks.                                                                                                                                                        | `test/community/growth-sitemap.test.ts`                                                                                                                                                                                                                                                                                                             |
| Check Realm participation or ensure its member grant         | Participation checks `realm:participate`, the independent `realm:read` eligibility and one exact Realm head at shared T. Grant ensure reads the exact Realm head and idempotently inserts the member-group grant in the command.                                                                  | Constant rows and statements; logarithmic blocks, plus bounded Access membership proof.                                                                                                                        | `test/community/participation.test.ts`: “Realm participation stays bounded as Realms, members and grants grow”.                                                                                                                                                                                                                                     |
| Join a Realm                                                 | Acceptance command reads the Realm and current-ban key, inserts one operation and receipt; reserve and publish workflow steps restore the initiator; follow is one point upsert on the member account partition. Publication rechecks the ban.                                                    | Constant rows and statements per step; logarithmic blocks, plus bounded Access and initiator restoration; independent of member history.                                                                       | `test/community/growth-join.test.ts`: “Join a Realm has constant rows and statements as Realms and its members grow”.                                                                                                                                                                                                                               |
| Leave a Realm                                                | Acceptance command reads the Realm and current-ban key and inserts one operation and receipt; reserve, publish and release steps restore the initiator. No follow is written or removed.                                                                                                          | Constant rows and statements per step; logarithmic blocks, plus bounded Access and initiator restoration; independent of member history.                                                                       | `test/community/growth-join.test.ts`: “Leave a Realm has constant rows and statements as Realms and its members grow”.                                                                                                                                                                                                                              |
| Add a Realm member                                           | Acceptance command reads the Realm and current-ban key, inserts one operation and receipt; workflow reserves and publishes with initiator restoration, ensures the protected member grant, and upserts the member's follow point.                                                                 | Constant rows and statements per step; logarithmic blocks, plus bounded Access and initiator restoration; independent of member history.                                                                       | `test/community/growth-join.test.ts`: “Add a Realm member has constant rows and statements as Realms and its members grow”.                                                                                                                                                                                                                         |
| Read Realm votes                                             | One primary-key read of `community.realm` per requested Realm, with one statement per partition.                                                                                                                                                                                                  | Linear rows and statements in the number of requested Realms; logarithmic blocks per Realm.                                                                                                                    | `test/community/realm-votes.test.ts`: `Read Realm votes`.                                                                                                                                                                                                                                                                                           |
| Ban, unban or list current bans                              | Ban opens the Realm ban record and two identity denials, checks the owner/moderator grant keys and probes current membership; an existing member also gets a removal operation/workflow. Unban closes the record and denials. Listing keyset-reads at most L current bans plus one lookahead row. | Ban and unban have constant rows and statements; listing has linear rows in L and constant statements. Logarithmic blocks in Realm and ban indexes, plus bounded Access and removal workflow where applicable. | `test/community/growth-ban.test.ts`: `Realm ban, unban and list`.                                                                                                                                                                                                                                                                                   |

A is bounded Access admission and permission evaluation. Each `runCommand` phase is a single-partition transaction. Fixed request, page and change limits are inputs; no operation above depends on scanning unrelated history. Bounds describe database rows, statements and indexed blocks, not wall-clock latency or engine posting-list work.

### Realm member page

Decision: Realm member pages use a public Accounts name or the fixed `Member` fallback, and keep the route discoverable like native ban routes while `realm:manage` gates every roster read. The `public` exposure label is route metadata; it does not make the response public data.

Decision: Protected-role advice reads at most 100 current Access grants per role; when a target may lie beyond that prefix, ban advice is uncertain and the native ban command remains authoritative.

Decision: Each disclosed row and exact selected result carries a stable viewer-scoped HMAC episode token bound to the Realm, Account, partition epoch, and original reservation/publication transaction. A selected absence has its own token; native transaction identifiers stay private.

A ready page includes the current Realm title, its 20-row page bound, and the authenticated viewer's Account ID with a
stable HMAC authority binding scoped to the Realm, viewer and partition epoch. The authority binding is emitted only
after the final `realm:manage` check; it identifies the page observation and does not authorize commands. Preparing
pages return no viewer binding.

`GET /v1/realms/{realmId}/members` takes a raw frontier of at most 20 open membership keys in Realm-local account-ID order, then applies effective time to those bounded keys. Future-start rows are omitted but advance the raw cursor. The signed cursor binds Realm, viewer, page size and partition epoch; sparse or concealed identities remain rows and never move the continuation. `accountId` optionally inspects one exact Account independently of that page. It is deduplicated with current page IDs for bounded Accounts identity hydration and does not affect the cursor.

Publication transaction IDs are opaque command UUIDs. The Realm route is bound by the membership, proof and receipt owner fields; reservation IDs remain anchored to the Account route.

The exact selected Account identity is observed before Realm source selection. Page identities are read after source selection and again after action hydration. The Realm source confirms every current open interval against its immutable published transition proof and exact committed command receipt, then checks terminal evidence. A missing, provisional or inconsistent selected member produces `preparing` with the same cursor. The source and complete public identity observations are checked again after identity, ban and role hydration. The final Realm and management authority are rechecked before private roster data is returned. Current ban facts use exact Realm ban keys. Ban advice requires a separate current `realm:ban` check and the bounded Access role projection; a target beyond an incomplete role prefix receives uncertain advice. Identities contain only the public ID, kind, state, handle and display name; deleted identities retain the native tombstone shape. A private or missing display name uses `Member`. Add-member advice targets the existing accepted-202 command, and ban/unban advice names their native outcomes. Removal advice authorizes a manager to review another current ordinary member’s exact episode. Missing identity or incomplete role observations withhold the control. Direct role revision still has no mounted roster method.

`DELETE /v1/realms/{realmId}/members/{accountId}` requires the manager’s current `realm:manage` and the reviewed roster authority and episode. The acceptance checks the exact, committed and nonterminal reservation at command time and records a durable operation. A stale episode returns 412. The accepted 202 claims only the resulting workflow receipt. Current authority gates an exact-key replay. The workflow rechecks direct owner/moderator protection and ends only its stored reservation, without adding a ban or changing the Realm follow. A later episode can join under ordinary rules and cannot be removed by this receipt.

#### Cost

- **Touches:** The mounted read performs two Realm reads, two current `realm:manage` checks, one partition epoch read, one raw open-key page with one lookahead, and at most 21 exact membership/proof/receipt/terminal checks. The final membership observation repeats at most 21 exact checks. Accounts reads the selected ID once before source selection when requested, then two deduplicated batches of at most 21 IDs, at most 43 identity-home queries total. The separate `realm:ban` authority is checked at most twice. The action projection uses one exact ban statement covering at most 21 targets and two Access current-role page statements of at most 101 rows each. Only the current ban authority admits ban facts. Serialization is capped at 600,000 UTF-8 bytes. Retry repeats these bounds at the same cursor.
- **Bound:** Raw output is at most 20 current members plus one selected Account; the cursor advances by the last raw open key, including a future-start key omitted from output. `realm_member_open` bounds the raw page and lookahead, with effective-time membership checked against each bounded open key; `realm_membership_proof_published_current` seeks the exact route, Realm, Account and publication transaction before receipt residuals, and terminal/current-ban checks use exact Community keys. Protected-role advice includes two role pages of at most 101 rows each, so it can observe 202 directory rows and perform 202 grant probes; an absent target beyond an incomplete prefix yields uncertain advice. Each page identity batch has at most 21 IDs routed to at most 21 homes; the selected pre-read has at most one ID, for 43 identity-home queries total. Names retain the owner limit of 4,096 UTF-16 units. The HMAC episode token binds only the observation and returns no native reservation or transaction identifier. Nested Access checks use their existing bounded actor, session, membership and grant prefixes; the whole serialized page remains capped at 600,000 UTF-8 bytes.
- **Growth check:** `test/community/growth-member-page.test.ts` fixes the selected member, page size, and represented identity homes while the native growth fixture scales unrelated Realms and Accounts and the test grows that member's closed interval, proof, terminal, ban, role, and grant history through 256, 1,024, and 4,096. It captures the real request and checks for the Realm open-key, published-proof, exact ban/role/grant, and Account primary-key plans. Integration acceptance still owns empty, denied, provisional, stale, and retry episodes across every participating pool; skipped fixture or host setup is not a growth pass.

## Public Realm discussion discovery

Community owns Popular and Trending. Their adopted definition is public discussion starts in the previous 30 and
1 complete UTC days respectively, ordered count descending then Realm ID ascending, omitting zero. Trending means
recent volume. Membership, unique people, votes, views and population normalization are not inputs. Later public
cards expose no counts and use null avatars/initials: there is no Realm avatar-selection authority, and an
owner's photo is not a substitute. The aggregate and public route are separate, pending delivery.

The delivered source is Content's native `realm-discovery.changed.v1` catalogue entry and per-thread contribution.
`prepareRealmDiscoverySource` in `discovery-source.ts` verifies explicit public Realm state and independent anonymous
`realm:read` at the originating command T. Access evidence and exact routed anchor reads finish
before the thread command opens its home. Realm `discovery_epoch` changes durably with visibility/state/host changes;
metadata-only head edits retain it. A return from protected visibility starts a new epoch. An original private
creation can never acquire qualification on replay, publication or delayed delivery. Epoch initialization does not
scan old content or infer historical publicity. The source's original epoch never changes.

The exact source read/apply preparation contract is exported by Content's `discovery.ts` as `DiscoverySourceFact`,
`readDiscoverySource` and `prepareDiscoverySourceApply`, with `DiscoveryDelta` defined by the closed native schema.
It supplies source version/state, not current rank eligibility. The aggregate must independently validate the current
Realm binding and epoch; original-public evidence alone cannot authorize current disclosure.

Content's `discovery-mutation.ts` now supplies the outer native preparation/fence/acknowledgement/effect/outcome
phases for point deletion/takedown, the existing bounded author-erasure page, post restoration and appeal reversal.
`DiscoveryOperationReference` is exactly `(route, intent, generation)`; `readDiscoveryOperation` and
`readDiscoveryOutcome` read the committed source preparation and guarded native outcome. `commitDiscoveryFence`
accepts only that reference and reads its actual preparation before entering Realm home. `projectDiscoveryOutcome`
reads actual terminal source evidence, assigns absolute versioned contribution or board state and resolves just its
exact fence. It accepts no success assertion. Outbox envelopes are verified by the registered Content effect.

`readRealmDiscoveryGate(client, realmId)` supplies `{realm_epoch, generation, settled}` for one exact routed key.
`readRealmDiscoveryChanges(pool, {realmId, afterGeneration, limit, deadline})` is the additive internal consumer
interface. Its exported `RealmDiscoveryChangeValue` is the closed union of thread absolute `DiscoverySourceFact`,
board `{boardId, sourceVersion, published}`, epoch, and gate `{settled}` records. Each
`RealmDiscoveryCommittedChange` contains `realmId`, `realmEpoch`, decimal `generation` and `previousGeneration`,
the actual native executor `transactionId`, and `value`. `RealmDiscoveryChangePage` contains `changes`, the consistent
native `head` gate (or null for an absent Realm), and `next`. Generation frontiers are internal decimal strings,
never public cursors. Limits are integers 1–50. Invalid input throws. The reader checks native partition ownership
and deadline, then reads at most that many committed records in ascending generation and the head in one released
repeatable-read home snapshot. `next` is the last returned generation only while more committed work exists;
otherwise null. Missing log work below the head is unavailable, never invented empty success. Partition moves,
fencing, transport failures and deadlines remain native errors. This mechanical read supplies no person permission.

The append-only `realm_discovery_change` log is keyed `(route, realm_id, generation)` and has no expiry or pruning.
New Realm generations start at zero. Every actual mirrored thread/board change, exact fence install/resolution and
epoch transition appends a record in its original Realm command and advances the Realm generation by exactly one,
with the preceding committed generation recorded explicitly. Multiple records in a command have consecutive
predecessors and the same executor transaction id. Epoch transitions never reset this frontier. Repeated versions,
authorized replay and repeated fence operations append nothing. All producer commands lock the native Realm row
before mirror/fence writes. Deferred native SQL triggers append after the executor callback supplies its actual
transaction id; failure rolls back the original mutation too. A fact plus exact gate resolution commits atomically.
The native changed event is only a Realm/epoch wake hint. Committed log reads are the evidence.

The forward migration neither scans old threads nor invents historical log records or predecessors. A pre-log
Realm whose generation already advanced without retained log evidence stays unavailable on that missing range;
consumers must never guess a baseline from its mirrored rows. New deployment activity uses the zero-based log.

The consumer must read this genuine log through its real pool, require its local `appliedGeneration` to equal each
record's `previousGeneration`, enforce original/current epoch rules and native source-version deduplication, and
assign absolute states. Repeated old records are no-effect; gaps or conflicting predecessors remain unavailable
and retry the native read. It preserves its exact checked input across that released read and its own home write.
A step consumes at most 50 records. Epoch events reset eligibility without scanning sources. A board changes only
its eligibility and at most 31 buckets; thread caches retain original identity/day/absolute contribution even while
board eligibility is false. Old-epoch cleanup and expiry are independently bounded; neither log records nor timers
confer permission. No sourceVersion is a generation, and no raw delta change is a count to sum.

Pending or mismatched generations are unavailable. The later consumer must apply native facts to its bounded
buckets before advancing its generation; disclosure requires equality with the current settled native gate,
matching epoch, current rollover and independent current anonymous Realm/lifecycle/publication checks before
and at final disclosure. Mirrored thread/board facts contain no person identity, bodies or public count. The
aggregate never calls source abort, changes source phases or resolves fences. Aggregate and public API ownership
remain separate from this producer.

Same-home container lifecycle writers are covered by database guards in the forward discovery migration:
Realm visibility and state changes advance its epoch and discovery generation atomically. Metadata edits retain
them. Every same-home lifecycle command must call the delivered `bindRealmDiscoveryCommand(tx)` in its native
command body, before commit, so the deferred epoch log uses that executor's transaction id. Existing Realm
commands do this; lifecycle writers delivered separately must consume this hook. An unbound epoch writer fails
closed and cannot commit an unlogged state change. `readRealmDiscoveryEpoch(tx, realmId)` is the exported same-home binding read and rejects another partition.
The container lifecycle owner must retain the Context pointer and original Realm binding, use these ordinary native
state writers, and check lifecycle/publication before and at final disclosure. No new container-lifecycle files are
changed here, and no removed-container Global fallback is introduced. Readable orphan resources remain distinct
from removed resources. A restored container starts a new epoch; old contributions do not revive.

Preparation, fences and outcome acknowledgements each release their connection before the next home. Source
application and ABORTED recovery compete on the same source operation row, so an aborted generation cannot later
apply and an applied winner cannot clear as abort. Terminal fence tombstones survive delayed installation. Only
terminal unprojected source operations are recovered, 50 indexed due keys per partition step in the existing native collection
step. Unknown/live source outcomes remain pending; there is no timeout-based fence clearance or new scheduler.

Source qualification, epoch changes and source invalidation touch exact routed keys with constant rows/statements
plus bounded native Access work. Later aggregation must use at most 31 day-bucket keys per affected board, durable
bounded pages for multi-board changes, and O(changes log R) rank maintenance. Existing growth evidence remains for
integration. Public aggregate/endpoint delivery is still a separate consumer task.

## Realm removal and binding fences

Realm removal requires current `moderation:takedown` and the direct native owner or moderator role. Restoration
requires `realm:restore` and the original remover's current role, the owner role above a moderator remover, or
current platform restoration authority. The platform branch requires that exact action and its independent
Global anchor. A Realm with no catalogue needs no editorial permission to restore. For a configured Realm,
restoration and `mayRestore` require the stored Context to be live and readable. The checks run before
Realm checkout and receipt replay. An unreadable choice blocks restoration without substituting Global.

`GET /v1/realms/{realmId}/lifecycle` returns the Realm identity, lifecycle state, revision, version, removal
provenance and current action advice. `POST` to its `/removal` accepts `{expectedVersion,reason}` and
`/restoration` accepts `{expectedVersion}`. Each transition checks `If-Match` and `Idempotency-Key`.
A removal reason has 1–1,024 characters. Each transition increments the decimal lifecycle version. The
30-day restoration interval includes its final instant. Current removed-realm metadata stays private and
a later restoration retains the stored classification, revision head and publication relationships.

The Realm binding port has the closed shape
`{schemaVersion:1,realmId,contextId,realmHead,realmVersion,subjectId,publicationId}`.
`readContainerBinding` returns null for a missing or removed Realm. An active Realm without a catalogue
returns a binding with null `contextId` and `publicationId`. For a configured Realm an optional Subject
selects the exact adopted publication head and yields a null ID when absent or withdrawn. Consumers
independently authorize Realm readership and any required current Context, retain the original witness,
and call `revalidateContainerBinding` immediately before disclosure. A remove-and-restore cycle invalidates
an in-flight observation even when the revision head is unchanged.

The same-home command reads and updates the exact Realm and consults at most two direct native roles. The
optional publication lookup uses its full key. Removal advances the publication authority fence and feeds the
account-party locator. Account erasure can clear remover and reason at that exact identity while preserving
the lifecycle tombstone.

## Realm presentation

Realm revisions own the closed `presentation` reference object:
`{ avatarMediaId: UUID|null, bannerMediaId: UUID|null, rules: {postId: UUID, revisionId: UUID}|null }`.
Creation defaults every slot to null. Ordinary Realm PATCH omission preserves the object; a supplied object
requires all three keys and rejects unknown keys. Null clears an individual slot. The existing `expectedHead`
CAS, idempotency digest and current `realm:manage` admission apply to new requests and replay.
Presentation uses the same settings store, endpoint, role and Context authority.

Only Realm managers select references. A rules reference selects an exact published native revision of a post
in a board of this Realm. Content prepares its real actor, ancestry, board, Realm, revision and partition evidence
before Realm checkout on every live command attempt. The selected Text document must occupy at most 65,536
canonical UTF-8 bytes, with its native SPDX licence and SHA-256 digest. It remains in native Content storage;
Realm JSON stores only the two identities. Adoption never changes the original author's or editor's permissions,
post head or version; a later edit does not change the pin. Native disclosure repeats on every presentation read.
Hidden/erased rules yield `none`; source failures yield `unavailable` without any retained body.

Media selection invokes Content's `claimRealmPresentationMedia(tx, {realmId, author, avatarMediaId,
bannerMediaId})` after the revision append and head CAS, inside the same settings transaction. The installed
native media producer binds its own actual command time and exact actor/authorization to the newly written head;
it owns same-Realm matching-purpose permanent claims and current download authority. Unclaimable references
roll back the settings command with uniform 409 `media_unavailable`. No media pipeline or board
overrides are implemented here.

Content's [community presentation contract](../content/README.md#community-presentation) owns the shared DTO.
`GET /v1/realms/{realmId}/presentation` returns `{community: CommunityPresentation}` under ordinary
`realm:read`. Two observations compare the same current Realm and source before disclosure. Anonymous readers of
public Realms and authorized readers of protected Realms use the same protocol. A configured Realm carries its
Context for classification. Missing or denied Realms are concealed. Required dependency failures remain typed
unavailable problems, and optional dependencies retain their disclosed absence or unavailable state.

Accounts owns `member-count.ts` and its `RealmMemberCount = Readonly<{count:number, version:string}>` export.
`readRealmMemberCount(client: AccessClient, {realmId, at: AuthoritativeTime})` returns that native current result
or null when unknown. Content binds this original module at the reader's existing before/final Realm anchors;
it neither initializes nor maintains counts. The native source below supplies only covered current results.
Source errors and null remain unknown, never zero; a changed final count/version is withheld without retry.
This registration grants no membership,
role admission, removal or creator authority.

### Cost: Realm home presentation read

- Touches: one full routed Realm key, its exact head, lifecycle and placement
  anchors, native Access decisions and two protected-ban identities. Callers requesting join advice also
  read at most one current self-membership interval per Realm per round.
- Bound: one invocation of `readCommunityPresentations` with one Realm and two fixed Realm REPEATABLE READ
  rounds, with one native member-count point helper per round. At most one exact rules pin uses its original two
  native source rounds (at most 33 post keys per ancestry chain and 65,536 canonical bytes per document).
  At most two selected media keys use the original native image before/final protocol, with at most twelve
  derivatives per image. Each row-kind batch has constant statements and logarithmic indexed work; no scan,
  refill, recount or extra source round is added.
- Growth check: later reuse `test/community/growth-realm.test.ts` and the Content rules/media growth harnesses.
  Focused source and privacy outcomes live in `test/community/home-presentation.test.ts`; compiler typing alone
  establishes no native or physical cost proof.

### Cost: presentation settings and rules adoption

- Touches: fixed Realm authority/head/CAS, at most two media claims and one exact prepared Content source;
  one immutable revision, receipt and event. Rules authoring uses ordinary Content commands.
- Bound: O(changes log R), fixed before/final source anchors, one selected post plus at most 32 ancestors,
  at most 65,536 canonical bytes; no revision walk, recount or retry scan.
- Growth check: later reuse `test/community/growth-realm.test.ts` and `test/content/growth-threads.test.ts`;
  focused native outcomes live in `test/community/presentation.test.ts`. Type checking proves no native cost outcome.

### Realm rules authoring

Decision: new rules explicitly select the existing native `LicenseRef-rezics-terms`; Content attributes the post to the
signed-in account, and edits retain the stored licence through the native revision command.

`GET /v1/realms/:realmId/rulesAuthoring` is a private, no-store `realm:manage` preparation. It composes the current
settings/policy reader, the exact native Content revision reader, the existing 20-board Realm page, and native
`thread:create`/`post:revise` advice. Advice is current page evidence only; Content and Realm commands repeat their own
authorization and currentness checks. The page keeps none, available, erased, concealed and unavailable references
distinct. It returns no historical body unless the exact published Content reader currently admits it. Its final exact
Content observation follows board preparation and the second settings read, so late advice work cannot keep an earlier
body authorized. New Content publication and Realm presentation update remain separate acknowledged effects; only their exact acknowledged
revision is offered to the existing settings writer.

- Touches: two complete Realm settings/policy reads, including each reader's two selected rules and optional media
  references; one final exact rules authoring observation with native `post:revise` advice and the selected revision's
  thread/media metadata; one 20-item Realm board page;
  and at most one existing board action-evidence read per returned board. Each nested reader retains its own Access,
  Accounts, Realm, Content and partition checks.
- Bound: fixed work at a 20-board page, 33 posts per ancestry chain, two exact-source disclosure rounds, and 65,536
  canonical document bytes. The settings composition may retain up to five bounded copies of the exact selected body
  across its two selected reads and the authoring observation; response bytes remain fixed by the page and document
  limits. There is no board refill, revision-history walk or cross-home transaction.
- Growth check: `test/community/rules-authoring-journey.test.ts` varies unrelated Realm rows, Realm revisions,
  same-post Content revisions, selected media history and Realm authority history at 256/1024/4096 while checking
  fixed statement, row and response bounds. Installed publication-preparation and downstream action execution remain
  owned by their native commands.

## Current native Realm member count

`readRealmMemberCount(client, { realmId, at })` in `member-count.ts` returns only
`{ count, version }` from the supplied current Realm-home snapshot at live authoritative T. It does not authorize
reading a Realm or disclose account identities, coverage reasons or an endpoint. The header consumer performs its
ordinary current Realm/privacy checks before and at final disclosure and enriches its existing DTO.
The count is actual `realm_member` rows with `role = 'member'`, independent of explicit owners, grants, follows and
visitors. An initialized fresh Realm has zero at version `0`. Missing controls, partial initialization, missing removal
coverage and unsupported/not-yet-reached temporal frontiers return null (unknown). Home, SQL and deadline failures
propagate; they are never unknown or a fabricated zero. Keys must be full native routed Realm identifiers; counts
must be safe nonnegative integers and versions canonical nonnegative native bigint strings.

Row triggers cover every actual insert/update/delete, including physical account erasure, historical cleanup and
reconciliation. They lock the same source control before changes and update its version, count and temporal horizon
in the original source transaction. A replay/no-op/refusal changes nothing. A real close removes one contribution;
a same-T deletion follows the actual row deletion; a later rejoin adds one. Account tombstones, inverse/terminal
facts, Access role loss and pending erasure statuses never decrement. The existing membership engine remains the sole
transition, reservation and causal-proof owner, with its original receipts, grants and outbox atomicity. There is no
new erasure participant or account-bearing journal. Uncovered TRUNCATE is refused. Source positions are numeric
metadata on existing membership rows; Realm progress stores only numeric positions and resource keys. Deleting a
source row erases its position too, with no new account locator/custody inventory.

The forward migration adds a nullable source position without rewriting old membership history. Default community
work uses the existing maintenance queue and native commands, redriving durable outstanding controls every ten
minutes. A finite deployment Realm frontier is enumerated fifty raw Realm keys per segment. New Realm creation
and the first actual source write install their own controls. Legacy open rows receive positions fifty raw current
keys per segment through the indexed unkeyed source path; closed histories remain untouched. Only after that
installation completes under the source lock is a finite numeric cut captured. Seeding reads fifty raw open source
keys per segment before deriving contributions. It never counts a Realm on request or mistakes filtered EOF for
completion. During installation writers advance the source version but coverage stays unknown. During seeding,
changes to visited or post-cut keys apply once; unvisited cut keys are read in their actual current state later.
No seed can overwrite a live delta, clear pending work or reset the source version. All progress is native and
restartable; DBOS retains partition locators and continuation only, and each segment releases its home connection.
Each upkeep workflow runs at most fifty native segments before enqueueing its partition locator on the same
maintenance queue, bounding durable workflow history independently of the size of the source.

Native open SQL creates an immediate open-ended interval at its injected command T. Close SQL writes the actual
end at its command T (or deletes the same-T row); it does not schedule a future transition. The read horizon is at
least the maximum start of seeded/opened rows and the end of any actual close. Legacy finite intervals contribute
no open count, and an exact indexed maximum end establishes the earliest valid horizon. Until T reaches that
horizon the result stays unknown, even if elapsed worker readiness says otherwise. Explicit infinite unsupported
endpoints stay unknown. Thus future domain times cannot expose a stale aggregate; no historical request scan or
timer-based inferred membership change is needed. The existing erasure membership consumer's unavailable state
remains pending; only real source-row removal, whenever committed by its owner, affects this aggregate.

### Cost

| Operation                             | Touches                                                                                                               | Bound                                                                                                                                                                                                     | Growth check                                                                                                |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Read native Realm member count        | The native partition ownership key and exact `(route, realm_id)` source control in the caller's home snapshot.        | Two point rows/statements; logarithmic indexed blocks, independent of members and history.                                                                                                                | Later existing native growth harness; focused outcomes in `test/community/member-count.test.ts`.            |
| Maintain count with native membership | The exact source control and actual changed source row; first installation probes indexed open/unkeyed/end endpoints. | Constant work per actual row change; logarithmic indexed blocks. No account journal or separate command.                                                                                                  | Existing membership/transition harness at integration; no allowance changes.                                |
| Initialize existing counts            | Fifty raw Realm inventory keys, or fifty raw unkeyed/open source keys from one control and its finite cut.            | Fixed fifty inputs per segment; indexed keysets, finite native progress and one home per command. Closed history is never paged. Total work follows installed current keys and subsequent source changes. | Later existing native growth harness; restart/live-change outcome in `test/community/member-count.test.ts`. |

## Pending Realm claim review

Decision: `GET /v1/realms/{realmId}/claimRequests` keeps exact selection in the optional `inspectRequestId` query, outside cursor binding; it returns a safe current public claimant label/link and the mounted approval command, while exact terminal readback contains no claimant history.

`GET /v1/realms/:realmId/claimRequests` exposes the native `RealmClaimReviewPage` from
`realm-claim-review.ts`: `{claimRequests:[{realmId,requestId,claimantAccountId,state:'pending',orphanedAt,
claimEligibleAt,requestedAt}],next:string|null}`. This public-mounted operational read requires ordinary current
`realm:approve_claim` directly on Global with the actual actor, before Realm source checkout and again at final
disclosure. Realm management, moderator standing and Global reach do not substitute for that action. Denied,
unrelated and missing sources use the same `not_found` policy. No member, profile, email, body, Realm text, count
or authority is returned. Accounts' existing approval command remains the sole grant/approval producer; this read
never locks a claim for approval, changes state or grants ownership.

Only an active, currently orphaned Realm whose original 720-hour deadline has arrived is available. Pending
requests must match that exact orphan episode and have been requested between its original eligibility instant
and current authoritative time. Released initial and final snapshots retain the exact native head, lifecycle,
public-source epoch, original orphan deadline and request identity. Restore, approval, re-orphaning, removal or
changed source binding before final disclosure withholds the old source. Access is freshly prepared outside source
checkout and evaluated again in the final snapshot; revoked platform permission cannot disclose the page.

Limit is 1–100 (default 20); at most `min(limit,20)` pending keys are examined, including ineligible rows. One
partial-index seek orders by request ID within `(route,realm,orphanedAt)`; there is no refill, count, history walk
or all-Realm discovery. The signed native cursor binds the viewer/client/delegator, Realm, normalized limit,
partition epoch, original orphan episode, lifecycle/public-source epochs and last examined request ID. A full
examined page may return continuation even when its successor is empty. The selected dependency interface has no
key-ring port, so the native signer uses a process-lifetime random key; a process restart requires restarting the
listing. Invalid/expired tokens use `invalid_cursor`; a changed available source epoch uses `stale_cursor`.

| Operation                 | Touches                                                                                                                                                                             | Bound                                                                                                                                                                                                  | Growth check                                                                                                                                                     |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| List pending Realm claims | Two ordinary exact Global Access evaluations; initial/final native Realm/head and partition point reads; one pending episode index seek and at most 20 exact request revalidations. | At most `min(limit,20)` examined candidates and final full-key reads; fixed snapshots/statements plus bounded Access; logarithmic index seeks independent of unrelated Realms and historical episodes. | Focused `test/community/realm-claim-review.test.ts` asserts the candidate cap and exact pending index shape. Native growth execution is deferred to integration. |

Client contract decision: export the review operation and its query and response types from the installed client as aliases of the mounted Kernel route, preserving one closed wire contract for consumers.

### Cost: composed Realm claim review

- Touches: two authoritative-time reads and two exact Global `realm:approve_claim` preparations/checks; initial authorization uses one Global partition/context snapshot, then one Realm partition, source/head read and pending index seek. Final disclosure reads the Realm partition/source again, revalidates at most 20 exact `(route, realm_id, request_id)` rows and repeats Global partition/context authorization. Optional `inspectRequestId` adds one exact Realm/head plus request point read to each source snapshot, bound by route, Realm and request key; no history query is used. Public claimant identity uses the existing Accounts `readPublicIdentities` method in two rounds: up to 20 deduplicated page IDs per round, grouped by each ID's real route, plus one separate exact-selection ID when outside the page. At most 21 account keys are examined per round across at most 21 home statements. The optional presentation reader runs twice outside Realm checkout; each invocation keeps its existing two Realm snapshots, native Access decisions, one member-count point read per snapshot, at most one exact rules pin and at most two selected media keys. All snapshots and routed identity calls release their checkouts before the next Access or presentation preparation.
- Bound: pending selection examines at most `min(limit,20)` indexed candidates and at most 20 final exact request rows; an exact inspection adds at most one request row per source round and never changes the signed cursor binding or last-examined key. Each Accounts round performs no more than 21 exact account-primary-key probes and returns no more rows than requested IDs; page/selection output carries at most 21 labels of at most 4,096 characters each (at most 16,384 UTF-8 bytes per label), one Realm name of 1,024 characters and one description of 4,096 characters. The public payload is below 400 KiB before fixed IDs, timestamps and cursor, with the operational candidates limited to 20. The presentation reader's existing rules document remains capped at 65,536 canonical bytes and its selected media remains limited to two keys per invocation with at most twelve derivatives each. No account-wide, membership, grant or history reads are added.
- Growth check: `test/community/realm-claim-review.test.ts` covers the mounted public DTO, pending and approved exact readback, and cursor invariance; `test/community/growth-realm-claim-review.test.ts` retains the native page-prefix check. The Accounts `test/access/growth-public-identity-read.test.ts` owns the independent routed-ID prefix at 1/8/64 identities. The connected review journey at native growth 256/1024/4096 and nested runner/pool capture remains part of the deferred integration acceptance; this worker did not run acceptance checks.

### Cost: own claim status context

- Touches: the existing own-status reader performs one locating snapshot and two admitted Realm snapshots, preparing and evaluating `realm:read` and `realm:participate` on released anchors in each round. It reads the same current continuity and at most one exact request row in each admitted snapshot; `currentRealm` and `requestAdvice` are derived from those observations and add no SQL, history, grant or account reads.
- Bound: constant snapshots, statements and request rows, with logarithmic indexed work plus the existing bounded Access evaluations. The added closed response has fixed state/action fields and at most three ISO timestamps; `available` is advisory and the mounted request command rechecks its own authority and source.
- Growth check: `test/community/realm-claim-status.test.ts` covers the own pending/approved receipt, current versus old episode, null versus denied and the added current-context/advice fields. Existing physical and three-scale status measurement remains deferred to integration.

## Realm report target

`communityReportTargetFacts(client, { kind: 'realm', id })` returns a fingerprint for the active Realm and its
current revision in one routed query. `communityReportReadCheck` uses ordinary `realm:read` and current
native eligibility. Content owns report evidence, receipts and disposition. Exact report inspection authority
and current readership are both required.

### Operation: readRealmSettingsPage

`GET /v1/realms/:realmId/settings` (`realm.settings`, `realm:manage`) prepares the existing
Realm commands. It requires current Realm readership and management;
public readership or owner labels alone grant nothing. Required dependency failure withholds the
response. Source/head, lifecycle or partition changes during composition withhold the whole
response. Governance read-only state disables the advisory operations. Every command still owns
admission, preconditions, reauthorization before replay and writes.

The response is `{snapshot,operations}`. `snapshot` structurally extends Web's existing
`RealmAppearanceSnapshot`; `head` and the ETag are the actual Realm revision used by If-Match.
It includes summary, visibility, governance, current votes, address and the nullable Context ID.
An available update permits metadata edits. Selecting a Context still needs its own authorization.
Rules summaries use Web's existing first-line 160-character title and remaining 800-character summary,
alongside the exact pinned canonical native body, SPDX licence and SHA256.
A later post head never replaces that revision.

Decision: keep Web's existing optional interface: selected concealed references have `state:"none"`
and `value:null`, with their selected IDs retained only in `presentation`; dependency failures use
`state:"unavailable"`, and unset references also use `none`.

For example, `snapshot.rules` is `{state:"available",value:{postId,revisionId,title,summary,body,
licence,sha256}}` when disclosed, `{state:"none",value:null}` when concealed, and
`{state:"unavailable",value:null}` on optional source failure. Avatar/banner reuse Content's exact
`RealmPresentationImage`, without transport keys, credentials, signed URLs or private provenance.
Only the two selected image keys and one selected rules pin are resolved. No candidate inventory,
media claim, receipt, idempotency key or successful-write evidence is created by GET.

Two current owner reads of the selected references precede the final freshly prepared Access/source
round; changed optional facts become concealed. Foreign preparation happens on released source
connections. This composes rechecked native observations, without an atomic cross-home guarantee.
The response is private and not stored. Request identity and Access's current session provenance
remain the mounted HTTP/Access owners' responsibility; Web keeps its existing caller lifetime.

Settings checks the manager's native account before and after composition. An inactive or fenced
account, a session below the current authentication floor, or a change to the floor or operator binding
withholds the whole page even when the management grant remains. Optional selected-content changes
continue to use the existing concealed or unavailable variants.

`operations.update` names PATCH `/v1/realms/:realmId`, `changeAddress` names PUT
`/v1/realms/:realmId/address`, and `reserveMedia` names POST `/v1/realms/:realmId/media`.
Their headers, preconditions and selection requirements are advisory. PATCH preserves omitted
presentation, Context, votes, reading schedule and app IDs. A supplied presentation must include the
complete strict object. Rules preparation and media claim remain internal to the existing update
command. There is no settings writer, asset picker or upload/lifecycle engine here.

#### Settings read cost

The locator uses ordinary Realm readership. Two separate deadline-bound checkouts each read one
account by route and ID, retaining only its authority fields. Each of two read-only source snapshots
freshly prepares `realm:manage` and `realm:read` outside checkout, then reads one partition, the Realm's exact revision
head and one binding. The Realm join uses its routed identity and exact revision keys. Protected Realm
eligibility can probe the current ban for the actor and delegating principal. Auth, Access formulas,
optional media and rules keep their independently budgeted calls.

The source compares the complete Realm, binding and home observations. Each retained Realm copy has one title
of up to 1,024 Unicode characters, one summary of up to 4,096, and at most 64 ASCII address bytes. PostgreSQL
enforces the address grammar. The source signatures and final JSON serialize these bounded fields separately.
Two optional selection rounds each inspect at most two image keys (twelve variants per image) and one exact
rules pin (up to 33 ancestors and 65,536 bytes per owner body read). These limits include examined source data
only where the corresponding exact or bounded index path is reached.

The focused behavior is exercised by `test/community/realm-settings-page*.test.ts`. Growth acceptance must
vary Realm revisions, unrelated Realms and retained authority intervals independently of the selected media
and rules histories, capturing actual Auth, Access, Community and Content executions.

### Search Realm entry presentation

`realm-discovery-entry.ts` composes anonymous Realm disclosure, active Realm address claims, current viewer
actions and selected Realm avatar media. Every displayed identity and follow target is the exact Realm ID.
Current `realm.home` and `realm.join` operations supply entry and join advice. Library supplies the viewer's
current follow status. A missing optional producer yields unavailable advice. Search rechecks the same public
and viewer evidence before disclosure.

Each observation admits at most 100 Realm keys, one batched viewer-action read and at most one selected avatar
per Realm. It releases owner snapshots before Access, Library and media operations. A fresh owner round drops
a changed Realm. A Realm with an active address opens at its named route. Other readable Realms open by UUID.

### Book editor same-home placement inventory

The authenticated Book editor may read `/v1/books/:subjectId/realmPlacements/sameHome`. This is a bounded
current-adoptions view for the Book's native partition, not an all-Realm list. One indexed prefix over the
authoritative current head admits up to 20 candidates (one overflow lookahead) and checks Book access and
each placement's current publish and Realm authority. An unavailable, moved or unstable source
or overflow returns same-home `preparing` without a partial page. An empty ready result is scoped to
manageable same-home placements; `allRealms` remains `preparing`. No inverse projection, broad scans,
cross-home dispatch, or global readiness are introduced.

### Cross-home Realm publication intent

The internal Community command records a cross-home intent under the ordinary Realm publication
authorization and governance lock. Its receipt binds the original Subject, Realm revision and exact
slot head. The durable row records its native home, epoch and topology generation. The open command
precedes any publication, inverse candidate or Work reservation.

The original actor can reauthorize and record a terminal abort under the same Realm lock and
current native generation. The abort transaction stores the terminal marker with its own Command
receipt and outbox event. Repeating the same command returns that historical receipt. Recording a
new abort receipt requires the intent's original topology generation.

The internal Community application stage reauthorizes the original request and observes its exact
committed Realm receipt, source generation, slot, write basis and opened event. It releases the Realm
connection before reserving the original Subject at the Work home. The reservation binds both native
generations, the Realm source position and transaction, and the original intent's expiry.

The Work stage repeats the Realm and Subject observations before dispatch. One current Work
transaction records the dispatch, inserts the private original Subject and Realm candidate, and emits
its command receipt and outbox event. The candidate identifies a slot and carries no verdict. A
recorded response identifies the committed Work receipt and may be replayed under current account
authorization. Unknown commits remain uncertain. The stage is available on the bound internal application.

Dispatch also installs the Work-home hold in the same transaction. A Core topology change checks one
indexed pending row in the affected Work home and refuses the change while a hold exists. Position
advancement proceeds normally. Elapsed expiry retains the hold.

The trusted Community application coordinates publication with the original actor, idempotency key,
deadline, Realm revision, Subject and expected publication head. It first tries native Realm
finalization so an authorized replay can retrieve a committed receipt without restaging Work.
A preparing result allows one Work stage, and a recorded stage allows another finalization attempt.
An uncertain result returns to the caller with the original request identity for retry. The
application also accepts an explicit abort with the same operands.

The Realm finalizer reauthorizes the request and reads the outstanding dispatch, candidate and
exact Work receipt before opening the Realm transaction. The movement hold preserves that Work
dispatch until the Realm has reached a terminal decision. Under the existing Realm
governance lock, the command checks the original source generation, current Realm revision, expiry
and exact publication head. It records the adopted publication and Work dispatch transaction on
the intent and uses the ordinary publication writer in the same command. Abort and adoption compete
for that one terminal decision. A replay reauthorizes before reading its historical receipt.

The worker receives either exact Realm terminal outcome for a dispatch. It first checks the original
accepted basis, current Realm generation, and committed terminal basis and event on the Realm home. After releasing
that connection, it locks the Work home and matches the original Realm tuple and current Work dispatch
basis and event. The receipt records the Realm terminal transaction, position and event ID. An
adoption also binds the committed publication ID and the exact dispatched Work transaction. The
existing native adoption projection identifies the exact private intent and delivers its receipt
through the same Work receiver. Minimizing a publication's actor preserves the terminal proof.
The original dispatch and candidate remain retained.

An abort received before dispatch has an independent dispatch wake-up. A replay from a previous Realm
generation can recognize an identical recorded receipt. A first acknowledgement requires the current
Realm generation. Missing, changed or unavailable proof retains the hold.

The internal protocol uses unchanged native homes while custody is outstanding. Physical transfer of
unresolved custody, destination activation, and inventory readiness still require an acknowledged
Core copy and reconciliation of each owner's retained evidence. Ordinary publication remains the
public action.

The default Community worker also projects committed ordinary Realm adopt, withdraw and reject
events. It checks the event ID, epoch, position and payload against the current Realm home outbox
and the exact retained decision, then releases that connection before inserting the Work key.
Retained decisions can replay after the source advances its epoch. Reordered and repeated
decisions keep the first seek key. The candidate stores only the original
Subject and Realm slot. Complete inventory reads still require installation of historical keys,
acknowledged live coverage and current authorization for each selected Realm decision.

For private maintenance, `bun scripts/repair-publication-subject-candidates.ts begin <partition>`
from the Kernel workspace captures one active Realm home and prints a cursor. Save that cursor and
pass it as one JSON argument to `bun scripts/repair-publication-subject-candidates.ts step <cursor-json>`.
Each step reads at most 21 ordered native slot keys and applies at most 20 Work commands. The command
preserves an existing seek key and releases the Realm snapshot before opening any Work command.
Repeat the same saved cursor after a lost result. Save the returned `next` before advancing, or stop
when it is null. The step rejects a changed source node, epoch or topology generation and does not
advance if the source changes while Work commands run. Committed keys remain safe to replay.

This repair reads the retained heads of one historical source. Normal event delivery continues to
project concurrent publication decisions. Finishing the walk does not certify an event checkpoint,
destination activation, or all-Realm inventory readiness. The cursor is private operator input.

The private Subject inventory reader carries the bounded Realm candidate page and disclosure cursor.
It needs an explicit, current coverage proof from the source owner before reading candidate keys.
It checks each Realm with the current viewer and binds the cursor to that viewer, the Work home
generation and the coverage generation. Hidden rows and raw lookahead do not appear in the page or
the cursor. This reader is not mounted in the same-home endpoint or any other transport.

The private repair also retains one fixed-cut replay step for a future installation owner. Capture the
active source before and after the historical walk and save both positions. A replay step accepts
only one unchanged native home and processes at most eight contiguous positions between those cuts.
It confirms each retained publication decision before projecting its original Work key. The source
snapshot closes before Work writes, repeated decisions retain their seek key, and neither custody nor
the regular consumer checkpoint changes. An unavailable event or a gap leaves the frontier at the
caller's previous acknowledgement. Current Core allows eventless coordination positions, so a gap
requires exact Core evidence before a future installer can cross it.

Durable installation needs an enrolled source roster, a persisted progress fence per source, and
native evidence for live progress after the fixed cut. Activation also needs independently verified
destination coverage and Core transfer receipts when a source or Work home moves. Scheduling the
historical walk, draining a fixed cut, or replaying an older projection cannot supply those proofs.
