# Apply provider evidence and recover a payment

[Kernel Commerce](../README.md)

[Signed ingress](../webhook.ts) schedules the work. [Commands](../commands.ts) admit current evidence before [settlement](../settlement.ts). For a lost reply use [exact order repair](orders.md#explicit-buyer-repair-of-a-known-order).

## Signed ingress, refresh and recovery

`POST /v1/webhooks/stripe` verifies exact raw bytes before JSON/domain routing, with a 256-KiB body limit,
8192-byte UTF-8 signature limit and at most four distinct nonempty configured secrets. Oversize/invalid signatures
have no durable/payment effect. Pinned SDK tolerance rejects age over 300 seconds against trusted arrival time;
it is not a symmetric future-skew rule. Await durable enqueue before acknowledging. Signed body payment claims
schedule fresh reads; they do not fulfil orders. Event ID dedupes delivery, not every future change of its object.
Retain bounded type/object/version/account/mode provenance; validate object kind/type and correlation.

Resolve direct Session, PaymentIntent-derived adverse events, initial/expiry, event recovery and named repair to
one immutable native order/Session binding. Locator fields are untrusted correlation, never buyer authority or
financial truth. The existing unexpanded `readCheckoutLocator` and exact-order resolver validate routable order,
matching client reference/metadata, configured mode and recorded Session before full financial reads.
PaymentIntent routing additionally charges a filtered Session list. Missing/foreign correlation is unavailable,
never a successful empty anchor or a sweep. No native client spans provider I/O.

[Commerce work](../checkout-work.ts) deduplicates by a fingerprint of the original trigger.
The effects relay transfers order, repair and royalty work with the exact consumer receipt and original
event in one transaction. Signed ingress keeps only the classified wake until routing succeeds.
Resolution replaces that payload with the native order ID and a fingerprint of the configured
account namespace, mode and Session. Only one refresh per Session can be due or leased. The worker
claims up to the remaining physical capacity by indexed deadline, with a 30-second lease per turn
and a 20-second execution budget. Each Session advances independently.

A short transaction serializes admission and promotion for a single Session. It checks the lease,
releases the head and promotes the next waiting trigger atomically. The database schedules order
reconciliation 15 minutes after admission. If a refreshed order is still pending or uncertain,
completion also schedules expiry for ten minutes after the recorded provider expiry, or immediately
if overdue. No worker or connection waits for either deadline.

### Receipt-aware refresh admission

One combined physical attempt resolves, admits, reads fresh provider evidence and applies:

1. Take buyer `shareAccount` before exact order lock. Authorize the immutable service apply intent and, under that
   lock, use shared `hasOwnCommandCompletion` metadata before any write. Completed intent exits read-only without
   old response, revision claim or provider read; an old completed A cannot claim over admitted B.
2. For an uncompleted intent, conditionally advance order revision, emit the real order-updated event and commit
   native receipt/envelope. It is a coordination write even if business state will not change. Generate fresh physical
   attempt identity; SQL retries retain it. Fail on overflow/ambiguous admission; no authority from an uncertain claim.
3. Release the connection, then read and validate current Session/payment/adverse evidence against captured terms.
   Separate provider GETs are **not an atomic multi-object snapshot**. Changed/mixed observations need convergence,
   reconciliation and another fresh attempt, never event/arrival timestamps as object revisions.
4. Apply `commerce.checkout.apply` with original `wf:{id}:apply` and digest `{orderId}`. Receipt replay precedes body.
   Fresh body locks order, keeps the captured revision/Session through commit and SQL retry, and atomically changes
   buyer order, named transactions, entitlement and receipt/outbox. Superseded apply rolls back without apply receipt;
   retry requires new admission/read. Business no-op rolls back apply but retains committed admission.

Every Checkout application uses `beginCheckoutRefresh` and `applyClaimedCheckoutSnapshot` in [commands](../commands.ts).
Use the committed claim on the executor that issued it. Native apply retries keep its captured order and intent.
A restarted worker must begin again with the same trigger identity. A completed intent skips the provider read.
The order lock fences earlier observations even when the newer attempt fails, is cancelled or does nothing.
Keep `observedAt` and `event.created` as evidence. Only the admitted order revision determines precedence.

Expiry of a lease may overlap a live body. A stale lease cannot checkpoint a retry or promote another
trigger. The native revision and receipt checks also protect a payment already in flight. Retryable
resolution and creation failures get five attempts, refresh uses the shared command retry bound and
royalty recording gets ten attempts. A royalty wake with no transaction list captures the bounded
movement IDs under its current lease before issuing its first command. This keeps the receipt digest
stable if another movement arrives after a lost reply. Persist the next deadline with exponential
backoff. Completion
and terminal failure clear all routing operands and payloads. The retained fingerprint, kind, timing,
attempt count and closed failure category support deduplication and diagnosis without a provider
response, Session, order, raw error or buyer. A fresh signed event or named repair has its own identity.
The former SDK histories require independent evidence. Native completion cannot establish their custody.

Paid orders remain repairable through `enqueueKnownOrderRepair(orderId,name)` with a new bounded repair identity;
reusing a name dedupes it. Initial/expiry paid/failed shortcuts are not late-payment recovery.
`recoverSignedEventPage` admits at most 100 signed deliveries, verifies the whole page before dispatch, and returns
count/last Event ID. Each delivery keeps the raw-body/signature limits and current valid signature. Use real resend;
never synthesize signatures, bypass stale signatures or widen tolerance for archived bodies.

Authenticated provider Event enumeration and retrieval are unavailable. Such recovery would require
account, mode and version provenance and the same bounded refresh path. Preserve unresolved gaps
outside retention or with missing metadata. Use exact known-order repair where possible. Do not
sweep paid history or assume a resolution time.

## Historical payment and current entitlement

Settlement is `pending | paid | failed | unknown`; reconciliation is work, not a fifth state. `paid` is monotonic
historical purchase payment, not bank settlement, current access or irreversible financial finality. Unpaid/processing
never grants; failed describes the current attempt, not permanent impossibility of later verified payment.
Positive-price offers do not admit `no_payment_required` as fulfilment.

Every current reconciliation of a paid order validates the exact Session, both order identities, integration
currency, accepted subtotal, and any recorded tax, including observations whose Session status later changes.
An unassociated observation cannot attach a new movement to a pending order. A complete payment mismatch without
new movements can leave a pending order at `unknown` while it awaits associated evidence.

Grant/restore requires correctly bound complete paid evidence and complete adverse-state evidence. The
[adapter](../stripe.ts) validates the payment-mode Session → expanded PaymentIntent → expanded Charge, including
identity, mode, presentment currency, positive integer amounts and captured paid evidence. Before flattening,
each Refund/Dispute must match that exact PaymentIntent and Charge. Both adverse lists must be complete under the
100-refund/10-dispute and 111-logical-read bounds; charge refund totals and adverse lists must agree. Validation is
O(k) over bounded evidence and does not expand the existing transaction, request, byte or deadline caps.

Missing/unexpanded required associations, foreign association/currency, unsupported adverse status, malformed,
repeated, nonadvancing or capped pagination, and mixed/incomplete evidence are unavailable through the existing
sanitized `StripeUnavailableError`. Nullable associations never prove adverse-none for a historically paid order.
The native apply command validates after current authorization, receipt replay and claim fencing. Unavailable evidence
writes no settlement/entitlement/transaction decision or apply receipt: active stays active, revoked stays revoked,
historical payment truth and committed admission remain, and durable retry/reconciliation debt stays visible.
It grants/restores nothing and never speculatively classifies an unsupported dispute as active, lost, won or absent.
A currently revoked entitlement **never restores from unavailable evidence**. Missing a Balance Transaction alone
is separate from paid/use evidence: a complete associated paid purchase may grant before provider cash is available;
financial incompleteness can hold accounting without inventing an unpaid purchase. Record only actual associated
balance movements, never a debit or reversal inferred from status.

The buyer-home order keeps its first verified paid observation and original command transaction. It separately
records the Checkout observation that established its last verified paid disposition. An exact associated
complete paid Session can confirm the payment, and complete adverse evidence can record a full refund or a
blocking dispute. A full refund takes precedence. The fenced apply can record this fact independently of an
entitlement change. Replay preserves the first-paid receipt. Earlier orders without that original witness keep
an unknown disposition. The server-only point read requires the exact order, buyer, seller and offer revision.
Prepaid author support still needs an admitted offer revision that binds its authorized author beneficiary and
fixed term before this payment evidence can be used for support.

Compatible indivisible-benefit policy:

- Partial refunds retain the whole benefit. Aggregate full same-charge/currency pending or requires-action refunds
  provisionally revoke; full succeeded refunds revoke. Failed/cancelled refunds may restore only with complete current
  evidence and no other blocker. Provisional revocation does not manufacture a cash debit.
- Known active (`needs_response`, `under_review`, `appeal_needs_response`, `appeal_under_review`) and lost disputes
  revoke. Verified won may restore absent other blockers; “lost” is blocking while lost, not a promise that a late verified win is impossible. Warnings/inquiries
  and prevented disputes retain access under current policy. Unsupported future status is unavailable, preserving
  last verified state; it cannot mask known active/lost evidence or restore a currently revoked entitlement.
- Terminal buyer T always prevents grant/restore and private reads. Use the real account share barrier in the same
  transaction, account before order, reacquired on retry. Catch only actual `LifecycleDeniedError` to remove personal
  benefit effects; availability/SQL/deadline errors roll back. Permitted financial reconciliation continues without
  recreating private relations. This barrier is not whole-account erasure proof.
