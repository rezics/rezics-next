# Bound account, membership and operator work

Use these derivations with the [operation table](cost-contract.md). Hold the selected account and actual changes
fixed when growing unrelated history.

## Reading the bounds

Each bound assumes a fixed number of anchored hops and results. Work scales with changes times index depth.
The cited measurements apply to the selected paths and inputs in the [Access schema](../../db/access/schema.sql).

`A` is total accounts; `G` is stored grants and denials for one resource/action, including applicable role grants and temporal history; `O` is distinct organizations on that resource, including denial subjects; `R` is roles in a type's template; `Gt` is total grants and denials; `m` is members of one organization.
Additional sizes are `H` (all stored grant/role-grant/denial rows on that resource, across actions), `h` (stored membership intervals in one organization), `q` (intervals for one member overlapping `[at,infinity)`), `M` (membership intervals in total), `D` (assignments), `C` (coordination holds), `U` (handle claims), `F` (fence receipts), and `K` (membership slots).
Thus `G <= H <= Gt`, `m <= h`, and `q <= h`; these stored neighbourhoods have no enforced cap, but permission evaluation does not enumerate them.
`b` counts actions changed, `a` distinct actions authorized (management plus new/old actions), `d` is 0 or 1 principal assignment, and `k <= 2` is actor/principal identities needing membership evidence (automated identities are skipped).
`S` below is total stored data in the measured fixture (subjects/history, activity and media), and `c <= 16` is a creation manifest size. `J <= 1000k <= 2000` is their combined admitted inverse entries and `V <= J` the account/group pairs with a resource probe hit; each pair contributes two role keys, so serialized evidence is `O(J)`. Native account-locked admission enforces 1000 entries per account; the inverse proves admission, not membership roles.
`L(N) = O(log(2+N))` shared blocks for a B-tree probe, with constant rows for a unique key; a batch of `x` point mutations costs `O(x L(N))` blocks.
Unless named otherwise, indexes below are the relation's `_pkey`: ordinary keys are B-trees; `organization_member`, `resource_grant`, `resource_role_grant` and `resource_denial` have temporal `WITHOUT OVERLAPS` GiST keys.
Exact permission probes fix resource, subject, action/role and time: at most one current grant per key and three denial reasons, using grant/role-grant primary keys and `resource_denial_permission`; unrelated actions and historical intervals are not resource-prefix candidates.
`I_T(x)` denotes temporal indexed work for `x` qualifying/rechecked rows, including overlap checks on writes; selective traversal is ordinarily about `L(T)+x`, but an unmeasured GiST path has no B-tree worst-case guarantee from schema alone (conservatively `O(T+x)`). Measured paths state their observed growth shape instead.
`P` denotes preparation and `Q` the final formula: for fixed catalogue, authenticated `P+Q` reads `O(1+J+V)` rows in `O(1+k+V)` statements, with measured logarithmic blocks in stored ACL/history size at fixed J and at most linear work in J through its cap. Trusted catalogue role expansion scales with R; external eligibility, Realm and resource validation ports add their own costs.
Counts are Access SQL statements on a successful attempt, excluding the shared command envelope: a constant number of transaction, time, receipt and fence statements, a point receipt read, one partition counter update and constant outbox/write-basis/receipt inserts in the command's partition.
The command admission row adds one acting-account read per authenticated attempt to these bounds, once outside any action multiplier `a`; anonymous attempts add no actor read.
Retries and replays pay a fresh actor read. Share it only inside that attempt. Repeat preparation and
envelope costs. Contention retries continue until the deadline with full-jitter backoff capped at
`min(100, 5 × 2^attempt)` ms, behind a process-local FIFO gate for each pool and partition with at most
64 waiters. A grant uniqueness or exclusion conflict can invoke a second executor. Fenced-partition polling
depends on the deadline.

Realm membership dispatch adds no query. Each denial write probes the exact temporal key with `valid @> T`.
Realm group grants also require `upper_inf(valid)`. Preserve the time condition in both the GiST seek
and end update. Filtering only after materialization could scan every prior interval with that prefix.
Each write changes at most one row. The temporal primary key still checks exclusion on insertion.

## Close an organization

- Touches: the organization's account, hold and saturated owner reads, the actor's exact owner membership and one
  cleanup checkpoint, all anchored in the organization's partition. No member enumeration.
- Bound: constant rows and statements, independent of member count; indexed probes use logarithmic buffers.
- Growth check: [`test/access/growth-organization-close.test.ts`](../../test/access/growth-organization-close.test.ts), at `[256, 1024, 4096]` with a warm-up, growing both
  this organization's members and unrelated organizations' members in `grow`.

## Organization cleanup step

- Touches: at most 63 membership rows after the saved key cursor and their exact reservation slots and inverse
  rows. Inverse releases lock only each affected member's anchor and remove only this organization's reservation.
- Bound: O(batch) rows and statements per step; O(members / batch) steps, with a final empty step when the count is
  an exact multiple of 63. A step is independent of other organizations and completed history.
- Growth check: `test/access/growth-organization-close.test.ts`, one fixed-batch step as membership grows at
  `[256, 1024, 4096]`, with a warm-up.

## Account graph agents

- A fresh Main mirror previously missed the first rename. The same indexed 32-row lifecycle scan plus one
  lookahead now transmits public ID fields. Stop before 31 KiB of encoded rows, preserving envelope space
  even for a 4096-unit escaped name. A shorter prefix resumes from the last delivered revision.
- Each original event checks one account and runs at most one native `ensureAccountAgent` command in
  that home. Recheck the locked account revision. The split producer proves the exact lifecycle slot,
  derived Subject revision, native role and outbox by key. A type change also checks its backlink.
  No walk of followers, contributions or old labels is required. Identity drains and verification reversal
  retain their own bounds. Monitor the per-home lifecycle checkpoint and oldest due account effect
  separately. Split delivery throughput still needs measurement.
- Growth check: [`test/access/growth-account-agent-effect.test.ts`](../../test/access/growth-account-agent-effect.test.ts), test
  `account agent effect growth stays within its bound at [256, 1024, 4096]`; it grows unrelated accounts and their
  graph nodes, uses a warm-up, and checks constant rows and statements with logarithmic blocks.
- Backfill touches one `(route, account_id)` keyset page per batch, then one ensure command per account. With page
  size 100 it is O(accounts) in total and runs only during deployment, never on a request path.

## Operator transfer

Touches: the source approval and optional destination acceptance, with receipts on the actors' anchors (one approval
row when a shared actor is authorized for both); per step two approval resolutions (each one anchored actor read and
one grant probe on an operator resource), plus point reads for the subject relation and destination eligibility; the
destination hold in the destination operator's partition; the relation, version and old slot on the subject; the old
hold on the source operator.

Bound: O(log R) per statement, a fixed number of statements, independent of how many accounts either operator holds.

Growth check: [`test/access/growth-operator-transfer.test.ts`](../../test/access/growth-operator-transfer.test.ts) with `checkGrowth` at [1, 8, 64], growing unrelated accounts
and both operators' other responsibilities with the transferred subject fixed; constant rows and statements,
logarithmic buffers.

## Delegation create/revoke/read

- Touches: `delegation-*.sql` reads one principal account via `account_pkey` and reads/inserts/updates one assignment via `principal_assignment_pkey(route,principal_id,request_id)` on that same anchor. Identity trigger examines OLD/NEW only. Commands add one action P/Q; standalone `readAssignment` is one read statement with no writes.
- Bound: Commands `P+Q` plus constant account/assignment rows and one mutation statement; standalone read is one statement. Point blocks `L(A)+L(D)`; integrated commands measure constant rows/statements and logarithmic blocks at fixed permission neighbourhood.
- Growth check: [`test/access/growth-commands.test.ts`](../../test/access/growth-commands.test.ts): `Delegation create/revoke/read stays within its bound as A grows`

## Account and organization creation

- Touches: [`lifecycle.ts`](lifecycle.ts): pending actor reads one handle by `handle_claim_pkey` on its handle anchor, then inserts one account and two default grants in two statements on the account anchor; activation updates one account. Account insertion initializes inverse coverage on that row. Organization creation reads exact inverse/hold/account reservation evidence on the owner anchor, then inserts one account, upserts one slot, closes only owner intervals overlapping `[T,infinity)`, inserts one membership and three grants in four statements. A fresh organization has no previous intervals.
- Bound: Actor: constant rows, three statements, blocks `L(U)+L(A)+2 I_Gt(1)`; activation one statement, `L(A)`. Organization: constant rows, five statements, blocks `L(C)+L(A)+L(K)+I_M(1)+3 I_Gt(1)` plus exact owner inverse seek. Integrated creation check measures constant rows/statements and logarithmic blocks; no history deletion or member-total scan.
- Growth check: `test/access/growth-commands.test.ts`: `Account and organization creation stays within its bound as A grows`

## Handle reserve/change/resolve/expire

- `lifecycle-handle-*.sql` uses point claims. Ordinary expiry preserves held and former names. Rename changes two
  claims and the account in separate commits. Signup binds the issued claim before pending creation. Expiry fences
  the account and records its proof. [Release](lifecycle-registration-release.sql) checks that proof and consumes
  one reservation on the handle partition, preserving any successor.
- Constant rows and statements per step. Logarithmic blocks in claims, accounts, receipts and retired reservations.
- [Forwarding and deletion](../../test/access/growth-handle-retirement.test.ts) and
  [registration release](../../test/access/growth-revocation-lifecycle.test.ts) have separate growth workloads.

## Account update, coordination and fences

- Touches: Public update: P, boundary Q, lock one account, Q, update one account, Q (two body statements plus three Q). Coordination reserve locks one account and inserts one hold via `lifecycle_coordination_pkey` (two statements); membership admission also point-locks/updates the account inverse count and inserts its exact inverse key under the 1000 cap. Raise fence locks account then updates it/inserts one fence receipt (two statements); clear updates one account; fence state/receipt reads are one point statement each. All native body work stays on the account anchor.
- Bound: Update `P+3Q` plus constant rows, `L(A)` body blocks; coordination/fence point blocks `L(A)+L(C)+L(F)` as applicable, plus exact inverse work for membership admission. Integrated check measures constant rows/statements and logarithmic blocks. Triggers use row-local checks or indexed EXISTS, not hold enumeration. Native workflow boundaries and continuation resume use `deadlineFor` with the named 10 s continuation budget; no added reads.
- Growth check: `test/access/growth-commands.test.ts`: `Account update, coordination and fences stays within its bound as A grows` [`test/access/access-deadlines.test.ts`](../../test/access/access-deadlines.test.ts).
  [`test/access/account-profile-http.test.ts`](../../test/access/account-profile-http.test.ts) measures one HTTP profile update, including its avatar check and display-name event,
  at three account scales: constant statements and rows, logarithmic blocks.

## Membership change

- Touches: Read exact member inverse/hold/account reservation evidence on the member anchor, then P; on the organization anchor: boundary Q, lock one account, Q, [`lifecycle-owners.sql`](lifecycle-owners.sql) seeks at most two current owners through partial `organization_member_owner_probe` and one exact current target through membership GiST. Upsert one slot via its primary key (and `lifecycle_membership_live` uniqueness), close only q target intervals overlapping `[T,infinity)` via temporal GiST, optionally insert one ongoing membership, Q. Past intervals are retained: truncate the crossing interval at T and delete scheduled intervals starting at/after T. Worker deadline: named `MEMBERSHIP_WORK_DEADLINE_MS` (30 s) through `deadlineFor`; no added reads. `test/access/access-deadlines.test.ts` covers job budgets.
- Bound: `P+3Q`; constant reservation/account/slot rows and at most three owner-probe rows, q changed intervals plus at most one insert. Three–four body statements plus one reservation statement; the closure function performs q cursor mutations internally. Measured constant rows/statements and logarithmic blocks as expired history/background grow at fixed q; work is proportional to actual q changes, not h or m. Native writes admit one ongoing interval; imported future intervals can make q uncapped.
- Growth check: `test/access/growth-commands.test.ts`: `Membership change stays within its bound as m grows`; [`test/access/owner-cost.test.ts`](../../test/access/owner-cost.test.ts): `the real owner guard has constant examined rows and logarithmic buffers at three scales`; [`test/access/membership-history-cost.test.ts`](../../test/access/membership-history-cost.test.ts): `keep actual membership mutation rows fixed as expired history and background grow` (each member and role variant)

## Tombstone erasure

- Touches: P for delete and possible self-read replay fallback; a deleted subject with a matching command receipt additionally resolves its prior operator from that receipt's transaction and its tombstone fence receipt, through the shared approval query; boundary Q (fallback Q only after denial), lock one account, Q, indexed EXISTS in `lifecycle_coordination` via `(route,account_id)`, organization-only saturated owner/target probes as above, scrub/fence update, at most one preference row erased by `(route,account_id)` in the same statement, and one fence receipt, Q. Body relations stay on the target anchor; grants, assignments, membership history, handles and coordination facts are retained. A caller who still holds `account:manage` on the recorded prior operator may replay that exact command; a different key still requires `account:delete` on the subject.
- Bound: Up to `2P+4Q`; constant rows, including at most three organization owner-probe rows; three actor or four organization body statements. Point blocks `L(A)+L(C)+L(F)` plus the preference primary-key seek and owner seeks. Integrated tombstone and owner checks measure constant examined rows and logarithmic buffers as m/history grow. No organization count or erasure fan-out across Gt.
- Growth check: `test/access/growth-commands.test.ts`: `Tombstone erasure stays within its bound as m grows`; `test/access/owner-cost.test.ts`: `the real owner guard has constant examined rows and logarithmic buffers at three scales`

## Operator responsibility list

- Touches: One `readPartition` point read on the operator anchor plus one [`operator-page.sql`](operator-page.sql) keyset seek through `lifecycle_coordination_purpose_page(route,account_id,purpose,reservation_id)`. Equality predicates select route/operator/purpose before the reservation range and ordering; at most `limit+1 <= 101` rows, including pending holds.
- Bound: With total stored data S, `O(log S + limit)` rows/index work, `O(1)` epoch read, fixed bounded cursor payload validation/hashing; 2 data statements plus BEGIN/COMMIT. No OFFSET, count, unrelated-account enumeration or all-page fetch.
- Growth check: [`test/access/growth-operator-cursor.test.ts`](../../test/access/growth-operator-cursor.test.ts): first and late fixed-20 pages at three scales.

## Provisioning proof

- Touches: `createRegistrationProofBindings({pool,referenceKeys: KeyRing})`: `createProvisioningReference({input,outcome})` takes the exact `createPending` input `{accountId,key,handle,reservationId}` and awaited native `CommandOutcome`; `verifyProvisioningReceipt(reference)` verifies one core receipt via the trusted reader. Fixed internal principal, `access.actor-pending`, derived partition and route-prefixed key; digest, transaction, epoch/position and response must agree. [`registration-proof-account.sql`](registration-proof-account.sql) binds the pending actor, handle, reservation, expiry and creation transaction, enforcing expiry at PostgreSQL time regardless of cleanup.
- Bound: In stored data S: constant rows/statements, `O(log S)` buffers; at most 1 receipt, 1 account and 1 partition epoch/fence read. 3 data statements plus BEGIN/COMMIT; invalid keys/digests stop earlier. Seal input/output <=4096 chars. References confer no Auth authority/completion; no registry or Auth credential read.
- Growth check: [`test/access/growth-registration-proof.test.ts`](../../test/access/growth-registration-proof.test.ts): valid/invalid, same-account history, unrelated accounts, 1/8/64.

## Native Auth barriers

- Touches: `createAuthBarrierCapabilities`: host-owned Auth proof resolution before mutation and at each command attempt; native account lock, exact expected-floor compare/update and one `lifecycle_fence_receipt` insertion in `auth-barriers-advance.sql`. Exact `core.receipt` identity handles retry; committed fence receipt and account state are point reads on the same account anchor.
- Bound: In stored data S, fixed effect size: O(1) rows/statements and O(log S) buffers per attempt, plus one anchored receipt read to confirm and one update to complete; retry bounded by the existing command deadline. No session/recovery/receipt/account enumeration; Auth effects retain their separate session cap/GC bounds. Credential-floor commands use `deadlineFor` with a named 3 s fallback; request work retains its deadline. No added reads.
- Growth check: `test/access/growth-auth-barriers.test.ts`: same-account history and unrelated accounts, 1/8/64. `test/access/access-deadlines.test.ts`.

## Operator session capability

- Touches: `createOperatorSessionCapability({pool,access,operators,referenceKeys,accessTokenForProof})`: installed Access, native commands and live `AuthService.internal.accessTokenForProof` closure. `createOpeningReference(opening)` seals only the committed `{operatorAccountId,subjectAccountId,receiptId}` locator. Bind `consumeAuthAuthorization` into `createAuthBindings`: live human JWT → Access/JWKS → native `consumeOpening`, key `auth-session:<receiptId>` and native digest. Exact proof/scope, purpose, relation, epochs, expiry and current authority apply; receipt/expiry come from consumed opening, unchanged floor from current subject. Credentials use the Credential capability row below.
- Bound: In stored data S: fixed evidence and exact opening/receipt; existing `P+Q`, J<=2000. Constant rows/statements, logarithmic buffers at fixed J/output. No responsibility/history scan; Auth owns single-use receipts and 64-session cap. Replay/lost acknowledgement denies without renewal. Keys<=3; local JWT/JWKS cache. `deadlineFor` retains the request deadline, with a named 3 s fallback outside requests; no added reads.
- Growth check: `test/access/growth-auth-session-capability.test.ts`: real Auth/JWT, invalid/replay, fixed K/output, 1/8/64. `test/access/access-deadlines.test.ts`.

## Credential capability

- Touches: `createCredentialCapability`: verify the Auth stage through its trusted point-read closure; narrow one native operator credential-management opening to one purpose, operation key and Auth reference/digest. Own-person approval requires account:manage on that account through the installed formula and a 60 s one-use workflow approval, capped by bearer expiry. Consume and commit revalidation check current authority, relation, floors and exact binding. The credential floor hook binds the consumed opening and expected previous floor, advances once with the fence preserved and returns a committed receipt. Grow dimension=consumed-openings, other-approvals, old-auth-effects or unrelated-owners independently at 1x/8x/64x; fix subject, human and permission neighborhood.
- Bound: In stored data S: fixed selected rows/statements plus existing P+Q, J<=2000; logarithmic buffers at fixed J/output. One opening/approval CAS; destructive effects add one subject floor CAS and one credential_floor_receipt insert, with exact receipt replay. No opening/approval/effect history scan; Auth owns credential mutation and the 64-session cap.
- Growth check: `test/access/growth-auth-credential-capability.test.ts`: `credential capability ${dimension}`

## Durable initiator restoration

- Touches: Exact immutable operation PK/source/creation receipt and full tuple digest; one independently anchored current account/fence observation; one Auth-owned actor/client consent plus current client/readiness/reduction/pending-ceiling chain through the private authenticated reader; exact original delegation and current matched membership evidence; the installed formula at the same live T. Readers release before the next anchor and target checkout.
- Bound: With R=N+U*t+M, O(log R+(1+K)log G+matches), K<=1000 per account. Fixed rows/statements and logarithmic blocks in stored person history/operation count at fixed tuple/output/K; native formula matches retain their own cap. Every serialization retry and replay restores afresh. No history scan, token retention or stub-verifier cost claim. Shared evidence TTL: min(caller deadline, real time + 1 s); O(1), no added reads.
- Growth check: `test/access/growth-durable-initiator.test.ts`: other/same-person operation/consent/delegation series at 1/8/64 x500; native creation, retry/replay and revoked replay; ALL nested Access and Auth SQL captured, including operation/source/receipt, account, current consent/client chain, exact delegation, matched membership and formula. `test/access/access-deadlines.test.ts`.

## Recovery completion

- Touches: the account's recovery, barrier proof, establishment and effect receipt rows, its Access account and fence
  receipt, and one core receipt.
- Bound: rows and statements constant; blocks logarithmic in recovery history.
- Growth check: `test/access/growth-recovery-completion.test.ts`, test
  `native completion growth independent of receipt history`, through `checkGrowth` at [256, 1024, 4096].
  Shared `seed` populations in `grow` copy rows read back from one real recovery, with same-account and
  unrelated-owner history. The default warm-up completes a spare seeded
  recovery; measured runs perform fencing, delivery, completion and exact success replay on the measured owner.

## Reinstatement

- Touches: one governance check on the Global Context, the receipt, and one locked account row in its partition.
- Bound: O(log R) per statement, a fixed number of statements, independent of other accounts and of the account's
  history.
- Growth check: `test/access/growth-reinstatement.test.ts` with `checkGrowth` at [1, 8, 64], growing unrelated accounts
  and the account's earlier suspension and reinstatement receipts; default warm-up on a spare suspended account;
  constant rows and statements, logarithmic buffers.

## Open interval lookups

- Touches: one exact probe using the partial open-key btree or a temporal GiST key (`resource_denial_pkey`,
  `resource_denial_permission` or `resource_role_grant_pkey`). Denials seek the exact temporal key containing T,
  including bounded intervals. Realm group grants still require `upper_inf(valid)` and `valid @> T`. Ending a
  denial repeats the time condition on the update. An insert also runs the temporal primary-key exclusion check.
- Bound: O(log R) per statement, constant rows and statements, independent of one key's closed history and unrelated
  keys under any selected index.
- Growth check: `growth-open-interval-history.test.ts` at [1, 8, 64]. Denial history is built through repeated real
  record/end statements at recent times; denial and group-grant probes also grow unrelated keys. Each series runs with
  `VACUUM ANALYZE` after growth and with baseline statistics left unchanged after growth; rows and statements stay
  constant and buffers grow logarithmically.
