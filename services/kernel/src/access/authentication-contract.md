# Fence sessions and authorize durable work

Start with [Auth barriers](auth-barriers.ts). For worker execution, identify the initiator and verify the actual
step and deadline before evaluating a resource action.

## Native Auth barriers

Auth's trusted server composition supplies `createAuthBarrierCapabilities({lifecycle, proofs})`:

- `lifecycle` is the concrete `createLifecycleInternals(...)` result, specifically
  `advanceAuthenticationFloor`, `readFenceReceipt` and `readFenceState`. Its existing kernel pool,
  stable `routeKey`, provisioning evidence resolver and new-establishment recovery resolver remain host configuration.
- `proofs` is Auth's `createBarrierProofVerifier({database: authPool})` result, or its host-owned
  closure exposing only `verify(reference, {accountId,purpose,previousEpoch,operationKey})`.
  Auth retains its pool, credentials and receipt writers. Kernel receives only this proof capability.

The Auth host composes its `AuthServiceOptions.trustedAccess` as follows (other capabilities stay host-owned):

```ts
const barriers = createAuthBarrierCapabilities({
  lifecycle,
  proofs: createBarrierProofVerifier({ database: authPool }),
});
const trustedAccess = {
  ...createAuthBindings({ pool: kernelPool, ...otherCapabilities }),
  ...barriers.trustedAccess,
};
```

Spread `barriers.trustedAccess` last. It translates exact native receipt floors to Auth's numeric receipt
contract and lets native receipt identity authorize retries. The factory also exposes `invalidateAccount`
and `authorizeRecovery` matching `AuthBindingCapabilities`, returning `LifecycleFenceReceipt`; the older
`createAuthBindings` barrier wrappers pre-read the previous floor and therefore cannot resume a committed barrier.
No public route accepts these capabilities, their command arguments or caller-supplied account/epoch authority.

Both calls require Auth's actual `proofReference` and `operationKey`. Consent proofs bind the authenticated
session and exact reducing consent revision; recovery proofs bind the consumed native verification and intended
credential establishment. Missing, unavailable, expired, consumed or mismatched proof resolution denies before
mutation. Proof resolution repeats for every native attempt, including receipt replay. The account lock checks
active human eligibility and proof expiry at authoritative T. A consumed native recovery proof can raise a
new fence on an unfenced human or replace a protective fence, but cannot take an active email-change fence.
The command digest binds purpose, expected current floor, operation key and exact proof identity. Its SQL
compares the floor again, advances once and inserts one persistent native receipt in that transaction.
Concurrent exact retries return that receipt; other operations at the old floor and later supersession deny.
Committed receipt and current account state are read back before returning to Auth.

## Change a login or recovery address

Login/recovery email replacement has its own trusted capability,
`createEmailChangeBarrierCapabilities({lifecycle, proofs})`, installed only when the Auth host supplies
`NativeAccountBindingProofs.emailChange`. `EmailChangeProofPort` resolves the exact committed applying claim
and, separately, the applied address compare-and-set. The immutable claim includes the final reviewed native
principal (self human, client, exact scopes, no requested-by principal and original epoch), covered by Auth's
claim digest. First execution uses `createEmailChangeManagement` to prepare the existing `account:manage`
evaluator over that principal and the current native human, then runs its final check inside the account-locked
command. Missing actor grant, client scope, explicit denial or invalidated evidence refuses before advancing.
Scope alone is never a native action decision. A differently mounted role catalogue is unavailable; missing
Realm-role evidence denies as in the existing own-credential boundary. Preparation releases its source connections
before the account lock. Exact committed replay does not ask for a new management grant or current session:
only the original purpose/key/digest/floor/receipt can resume the already admitted cutover.

Mailbox challenges, normalized addresses, address
reservations, delivery and address-generation checks remain Auth-owned. No mailbox token or address enters
Kernel receipts. A missing verifier leaves the capability absent; consent/recovery proof purposes cannot replace it.

`authorizeEmailChange` compares the original floor under the native account lock, requires an active unfenced
human, advances once and installs an `email-change` fence receipt. `barrier_purpose` is bounded nonprivate
receipt metadata; legacy receipts stay unclassified. Recovery and consent cannot advance or replace an active
email fence. Credential retirement already rejects fenced accounts. An earlier committed recovery/credential
floor wins against the stale email review. Deletion and later protective fences can supersede the cutover;
email replay/completion then refuses and never clears their fence. The host serializes its local address claim,
recovery issuance/consumption, credential apply and address-selected sign-in insertion as well.

First execution requires the original claim's unexpired admission at authoritative T. Exact committed native
replay may resolve that same claim after expiry; the command digest, purpose/key, current floor and original
email receipt still have to match. It grants no new apply and never renews a mailbox proof. This keeps a lost
Access acknowledgement recoverable without allowing an expired claim to start a new cutover.
`confirmEmailChange` checks both the original command receipt and the current active human's exact receipt/floor.
`completeEmailChange` resolves Auth's committed applied-CAS proof before every attempt, then clears only this
email fence under the account lock. No session is established or preserved: sign-in must use the new address.
Completion replay retrieves only its exact native result. Auth expiry never expires an already committed apply.

Each barrier attempt uses two bounded Auth claim reads (initial and native preparation), the existing bounded permission preparation/final-check costs for the selected principal/resource on first
execution, one native account lock, one optional exact fence-purpose point read, and the existing one-row floor update/receipt insertion.
Returning an advance adds its exact receipt/account reads. Confirmation uses the original receipt join and one
current-account/receipt point read. Completion uses the initial and native-preparation applied-CAS reads, original
receipt join, account lock, exact purpose point read and one conditional fence clear. Native receipt replay and
command framework terms remain part of those whole calls. No fanout or new scan/index is introduced. The native
Access tests use injected proof readers to prove policy/serialization only; actual mailbox, issuer race, delivery
and erasure custody require Auth's receiving tests and are not established by those injected readers.

## Prepare consent for an automated account

An automated account's consent to a third-party client is granted only by an approved operator opening: the opening binds
the acting human's client and exact scopes when it is created, and Auth records that consent for the opening's client and
scopes in the transaction that installs the session. The record only adds scopes; the consent endpoint never grants or
widens it.
Auth also lets an operator-opened session of an automated account reduce that account's consent for a client through the same barrier and receipt.
Only `consent-reduction` advances an automated account's floor; `recovery` and `email-change` require an account without an operator.
Auth sends `openingReceiptId` exactly for such a reduction and binds it into the consent proof, so Access accepts only the
opening Auth committed for that session. The anchored read of that opening ([`auth-barriers-opening-read.sql`](auth-barriers-opening-read.sql)) checks
the receipt and floors only: it must be consumed, of purpose `session`, for this subject, operator and reservation, and
recorded at the subject's previous floor; the acting human must be active, have no operator and still hold the floor
recorded at the opening (`human_epoch_floor`); the operator must be active and unfenced. It returns the principal the
opening recorded (acting human, `client_id`, `scopes`, `requested_by`, human epoch) and reads no membership, grant,
denial or role.

Whether that human still manages the operator is the shared permission evaluator's decision, the one the opening itself
makes. Before the account lock the barrier reads the opening once, restores the recorded principal and runs the
opening's evidence at the attempt's T (`OpeningManagement` in [`lifecycle.ts`](lifecycle.ts), built by `createOperatorCommands` and found
with `openingManagement(access)`): the human's current account, the operator and subject, the membership read the opening
uses, and `account:manage` on the operator through the evaluator over the mounted action catalogue. Every operand of the
formula therefore applies: the recorded client scopes, grants by identity, role or all active accounts, resource roles,
denials, the delegating principal, suspension and governance reach. The evaluator for a restored principal is built
with the mounted catalogue and refuses to decide when its resource roles differ from the Access's own; it has no Realm
role reader, so a Realm-group grant denies. Under the lock the same anchored read runs again and the opening's final check
verifies the evidence, locking the subject and the operator in route-then-id order. A missing management decision or any
refusal advances nothing. An exact replay of a committed floor advance returns its receipt without this decision.

## Commit and clear a fence

Both barriers advance the floor and fence the account in the same update, so Access holds the new floor, the fence
and the receipt before Auth applies any effect. A barrier always advances the floor: a reduction is possible on an
account that is already fenced, such as an owner an operator fenced. It raises the fence and sets its receipt only when
the account is not fenced; a fence it did not raise keeps its own receipt. Recovery establishes its own fence from a valid consumed native proof, replacing an existing protective receipt
when necessary; it cannot take an active email-change fence. Completion clears only its own exact receipt.
Requiring a pre-existing fence would contradict Auth's active-human recovery source and make recovery after a
completed email change unreachable. Ordinary recovery and email cutover therefore compete on the same original
floor under the account lock; only one commits.

Auth applies nothing until Access confirms the receipt. Auth calls `trustedAccess.confirmBarrier` with the account,
purpose, operation key, receipt id and floor, and refuses unless it returns true. Access answers with one anchored read:
the fence receipt for that account and floor joined to the barrier command receipt keyed by purpose and operation key
(`lifecycle.confirmBarrier`, [`auth-barriers-receipt-read.sql`](auth-barriers-receipt-read.sql)). A replaced, foreign or other-purpose receipt id is not
found. Recovery confirms before it hashes the password or writes the credential, sessions, effect receipt and
establishment row; consent confirms before it reduces the stored consent or revokes sessions.

The fence clears only by completion with that receipt. After a consent reduction and its session revocation commit,
Auth calls `trustedAccess.completeBarrier`; `lifecycle.completeConsentBarrier` clears the fence only while the account's
fence receipt and floor are that barrier's. Otherwise the fence stays and the completion still commits, so Auth's
effects apply either way, and an exact repeat returns the committed completion. Until then a retry of the same consent
request resumes the barrier and completes it. Recovery completes through `completeRecovery`: only existing
`clearFence` with trusted new establishment evidence bound to the exact account, receipt and current floor can clear a
recovery fence. Both ports are optional on Auth's trusted access object; the factory always
supplies them, and only isolated fixtures omit them.
The focused tests exercise Auth's real HTTP consent/recovery flows and concrete proof verifier against native
PostgreSQL lifecycle commands. This establishes the barrier seam; provisioning and fence-clear evidence readers
remain separately required host capabilities and are not supplied by this factory.

### Website session floor

For Website revocation, logout and refresh replay, the native Auth composition verifies the exact object
bound by the live protocol callback. Access reads the active human in its own partition and compares the
previous floor before a single account update, command receipt and subject event. Replaying the same session
and floor reuses the receipt. The command leaves account fencing to the account-wide workflows.

## Write rate

`WriteRateLimiter.spend` admits a person's request at the route stage before
commands execute. Ordinary writes spend one unit; bounded request batches reserve
their 1–100 command units once. A durable bulk uses the chunk port for each later
step.

Every visible mutation defaults to a single write unit. GET, HEAD and OPTIONS
are reads. Declare `x-read-only: true` for a custom read using POST and
`x-rate-limit` for a distinct family or a batch. Client scopes and action names
do not select cost. A missing or invalid policy on a mutation fails closed.
Copy selection, Conversation publication preview and Board pin advice are bounded POST reads.
They retain the action and body limits required to inspect the selection. They share a separate
`preview` counter with the same default per-minute limits as `write`. Each inspection costs
one unit. A refusal reports `effect_status=not_applicable` and preserves the capacity to confirm.
The mounted policy adds the 429 and 503 budget problems and the `Retry-After`
delay in seconds to OpenAPI alongside the owner's errors.

### Durable bulk

`createWriteRateLimiter` returns `DurableWriteRateLimiter`, which adds
`spendChunk(context, {operation, index}, family, units)` to the unchanged spend-only
`WriteRateLimiter` port. A durable bulk calls it inside its chunk command's
`CommandAuthorization.prepare`, after `restoreInitiator` at the same T, with the
restored actor in context. Units are the chunk's 1–100 targets; index is a
nonnegative safe integer derived deterministically from committed progress.
Interactive writes and chunks charge the same identity/family counter and current
`RATE_LIMIT_V1` class budget. A restored service account still spends its budget.

The partition-led UNLOGGED `access.write_rate_chunk` ledger keys the initiator's
route, identity digest, operation ID and chunk index. An admitted chunk is free on
retry until its recorded counter window expires, including when its family or
class changes. Refusal records no ledger entry: sleep `retryAfter` seconds durably,
then restore and retry the same index. Missing bound identity or unavailable
storage raises `WriteRateUnavailableError`; workflows retry this 503-class failure.
A concurrent first admission that loses a ledger race rolls back its entire debit
and raises the same transient error; retry observes the committed admission.
Crash loss of the UNLOGGED ledger may charge again and is accepted.

## Durable initiators

Sessions and durable actor snapshots admit at most 512 consented scopes, each at most 128 ASCII bytes,
with at most 66,047 bytes when joined by single spaces. Auth and Access share these bounds from
`@rezics/auth-contract`. `createKernel` rejects a mounted plus internal action catalogue larger than
512 at composition, reporting its count and the bound before serving requests. Snapshot capture retains
the session's complete scope ceiling; it does not narrow it to the operation's actions.

`readAuthConsentConfig(env)` in [`auth-consent.ts`](auth-consent.ts) owns the shared configuration for every module that restores an initiator: `KERNEL_AUTH_CONSENT_URL`, `CF_ACCESS_CLIENT_ID` and `CF_ACCESS_CLIENT_SECRET`. The group is optional and all or nothing. The URL must be the exact private HTTPS `/internal/v1/consents:read` endpoint, without credentials, query or fragment. Values retain the visible-ASCII limit of 1024 characters. A partial or invalid group fails startup with a variable name, never its value. Content erasure and the Realm adapter use this same Access reader.

[`WorkContext.getAuthorization()`](../work/authorization.ts) memoizes one `WorkerAuthorization` per context.
The worker validates membership route, reference and Auth configuration and supplies its pool, clock and dedicated
receipt keys to the [native kernel resolver](../composition/kernel-access.ts). Search constructs its own root
from its runtime defaults. The two roots share immutable declarations and the compiled default policy.
Each root retains its own role maps, dynamic gate names, credential verifier, current Realm roles,
[Content purchase readers](publishing-contract.md#authenticated-content-benefits) and actor evidence. Work uses the Realm-aware Content adapter. Search adds it only for Content disclosure.

[Contract generation](../../scripts/action-manifest.ts) projects the default operation catalogue and fixed native
actions in the same order as HTTP. The order is part of retained Kind formula digests. Native startup reads
[`contracts/actions.json`](../../../../contracts/actions.json), checks internal action conflicts, the consent
scope ceiling and declared resource roles before opening Access. HTTP validates its actual mounts, including
extensions. Neither native host constructs an HTTP application or a queue client to authorize work.

Accounts and Content receive the same current-consent reader explicitly from the Work context. Each restoration
checks the current facts for its own operation. A configured reader or an installed Access grants no authority.

The lazy Kernel Realm-role reader forwards `work` and `batchWork` from the same native
membership reader as its scalar and batch calls. The work producers retain their exact invocation context and result
identities; a callable-only wrapper drops the declaration and makes metered membership authority unavailable before
its current rows can establish permission. Forwarding adds no Pool, checkout, statement, time source, cache or allowance.
The native owner keeps its bounded membership probes and consumes each receipt once.

### Compare request and worker authority

Send an identical request, credential, command key and trusted instant through the parent Kernel and isolated
`createWorkerAuthorization` composition. Auth issues credentials and serves JWKS. Each process has a separate
pool on the same application database with the same route and reference keys. On a mismatch, compare database
identity, the projected actor, account, resource and catalogue, compiled Board-read profiles, role keys and
grants or denials. Inject faults at the database or Auth boundary.

[Current authority cases](../../test/access/current-authority-permission.test.ts) use a protected Board publisher
and current Auth consent to compare edition sale authority. Repeat reads after a grant, revocation, Realm join,
leave, ban, anonymous floor change and session revocation. The Search root checks the same protected Realm
before and after each grant change and rejects the revoked session. Check work receipt forwarding for scalar and batch
calls. Prior publication or command replay cannot establish a current sale or read right.

The permission fixture composes native workflow/provisioning/barrier proof ports with the exact Auth-owned Pool,
not another Pool on the same database: Auth installs native producer versions on each lease and resets them on release.
An independent untagged writer is correctly refused by Auth before permission preparation. Worker sale restoration
uses the same installed domain clock as worker Access, including its initial trusted instant.

Typed parent page preparation and scalar preparation must both preserve an adapter's additional authorization
requirements and their exact attempt/time/deadline association. `deriveAccess` forwards Kind audience and page
ports; parent creation uses that wrap rather than a scalar-only helper. A callable-only wrapper does not cover
a typed parent page; absent evidence must continue to deny. Current-role diagnosis begins only after this preparation
boundary succeeds, without weakening sale authority or synthesizing requirement evidence.

Consent configuration is read once for this composition. An absent group installs a reader that throws typed,
retryable `AccessUnavailableError('overloaded')` when invoked; partial configuration still throws `ConfigError`.
Current restoration, grants, scopes, floors, assignments and denials remain the durable initiator and Access formula's
responsibility at each step's time.

Successful restoration publishes rate identity from its existing anchored account
facts: route, creation time, private tier and operator. It applies authentication's
class rules at this step's T, valid only through this step's deadline.
A denied restore publishes no rate identity. A chunk then uses `spendChunk` in
command preparation as described above; a refused chunk sleeps durably before
restoring and retrying its unchanged index.

`createInitiatorRestorer({pool,access,readOperation,readConsent})` restores a genuine native account identity for a later person-attributed action. `readConsent` is mandatory trusted server composition using `createAuthConsentReader` from `auth-consent.ts`: the Auth-owned private listener, its exact HTTPS Tunnel/Access URL and service token configuration stay at their respective homes. Kernel receives current consent facts through that authenticated channel, never an Auth pool, signing key, cookie or runtime. The reader checks the exact actor/client consent, current client ceiling/readiness/reduction and the selected consent's pending restriction on every invocation. No epoch-only fallback exists.

The owning module implements `DurableInitiatorReader` against its own immutable committed operation and source. The complete exported contract, including all required creation evidence, is in [`durable-initiator.ts`](durable-initiator.ts); there is no domain SQL in this helper. The native creator records the original actor and scope ceiling, account floor/operator snapshot, exact original delegation creation, immutable source/target digest, transaction and creation receipt locator/digest. Its actual command response commits a canonical digest of the entire allowlisted record. Both the reader and common helper verify the exact native receipt at its primary key, never search receipt history or accept a copied tuple/transaction/source. Missing evidence fails closed; a receipt supplies provenance, never permanent authorization.

Call `restoreInitiator({operation:{route,id,kind,sourceId},action,anchor,context}, attempt.time)` inside `CommandAuthorization.prepare`, before target checkout, for **every** step, retry and receipt replay. Independently validate the actual authority anchor at that same live `CommandAttempt.time`. The returned actor carries only the intersection of recorded scopes and current Auth scopes. Current floor/operator must equal the immutable original snapshot, even when the token epoch is higher; suspended, deleted or fenced accounts deny. Exact delegation creation and validity, current principal, matched memberships, both grant operands and explicit denials remain inputs to the installed native formula. Scopes do not grant permission. The existing anonymous/public floor and named denials retain their native meaning; this adds no person-action anonymous exception.

The private instance/pool-bound identity proof is consumed once and bounded to the action, operation, resource, context, live time and native evidence deadline. The returned actor may serve same-attempt final exact-target formula checks, with evidence prepared before target checkout. It cannot authorize another attempt or action, and a spread/JSON copy carries no identity. Readers release their connections before consulting the next anchor; distinct operation, account, principal, group and target partitions work with a max-one pool. Original bearer expiry alone does not revoke an otherwise currently authorized operation. The separate workflow approval bridge retains its carried JWT expiry and provenance checks.

Mechanically completing an already committed platform decision—URL fetch, Sharp transcode of reserved media, physical erasure cleanup or derived projection maintenance—does **not** restore the initiator. Publication and download fences remain owned by those domains. A new person-attributed action, including each later post erase or publishing for someone, **does** restore and authorize that person at the step's current time. This distinction follows the authority of the particular action, not a blanket always-restore or never-restore rule.

## Session revocation

`revoke` is the native adapter behind Auth's `revokeSessions`: it ends every session and token a person holds before
now, and it is the only way a person's sessions are revoked.

- Authority: the subject itself, authenticated with its own credential (an operator-opened session is not the
  person's own), under `account:manage` on that account; and platform governance, under `account:suspend` on the
  Global Context, the action suspension uses. Nobody else holds either, including an organization's owners and the
  managers of another account. The subject is an active person (an actor with no operator). An automated account's
  sessions end with its operator's fence or its own deletion.
- Order, Access first: one Access transaction advances the subject's `minimum_authn_epoch`, raises its authentication
  fence, inserts the fence receipt (`kind = 'fence'`) and the command receipt, and commits the continuation whose
  only entry is Auth's `revoke-auth-sessions`. Only then does Auth delete the sessions, authorized by that continuation
  and not by the caller, whose standing the fence has just ended. From the commit every earlier session and token is
  refused, and no new one is issued while the fence stands, whether or not Auth has deleted anything.
- Failure: if Auth fails, the workflow answers `revocation-failed` (`RevocationFailedError`, `code: 'revocation-failed'`)
  and leaves the fence. `resumeOperation(key)` completes the deletion under the continuation; it is recorded once.
  A continuation expires after five minutes and governance renews it.
- Recovery: the person stays `active`. A recovery clears exactly the fence of its own proof, and its proof names the
  floor it was issued at. A proof issued before this fence no longer matches the account, so it cannot complete,
  cannot lower the floor and cannot clear the fence. A recovery started afterwards restores the person at a higher
  floor. Revoking an already fenced person advances the floor again and supersedes a recovery in flight.
- Replay: the command receipt is keyed by the approval's operation key, so a replay by governance answers the stored
  receipt, advances nothing and asks Auth nothing more. The subject's own replay is refused like any request signed
  by a floor it has since passed.
- Touches: one actor admission seek, the native formula, one account lock and update, one fence receipt insert, one
  command receipt and one continuation insert, all in the subject's partition. Auth's deletion is bounded by the
  subject's sessions, k.
- Bound: O(log R + k), R = N + U*t + M, plus the formula `O((1 + K) log G)`, K <= 1000. No statement reads more than
  the subject's rows, so there is no growth check beyond the existing ones for the shared account and receipt paths.
- Behaviour: [`test/access/session-revocation.test.ts`](../../test/access/session-revocation.test.ts) runs the workflow through the native bindings with real Auth
  sessions, tokens and recovery.

## Operator fencing

- Touches: the suspension's existing rows plus one responsibility probe and one continuation insert. The committed
  suspension event starts the kernel worker; Auth's `fence` barrier calls that same suspension through its resolved
  approval context and revokes only the operator's own sessions under the continuation. Each durable step reads one
  signed keyset range of at most P+1 responsibility rows and the partition point, writes one immutable child allowlist
  before effects, then checks each subject's relation and slot and applies the native fence in its partition. Pending,
  unpublished reservations remain held. Connections are released before the next page is scheduled.
- Bound: per page O(P log R), P <= 100; total work proportional to the operator's affected accounts, never to unrelated
  accounts or the operator's completed history. Native command receipts make worker retries and trusted
  `continueCommitted(reference)` recovery idempotent.
- Growth check: [`test/access/growth-operator-fencing.test.ts`](../../test/access/growth-operator-fencing.test.ts) with `checkGrowth` at [1, 8, 64]: unrelated accounts with
  the operator fixed; completed and pending history with fixed first and late page seeks; and affected accounts with
  P fixed. Per-page rows and statements stay constant and buffers logarithmic; total work is linear in affected accounts.

## Operator reinstatement fanout

- Touches: one continuation root row in the reinstatement transaction; per page, one signed responsibility page read
  of at most 100 subjects, one anchored point read and lock of each subject and its relation slot, one fence receipt
  read per subject, and one page receipt.
- Bound: O(P log R) per page with P <= 100; the whole fanout is O(S log R) for S operated accounts, in pages.
- Growth check: [`test/access/growth-operator-reinstatement.test.ts`](../../test/access/growth-operator-reinstatement.test.ts) with `checkGrowth` at [1, 8, 64], growing unrelated
  accounts and the operator's earlier fence and reinstatement history with the page fixed; constant statements and
  rows, logarithmic buffers. Seed in `grow` and use the default warm-up.
