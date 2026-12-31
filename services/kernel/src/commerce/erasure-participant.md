# Financial commerce erasure participant

The default Commerce module admits `commerce_erasure` in the effects relay transaction even without
Stripe configuration. It requires a committed version 1 tombstone and a deleted, fenced account.
The durable [queue](erasure-worker.ts) stores the subject only in its native progress row.
The native relay creates no Commerce erasure workflow input. A queued older generic delivery can
repeat [admission](erasure-admission.sql) only with its exact consumer receipt, original envelope,
account and version 1 barrier. A duplicate event cannot reset the cursor.
Each service turn leases one due row for 30 seconds. PostgreSQL compares the dispatch turn before
rescheduling, so a stale worker cannot postpone newer progress. A crash leaves the original page due
again. Each mutation separately checks the barrier, and progress events carry no account or profile key.

Each cleanup command reads at most 100 raw child keys from an account-leading index and
commits the deletion and cursor together. The final profile deletion also records that the profile
existed. A retry after losing a Customer deletion response must observe the same provider Customer.
A missing search result leaves the armed operation pending.

## Physical roles and custody

The [local proof](erasure-proof.sql) covers offers, buyer orders and retention records, entitlements,
acquisition slots, purchase credits, observations, payment profiles, creator sales, royalties and
statements. A new local copy appearing while remote evidence is pending restarts the local sweep.

The Commerce source transaction also indexes seller terms on buyer homes, renewal buyers and creators,
prepaid sellers and beneficiaries, and the admitted operator identities on paid statements.
Development ledger keys cover asset commands, orders, submissions, subscription plans and claims,
co-creators, and giveaway commands and entrants. The inverse stores original native keys.
An insert locks the account's History seal on that physical home. Existing financial orders can
still reconcile after a creator's tombstone.

The [role sweep](erasure-roles.ts) verifies one home, or up to 16 co-located homes, per turn.
It requires the original History seal, current routing generation and Access's sealed, bootstrapped
live-copy inventory. A change of generation invalidates the checked prefix. Unfinished native
intents or live copies retain the current cursor. A restricted role records a financial blocker.
The sweep continues through subsequent homes to release independent private terms.

A prepaid seller or beneficiary can erase the private support binding on the buyer's home.
The account commits applicability before the remote command deletes up to 100 bindings.
Its delete trigger retires both reverse associations. A lost reply repeats the same bounded seek.
The payment and the buyer's other purchases remain intact.

## History and acknowledgement

[Commerce history](erasure-history.ts) lists converted and outstanding writers and the former
erasure workflow. Ordinary offer creation, revision and delisting, order creation and buyer repair
use permanent command IDs 1000–1004. Their receipts have no independent workflow reader.
Offer projections finish during the effect. Shared History also requires the actual effects
checkpoint and closure of the exact event consumers. Order creation and repair events carry
further downstream duties.

Reconciliation, royalty accounting and marking statements paid can have obligations after deletion.
They require separate financial custody evidence. Applying an ordinary writer seal to the payee
would prevent required payment. New payment, creator sales and subject offer jobs keep their
state in Commerce. Each former named workflow still needs its original SDK disposition.
Registration alone supplies no installation cut or historical evidence.

After physical cleanup commits, the participant reads the current Commerce family proof.
The Access acknowledgement transaction locks the original barrier, progress, history proof and
routing generation, verifies the complete role prefix, and rechecks the local stores.
A positive local, remote or historical observation selects `erased`. Only a proven unused account
selects `none`. An old ACK cannot create a second progress checkpoint. Missing proofs retain
a concrete blocker. [Native coverage tests](../../test/commerce/erasure-custody.test.ts)
use an isolated installation, native source cuts and live-copy emptiness probes.
Production needs its own authoritative inventory, including prior installations.

## Immediate fence and actual minimization

Ordinary account creation commands hold their own native account against T through Access `shareAccount`.
Remote offer management and payout marking use actual Access prepare/admission/finalization, without foreign actor
account SQL in the target transaction. Seller terminal availability is prepared on the existing offer's home at
command T, and that source connection is released before the buyer transaction. The body checks that prepared
availability after receipt replay; existing captured terms and authorized receipts remain valid.

Begin-refresh retains its exact order lock through metadata-only stable-completion lookup and revision claim.
Apply authorization verifies immutable order/buyer/Session/intent binding through an anchored point read. Each fresh
claimed or legacy apply then takes actual buyer `shareAccount` before its first order lock and checks the exact
claimed revision before business no-op. Only `LifecycleDeniedError` suppresses entitlement grant/restore; database,
deadline and other availability failures propagate and roll back. Service authorization for money reconciliation
does not require an active buyer. Replays acknowledge the original financial effect without making a new claim.

Royalty recording fences its creator on that creator's home before royalty/statement/role effects, and only then
uses actual `grantAccountRole` when permitted. Lifecycle denial suppresses the private role while financial
reconciliation continues. Reconciliation checks the native buyer before another provider creation. No DBOS
cancellation acts as a commit fence. Old bearers and typed private readers still require the native current fence.

Entitlements and acquisition slots are private benefit records, so bounded erasure removes them without inventing
a refund/dispute reason. Slots have actual `(route, buyer_account_id, slot_id)` custody locators; their incumbent
order IDs and exact benefit keys are removed together. Terminal financial refreshes do not recreate slots.
Verified acquisition disposition belongs to the existing `(route, buyer_account_id, order_id)` financial root
and its retained-field obligation, rather than an additional unlocated copy.
No financial root is deleted by this participant. Without a supported explicit order-retention policy, the order
phase stays pending. Unobserved foreign/shared custody remains UNKNOWN; exhausting private children is not whole-graph
erasure.

## Explicit native test order-retention composition

`prepareCommerceOrderRetention(pool, { orderId, expiresAt })` is the trusted Commerce owner callable for the native
fixture. It locks the active buyer and exact genuine order, attaches the fixed `commerce.purchase_order_retained`
policy before T, and rejects inconsistent per-buyer expiry, purpose or fields. No HTTP caller supplies a policy and
there is no production default. The fixture purpose is `Finite native test retention of the exact original Checkout
capability.` and the exact fields are `buyer_account_id`, `checkout_url` and `expires_at`. This deterministic test
policy is not production legal approval.

For a configured order, the participant copies only these Checkout fields to the restricted owner table and clears
`purchase_order.checkout_url` and `checkout_expires_at` under the exact current T proof. Copy, source minimization,
policy removal and progress checkpoint commit in one buyer-home command. Durable progress stores only store, fields,
purpose and deadline. Entitlements, acquisition slots and copied `money_observation` evidence are removed in
account-leading pages of at most 100 keys. Exact private readers and new Checkout writes remain fenced at T.

The retained Checkout row is inspectable only by an exact internal owner locator; there is no buyer-facing read.
Deadline instants are projected as UTC ISO with microseconds (`YYYY-MM-DDTHH24:MI:SS.USZ`), the same form as
command T, so inspect, Access acknowledgement and `Date.parse` keep the configured millisecond. At
its configured deadline, the native service purges eligible retained rows in bounded pages and checks that
none remain. If the deadline passes between order pages, previously retained copies drain first using
a separate seek. Newly expired copies satisfy the immutable-order guard and are removed within the
same transaction. A deadline reached before deletion never creates a retention ACK. A lost response before retention acknowledgement still leaves the physical purge due. Only a
committed Access exception can be resolved after that purge, in a separate platform command. A
restart between minimization/checkpoint or purge/resolve replays the durable phase and exact owner locator. Late paid
and refund reconciliation may update settlement and immutable transaction truth, but cannot restore benefits,
Checkout URLs or deleted provider observations.

The accounting `purchase_order` remains as the financial root needed to preserve accepted terms, payment identity and
later reconciliation; its amount, currency/unit, signs and payment meaning are unchanged. Its retained financial
fields and payment-reference duration remain subject to the unresolved production jurisdiction, category, field
and expiry schedule below. The fixture's finite Checkout exception does not approve that broader retention or
discharge shared-history, foreign seller, provider or backup custody.

## Remaining producer blockers and retained records

The production payment/tax schedule is undecided: it must specify jurisdiction, record category, fields, purpose
and expiry for orders/captured terms, transactions/fee details, creator royalty lines, statements and external paid
references. None of these entire rows is approved for indefinite retention. Until the schedule and field minimizers
exist, they remain restricted behind account fences and the participant stays pending, without invented exceptions.
The committed Access API accepts `retained?: readonly RetentionException[]` only with outcome `erased`:
each exception has `store`, `fields: readonly string[]`, `purpose` and `expiresAt: Date`. It permits at most 16
unique stores, validates identifiers and requires expiry strictly after T. These validation limits are not legal
approval. The native fixture supplies only its fixed Checkout exception; unconfigured production financial policy
remains unresolved. After a real expiry purge commits, its owner must separately call
`resolveRetention({ pool }, { accountId, participant: 'commerce', store })`;
Access requires expiry to have arrived. Passing time or dispatching the purge does not resolve retention.
No fixture policy is lawful production approval and no live Stripe call/key is required for native acceptance.

Complete financial acknowledgement also requires these actual owned/shared APIs:

- Commerce: broader bounded field minimizers for offers and archived captured terms, payment references, immutable
  transaction payloads and royalty lines/statements/references, with exact role inverses and custody locators
  surviving any parent purge. The native Checkout URL exception does not supply a production financial schedule;
  current immutable accounting guards are not erasure APIs.
- Shared history: registered commerce artifact minimizers for exact receipt keys, outbox envelope/event keys,
  write-basis transaction keys, and all DBOS workflow/step/input/result/event/message records. Provider dispatch
  and terminal workflow retention are not minimization. Acting-human and operator history needs exact locators.
- Stripe/provider custody: exact Session, PaymentIntent, Charge, BalanceTransaction, Refund, Dispute and inline
  Product locators, plus any provider idempotency/response copy disposition and unresolved external-write proof.
  An order's session ID alone is not a complete provider inventory.
- Delivery/operations: backup expiry and any external logs/caches holding commerce payloads need named custody and
  minimizers/expiry proof. Unknown custody remains incomplete.

These remain the parent account-erasure launch gate. Unconfigured or unsupported data-bearing accounts retain a
durable `pending` phase with a concrete blocker. The supported fixture exception acknowledges only its exact local
retained Checkout record, not a whole-account disposition.

## Native fixture boundary

[Financial erasure coverage](../../test/commerce/erasure-participant.test.ts) uses two genuine quantity-one
editions so late payment and refund operate on distinct purchases. Verify paid minimization, restricted
readback and expiry. A living buyer can still purchase after deletion of the first buyer's entitlement.
Seller termination must block new orders. A separate worker without Stripe configuration covers acting-human and operator
history without an order. Accounts uses `prepareNativeRetainedOrder` for terminal-graph coverage.

Use published editions of actual Subjects from released metadata on a public Realm board. Share Content’s
native Access, complete mounted catalogue, Auth handler and current-consent reader across grants,
publication, Commerce HTTP, Checkout capture and settlement. Use the ordinary Auth client without
`media:complete` and reauthenticate the governance bearer through that Access for `grant.create`.
Separate Access projections can disagree about the same board role. Apply paid settlement through the
parent Access with Auth-database consent, then let the worker webhook replay the committed payment.
The fixture uses a 30-second native request deadline for parent-creation evidence. Production defaults
to two seconds.

- Bootstrap governance `board:create` locally. Grant `board:create` and `offer:create` to the seller on
  Global. Content already installs `subject:create`, `space:create` and `realm:create`. Preserve the
  derived parent checks for Global `realm:create` and host `space:manage`.
- After the governor holds `order:create` on the offer, grant that action to the buyer. Supply
  `board:read` on the actual board and `thread:read` on each protected source thread. The ordinary grant
  command cannot admit `thread:read`. None of these grants makes the source public.
- Submit only `contentEditionId` and ordinary commercial terms for this new offer. A historical
  `targetSubjectId` cannot accompany it. Read `expectedOfferRevision` from the public offer before
  submitting the order. Seller mutation responses remain revisionless.

Keep Auth, personas and fresh deletion in the parent. The child calls `startWorker` and `readWorkerConfig`
with the same owned database and loopback Stripe fixture. Retain default Content and Semantic composition.
Use the module decorator to isolate `commerce_erasure` from other tombstone consumers, and remove Content
collection schedules after launch. `KERNEL_WORK_MODULES` pins registration names only. Wait for readiness,
the 5 ms queue poll and effects catch-up. Require committed settlement and entitlement rows. After late
payment and deletion release their holds, wait for that envelope to drain before stopping the child with
SIGKILL and restarting for expiry. A moving partition head is not the completion signal.

## Cost

### Recover a cleanup page

- One partial due-index seek leases one progress row. The service advances one bounded page,
  then reschedules under its original turn. Purchase and seller records blocked on an absent
  financial schedule leave the due index once the physical role sweep finishes. Evidence
  retries back off from 10 to 640 seconds. A retention deadline always wins over a delayed retry.
- Each role page uses fixed account and partition prefixes, at most 16 seal probes per store
  and one bounded owner checkpoint. Physical checks restart on generation changes.
  The total cost is linear in the fixed home inventory and the account's removable keys.

### Attach native order-retention policy

- Touches: lock the active buyer and the exact order, insert one policy row with the fixed fields, purpose and expiry.
- Bound: constant statements and rows; logarithmic blocks as unrelated orders grow.
- Growth check: deferred with the parent financial erasure measurements; this fixture does not add a second growth suite.

### Minimize retained Checkout fields

- Touches: one buyer-home keyset of at most 100 orders, copy of the declared Checkout fields, source URL/expiry
  clearing, policy removal and progress checkpoint in one command.
- Bound: at most 100 raw keys and 1,600 UUID key bytes per page; constant statements per page.
- Growth check: deferred with the parent financial erasure measurements.

### Purge expired retained Checkout rows

- Touches: one buyer-home keyset of at most 100 retained rows whose deadline has arrived, physical delete, then Access
  `resolveRetention` in a separate platform command after that purge commits.
- Bound: at most 100 keys per page; resolution is one keyed update in the account partition.
- Growth check: Access `test/access/growth-erasure-coordinator.test.ts` covers resolution; Commerce page growth is
  deferred with the parent financial erasure measurements.
