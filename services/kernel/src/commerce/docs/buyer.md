# Find purchases and manage payment methods

[Kernel Commerce](../README.md)

[Private reads](../buyer-reads.ts) expose a buyer’s records. [Payment methods](../buyer-payment-methods.ts) use [the private provider profile](../payment-profile-provider.md). A return from Checkout cannot settle an order.

## Private buyer history

`order.list` uses `gate:purchases` and `order:read` before private SQL. It returns `{orders,next}`, default 20,
maximum 100, descending immutable routable order UUIDs and a strict exclusive keyset. Its signed expiring cursor
binds operation, viewer and partition epoch; changed epoch yields `stale_cursor`. Limit may change between pages.
Malformed/foreign cursors fail closed. The generated caller is `client.orders.get({query:{limit,cursor}})`.
Rows contain captured terms, nullable fulfilled tax, settlement, creation/Checkout navigation and entitlement ID.
History reads no current offer, price, subject summary or provider Session and cannot revive a delisted offer.

All four buyer-history GETs use one Commerce-owned native reader boundary. It checks the existing
own-account Access formula and active buyer-home/session fence around each bounded snapshot, repeats those checks
after subject summaries, and refreshes selected order and entitlement status by exact IDs before responding.
Signed cursor binding and captured purchase terms remain unchanged.

One read-only repeatable-read snapshot reads epoch and `(route,buyer_account_id,order_id)` keyset, at most `k+1`
orders, followed by at most one same-route unique-order entitlement probe per selected row. No count, offset,
history walk, global Session index or client held across foreign/provider reads. Indexed blocks are
`O((k+1) * L(N))` with bounded page sorting, not constant physical latency.

## Buyer payment methods

The [private payment-profile rail](../payment-profile-provider.md) serves the admitted account's settings. The buyer
home binds one profile to the exact account, configured Stripe namespace and test mode. Each setup captures the
versioned affirmative on-session consent and its time, a routed attempt and a digest of the original request key.
A buyer can recover one pending setup and have up to eight attached or removing methods on the installed rail.
All point reads and mutations constrain the buyer account even when two accounts have the same route.

Separate buyer-home commands arm Stripe Customer and SetupIntent creation before their first possible dispatch.
They reauthorize before a same-key result and each persisted transition. Provider I/O runs after the native
transaction has released its connection. A lost acknowledgment replays the immutable provider request within
23 hours. After that cutoff, a missing Customer locator requires a positive exact metadata match. A missing
SetupIntent locator stays in recovery without another create. An exact recorded SetupIntent remains retrievable
after the cutoff. Provider-confirmed success and current attachment of the exact method commit in one native
transition. An unresolved or canceled setup does not enter the saved-method list.

The browser gets a SetupIntent secret only for a current pending handoff. The native journal retains provider
locators only as needed for setup, attached-method display and recovery. Stripe supplies current brand, last
four digits and expiration for at most eight exact attachments. A second buyer-home snapshot suppresses
superseded ready views. Nothing persists the form values, provider card summary or client secret. The account
and partition are rechecked before private state is returned.

Removal first withholds redisplay, then detaches the exact attested provider method. A provider-confirmed
detachment clears the method locator. A missing acknowledgement retains the original operation so the buyer
can retry it. Old setup and removal replays do not attach a method again.

A committed Account tombstone fences every buyer write. The Commerce erasure worker uses its explicitly
installed test rail to verify and remove the associated Stripe Customer, then clears the local method and setup
journals in bounded pages. If a Customer request may have been sent and the locator is missing, an exact
positive lookup can authorize deletion. Search absence and an unavailable or mismatched rail preserve pending
provider custody. Financial custody proceeds through the separate order retention path. A provider transport
failure can retry through the native erasure step once financial cleanup reaches its pending state. A later
explicit resume uses the same captured provider binding. A positive cleanup clears its exact blocker and
preserves outstanding financial and shared-history custody.
