# Buy, reprice or recover an order

[Kernel Commerce](../README.md)

Bind [Checkout](../checkout.ts) to the accepted terms and [native command receipt](../commands.ts). Retry uncertain creation with the existing intent. A known order uses [reconciliation](../order-reconcile.ts) and [provider refresh](refresh.md).

## Commands and creation uncertainty

For a new purchase, bind the terms the buyer saw. For a retry, preserve the original intent.

### Command identities and checkout

Use shared native command receipts, scoped by partition, verified principal kind/ID, command kind and key.
Hash complete semantic intent including path targets. Reauthorize client replay before receipt lookup/disclosure;
changed tokens do not change principal identity. Revoked/suspended authority cannot replay private results.
Create-order includes both `offerId` and `expectedOfferRevision`; revise/delist include their offer; mark-paid includes statement/payment reference.
Generic internal offer reads remain for authorized management/history; public delisting concealment is separate.

Public `GET /v1/offers/:offerId` adds `revision: number` (positive integer) to its existing closed offer DTO;
mutation DTOs retain their existing shape. Every fresh `POST /v1/orders` and BFF `POST /checkout` requires
`expectedOfferRevision: number` (positive safe integer). The BFF also receives the existing `idempotencyKey`.
The native signatures are `createOrder(actor, offerId, expectedOfferRevision, requestKey)` and
`checkout(dependencies, actor, offerId, expectedOfferRevision, requestKey)`; there is no omitted-revision bypass.

Use the invocation's existing parent anchor offer snapshot at `authoritativeT`. After current parent/buyer
authorization and exact receipt replay, a fresh active offer whose revision differs returns typed
`409 offer_revision_conflict`, with no new order, entitlement, durable intent or provider I/O. The problem carries
no current offer terms or revision. Unknown/unauthorized and delisted offers retain their existing concealment
and denial behavior. The digest binds the offer ID and expected revision: an exact authorized replay retains its
captured order after repricing, while a changed revision under the same key is `422 idempotency_conflict`.
No lock or native connection spans provider I/O or a foreign-home checkout.

An order has one replay identity. A digest conflict ends the request. Exact replay still requires current
authorization and returns the captured revision. Checkout reads the current owned order after replay before
applying the physical request, expiry and 23-hour retry guards.

The offer page displays the observed terms/revision and submits that revision once through CSRF/BFF/client.
A revision conflict shows localized terms-changed copy and an explicit reload/review action. Reload obtains a
new displayed snapshot and intent key, and buying requires another deliberate action. Uncertain retries keep
the original key/revision/order; they never refresh terms or automatically create another intent. Browser amounts
and currencies are never accepted.

## Creation uncertainty

Commit immutable order and receipt before external creation. [Attempt capture](../creation-attempt.ts) stores first physical
attempt time, exact key `order:<orderId>`, parameters, resolved return URLs, tax mode and expiry in the buyer home
before I/O. HTTP and worker paths must share it, release native clients before I/O and reuse exact captured semantics
after configuration changes. Provider idempotency, native receipt lifetime, Event dedupe and movement uniqueness
are distinct. Retry must never change parameters/key or outlive the safe idempotency/expiry window.

The local safety policy is earlier of first attempt +23 hours and captured expiry -30 minutes, reserving another
20 seconds for provider work. Expiry remains order creation +1 hour, not a renewed promise. A never-started expired
intent can fail without creating; a started or historically uncertain intent without trustworthy attempt evidence
stays unknown and requires reconciliation. Lost success response is not permission for a fresh Session/key.
A definitive no-creation rejection must be supported for this attempt and cannot erase prior uncertainty.
**StripeIdempotencyError, mismatched old retry, in-flight conflict, cached server failure and network loss are
unknown/unavailable, not definitive no-session rejection.** Ambiguity is never rejection.

A recorded Session uses exact native binding. Lost binding recovery needs an authorized exact Session candidate
validated against order, configured namespace/mode and provider correlations; there is no public arbitrary binding
API, metadata-based buyer selection or global search. Automatic creation stopping does not prove the payment failed.

## One-time exact benefit acquisition

The adopted account-bound quantity-one policy serializes fresh acquisition on the buyer home by the full native
ContentEditionBenefit resource, immutable revision ID and complete SHA-256, and action. Offer IDs, prices, request
keys, reloads and devices do not distinguish that benefit. Subjects, titles, latest versions and UNKNOWN historical
subject-only mappings never supply equivalence. Holding an entitlement supplies no independent permission.

After current ordinary buyer/parent authorization, exact receipt replay, actual offer/revision and Content capture,
the same create-order transaction locks one native acquisition slot and rechecks indexed exact active entitlements
and unreleased mapped orders. An authorized same-key replay returns its original order first. A different key returns
`409 benefit_already_owned` for a current exact active entitlement, or `409 acquisition_pending` for an unresolved
acquisition, including unknown creation, paid without resolved benefit, and failed without verified release.
Neither response creates an order, receipt, business event, Session or charge. It never silently substitutes a prior
order's price/revision/terms for newly displayed consent. Existing matching mapped history is conservative pending;
there is no history scan or fabricated legacy mapping. Public offer responses and `{offerId,expectedOfferRevision}`
request bodies are unchanged.

These private Problems have `effect_status: not_applied`. After the current authorized own source and native IDs
are validated, `orderId` identifies the actual prior order when the credential has `order:read`; owned problems may
also include `entitlementId` with `entitlement:read`. Missing read scope omits that locator. No buyer selector,
public owned bit, Session locator or other account detail is exposed. The UI must navigate to the prior order's
actual terms or owned entitlement; it must not mint another key to retry purchase.

Only verified native disposition releases an order: first physical definitive no-creation rejection with matching
unretried creation evidence; terminal cancelled PaymentIntent with a terminal unpaid Session and complete no-charge
associations and no retained native cash; or a completed full successful refund/final lost dispute with associated native movements and no
pending refund/dispute obligation. Revision-fenced creation/refresh application records this atomically. Mere failed
settlement, expiry, elapsed time, pending adverse evidence and missing associations retain pending and known-order
repair. Unsupported release proof remains pending; no cancellation or new payment engine is added. A late old
payment still records actual money and reconciliation debt, but the current slot and active exact entitlement fence
grant/restore so it cannot create a duplicate active benefit or imply an automatic refund. Historical receipts,
purchases and native cash/entitlement evidence remain intact.

Slot and order-disposition metadata have buyer-leading native locators in Commerce's existing terminal inventory.
Bounded terminal minimization removes private slot keys alongside entitlements; financial disposition remains with
its existing order under the pending financial field/expiry policy and custody obligations.

## Revision-bound seller changes

Seller `PATCH /v1/offers/:offerId` requires a positive safe-integer `expectedRevision` beside `unitAmountMinor`.
Withdrawal `POST /v1/offers/:offerId:delist` requires `{ expectedRevision }`. Both bodies are closed. The revision
is the private owned-offer revision the creator reviewed, never a server-inferred replacement. Invalid or omitted
preconditions return `400 invalid_request`. No current terms appear in a conflict problem.

After current authorization and exact receipt replay, both commands lock the selected native offer row in their
command transaction, compare the submitted revision and mutate under that same lock. A mismatch returns
`409 offer_revision_conflict` before business mutation, history, events or receipts. The digest includes the target,
expected revision and price operand where applicable; changed intent under an existing key conflicts. Exact
authorized replay returns the original result even after later edits or withdrawal. Accepted orders and captured
benefits remain immutable. These operations touch one offer, one keyed receipt and the existing bounded event work.

The connected creator controls retain the reviewed offer, price draft, submitted CSRF credential, key and operands
through uncertainty. A conflict keeps the draft and disables mutation until an explicit review fetches current
permitted private terms. Failed, absent or older reads retain the conflict. Successful review displays the newer
row, preserves the typed price and allocates new keys; a separate deliberate action submits the new intent.
Review is a private read and remains available without CSRF; every mutation still needs a current credential.

Require revision preconditions on both seller HTTP operations while preserving existing trusted native
command signatures through optional preconditions; new seller callers always submit them.

## Explicit buyer repair of a known order

`POST /v1/orders/:orderId:reconcile` (`order.reconcile`) accepts exactly `{}` and the ordinary idempotency header.
Its exact action and consented client scope are `order:reconcile`, with `gate:purchases`, nonanonymous security,
normal write rate/admission and the current request deadline. Mounted metadata declares `own-account` authority
on `access.account`; read/create scopes and first-party registration confer no repair authority.

[The command](../order-reconcile.ts) prepares the installed Access formula on the verified actor's native account.
Every physical attempt locks that account before the exact order, checks active state/fence/current authentication
floor, evaluates actor and distinct principal authority, then re-reads stored buyer equality before any receipt.
Wrong, unknown and other same-route buyers receive concealed `not_found`. No buyer selector or provider locator,
callback, consent flag or token is accepted in the intent. The current authorization also governs exact replay.
The digest includes the exact order target; changing it with a reused key conflicts.

A fresh command requires a recorded Session and configured repair service. It commits one closed
`com.rezics.commerce.order.repair_requested.v1` event (`{orderId,name}`) and its queued response together through
the existing command outbox fence. `name` is the native transaction UUID, independent of order revision and bounded
to the existing repair-name contract. The default `commerce_repair_order` consumer and internal
`enqueueKnownOrderRepair` share the [native trigger](../enqueue.ts) `order:<orderId>:repair:<name>`.
The relay admits it in the consumer transaction. Native receipt replay
returns the original `202 {orderId,reconciliation:'queued'}` without another effect, even after a worker changes
the order. Eligibility is checked only after authorized receipt handling. Release the database
connection before provider I/O or a foreign checkout.

Pending and historically paid records can both request this distinct repair trigger. The existing known-order
resolver, refresh admission, current revision/binding, provider evidence and terminal fences remain authoritative.
Repair creates no order, Checkout Session, charge, consent, entitlement or bytes. Missing Session/lost creation
binding returns unavailable and needs legitimate existing correlation recovery; this action never resets a
creation key. Source unavailability preserves financial truth and last verified entitlement. A queued request
establishes neither payment nor fulfilment, and Content still performs its exact current buyer and final use checks.

The existing order page exposes **Check payment/access status** only from the current native `viewerActions`
decision for `order:reconcile`/`order.reconcile` on the actual signed-in account. Its explicit POST server function
uses the current session, Origin/CSRF protection and private no-store responses. One distinct key survives timeout
and retry. GET, hydration and polling never request repair. Queued repair uses only the existing status reads and
does not reset the original sixteen-read budget; current access requires the ordinary page refresh.

The generated client types `order.reconcile` as `client.orders({orderId}).$reconcile.post({}, {headers: {authorization,
'idempotency-key': JSON.stringify(idempotencyKey)}})`, with body `{}` and the exact 202 queued response.
`nativeOrderReconcile` in `apps/web/src/checkout/order-reconcile.ts` uses that generated call, accepts only the exact
202 order receipt, and preserves denied, conflict, unavailable and transport-uncertain outcomes through the existing
controller. There is no cast client or guessed HTTP transport. The default caller is `requestOrderReconciliation`;
the kernel default effect is already registered.

A queued repair receipt acknowledges scheduling only; later payment and current-access truth comes from the
existing order and entitlement reads.
Website registration and renewed consent must explicitly include the new scope before visibility is available; existing
sessions are not upgraded.

Verify queued, unavailable, denied and retry states against the same pending order on mobile and desktop.
Component examples substitute the operation response. Confirm the actual settlement outcome separately.
