# Bound permission checks and command admission

Budget [command admission](command-admission.ts), every permission preparation and the actual retry count. Use
the [notation for key populations](account-costs-contract.md#reading-the-bounds) and [operation
table](cost-contract.md).

## Retry overhead

- Touches: The same admission and permission statements on each attempt; retry adds no statement to an attempt.
- Bound: O(attempts) per request, with attempts bounded by the request deadline.
- Growth check: [`test/access/growth-commands.test.ts`](../../test/access/growth-commands.test.ts), `Membership change stays within its bound as m grows`.

## Internal action composition

- Touches: a fixed set of catalogue entries added once at composition, alongside the existing route catalogue snapshot.
- Bound: O(1) per composition for the internal set; no per-request work.
- Growth check: not applicable; composition-time constant set.

## Page authorization

- Touches: actor evidence once, as for a single check; one owning-module page validation statement; one formula statement over at most 100 exact grant, role-grant and denial keys per admitted subject; one governance reach record statement when reach is used. Membership anchors are deduplicated across the page.
- Bound: `O((1 + K) log G + P log R)` with page size `P <= 100` and the existing admitted-key and catalogue caps; statement count is independent of page size for fixed actor evidence. Per id, each key matches at most one current grant and three denial reasons. No ACL enumeration.
- Growth check: [`test/access/growth-resource-authorization-page.test.ts`](../../test/access/growth-resource-authorization-page.test.ts), two `checkGrowth` series at [1, 8, 64] with warm-ups: growing page size, including the explicit operand, has constant statements and linear rows; growing unrelated accounts, grants and resources at fixed page size has constant rows/statements and logarithmic buffers.

Use the [Global grant review bounds](authorization-contract.md#installed-global-grant-review) for installed actions and gate checks.

## Platform governance reach

- Touches: preparation probes the page and the Global Context on separately anchored reads, as for a single check. The sole formula statement includes one exact Global Context candidate for a listed action and uses it only when the requested resource denies. That statement documents its partition-binding exemption: the requested single-route page and the fixed Global Context must be decided together at T. A command authorized through Global adds one Access record row per reached resource in one statement.
- Bound: `O((1 + K) log G)` added, the same shape as `gate:any`, independent of the requested resource, other resources and other grants.
- Growth check: [`test/access/growth-governance-reach.test.ts`](../../test/access/growth-governance-reach.test.ts) at [1, 8, 64], growing unrelated resources, their grants and Global grants to other accounts; default warm-up; constant rows and statements, logarithmic buffers.

## Rate tier

- Touches: one governance check on the Global Context, the receipt, one locked account row and its operator relation.
- Bound: `O(log R)` per statement, a fixed number of statements, independent of other accounts.
- Growth check: [`test/access/growth-rate-tier.test.ts`](../../test/access/growth-rate-tier.test.ts) with `checkGrowth` at [1, 8, 64], growing unrelated accounts and operated accounts; warm-up on a spare account; constant rows and statements, logarithmic buffers.

## Share an account row

- Touches: `shareAccount`: one account row by its primary key `(route, account_id)` in the account partition, held `FOR SHARE`; one statement.
- Bound: Constant rows and statements; blocks logarithmic in accounts.
- Growth check: No growth check needed beyond the point read. [`test/access/erasure-consumer-contract.test.ts`](../../test/access/erasure-consumer-contract.test.ts): `shareAccount serializes account deletion with the owner command commit` covers locking.

## Account read and public projection

- Touches: [`account-read.sql`](account-read.sql) / [`account-public-read.sql`](account-public-read.sql): 1 statement, 0–1 `account` rows via `account_pkey(route,account_id)` on the account partition; no writes. [`account-organization-role.sql`](account-organization-role.sql): 1 statement, at most 1 current interval via `organization_member_pkey(route,organization,member,valid)` on the organization partition. Grow A and M, fixing the target and its intervals.
- Bound: Account: constant rows/statements, blocks `L(A)`; role: one current row and one statement via temporal GiST. Integrated reads measure constant rows/statements and logarithmic blocks at fixed target intervals; account projection has no directory scan.
- Growth check: `test/access/growth-commands.test.ts`: `Account read and public projection stays within its bound as A grows`

## Bearer verification

Bearer scope claims are bounded once at authenticator creation to 129 characters per distinct known scope (`openid`, `offline_access`, `media:complete` and every mounted action), defaulting to 12,900 characters without a catalogue, while each scope retains its 128-character limit and character rules.

Launcher additionally requires [current device admission](gates/README.md) after signature and claim
verification, before the acting-account read. Each such invocation reserves one issuer round trip, at most
208 JSON bytes and one bodyless verdict, bounded by three seconds and the remaining request deadline.
Issuer-side lookups use an exact family index, current client and owner keys and the direct Global gate.
Only the cryptographic verification result may be reused across requests.

- Touches: `actorOf` parses headers (absent header gives anonymous with no SQL); [`authenticate.ts`](authenticate.ts) locally verifies ES256 JWT and claims against JWKS, then performs the existing one acting-account point read (0–1 rows) via `account_pkey` on the account anchor; with `requested_by`, adds time plus 0–1 `principal_assignment` via its `(route,principal_id,request_id)` B-tree and 0–1 principal `account` via its key, both on the principal partition. Invalid bearer evidence retains HTTP 401. No writes. Grow A and D, fixing token, JWKS and identities.
- Bound: Constant rows; 1 or 3 SQL statements; blocks `L(A)+d(L(D)+L(A))`. Per-factory JWKS cache lasts 300 s, fetch timeout 2 s and request deadline apply; warm matching keys need no fetch, cold/expired/unknown keys can fetch (cooldown 0). JWT bytes and JWKS key count are additional input costs, not A-dependent; the adapter does not cap their raw sizes.
- Growth check: [`test/access/growth-authenticate.test.ts`](../../test/access/growth-authenticate.test.ts): `Bearer verification stays within its bound as A grows`

## Write rate admission

- Touches: [`write-rate-stage.ts`](write-rate-stage.ts) runs after authentication/body validation and before effects. [`write-rate-identity.ts`](write-rate-identity.ts) derives HMAC-SHA256 from the verified acting account (canonical account route; private tier/age from the existing authentication read), or canonical socket/trusted-proxy IP (IPv6 /64; digest-derived route). [`write-rate.ts`](write-rate.ts) selects the in-memory class/family budget. [`write-rate-counter.sql`](write-rate-counter.sql) atomically upserts one unlogged `access.write_rate_counter` key via `write_rate_counter_pkey(route,identity_digest,family)`, resetting expired windows or charging all units. Ordinary writes spend 1; batches spend their total command count, 1–100, once. Missing deployment key or unavailable identity/storage returns 503; exhaustion returns 429 with Retry-After.
- Bound: One counter row and one SQL statement for admission or exhaustion, including first connection use; constant rows/statements and logarithmic blocks in stored counters at fixed units. No classification query, receipt, scan or cleanup on the request path. Identity hashing scales with identity input; budget lookup and validated command-array length lookup are constant. An opaque request charge prevents duplicate spending.
- Growth check: [`test/access/growth-write-rate.test.ts`](../../test/access/growth-write-rate.test.ts): `actual ordinary and batch100 admission use one point statement as unrelated and hot-scope counters grow` (`checkGrowth`). `test/access/write-rate-counter-cost.test.ts`: `one seed at three scales proves constant rows and one statement` (captured statement count and EXPLAIN at 1/8/64, without `checkGrowth`).

## Mounted write declarations

- Touches: `http/request.ts` snapshots mounted declarations once after composition in `MountedRouteCatalogue`, indexed by method and the native matched template. `http/app.ts` resolves one mounted route per request and shares it between authorization and `write-rate-stage.ts`; request body/headers cannot select declarations. No relation or SQL is needed for declaration resolution.
- Bound: Construction scales with mounted routes and native aliases. Each request uses one catalogue find with at most three Map probes (method, ALL, *), plus method/template key processing; no route scan or repeated hook/detail reads. Declaration resolution adds zero database rows/statements; integrated ordinary/batch100 admission retains one counter statement and logarithmic counter blocks as routes/background counters grow.
- Growth check: `test/access/growth-write-rate-route.test.ts`: `mounted declarations and one native counter statement stay bounded as routes and background rows grow` (`checkGrowth`, plus explicit one-find/one-spend and no repeated route/detail-read assertions).

## Write rate expiry

- Touches: `write-rate-expiry.ts` schedules one maintenance batch per minute for one admitted partition, rotating its 16 routes without draining backlog. Each effect locks one `core.partition` key FOR SHARE and checks local node/active ownership. `write-rate-expiry.sql` seeks `access.write_rate_counter` through `write_rate_counter_expiry(route,expires_at,identity_digest,family)` and `access.write_rate_chunk` through `write_rate_chunk_expiry(route,expires_at,identity_digest,operation_id,chunk_index)` for windows expired strictly more than 48 hours ago; counters consume the shared 1,000-row allowance first, and ordered selection uses FOR UPDATE SKIP LOCKED and exact locked ctid/key deletion. Growth tests: `test/access/write-rate-expiry.test.ts`; durable dispatch and contention checks: `test/access/write-rate-expiry-work.test.ts`.
- Bound: B <= 1000 deletions/results in one native statement; admitted effect adds one partition read plus BEGIN/COMMIT. At fixed B and no locks, constant rows/statements and logarithmic blocks in counter and chunk history; measured rows <= 2B. With X skipped locked candidates, examined rows include X (test: 2B+X); deletion cap does not cap skipped-key work. Backlog waits for a later tick; moved/fenced/nonlocal partitions do no expiry mutation.
- Growth check: `one native statement uses the route-led expiry index and remains bounded through common-seed growth` (`checkGrowth`); `each durable accounts tick admits one local batch, yields backlog and fences moved partitions`; `contention explicitly accounts for skipped index candidates while deletion stays admitted` (latter two: fixed bounds without `checkGrowth`).

## Permission preparation

- Touches: `createAccess.prepare` reuses only the genuine authenticated account snapshot for reads until `min(original request deadline, JWT expiry, authentication observation + 180 s)`. Commands first require the separate attempt admission below. It prepares the optional domain eligibility capability, reads that one bound time statement, and optionally joins one assignment/principal account on the principal anchor. `permission-inverse.sql` reads one coverage flag from the account-backed view and up to 1000 `membership_inverse` entries per non-automated identity via account/inverse B-tree keys. `permission-candidates.sql` performs exact temporal grant/role-grant/denial probes for those admitted keys, direct identities and active-accounts. A complete empty membership inverse binds the same native ACL dependencies in a zero-row statement. Only V matching pairs cause independently released group-anchor reads: one organization account plus two current/next role proofs via membership GiST and `organization_member_next_role`; Realm uses the trusted reader. No writes.
- Bound: `P` excluding shared command admission: O(1+J+V) rows, `2+d+k+V` native statements; blocks measured logarithmic in G/history at fixed J, at most linear in J. Assignment adds `L(D)+L(A)`, inverse `O(k L(A)+J)`, matched organization reads `O(V(L(A)+L(M)))` on the measured path. Anonymous preparation reads the time statement only, plus external eligibility preparation; neither O nor q drives a loop. Evidence TTL: min(caller deadline, real time + 1 s); O(1), no extra reads.
- Growth check: `test/access/growth-permission.test.ts`: `Permission preparation stays within its bound as O grows` `test/access/access-deadlines.test.ts`.

## Command attempt admission

Native admission measurements pair all transaction starts and endings on the same connection. Bounded read scopes
must settle separately from serializable commands; every command has its own settled clock read and exact current
actor observation before target or receipt work. Permission growth setup analyzes observed relations, including
fixed or empty inverse/assignment relations, after committed setup; unknown planner statistics remain raw evidence.

- Touches: `command-admission.ts`: each authenticated command attempt’s prepare adds exactly one independently anchored acting-account point read via `account_pkey(route,account_id)`, before the resource snapshot. The opaque observation is shared across all same-attempt action checks. Changed state, authentication fence, minimum authentication floor or operator identity denies, even when a changed floor remains below the token epoch; missing/mismatched identity also denies. Anonymous attempts add no actor read.
- Bound: Exactly 1 extra statement and 0–1 account rows per attempt, blocks `L(A)`; equivalently `O(log(N+U*t+M))` in total subjects/history, activity and media. Retries and receipt replays each pay the fresh read. Native 1/8/64 measurements assert one actor seek for generic and multi-action commands, with constant rows/statements and logarithmic blocks at fixed K=2, rather than one seek per action.
- Growth check: `test/access/growth-command-admission.test.ts`: exact `checkGrowth` names `generic command admission` and `multi-action command admission`; test titles `generic command admission adds one account seek per attempt at all three growth scales` and `multi-action command admission adds one account seek per attempt at all three growth scales`.

### Direct Subject creation

For [eligible ordinary births](subject-birth-admission.ts), the executor submits T first.
One subsequent [actor-home statement](subject-birth-account.sql) returns the seven admission
fields, permission clocks and complete-empty inverse result. It reads the coverage flag on
the same account point and probes the inverse prefix by route and account. A missing account
fails admission. Nonempty or incomplete coverage releases the lease for ordinary inverse
preparation and any required group proofs. The evidence deadline starts before dispatch.
Authentication, rate spending, Global validation and the final formula remain independent.
Every retry and receipt replay needs a fresh attempt.

On a direct Book with a complete empty inverse, the two account points become one and
the inverse existence probe remains. Two result rows with 22 fields become one with 10.
Counting T, admission, the Global anchor and formula gives four submissions over the same
two turns, down from five. Checkout count is unchanged. This gives no throughput estimate.

## Final permission check

For [current Realm and Global definitions reads](authorization-contract.md#evaluator-time) in a standard
[Realm ranking selection](../rating/realm-rank.ts), count both actions independently. Each qualifying action
uses one earlier owner point and one current owner statement with the ACL. A direct human also spends one
account statement on time and complete empty inverse coverage. This gives **2 + 2 anonymous** and
**3 + 3 direct human** statements per selection, including Community and Semantic eligibility. The Realm
statement contains the head, exact revision, lifecycle binding and conditional ban lookup. Global reads the
exact active Context. Count the same grant and denial probes as the ordinary formula. Nonempty or unknown
inverse coverage adds the full inverse read. Group operands, delegation, commands and metered reads keep
their ordinary final checks. Authentication, question and ranking data, gates and disclosure are additional.

- Touches: `permission-check.sql` re-probes the exact direct, active-accounts and admitted group role keys at evaluator T using the grant and role-grant B-tree companions and `resource_denial_permission`; Global grant reads use `resource_grant_pkey_lookup`. Scope and optional principal grants intersect; denials and expired/missing group proofs fail closed. One result per requested id (one id for a single check), no writes or inverse/role rereads. The verified domain floor supplies public eligibility; anonymous input has no subject keys and does not scan denials.
- Bound: `Q`: one formula statement (plus time when not supplied and optional domain verifier); O(1+J) bounded probe rows, O(1) result. Integrated P+Q: constant rows/statements in G, logarithmic blocks at fixed J; at most linear in admitted J through cap1000 per identity. Role expansion adds R-dependent probes, not H/O enumeration. Permission and operator evidence use the shared real-time TTL helper; elapsed evidence returns 503 without effects. No added reads.
- Growth check: `test/access/growth-evaluator.test.ts`: independent G and K checks, production pool, K through cap1000. `test/access/access-deadlines.test.ts`.

`permissionCheckStatements` in `permission.ts` exposes the exact compiled time and formula SQL, including the Reylo
source tags, through memoized lazy properties. Loading Access does not evaluate those SQL imports.
It grants no prepared evidence or authorization result; the caller retains its own work declaration and deadline.
The Search receiving envelope uses the compiled codecs directly so no runtime schema-freshness probe can run
inside it. The bounded anonymous Subject quote applies to one point or to a batch of at most two IDs with an
empty identity-key set and no delegation, global reach or explicit-grant branch. Other shapes keep the general quote.

The Global grant B-tree companion orders subject kind/id/role, action and validity; its partial predicate fixes
route/resource, which are included for covering reads. Each probe binds the full key, seeks the greatest `valid <= [T,infinity)`, then checks
`valid @> T` after `LIMIT 1`. Two lexicographic bounds with the same subject/action prefix supply the exact B-tree start and stop keys; empty sorts below every stored nonempty range. Keeping that prefix in the bounds preserves the full index ordering for the predecessor seek. All stored finite starts are inclusive and intervals never overlap, so this
predecessor is the only range that could contain T, including unbounded endpoints. Gaps and exclusive ends
still deny. Neither other subjects/resources nor the key's expired/future intervals are enumerated. The same
probe is used in `permission-candidates.sql` and `governance-reach-candidates.sql`; the temporal primary key
continues to enforce integrity. `test/access/grant-key-lookup.test.ts` checks all three plans and temporal
boundaries against unrelated and exact-key history at 1/8/64. The partial index retains the Global branch.
Other resource grants use `resource_grant_point_lookup` with the complete resource/subject/action key and the
same single predecessor lookup. Role permission probes in `permission-candidates.sql` and `permission-check.sql`
use `resource_role_grant_predecessor`, ordered by the complete route/resource/subject-kind/id/role/grant-role key
and `COALESCE(lower(valid), '-infinity')`, with `valid` included. Both lexicographic seek bounds bind that identical
full key; the upper bound is the shared evaluator T itself. The descending seek returns at most one actual
interval before containment is tested. This is a bound on the actual lower boundary, rather than a range-order
surrogate whose residual containment work could grow. The Access constraint already requires nonempty intervals,
inclusive finite lower bounds and exclusive upper bounds. It remains unchanged, as does the temporal primary key's
non-overlap constraint. Future starts cannot hide a current interval; a predecessor ending before/at T denies;
gaps, unbounded starts/ends and timestamp infinities keep their native range meaning. The physically distinct
interval `(,-infinity)` contains no representable timestamp. The seek skips it so its normalized lower bound
cannot tie with the effective interval starting at the timestamp `-infinity`.

For one exact role key, the physical path returns zero or one eligible interval, with one B-tree descent of height
h(N). It may skip the single uninhabitable interval at the lower sentinel. A covering index-only read can
avoid heap visibility fetches.
No interval-history rows are traversed. Let S be the actual admitted subject keys (direct identity and active-account
keys for actor/principal, plus admitted group keys), R the requested grant roles, V the targets and B the evaluated
non-explicit branches. The upper bound is V*S*R probes for candidates and V*S*R*B for the final formula; empty,
denied and gap probes use the same bounded seek. Each formula is still one client statement. Short-circuiting can
reduce actual probes; it never grants a source-derived allowance. A denied command's preparation/final checks,
reauthorization before replay, repeated attempts and nested callers each contribute their actual probes. Summing
those executed probes gives at most one source candidate per probe and O(sum h(N)) native index-page touches.
Ordinary grants, denials, group/principal evidence, scopes and authorization-before-receipt are unchanged.
Physical buffer bounds still require a native check. [Predecessor cases](../../test/access/permission-role-predecessor.test.ts)
exercise history populations of 256, 1,024 and 4,608 and interval boundaries. Include nested statements and
inclusive buffers through [capture](../../test/support/growth-capture.ts) and [cost](../../test/support/growth-cost.ts).

## Generic / parent creation authorization

- Touches: `resource-authorization.ts` prepares actor/principal inverses and matched group proofs, validates the trusted authority existence/revision, then runs one Access formula at attempt T before the target transaction. The mounted direct Book can retain the physical session as described above. Fresh proof on every retry; authorization precedes replay. `parent-creation.ts` additionally binds the exact child UUID/partition and unique INSERT provenance, single-use initialization and manifest guard. Reads are the P/Q keys plus exact owning-module validation keys; no writes during authorization.
- Typed parent: a parent anchor that declares its own `resourceType` (the Global platform root declares `semantic.context`) is authorized as that resource type through the page path. The child action's declared type never selects the parent's profile, so a direct Global grant for `space:create` or `realm:create` authorizes creation under the Global parent. Independently anchored extra checks on that parent wrap `preparePage` as well as `prepare` and retain the evidence deadline for authorize.
- Bound: `P+Q` plus shared command admission and the authority validation seek per attempt: measured constant rows/statements and logarithmic blocks in S at fixed J/output, with permission work at most linear in capped J and V. Target changes add their own indexed writes; creation adds an exact provenance seek per declared child. No ACL/history enumeration or open transaction across anchors.
- Growth check: `test/access/growth-resource-authorization.test.ts`: composed stable tuple and creation commands at three scales

## Standing parent installation

- Touches: `standing-parent.ts` prepares/checks a supplied actions plus trusted authority and parent validation. `standing-parent-install.sql` inserts one `standing_parent_installation` via its B-tree key and b temporal `resource_grant` rows on the parent partition in one mutation statement. No recipient lookup; grow Gt and local ACL/history with fixed actions and authority.
- Bound: `a(P+Q)` plus authority/validator; 1+b written rows, one mutation statement; `L(N)+b I_Gt(1)` mutation blocks (N installation markers). Integrated fixed-action check measures constant rows/statements and logarithmic blocks. Uncapped action arrays scale with a/b; no O-candidate fan-out. Governance bootstrap uses its named 10 s job budget through `deadlineFor`; no added reads.
- Growth check: `test/access/growth-commands.test.ts`: `Standing parent installation stays within its bound as Gt grows` `test/access/access-deadlines.test.ts`.

## Creator grant initialization

`creationDeclares(tx, resource)` answers whether the live command declares that exact route and id for creation, solely to bind module data written in the same command to that resource; it reads no rows, issues no statements, grants nothing and is not a permission check.

- Touches: `creation-manifest.ts`, `parent-creation.ts`, `resource-initialization.ts` and `resource-initialization.sql`: one parent P/Q per attempt at T; a manifest binds c distinct new resources and their type/creator/provenance ports to the command. Each entry performs one exact provenance validation, then one SQL statement inserting one `resource_initialization` marker via its B-tree primary key and at most R owner/standing `resource_role_grant` rows via temporal GiST. Finalization checks at most 16 entries in memory; replay reauthorizes without initialization writes.
- The grant INSERT consumes the new initialization marker. Its native AFTER INSERT trigger reads that marker and records one `side='new'` occurrence for each direct holder. The initializer records the creator separately. Later direct grant changes use the same native provenance triggers.
- Bound: Parent `P+Q` and validation, then c provenance reads and c initialization statements, O(c(1+R)) written rows. At fixed trusted template and c, integrated checks measure constant rows/statements and logarithmic blocks in S; initialization blocks `O(c L(S)+c R I_Gt(1))`. Work scales with changed resources and trusted template size; no finalization SQL or history enumeration.
- Growth check: `test/access/growth-creation-manifest.test.ts`: native creation/initialization/replay; background and k=1/8/16.

## Grant create/change/revoke

- Touches: `grant-command*.ts` prepares/checks a distinct management/new/old actions. `grant-create.sql`, `grant-change.sql` and `grant-revoke.sql` use exact subject/action/range temporal primary keys in `resource_grant`, inserting/deleting O(b) rows; `role-grant-mutate.sql` changes at most one old and one new role-grant after authorizing expanded actions. One resource-partition mutation statement, no recipient-account join. On the Global Context, each `gate:<group>` action may use one extra exact `gate:any` check instead of that action; `gate:any` stays exact.
- Bound: `a(P+Q)` plus O(b) mutated rows, one mutation statement and `O(b I_Gt(1))` mutation blocks; integrated fixed-action check measures constant rows/statements and logarithmic blocks as Gt grows. Work also scales with uncapped action arrays and catalogue expansion. The extra Global `gate:any` check is at most one per granted gate action, `O((1+K) log G)`, `K <= 1000`. Other actions are unchanged.
- Growth check: `test/access/growth-commands.test.ts`: `Grant create/change/revoke stays within its bound as Gt grows`

## Where the bounds apply

Permission preparation and the final formula use capped account inverses and exact temporal probes; integrated checks measure constant rows/statements and logarithmic blocks in ACL/history size at fixed admitted membership, and at most linear work through the 1000-per-account cap.
Command freshness adds only the shared attempt seek to the installed actor-side formula `O((1+K)log G+matches)`, K<=1000 per actor/principal; bounded container/parent anchors, creation manifests and actual command changes retain their existing costs.
The independently released account observation is not an atomically locked global snapshot. Bearer command evidence remains bounded by the original request deadline and JWT expiry; the read snapshot’s 180 s reuse window does not replace fresh command admission. Durable identities instead use the freshly verified step deadline and native evidence budget, without renewing a bearer or a workflow approval.
Generic/parent creation authorization and dependent commands inherit bounded permission work plus their own point reads and mutations; trusted external validators and Realm/eligibility readers require their own locality and growth bounds.
The owner guard advances one keyed organization membership-time floor under the organization account lock and reads at most two owners and one target at that floor, serializing owner removal and demotion against every membership write while preserving the single command time for history, constant examinations and logarithmic buffers.
Membership replacement preserves expired history and changes only q current/future intervals, with measured logarithmic buffers at fixed q; imported scheduled authority can make the actual number of changes uncapped.
Temporal GiST bounds stated from growth checks apply to the measured paths and fixed inputs; these measurements do not establish a worst-case guarantee for arbitrary unmeasured probes.
Catalogue processing and action-list expansion scale with trusted catalogue size and a/b/R, with no numeric template or action-list cap.
Bearer verification scales with raw JWT/JWKS inputs and cache misses while database work stays point-anchored; evidence budgets and request deadlines bound elapsed authority, not rows or shared blocks.
The public account projection is a point read. Tombstoning scrubs the account row. Budget the [later cleanup](cleanup-contract.md) separately.
Access SQL keeps assignment/account and inverse/hold/account joins on their principal/member anchor, releases independent group/authority reads before target checkout, and has no cross-partition join or global lock/counter.
The shared executor serializes writes through one `core.partition.position` counter per partition, so contention can grow within that partition without requiring all partitions on one machine.
