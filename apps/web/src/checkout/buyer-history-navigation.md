# Buyer history navigation

## Review an offer and recover a purchase

A buyer can identify the purchased edition, check a payment and try to read without treating any one of
those steps as proof of the next. The [Apple and Gumroad comparison](../../../../docs/research/commerce-ownership-entitlements-benefits.md)
of 2026-10-31 explains why a receipt can survive loss of access and why Library membership cannot grant use.
[Commerce](../../../../docs/commerce.md) owns the monetary and authorization rules.

- On the Subject, lead with the supplied offers. Inspect a single offer or compare two on the same received
  page. Show the selection in the buyer's chosen order until the comparison opens. Editing restores that list.
  Clearing returns focus to its first row. The list and selection share a short price and tax line. Inspection
  and comparison keep the recorded units and identifiers under their own disclosures. Full review shows the captured
  edition, licence, acquisition terms, price, currency, tax treatment and revision before Buy. Group the
  amount with its currency and tax treatment, wrapping the facts below long amounts. The offer title leads
  the purchase review with the captured creator. Use the localized Subject name for navigation and its
  disclosed cover for recognition. Keep the account and quantity terms with the price before Buy. Keep the exact recorded
  units available after the action. The button waits for current visitor and operation admission.
  A keyboard purchase that needs recovery announces the outcome before the next control.
  A changed revision requires a fresh review. When Commerce confirms an existing purchase or an unresolved
  payment, explain that no new order was placed. Offer each disclosed record separately. Missing read scope
  can leave neither link available without making the purchase retryable.
- Orders identifies each payment by its recorded title, settlement, placement time and price.
  Keep full references in receipt details. The list only has recorded unit prices, so label
  their tax basis and reserve paid totals for the receipt. The row opens the exact payment check, failure
  details or receipt. Only the admitted detail can confirm current access. Returning to the same orders
  window focuses the matching receipt link or the list heading if the order has moved.
  Purchased access identifies each grant by the disclosed Subject, grant time and current state. Both lists
  use the captured delivery scope from the sale. Only rows with the same visible facts need a compact order
  reference. Include it in the link name and keep copying independent of navigation. Receipt and access
  details expose the exact order and captured target together. Each row opens its own exact
  record. Offers, receipts and access records put disclosed cover credits in Sources after the record.
  Keep the image licence separate from edition terms. Leave cover credits out of history rows.
  Use the shared visited-page controls above the history and repeat them below five or more records.
  Only a walk from the first page establishes rank. A cold continuation offers First and relative
  destinations, without an inferred number. Keep each jump a real link with only the target coordinates.
  A matching return from a receipt or access record restores the corresponding row on its admitted page.
  Cross-links preserve both positions without carrying a checkout result or authorizing the target.
- On a phone, show identity, current action or recovery, historical facts and supporting terms in that order.
  With room for two columns, put the receipt or grant history beside the action. Show recorded unit evidence
  and technical identifiers on request. Keep unknown amounts and revoked status visible without expanding.
- A paid receipt can retry an unavailable access read in place only for a mapped benefit with an associated
  entitlement. Otherwise refresh the record. A conflicting revocation marker rules out the reader. Only actual
  grant and revocation timestamps belong in access history. Neither polling nor requesting reconciliation
  creates an event or changes the recorded money.
- Active Post purchases let the buyer open Content’s revision history from the receipt or access record.
  Only the buyer’s explicit request reads history. Content checks the current reader and chooses the
  eligible versions. A purchase never supplies a revision ID or a presumed current version.

Check a repeated title with different outcomes, a changed offer, a refund and a later access page through
its receipt and back at desktop and phone widths. Use the routed Commerce stories and repeat with keyboard
input, long text and a denied read. The checks must preserve the bounds and visit rules below.

## Window ownership

Decision: stage coordinate-only intent and commit predecessors after the exact current-reader ready response;
retain the existing address-bound buyer origin and leave cross-route visit custody with its lifecycle owner.

`BuyerHistoryWindows` is the bounded receiving model, not a session observer or an authorization source. One
instance has two independent paths. Each keeps at most eight admitted predecessor cursors, a current cursor and
one exact staged target. Null means the first window; undefined means no admitted coordinate. Cursors retain
raw JavaScript string identity. The existing address parser owns the 4096-code-unit external-input grammar.
No body, title, amount, receipt, grant, credential or authorization is retained. Work and retained coordinates
are O(8) per movement; native ordering and twenty-row reads remain unchanged.

A direct later entry admits only that coordinate. Next appends the former current coordinate after success;
A jump to an admitted predecessor trims the intervening branch only after success.
First clears predecessors only after the successful first-window read.
A new Next after Previous abandons the forward branch. Failure leaves the identical staged ticket available
for Retry. Cancellation consumes the ticket. Retirement clears both paths and permanently rejects old tickets,
including delayed successes and equal/A-B/A replacement callbacks. No automatic read, replay or prefetch occurs.

The production receiver must bind each ticket to the exact current viewer, operation, locale and requested raw
cursor. Orders must receive its matching current-reader result, not loader preparation or cached data.
Entitlements additionally requires `page.kind === 'ready'`. Preparing, denied, unavailable and cursor-error do
not admit a ticket. Native malformed/stale recovery remains explicit. Call `admitEntry` only after a successful
current first or direct-entry reading; a URL alone never establishes admission.

`PurchaseHistoryPosition` and `purchaseHistoryHref` remain the sole paired URL projection. Each list changes
only its own cursor. Receipt/entitlement identity and the supplying fixed Edition origin retain their existing
owners. This model neither settles uncertain commands nor changes payment or current Content Access meaning.

## Production receiving lifecycle

Decision: `BuyerHistoryVisit` carries only the two coordinate paths in the existing Router/QueryClient composition;
current readers receive their exact ready responses and each address-bound `BuyerCurrentOrigin` still retires.
The root's existing lifecycle mounts the carrier without another provider. It receives the checkout-declared current-visit capability from the session producer, which subscribes narrowly
to the installed BrowserObservation, including equal-success and A/B/A transitions before React publication.
Exposure replacement, locale replacement, unrelated departure and composition disposal clear both paths and focus.
There is no second session observer, registry, global archive or storage. Private readers retain one current body.

Canonical buyer links retain normal modified/new-tab behavior. An ordinary same-app click after the originating
control's admitted departure decision uses the existing router; it does not invoke another command decision.
List controls resolve their canonical href after staging and recheck the original buyer origin immediately before navigation.
List/detail/Edition return keeps coordinates only. Browser list loaders defer to the existing current reader in
this composition, so deliberate movement makes one bounded read, with no loader admission, replay or prefetch.
Browser Back to a remembered predecessor can recover its rank. A successful unfamiliar coordinate
starts a new path without inferred predecessors. Malformed/stale First
recovery stages First when a path exists and admits it only after the matching successful first-window read.
Failed movements retain their exact ticket for the reader's explicit Retry. Non-ready entitlement pages cannot commit.

Only a focused keyboard-initiated movement can transfer focus to the admitted current heading, once. Failure,
independent focus/input, replacement, cancellation and disposal consume that pending focus. Empty terminal pages
retain reachable predecessors and the first destination. Actions wrap and ready/error states announce their result.
Existing receipt/Edition departure custody, current admission, no-store/noindex and command settlement remain owned
by their existing readers. Synthetic typed consumer fixtures repair old recording shapes without amending recorded
money evidence. Native, compiler, installed browser and original paired-journey acceptance remain integration work.

Read before this decision: `docs/goals/web.md` buyer return outcome; `docs/commerce.md` buyer receipts;
`buyer-current-origin.tsx`; `orders-current.tsx`; `entitlements-current.tsx`; both list pages and route receivers;
`order-history-address.tsx`; `entitlement-history-address.ts`; `purchase-return.ts`; `reader-origin.ts`;
`reader/lifetime/index.ts`; and the main checkout's read-only `.reference/INDEX.md`. No legacy code is ported.
