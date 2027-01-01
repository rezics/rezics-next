# Following and count costs

[Library](README.md) · [Cost index](README.md#cost)

Include replacement metadata and private-count delivery when pricing follow and unfollow. Read loss must still allow removal.

## Follow

The retained native inputs are `test/library/follow-counts-outcomes.test.ts`,
`test/library/follow-count-bootstrap.test.ts`, `test/library/follow-count-bootstrap-growth.test.ts` and
`test/library/follow-counts-growth.test.ts`. The outcome entry point installs the file URL of
`test/library/support/follow-counts-driver.ts` and imports the authoritative seventeen-outcome suite once.
That factory uses the existing `createLibraryDriver` world, original kernel Responses, native source reconciliation
and target delivery, and the shared growth capture/classifier. The additive native fixture ports expose existing
Auth provisioning/consent, bearer transport and observation of actual Access calls; they confer no authority.
Fixture setup provisions independent ordinary Auth actors in bounded groups, growth target creation reuses
existing ordinary accounts, and construction failure settles every owned host, executor, client, pool and database
before another fixture can acquire Auth workflow ownership.
The Follow child executor keeps its canonical HTTPS issuer, audience and same-origin JWKS URL; its
fixture-only fetch wrapper routes that exact document to the live Auth fixture server and delegates every other
request to the original transport.

These restored inputs do not establish native completion. The current world lacks an Auth account-operation host
for operated-account creation and terminal deletion. Whole Library page observations must include raw examined
work, including owned-graph pages; missing observations fail explicitly. Count-role exhaustion never establishes
whole-participant completion. Shared work-payload observation and minimizer custody remain unresolved. The original
bootstrap contract file is absent, and newly provisioned accounts are
already bootstrap-complete under the runtime migration; they cannot stand in for pre-hook legacy coverage.
The retained first-page inputs require that native legacy population boundary rather than a SQL reset.

The suspension/reactivation and terminal-purge outcomes capture genuinely pending native work before its first
target application, deliver that same handle and observe count 1 before their lifecycle commands. Later deliveries
replay the original handle after acknowledgement, as the duplicate-projection outcome also requires. Every replay
still reconciles current native source eligibility; capture never manufactures pending work.

Readable published Zones are independent native targets registered with the common Follow engine;
Subject, Collection and Realm keep their existing adapters. Zones have their own follow target. The registration
uses the native Zone metadata read, including current `zone:read`, owner eligibility and lifecycle/withholding
rules. Private Zones are not published targets, even for their owner. Agent, Book and public Concept remain
Subject targets. Following supplies no membership or access authority.

A FULL followed Zone row carries `target: {id, type: "zone", label}` and
`destination: {kind: "zone", zoneId}`. The producer selects the Zone's current primary-language name using
Composition's existing name selector; it never recovers withheld labels. An absent name or unavailable read
conceals the projection. A final native read compares revision, visibility and disclosed name after related
reads; a changed, unreadable, withheld or deleted target returns `target: null` and
`destination: {kind: "unavailable"}` while retaining the private edge. No client alias inference, fallback
read or separate subscription store is involved. BASIC does not hydrate targets. FULL remains private/no-store.
Removal of a retained Zone edge resolves no Zone payload and preserves explicit negative intent and receipt
semantics. Registered observations share the bounded page concurrency of four and the original deadline.

The forward Follow migration widens the graph and both constrained private-count relations together.
Zone replacements use the existing source hook, owner outgoing counter, negative revision, delivery and
terminal-follower cleanup. Their internal target total is initialized at its first native delivery, so existing
partition bootstrap coverage is unchanged. The private target-count HTTP vocabulary remains Subject,
Collection and Realm; Zones add no public counts, recommendation or ranking projection.
Zone follows do not enqueue activity backfill.

Each [Realm category](../community/docs/publications.md#realm-home-publication-shelf) is a separate routed Follow target.
The target ID comes from the exact shelf. Following one category leaves the other categories, Realm membership
and individual Subject follows unchanged. A Realm without a Context has no category targets. Knowing a target ID
does not grant access.

FULL returns the current Realm title as the target label and `destination: {kind: "realm_category", realmId, category}`
with the exact `characters`, `works` or `concepts` key. The Realm owner admits each observation, and Library
compares the identity, Realm, category, revision and label before returning it. A rename preserves the edge
and updates the label. An unavailable category retains the private edge and its remove action. Category
edges use the standard Follow activity inventory and inverse delivery. Their internal total is initialized
on first delivery for fanout and erasure. The target follower-count APIs continue to admit Subject, Collection
and Realm.

Verify native publish/follow/replay, selected-kind and mixed FULL pages with bounded cursors, label changes,
revoked/private/withheld/deleted concealment, unfollow after read loss, refollow denial, follower isolation and
outgoing-count/source-delivery continuity. `test/library/zone-follow-target.test.ts` covers projection and
final read loss. `test/library/zone-follows-http.test.ts` covers native commands, receipts, removal and count sources.

Create/refollow requires real current target authority at native command T through prepared command support.
Stored source originals never change when Semantic identity moves. Exact authorized receipt replay precedes deferred
target failure; replay/no-op emits no new invalidation or replacement. Explicit removal remains negative across
later Library/membership intent.

- Touches: An account admit, then a target resolve. A subject uses `subject:read`. A Collection is one primary-key read and must be active and public, unlisted, or curated by the actor. A Realm uses `realm:read` and one Realm read. The command then upserts one `follow` primary key and reads it back. An unchanged row normally aborts before the receipt. Typed Page operations retain the no-effect receipt. The event subject is the account id. Follows are not counted in public.
- Bound: The follow body is `R` `O(1)`, `B` `O(L(N))`, `S` 2, plus the admit, the target resolve, authorization and the envelope. The Realm and subject resolves add their own Access and semantic bounds.
- Growth check: `test/library/follows.test.ts`: `statements per follow, membership step and page stay equal as unrelated follows grow`. Explicit Collection follows keep statement counts equal as unrelated follows grow. Blocks are not classified. `test/library/follow-store.test.ts`: `apply and page statement counts and examined rows stay constant as unrelated follows grow` applies intent `follow` as unrelated follows grow: one statement, one `library.follow` row, no sequential scan, constant rows and logarithmic blocks. `test/library/page-growth.test.ts` measures the Library Follow HTTP command and the in-progress entry follow branch, including native authorization and subject resolution, across the documented history axes.

## Page follows

The [Page adapter](adapters/page-follow-target.ts) registers `page` with the native Follow engine.
The [Page owner](../content/pages/follow-target.sql) checks the Page and publisher by ID. Public and unlisted
Pages admit readers with their address. Private Pages never admit a new follow, including from the team.
Each observation uses one partition-coverage point, one Page, one owner and one erasure fence.
FULL verifies the Page version, visibility and name again before returning its label and
`destination: {kind: "page", pageId}`. Loss of disclosure preserves the personal edge and yields
`target: null` with an unavailable destination. Public profile records omit unlisted Pages as well.
Names, destinations and previews are resolved live. The edge contains no copy of them.

`PUT /v1/follows/{pageId}?pageSubscription=yes` creates or updates an explicit follow with priority
and a [recent article preview](../content/pages/social/README.md#follow-a-page). Choose `no` to keep
the follow and stop previews. Omitting the option preserves an existing choice. Audience defaults to
private on creation and keeps its current value on updates. The subscription itself is private.
`DELETE /v1/follows/{pageId}?targetType=page` clears both choices. If absent, the typed removal
acknowledges the supplied ID without reading the Page or inserting an edge. A typed Page no-op
retains its command receipt so retrying it after a later change cannot undo that change.
Ordinary Library removal also clears any subscription. Each changed intent uses the existing Follow
event, personal history, source replacement and terminal follower erasure. The Page has no activity
backfill. Its internal target total starts at first inverse delivery, as for a Zone.

Publisher analytics answer how many readers have saved the Page and how many of those selected previews.
The existing asynchronous inverse answers current delivery eligibility, can lag a committed write and
has no subscription information. The [Library baseline](../../db/library/migrations/20261225185307_library_baseline.sql)
therefore derives both stored-choice totals from `library.follow` inside the source transaction.
Suspending a reader preserves saved choices. Erasing the reader removes them. Each write updates a
single aggregate keyed by Page and follower partition and can delete it on the last removal.
This costs at most two point statements, including during [account cleanup](erasure-follow-counts.ts).
The [mutation plan](follow-operation-bounds.ts) reserves those points and Page priority index maintenance.
A role-gated [analytics read](adapters/page-follow-counts.sql) verifies complete partition coverage
and sums at most 4,096 aggregates in one Page range, independent of audience size.
The [personal list](adapters/followed-pages.sql) seeks one owner range in subscription, update time
and ID order, reading ten choices plus one witness. The cursor keeps PostgreSQL microseconds.
[The lifecycle test](../../test/content/page-following.test.ts) crosses both read paths, preview,
visibility change, no-effect replay and removal.

## Unfollow

- Touches: Current own-account `follow:delete` uses the native scope/principal/grant/denial formula before receipt replay. An existing own edge supplies its immutable original target identity/type; removal never resolves that target or reads its private payload, including after hiding, deletion or unavailability. An untyped request without an own edge requires ordinary current target resolution. The typed Page acknowledgment is described above. An explicit unfollow is not overridden by a later implied follow. The event subject is the account id.
- Bound: `R` `O(1)`, `B` `O(L(N))`; one own-edge read before preparation, one recheck, one upsert and one read-back, plus current own-account admission and the envelope. A stored removal has no target-home read. Only absence adds target resolution.
- Growth check: `test/library/growth-personal-writes.test.ts`: `Unfollow has constant rows and statements as follows grow` checks the whole command at scales 1, 4 and 16 while the owner's follows, other accounts' follows in the same and another partition, Collection targets, Access accounts, receipts, outbox events and write-basis rows grow by 500 × scale per relation.

## Membership follow

- Touches: `trustedAccount` for `library.follow.membership`, then the same follow upsert and read-back, with implied intent and reason `membership`. The library command does not resolve the Realm. Community's join step is the caller. An explicit unfollow is preserved by the upsert predicate. The event subject is the account id.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 2, plus trusted-account authorization and the envelope. No subject, Collection or Realm read inside this command.
- Growth check: `test/library/growth-personal-writes.test.ts`: `Membership follow has constant rows and statements as follows grow` checks the whole command at scales 1, 4 and 16 while the owner's follows, other accounts' follows in the same and another partition, Access accounts, receipts, outbox events and write-basis rows grow by 500 × scale per relation. `test/library/follows.test.ts`: `statements per follow, membership step and page stay equal as unrelated follows grow` still checks membership statement counts at 1, 8 and 64.

## Maintain source follow replacement metadata

The forward `follow_count_source` migration installs `follow_count_source_change` on `library.follow` itself.
Explicit follow/unfollow, entry-implied follow and the trusted membership owner command keep their existing
SQL, DTOs, receipts and private `{targetId}` event. Previously prepared SQL also fires the storage hook. There is
no Access trigger or write in an Access transaction. Ordinary writers retain their native `shareAccount` barrier;
the hook reads only the keyed current `access.account` state/fence as eligibility data, never grant/role authority.

`library.follow_count_source` has primary key `(route, account_id, target_type, target_id)`, positive native bigint
`revision`, `source_following`, `desired_eligible` and nullable `pending_since`. This is one current replacement
per original, including negatives after physical DELETE; raw `follow` remains truth. Original identity and owner
route cannot be updated. Every actual changed row increments its revision, including reason-only changes; an
identical row UPDATE, implied conflict, explicit no-op or receipt replay does not. Reinsert advances the retained
revision. `desired_eligible` is raw following AND current account active AND not fenced; a missing account is
ineligible. This saved value is never delivery authority. Every future delivery must reread native account/follow
under the account barrier before applying, including a positive first application.

`library.follow_count_owner`, keyed `(route, account_id)`, holds native bigint `observed_live_count` and explicit
`bootstrap_complete=false`. Missing owner/pair metadata is unbuilt, never ready zero or revision zero. The count
is the sum of raw following states **already represented** by source rows, independent of incoming eligibility.
It becomes the outgoing live total only after a separate bounded bootstrap proves complete coverage. The hook
never declares any owner complete, even one first seen after migration. It locks this owner point before reading
the pair's previous `source_following`; its delta is current raw following minus previously represented following
(absent means unrepresented, not absent raw truth). Thus first-touch legacy UPDATE incorporates current live state,
first-touch legacy DELETE records a negative without subtracting unknown coverage, and concurrent first/last
changes cannot lose or double-count a represented edge. Native bigint overflow aborts source, metadata, counter,
receipt and outbox together; it never wraps or resets.

Cutover is transactional DDL plus a `SHARE ROW EXCLUSIVE` lock on `follow`: pre-existing source mutations finish
before installation, and later mutations, including old prepared statements, cannot bypass the hook. This proves
all-writer coverage after cutover, not legacy population coverage. Existing follows are deliberately unseeded.
A reader snapshot predating installation proves no baseline, and an absent head is not version zero. Future
bootstrap must start in a fresh native transaction after observing installed coverage, take the same account
writer barrier and owner counter lock, then page original follow keys, arbitrating each pair under its primary-key
lock. Insert a missing pair at revision 1 from current native truth and add its raw live state exactly once;
already represented pairs retain their revision unless current truth changes. Hooks behind the cursor represent
their own changes. Only complete exhaustion under this arbitration may establish coverage. No chronology is
inferred from `updated_at`, UUIDs or a global stamp. The default worker below installs bootstrap and acknowledgement.

`pending_since` uses database statement time, retains the minimum uncompleted age across coalescing and starts
again only after a future acknowledgement clears the current revision. The partial index
`follow_count_source_pending(route, account_id, pending_since, target_type, target_id)` supports owner-local oldest
work. Partition/global health reduction and discovery remain separate required producers; this owner-leading
index alone is not a global health sampler. Retain negative rows/revisions while the account is active; no GC,
TTL or revision reuse. Terminal erasure must fence writers and acknowledge target withdrawals before deleting
source payload/head. This migration supplies no terminal withdrawal, cleanup completion or identity participant ACK.

The [private-count runtime below](#maintain-and-read-private-follow-counts) composes source reconciliation,
bounded bootstrap, account effect admission, current-source delivery, target replacement and count HTTP.
Account effect work preserves event time and unprocessed age through queued/pending/ERROR/lost work; readiness
includes effects consumerReady and consumer lag, never heartbeat freshness. Suspension changes incoming eligibility
through that maintenance, not raw outgoing intent or this counter. Counts remain private.

- Touches: One original follow and fixed owner-local source/counter/index points in its same native transaction;
  one keyed account data read. The hook executes five SQL statements on a live delta, four otherwise. The outer
  statement and command envelope remain as above; nested trigger statements are additional work.
- Bound: Constant changed rows/statements per edge and indexed depth `O(log N)`, with one-owner counter contention.
  No follower/target/history scan, global clock ordering, fanout, full backfill or owner/global COUNT. Count reads,
  maintained canonical support and full native API costs require their own evidence.
- Growth check: `test/library/follow-count-source-storage.test.ts` uses the shared `checkGrowth` series rule at
  scales 256, 1,024 and 4,096, with five warm-ups and five measured repetitions per scale. Each warm-up and
  measured run consumes its own released subject and fresh idempotency keys; all 30 negative follows are prepared
  through ordinary native commands before capture. The selected owner and hot partition stay fixed while unrelated
  source owners/targets, own negative source history and same-partition Semantic revision history grow at the three
  scales. Before the first scale, the fixture creates an unrelated native subject and seeds 8,192 additional
  production-shaped `semantic.revision` rows for its route, subject, release and kind. The ordinary shared lifecycle
  settles and analyzes these rows before every capture. Every run records whole-command rows, statements, blocks,
  nested `auto_explain` documents and backend ids. The measured exact `core.receipt` lookup is attributed with the
  shared statement-occurrence records; raw warm-up plans retain its normalized statement, backend and plan
  shape. These plan observations do not establish execution counts or a custom-to-generic transition. Every
  measured `semantic.revision` node must use the same bounded primary-key point plan at the smallest and largest
  scales, with no sequential scan or unrelated revision filtering. The source and counter relations also require
  positive work and zero sequential scans. Synthetic negative cardinality and isolated rollback/overflow/DDL
  invariants remain primitive-only; every positive measured follow/unfollow uses the native fixture and production
  commands. `growth.json` retains populations, per-occurrence accounting and the actual series verdict; `plans.json`
  retains raw nested plans with rows/removals, loops and buffers.
To establish calibrated execution, account for each receipt execution per backend across warm-ups, discarded
  invocations and measured runs. A report containing only measured statement occurrences cannot establish
  that sequence. Never count raw plans as executions or nest a second capture inside `warmup`.

## Maintain and read private follow counts

Follow counts use Library contract vocabulary/errors, pure scalar/health rules, port-driven read,
delivery and bounded partition applications, and native SQL/DBOS adapters. Default Library composition binds
Access account/authentication/public-agent observations, Community Realm existence and Semantic epoch admission.
Producer contracts retain their owners; the application passes the original actor, native instant and deadline.
Compatibility entries keep callers and error identities stable. Public Collection discovery imports only the
independent aggregate and health observation adapters, never private count reads, source delivery or target work.
The application dependency points inward; platform consumer-lag metadata is a public constant-cost observation.

`test/library/follow-count-application.test.ts` covers authority and health ordering, zero versus unknown,
identity and agent-binding changes, nonpublic curator fencing, retained source delivery, bounded segments
and the default composition. Check sparse order, opaque cursors, read-loss unfollow and native growth separately.

The [private-count authority](../../../../docs/capabilities/library/private-follow-counts.md) owns disclosure, canonical totals,
readiness and terminal custody. The default Library worker installs bounded source/target bootstrap, current-source
delivery, account admission and the partition health tree. `GET /v1/followCounts/:targetType/:targetId` and
`GET /v1/followCounts/outgoing` consume those maintained rows through native bearer, scope, platform admission and
management checks. No count or follower identity is added to a public DTO.

Cost: source/target work touches indexed original, support, total and exact receiving locator keys; bootstrap and
account pages examine at most 100 immutable keys. Terminal work withdraws at most 100 exact locators or source rows
per phase and retains source evidence until receiving commit. A count reads constant root metadata at both ends and
one indexed total (or own counter), with O(log N) index depth independent of followers/history/group size. Health
sampling follows the [all-home idle and fallback rules](../../../../docs/capabilities/library/follow-count-maintenance.md#kernel-maintenance-readiness).
The ordinary sweep samples up to 32 homes together and reduces at most 16 children on each of three levels.
Only groups with unfinished homes need a child. Each child rechecks
up to eight homes. A failed sample keeps every group eligible and the sweep reports failure after sibling recovery.
Verify native outcomes, identity, custody and cost before relying on these bounds for platform admission.

## Following visibility

The owner-only `GET /v1/follows/:targetId` includes the current audience and transaction ID together
on a live follow. Read BASIC when editing a specific target, independent of the owner's list cursor.
An unfollowed row omits both fields. The ordinary list, write responses and public projections
keep their existing fields.

An explicit `PUT /v1/follows/:targetId` accepts an optional `audience` query value, private by default.
Implied follows start private. A repeated follow preserves the audience of the live edge. Unfollowing
removes it from all lists and a later refollow makes a fresh choice. An owner can change one live
edge with `PATCH /v1/follows/:targetId` and its observed transaction ID. This guards against publishing
a replacement follow. The patch changes only the audience, leaves the original time and reason intact
and emits an empty private audience event. It triggers neither follow-count replacement nor feed work.

On `DELETE /v1/follows/:targetId`, send `expectedAudience=private` to keep public follows intact.
The private condition also allows the usual explicit opt-out when no edge exists and the target is
readable. Use `expectedAudience=public` to remove only a live public follow. An audience mismatch
returns `409 conflict`. Omit the query field for unconditional removal.

The serializable command checks the audience on its existing owner point read after receipt lookup.
This adds no target read to stored removals. Retry with the same key and condition. Changing or
dropping the condition on a committed key returns `422 idempotency_conflict`. A private request on
an already unfollowed edge keeps a receipt without an event or a count update, so a lost response
cannot remove a later refollow. The untyped unconditional unchanged case still aborts before receipt creation.

`GET /v1/followRecords` supports an optional private or public audience filter under the ordinary owner
admission. `GET /v1/publicFollowRecords?accountId=…` always selects public rows, including when an owner
visits their own profile. Guests and signed-in visitors receive only target links readable under their
current access. The profile requires an active, unfenced account with Collections enabled in public
views. The native point and full Following directory remain owner-only. No reason, membership, follow
timestamp, original transaction, count or undisclosed target is projected publicly.

Both record lists seek descending update time and target ID under an owner index, adding the audience
prefix for filtered pages. Read at most 21 live rows, present up to 20 via native FULL checks and recheck
the same bounded public range and home admission before returning. A sparse page can have a continuation.
The sealed cursor binds account, viewer, operation, filter and home epoch.

## Follow read

- Touches: One `follow` primary key for the caller and the target. The read is a single autocommit statement. Another account receives no row. There is no public count.
- Bound: `R` `O(1)`, `B` `O(L(N))`, `S` 1. No envelope, because this read is not a command.
- Growth check: `test/library/growth-personal-reads.test.ts`: `Follow read has constant rows and statements as follows grow`. Whole-read rows and statements stay constant and blocks stay logarithmic at scales 1, 4 and 16 as the reading account's follows, other accounts' follows in its partition and another partition, Access accounts, receipts, outbox and write-basis rows grow by 500 rows per population times scale.

## Follow page

`GET /v1/follows` selects all kinds by default. `targetType` narrows the result to `subject`, `collection`,
`realm`, `zone` or `realm_category`. With `targetType=subject`, `accountKind=actor` selects followed accounts
under People and `accountKind=organization` selects followed Organizations. Supplying an account kind without
the Subject selector is invalid. A catalogue Person or Organization alone does not establish an account.

Explicit and Library-implied follows record only the [agent's account kind](../access/identity-contract.md#followed-account-attribution)
during preparation of a new live edge. Existing agent edges enter the index from their native binding, including
verified originals. The selector belongs to the private follow. The original Subject ID remains the key for removal,
replay and cursor ordering. Following an ordinary catalogue Subject before an account links to it records an
ordinary Subject follow. Unfollow and refollow start a new selection with the current binding.

BASIC returns the private edge. On FULL pages, only stored account follows require a fresh account observation
for the currently authorized terminal Subject. All kinds, People and Organizations present the matching account
as `target: {id, kind, displayName}` with the current `accountHandle` when available. The Subjects filter keeps
its catalogue summary after the same check. A handle is a current label only. The original Subject remains
the command key. A concealed Subject, lost binding, unavailable identity or changed kind yields `target: null`
in every list. The row remains removable and consumes its place on the page.

The private and public visibility directories apply the same check to the admitted page before presenting
an account's current name. Missing account targets retain only their private record and are omitted publicly.
Neither directory substitutes an old Subject label for a withheld account. The selector stays internal.
Read it with the existing bounded page and resolve only distinct admitted account terminals, at most one
batch of 100 on Following or 20 on a visibility page.

- All-kind pages use `follow_account_page`, selected target types use `follow_account_kind_page`, and account
  filters use `follow_account_agent_page` on live agent edges ordered by follower route, owner, account kind,
  descending update time and target ID. Both cursor branches seek the same population before limiting results.
- One page statement reads at most two bounded branches. Its row cost is `O(s+1)` and block cost is `O(L(N)+s)`.
  HTTP requests `min(100, s+1)` rows and probes one more row with the same selection at size 100. The sealed
  cursor binds operation, owner, both selectors, following state and partition epoch. Each page reads current
  rows in the same keyset order. Account hydration is bounded by the displayed page.
- `test/library/personal-http.test.ts` covers mixed Subjects, account-only continuation, mismatched cursors,
  loss of visibility and removal. `test/library/following-kind-growth.test.ts` also exercises empty People
  pages as the same owner's other Subject follows grow.
- Growth evidence: Existing all-kind measurements remain in `test/library/follows.test.ts` and `test/library/follow-store.test.ts`. `test/library/following-kind-growth.test.ts` now captures the whole HTTP selected-kind path with a fixed 102-edge Subject neighborhood while unrelated owner follows grow at 64, 512 and 4096, then keeps that population fixed while receipt, outbox and write-basis history grow independently. It records the first and deep FULL pages, empty and denied results, native page SQL/derived binds/plans, rows, buffers, statements and bytes against `follow-operation-bounds.ts`; native measurement execution remains post-integration.
