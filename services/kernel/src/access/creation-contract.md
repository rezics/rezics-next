# Create accounts, approve work and continue cleanup

Trace the [approval](workflow-approvals.ts) to its creator, command and allowlisted steps. Use [committed
continuations](committed-continuations.ts) only for the original cleanup.

## Organization creation

- Touches: one approval row and its receipts on the creator's anchor; per step one approval resolution (the creator's
  anchored read plus one Global grant probe through the standing grant); the organization's account row, owner
  membership and handle rows in the new organization's partition; the owner inverse in the creator's partition; the
  handle hold on the handle route.
- Bound: O(log R) per statement, a fixed number of statements, independent of the number of accounts, organizations or
  Global grants held by others. Existing owner safety probes inspect at most two owners plus the target.
- Growth check: [`growth-organization-creation.test.ts`](../../test/access/growth-organization-creation.test.ts) with `checkGrowth` at [1, 8, 64], growing unrelated accounts,
  organizations and other subjects' Global grants with the creator fixed; constant rows and statements, logarithmic
  buffers.

## Governance bootstrap

The repository-root CLI registers the SQL loader, installs the native History preload, then imports and
enters governance commands. Its owned pool closes on every command outcome. Existing root-process tests cover that
ordering and ordinary grant readback after install and replay; no second command executor is introduced.

The installed `platform.governance` role includes `zone:create` on the Global Context. A governor may delegate
that existing action through the ordinary grant command; Zone creation still checks the current grant and initializes
the actual owner role in the Zone's native command transaction. Bootstrap does not create Zones, grant the action to
other accounts automatically, or open public exposure.

- A native Global maintenance command installs the governance role and its audit event. Its verified deployment
  account is the sole History subject. This command creates no actor attribution or receipt. The separately authorized
  `access.standing-parent.governance` command installs `organization:create` and binds the same subject to its receipt
  and event. Replays check both durable markers. A conflicting operator is refused before the second command.
- Bound: constant rows and statements at fixed actor and Global anchors, with logarithmic buffers as unrelated
  accounts and Global grants grow. The integrated check observes four account rows on first install/replay and one on
  refusal; refusal performs only the initial command attempt.
- Growth check: [`growth-bootstrap-governance.test.ts`](../../test/access/growth-bootstrap-governance.test.ts) with `checkGrowth` at [1, 8, 64], growing unrelated accounts,
  Global grants and receipts with the bootstrapped actor fixed.

The local catalogue fixture calls `bootstrapLocalReviewedPersonMerge` after governance bootstrap.
One Global command installs `subject:merge` and `gate:subject_identity` for the recorded operator.
The command checks the Global row and bootstrap marker before each receipt lookup. The account-keyed
`access.local-catalogue.reviewed-person-merge` receipt and grant-create event record the same account
subject, actions and interval starting at the command's authoritative time. Replay adds no effects and
leaves a revoked grant revoked. This local helper has no HTTP route and uses the ten-second bootstrap deadline.

## Workflow approvals

Credential approval consumption validates the complete immutable row in an `AFTER UPDATE` trigger, after PostgreSQL
computes stored erasure attribution. Only the existing one-time consumption fields may change; a refusal rolls back
the update. Generated attribution remains protected along with its source operation and principal reference.

Approval creation, reads and consumption use the kernel clock configured on Access (including derived Access adapters). On this T timeline, expiry is `min(T + TTL, carried JWT expiry)`: TTL is 60 seconds for a credential approval and 300 seconds otherwise. Reads and consumption require T strictly before both the approval expiry and carried bearer expiry. The `jwt_expires_at` column stores the bearer expiry carried into kernel time at issuance, equal to the JWT exp when clocks agree apart from the sampling gap. Restored identities retain this kernel-time expiry. The fence-operator suspension uses that same clock. Operator session and credential openings, consumed native opening readers and registration readers also evaluate lifetimes at T. Operator opening TTL remains 60 seconds; binding a credential opening caps it at the bearer expiry carried into kernel time. Request and evidence budgets never use a stored lifetime as a wall-clock deadline. Evidence deadlines remain on the database clock plus the remaining evidence budget and are never compared with T; request deadlines remain on real time.

[`test/access/approval-opening-clock.test.ts`](../../test/access/approval-opening-clock.test.ts) checks approval and operator opening expiry at the exact T boundary with an untouched process clock, live lifetimes behind database and process time, and request and evidence deadlines independent of T.

`client:manage` authorizes Auth client scope reductions on the Global Context through the ordinary Access formula; the approval binds the exact client, first-party flag and scopes.

Touches: [`workflow-approvals.ts`](workflow-approvals.ts) verifies the real JWT/JWKS, reads the exact actor and native logical-binding/create receipts, and inserts one immutable `workflow_approval` row on the actor anchor. Separate resource authority is released before storage checkout. Resolve reads one exact approval and its native creation receipt, current actor/assignment/principal facts, then the installed actor-side formula with original scopes. No token, context, history/ACL scan or receipt-response search. Sweep seeks expiry keys by route and deletes at most B<=1000 exact rows.

Bound: with `R=N+U*t+M` (subjects/history, activity and media), exact approval lookup returns at most one row, with fixed account/receipt reads plus the installed formula `O((1+K)log G+matches)`, K<=1000 per actor/principal. Rows/statements are constant beyond formula matches, with logarithmic buffers; creation writes one approval row and native receipts/outbox. Expiry sweep B<=1000 costs `O((1+B)log R)`. Strict expiry survives restart/GC delay.

An operation's approval is resolved once before its first effect, and again only by a step that takes a new effect for the person: each such resolution prepares its own evidence at its own T, rereads the acting account after the formula has fixed that T (so a consent reduction, a raised floor or a fence since the approval was restored denies), and nothing is reserved, provisioned or written until it passes. A step that only completes an effect already committed (releasing the hold of a membership that ended, terminal cleanup of a deletion) runs under that effect's record: the release is keyed from the committing step and the cleanup from the committed continuation, and neither resolves the approval again. Within one run an operation that removes the actor's own standing (the account's own deletion, own consent reduction, own leaving of an organization) answers with the workflow's outcome and is not re-authorized against state it changed, so an account that deletes itself and an owner who leaves are permitted. Every other operation keeps the post-workflow check, so its result is disclosed only under current authority; a resumed operation is a later invocation and returns a user result only if the caller is authorized at its own T, while a committed continuation whose caller lost authority completes its cleanup and returns none. A refusal crosses the Auth binding as an error carrying status 403, and Auth recognizes it by that status rather than by class name.

A person may request an approval for themselves or for a principal: an actor without an operator, acting through a current principal assignment (`requested_by`). The approval row stores that reference, which names the principal and the assignment, and the logical-binding receipt binds the original actor, client and reference, so the same operation key cannot be approved again under another one. Resolving the approval restores the identity only while the assignment is current, and every step's formula reads the assignment, the principal's account state and the principal's grants at its own T beside the person's own, so a revoked assignment, a suspended or fenced principal or a removed principal grant denies the step with nothing written. An automated or operated account is never a person, with or without an assignment. Cost: the existing 0-1 assignment and principal point reads, `L(D)+L(A)`, per resolution.

A completed workflow result is private to the caller whose approval started it: the stored request is bound to the approval's actor and logical operation, so another caller's approval of the same operation under the same key is refused, and a replay, a resume or a restarted host discloses the result only after resolving the caller's approval, and so its assignment, again.

- Growth check: [`test/access/growth-workflow-approvals.test.ts`](../../test/access/growth-workflow-approvals.test.ts), exact `checkGrowth` names `approve: same-actor history`, `resolve: same-actor history`, `denied replay: same-actor history`, `expiry sweep: same-actor history`, `approve: unrelated accounts and resources`, `resolve: unrelated accounts and resources`, `denied replay: unrelated accounts and resources`, and `expiry sweep: unrelated accounts and resources`, at [1, 8, 64].

## Selected automated creation operator

[`automated-operator-source.ts`](automated-operator-source.ts) declares
`readAutomatedCreationOperator({ pool, access, clock? }, actor, { operatorAccountId }, { deadline })`.
It returns exactly `{ id, kind: 'actor' | 'organization', handle, displayName }` or
null for a missing/inactive/unsupported native operator. It reads only the selected
command label and native eligibility anchors, under current `account:manage` on
that exact account. Two live native-time passes retain the same genuine actor,
client, principal, assignment, scopes, floors and denials formula. Human floor and
source/partition changes are rechecked; unavailable sources, moves and deadlines
are typed unavailable rather than missing or managed.

Native responsibility eligibility requires an active unfenced account with no
operator. A label, kind, equality or role is no grant. There is no private profile,
holder enumeration, public fallback or `account:read` scope. The local
`createAutomatedOperatorAccess` adapter binds Auth's live proof through its actual
`accessTokenForProof` and native authentication; default account bindings expose
it on `trustedAccess`. This read neither approves nor creates an account: the
existing approval, workflow and native responsibility commands retain all checks.

## Native creation attribution

`@rezics/auth-contract` exports the literal `NativeCreationContext` and
`NativeCreationContextRequest` from [`native-creation-context.ts`](native-creation-context.ts). Native composition binds the exact
`readNativeCreationContext` function on both `trustedAccess` and `workflowPorts`. Auth can call either before
creating a new private automated-registration stage or existing workflow request. Historical hosts may omit
the port; absence never establishes empty party scope. This adopts the Access source projection requested by
[Auth's metadata privacy contract](../../../auth/src/metadata-privacy-contract.md), without adding a contact
command or personal metadata permission.

The request supplies the original approval reference, logical `operationKey` and complete existing
`AccountOperation`. The existing approval resolver compares the original immutable business operation and key,
restores the native approval identity, and runs its unchanged current-T formula with the original client,
scopes and assignment. Automated creation's initial empty registration ID is valid before allocation; a later
registration ID must match Auth's existing exact `NativeWorkflowProofPorts.creationBinding` reader. Access
receives that bounded closure, never Auth SQL, credentials or a database handle. The reader renews no approval
or replay authority and returns no private result or business payload.

The immutable basis is the native approval reference, logical operation key, operation digest and existing
stable command prefix (`commandKey`). Native steps continue appending their existing fixed phase to that prefix.
The closed operation projection carries only its native kind, permission action, permission resource ID and,
for `client-reduction`, exact target client ID. It does not invent a new account target before creation.
Auth alone supplies a target client's locked owner; Access does not read `auth_client` or infer ownership
from the actor, client ID or permission resource.

The actor and authenticated `sourceClientId` come from the resolved native identity. `copyActors` and the
projection share one current native party reader: an active, unfenced actor without an operator proves its
own human role; a present `requested_by` must resolve the exact current native assignment and principal.
No assignment makes the principal role inapplicable for that command. An automated actor's approval has
no original opening locator, so it returns typed `unavailable: opening-provenance`; neither the actor nor
its operator is substituted for the missing human. A missing historical approval returns typed
`unavailable: historical-provenance`. Existing private-copy attribution refuses unavailable roles.

The operator is the exact operator in an approved automated creation, opening or transfer, or the current
native operator whose management authorizes an automated-account deletion. An opening additionally checks
the named subject's current native operator relation. Commands using no operator relation carry null for
that role. No role is inferred from a handle, email, JSON field, ciphertext or arbitrary requested-by string.
The source performs only the existing bounded approval/formula reads and released account/assignment point
reads; a one-connection pool suffices, with constant extra rows/statements and logarithmic indexed lookups.

This is private attribution data. It cannot replace an Actor, authorize an effect or result disclosure,
prove erasure, cover shared-history copies, or claim native/participant completion. New Auth consumers must
compose their own source transaction and custody before opening a private writer.
See [native creation cases](../../test/access/native-creation-context.test.ts).

## Committed cleanup continuation

A committed continuation has an immutable root, derived allowlist entries and completions. Its initial allowlist has
at most four entries. Each fan-out page atomically adds its derived entries to the root's indexed
`access.committed_continuation_entry` rows before their effects. The read port exposes both lists, while the sealed
reference continues to bind the immutable root. Every step checks exact root membership and records one immutable
row in `access.committed_continuation_completion`, including its business receipt ID, key and digest. The completion
belongs to the root even when the business receipt belongs to an operated account on another route. Receipt replay
writes nothing twice and is also refused after the stored expiry.

At barrier commit, the expiry is the earlier of T plus 300 seconds and the resolved approval's expiry minus the
protected native step's ten-second budget, all on the Access clock. A barrier with no cleanup lifetime left is
refused. Native barriers without a workflow approval use the 300-second lifetime. An expired continuation releases
no hold and fences nothing by TTL; current governance can renew its stored live expiry.

`continueCommitted(reference)` dispatches on the allowlisted step kind to the runner that owns it:

- Fencing and reinstatement roots (`operator-responsibility-page`, `operator-unfence-page`) run signed pages. Each page
  and each child fence or unfence records its completion in its own transaction, before its effect.
- Deletion roots (`erase-auth-owner`) run the kernel-owned steps in allowlist order: `retire-operator`,
  `release-operator` and `redirect-deleted-handle`. Each is recorded through the same expiry-checked authorization,
  checked live again, then executed by its native command under the step's committed key. Each target must match the
  account's recorded operator, reservation and handle. Auth owns `erase-auth-owner` and `revoke-auth-sessions` and
  records them itself through `authorizeStep`; the runner leaves them alone. The tombstone transaction already made
  the account deleted and fenced, so a subject's release depends only on its terminal slot, and an operator deletes
  only after its subjects' deletions released their responsibilities.

- Touches: one continuation insert in the barrier's transaction; per cleanup step a primary-key root read, an exact derived-entry probe when needed, and one completion insert. Each fan-out page inserts its bounded derived entries in the page transaction. Renewal adds one governance check on the Global Context and one update.
- Bound: O(log R) per point statement, independent of other accounts and continuations. The allowlist read touches only this root's initial and derived entries, proportional to its own effects. A fencing page adds at most 63 child completions and one next-page entry.
- Growth check: [`test/access/growth-committed-continuation.test.ts`](../../test/access/growth-committed-continuation.test.ts): "continuation lookup stays bounded as unrelated accounts and continuations grow" and "one fanout page completion stays bounded as unrelated continuations and operated accounts grow"; constant rows and statements, logarithmic buffers.
- Behaviour: [`committed-continuation-runner.test.ts`](../../test/access/committed-continuation-runner.test.ts) runs real deletion and fencing continuations through the runner, including expiry, replay and the immutable completion store.
