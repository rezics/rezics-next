# Private Work subscription evidence

This is a native Commerce policy seam, not a mounted product, provider integration, or authorization
capability. It owns exact accepted terms, period admission, settlement projection and payment basis
composition. It does not affect any fixed Edition, Post or Work buyout or prepaid author support.

- Use the same independently verified Work programme scope as a work buyout. Price, unit, cadence,
  offer revision, consent revision, buyer, creator and provider mode/namespace are immutable on the
  attempt. Do not infer renewal from a paid term, linked payment account or browser return. The
  buyer must explicitly accept recurring renewal under the exact terms. Changes need a new consent.
- The current period keeps its UTC time and clamps the next monthly/yearly boundary to the target
  month's last day. Boundaries are half-open. A cancellation removes permission to create new
  attempts without truncating paid time. An already admitted attempt can reconcile after
  cancellation but cannot restore future permission.
- The buyer-home command must serialize cancellation and renewal admission. It must reserve one
  attempt per period, check current account and private Commerce admission, and atomically persist
  the returned state and exact attempt with a stable provider key before any provider call. New
  paid evidence only advances the matching pending reservation. Cancelling leaves that reservation
  intact, and settling it clears the reservation without restoring consent. A retry of the latest
  movement must also match the original attempt kind and period. The settlement handler must verify
  signed associated evidence, globally claim its provider movement once, and recover ambiguous and
  older dispositions in existing financial evidence. This policy only projects the latest matching
  period; it does not replace custody, evidence history or refunds.
- A separately valid lifetime buyout wins before considering any optional subscription. This
  selects only a payment fact, never protected bytes. Content and Access still validate live
  programme assignment, scope, current publication and the exact reader.

The [focused lifecycle test](../../test/commerce/work-subscription.test.ts) runs the actual policy
with fixed UTC observations and synthetic test evidence only. It demonstrates denial before
payment, renewal with consent, both orders of cancellation and reservation, exact replay, expiry,
and independent lifetime purchase selection. It is not native transaction, signed provider,
protected-byte, or release acceptance.

The scheduled test policy derives the named due period from the last usable
period and checks the original terms and consent revision. It assigns one
provider key per routed subscription and period. Recovery compares the exact
retained attempt and key for reconciliation after cancellation or elapsed time.
The buyer-home owner must persist the reservation before any dispatch.

## Retained renewal reservation

The private test storage effect locks the exact buyer-home subscription for both reservation and cancellation.
The subscription row points to one pending period. Each period has one immutable attempt, provider key,
original reservation transaction and prior paid transaction. Creating a reservation updates the parent under
the same lock so a competing cancellation or reservation retries on a fresh command snapshot.

Cancellation records its own original transaction and time. It leaves the consent reference, paid period and
any reserved attempt intact. Exact recovery returns the retained attempt for reconciliation only. Fresh
reservation requires the original consent transaction, matching accepted terms and a currently usable prior paid
period. The command must check current private admission and the exact buyer account before Core receipt lookup.

This storage accepts the existing test namespace. There is no initial-consent or paid-state writer in this
composition. No route, scheduler, provider dispatch or access grant uses it. The native regression fixture
explicitly seeds the retained state and exercises only the storage transitions.

## Buyer-home test attempt

The [native fixture](../../test/commerce/work-subscription-test-store.test.ts) creates its attempt table
in an isolated test database. It uses the current account fence before native receipt lookup and
binds the original command to the exact buyer, buyer home, test action and provider namespace.
A pending initial attempt and its receipt commit together. The primary key permits one initial
attempt per routed subscription ID. Cancellation clears future consent without changing the
captured terms, period or transaction. The test checks concurrent capture, retry across
connections, changed operands, a same-home peer and denial after fencing the original account.

Production integration still requires verified programme and private Commerce admission, an original signed
buyer-consent producer, signed initial payment and subsequent movement custody, and account and creator
retention coverage. Scheduled work needs its own authority to act on that exact retained approval.
