# Ban, inspect and report

[Kernel Community](../README.md)

[Ban commands](../ban.ts) bind an exact episode. [Current ban review](../ban-review-page.ts) checks manager authority and currentness again. [Reporting](../report-targets.ts) has a separate target and evidence path.

## Ban or unban a member

`PUT /v1/realms/{realmId}/bans/{accountId}` opens a Realm-owned ban record and
`realm_ban` identity denials for `realm:join` and `realm:participate` at the command's T.
The same Realm lock serializes [admission decisions](admissions.md) and membership publication.
A ban expires the target's outstanding request, invitation or unpublished decision. Neither an
early unban nor scheduled expiry revives that entry. A manager rejecting a request opens no ban.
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
Its operation commits the moderator as [durable initiator](../../access/authentication-contract.md#durable-initiators). Each step needs that moderator's own `realm:ban` on the Realm; the member's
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
indefinite episodes ordered by Account ID. See [current ban review](#current-ban-review-page). A record's `actor` is null once the moderator's account is erased. Denials stay on the Realm; content writes must check
Realm participation directly, and public reads remain open.

The Realm home exposes Realm ban management through these native endpoints. Its personal current-ban list
is also the current `realm:ban` authority check, independent of membership or cached role labels. Each page
requests 20 records and keeps the native continuation; unavailable or denied reads never become empty lists.
The ban response's non-null `workflowId` means removal was queued, not completed. The list supplies no removal
completion status, so refreshing it cannot prove settlement. Unban permits later admission under the Realm's
ordinary rules without restoring membership or changing follows; existing removal work may still be pending.
A role-conflict response asks for genuine owner/moderator role removal before another ban attempt.

## Current ban review page

`listBans` remains the producer for `GET /v1/realms/{realmId}/bans`. Existing `items` and `next` consumers keep
the native record fields and the nullable `expiresAt`. The unban advice carries the immutable opening
transaction UUID of the observed ban. `account` and `moderator` present only Accounts' current bounded public identity
projection. A concealed/deleted/missing identity has the label `Account`, the operational account key and no
link; the ban remains visible. A native null actor stays null, including after moderator erasure. No biography,
operator identity, authentication state, private profile or former handle enters presentation. Accounts continues
to decide disclosure; Realm moderation never broadens its public identity projection.

`selectedAccountId` is an optional exact current observation independent of list continuation; context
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
`BanReviewPage`, `BanReviewPageItem`, `BanReviewIdentity` and `BanReviewPageQuery`. Derive the consumer response and query from that installed route.
`test/community/ban-review-page.test.ts` covers populated, erased identity, empty/current absence,
unavailable and intervening change outcomes. Verify the private-name fallback, refusals and exact
receipts in the Web reader as well.

### Cost: current ban selection and inspection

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

Create production Auth with the captured Auth pool before its handler is constructed; each cold growth request receives a fresh verifier/cache.

### Cost: ban identities and currentness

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

### Optional context cost

Each of two context observations prepares and verifies ordinary Realm readership, compares current lifecycle and
head, then loads the exact title if admitted. The existing protected-ban probes use at most two fixed accounts.
The optional response carries one title of at most 1,024 Unicode characters, subject to the existing response byte
budget. The final moderation page retains its original selection and withholds a changed witness. Native growth
and persona coverage belong to `test/community/ban-review-page*.test.ts`.

## Realm report target

`communityReportTargetFacts(client, { kind: 'realm', id })` returns a fingerprint for the active Realm and its
current revision in one routed query. `communityReportReadCheck` uses ordinary `realm:read` and current
native eligibility. Content owns report evidence, receipts and disposition. Exact report inspection authority
and current readership are both required.
