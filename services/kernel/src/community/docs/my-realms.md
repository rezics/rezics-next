# Find joined and followed Realms

[Kernel Community](../README.md)

[Own Realms](../own-realms.ts) reads confirmed memberships. [Follow destinations](../following-realm-targets.ts) come from a separate Library choice. Neither grants management authority.

## Realm participation and following

The Realm home exposes membership and following as independent actions. Public self-join and manager add-member
return `202 { workflowId }`. Protected Realms require manager admission via `POST /v1/realms/{realmId}/members`.
The initiator must be a different account from the target in a protected Realm. Adding yourself
through management is a self-join and requires public visibility. The roster checks the final Realm read.
New commands check the existing active Realm read before writing a workflow receipt. The workflow repeats
the check at authorization and under the existing publication lock.
The durable join step can add the corresponding Realm follow. An explicit unfollow takes precedence over an
implied follow when a later join settles. Leaving or manager removal preserves the existing follow. A ban can remove a membership-implied follow without altering an explicit follow.
Roles alone create neither membership nor a My Realms entry.

The first protected joins can reach publication in reverse permission-time order. A losing first installation
of the shared member role retries the whole command once on its exact grant constraint, under the original
deadline. The retry restores current initiator consent, membership, grants and ban checks. A persistent conflict
or revoked permission still refuses publication. Ban publication and its receipt replay pass the actual Realm
and publication transaction to [Accounts](../../access/memberships-contract.md#membership-work) for follow cleanup.
[Native role races](../../../test/community/membership.test.ts) and
[protected membership visits](../../../test/community/membership-publication-authority.test.ts) exercise the grant,
terminal release, replay and independent explicit follow.

The [Web membership lifetime](../../../../../apps/web/src/community/realm-membership-lifetime.md) owns
confirmation after self-join and leave. Realm Home uses its current viewer observation. The standalone
reader uses `GET /v1/realms/{realmId}/members/me` and `GET /v1/realms/{realmId}/participation`.
Following uses `GET/PUT/DELETE /v1/follows/{realmId}` through Library.

## Following Realm destinations

Library receives one bounded Community batch for the selected followed Realm UUIDs. The batch reads exact
Realm heads and their revisions. Addressed rows check active claims in a released address-anchor batch before
the final viewer-action transaction rechecks Realm head, lifecycle version and address. A Realm without an
address uses its UUID route. Missing, inaccessible, stale or changed targets remain unavailable. Current
Realm readership determines destination disclosure and the available actions.

## My Realms current inventory

`GET /v1/me/realms` (`account.realms`) reads the account inverse in batches of 20.
It can select 20 entries from at most 80 raw candidates. The cursor binds the account, operation and partition epoch. A raw key is consumed only after its
Realm-home confirmation succeeds. Selection snapshots release before native Realm observations;
no account transaction covers another home's calls. The final observation compares the exact
reservation, membership publication transaction and interval, Realm revision/lifecycle and partition epoch.
A changed selected source returns `transaction_retry_exhausted`; the client retries the same cursor.
Accounts checks inverse coverage with `requireMembershipInverseReady` on every page, including empty pages.

Omit concealed memberships after bounded selection, consistent with the ordinary own-membership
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

Report `unavailable: last_explicit_holder` for a sole current owner; retain DELETE advice for a permitted owner and the SERIALIZABLE command guard.

Protocol examples (IDs stand for exact native returned IDs): a member has available enter and DELETE
membership advice, prohibited manage, and its reservation/publication pair; an authorized owner member
has available GET settings advice and the specific unavailable leave variant. An empty inventory is
`{ items: [], next: null }`; concealed selected rows are omitted without refill. Failed dependencies
remain failed requests, never an empty inventory. Revocation returns the native authentication/Access
failure or conceals the entry; readable source or episode change returns the retry problem and retains
the caller's original cursor. Optional image unavailability remains independent of supported actions.

The [Web inventory](../../../../../apps/web/src/community/my-realms-lifetime.ts) tracks the active cursor
and session. Verify the mounted response and session retirement together.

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
