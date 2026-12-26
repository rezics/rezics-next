# Bound Commerce operations and verify growth

[Kernel Commerce](../README.md)

Charge physical provider and database work across retries. A bound on input size does not establish the number of rows examined or the full cost of a workflow. See [financial erasure](../erasure-participant.md#cost) for retention operations.

## Provider transport and native work

Every provider attempt charges all sends/retries/body parsing, expansions, abandoned work and capacity until physical
settlement. Existing transport limits are a shared 20-second maximum deadline (respect shorter caller deadline),
256-KiB per body, 16-KiB request/response headers and aggregate input strings, no redirects, at most two network retries,
4096 nested containers/depth 16 and 256 total fee details. Full read admits at most 111 logical requests
(1 Session +100 refunds +10 disputes), other operations one; total sends are at most logical maximum times
`max(2,1+retries)`, with shared logical-maximum-times-256-KiB byte budgets. Eight physically unsettled provider operations
share process capacity; eight physical refresh bodies per worker registration are separately bounded. Native apply
admits at most 256 named transactions (257-key lookahead). Caps are local work limits, not provider population promises;
exceeding one returns unavailable with visible reconciliation debt, never truncation to “no adverse evidence.”

Native reads/writes name owner-leading indexed keys; creator recording touches only named movements and incremental
aggregates. Charge account/order/receipt/outbox probes, partition counter contention, provider work and DBOS system
persistence separately. No constant-row/cross-machine claim follows from key predicates or timeouts. Existing locator
and combined-refresh growth evidence contains unresolved native/DBOS examined-row failures; queue/backlog/partition
fanout and full erasure bounds remain unproved. Do not raise allowances or subtract workflow work to disguise them.
Serializable command retries are deadline-bounded; the cost bound is the per-attempt work, not a fixed contention-attempt count.

## Payment path growth cost

Each operation has independent 1×/8×/64× series for unrelated orders, provider events, receipts and DBOS workflow
history. The anchor order, provider snapshot, payload and retry configuration stay fixed.
Provider-event history uses completed installed Stripe-event workflows against a local fake Session with no Commerce
order; unrelated workflow history uses completed repair workflows for route-valid missing-order IDs, so both axes grow
without changing Commerce orders or entitlements.

### Signed webhook ingest

- Touches: one bounded raw body, signature verification, event classification and one durable DBOS event enqueue.
- Bound: The 256-KiB body cap bounds input parsing; native statements and rows stay constant and blocks grow logarithmically with unrelated history.
- Growth check: [payment-path-growth.test.ts](../../../test/commerce/payment-path-growth.test.ts), `Commerce signed webhook ingest / unrelated …`.

### Order reconciliation

- Touches: one order/session anchor, the fixed fake Stripe Checkout snapshot and the production reconcile/refresh workflow steps.
- Bound: Native statements and rows stay constant and blocks grow logarithmically with unrelated history; DBOS persistence is inside the measured workflow.
- Growth check: [payment-path-growth.test.ts](../../../test/commerce/payment-path-growth.test.ts), `Commerce order reconciliation / unrelated …`.

### Payment settlement

- Touches: one buyer/order, the fixed provider snapshot, its named transaction IDs and the resulting entitlement/payment evidence.
- Bound: Native statements and rows stay constant and blocks grow logarithmically with unrelated history.
- Growth check: [payment-path-growth.test.ts](../../../test/commerce/payment-path-growth.test.ts), `Commerce payment settlement / unrelated …`.

### Offer price revision

- Touches: one creator offer revision and its command receipt/outbox effect.
- Bound: Native statements and rows stay constant and blocks grow logarithmically with unrelated history.
- Growth check: [payment-path-growth.test.ts](../../../test/commerce/payment-path-growth.test.ts), `Commerce offer price revision / unrelated …`.

## Cost

Measure the current buyer and creator reads separately from the work to admit, copy and recover an order.
Count each nested Access call where it occurs.

### Buyer entitlement pages

- Touches: current Access `entitlement:list` and `gate:purchases`, signed cursor verify, one repeatable-read
  snapshot, one `core.partition` point, `entitlement_account_page` keyset `limit+1`, then subject summaries for
  the returned target ids. Denied and foreign-cursor failures return before that keyset. Exhausted continuation
  uses the last public page's last entitlement id signed with the same cursor ring, because the mounted list omits
  `next` when lookahead is empty.
- Bound: constant statements and rows and logarithmic blocks as same-buyer, same-route peer and foreign-partition
  histories grow independently at 64/512/4096 with a fixed selected grant and page limit. Examined entitlement
  rows are the keyset lookahead, not the returned page length. Empty seeks still charge the index probe.
- Growth check: `test/commerce/entitlement-page-growth.test.ts`.

### Creator sales page

- Touches: `creator-sales.sql` seeks `commerce.creator_sale` by `(route,creator_account_id,order_id)` in one
  creator home, reads at most `limit+1` (101) rows, and trims before the 256-KiB serialized sales cap. The read
  also dispatches two existing Access evaluations and two `core.partition` points, RR BEGIN/COMMIT or ROLLBACK,
  and deadline controls. Signed cursor verification performs no database enumeration. It reads no buyer home.
- Bound: default 20/max 100, one signed descending keyset, one home, fixed native points and no refill. The eight
  accounting axes are the actual composed `candidateKeys`, `identityMetadataRows`, `nativeRows`, `nativePoints`,
  `witnessKeys`, `statements`, `bytes`, and `emptySeeks`: page candidates include the rejected lookahead; native
  rows/points include the partition and Access children; identity/witness work belongs to those exact Access
  children, not an assumed zero. Every dispatched control, error, repeat and rollback is charged. Failed empty
  seeks still count. Complete allowance totals remain unknown until those existing children supply their actual
  complete terms; Accounts' selected local admission is fully spent and cannot fund these children.
- Growth check: [Creator sales](../../../test/commerce/creator-sales.test.ts) covers native order, default work,
  current viewer, signed old epoch, same-route isolation and genuine unavailable outcomes.
  Measure physical work independently of key predicates and type checks.

### Native order admission, copy and recovery

- Touches: exact `purchase_order`, `creator_sale_work`, native `core.outbox`, original `editorial.write_basis`
  and event-role inventory, with the narrow buyer-owned `core.receipt` provenance alternative for the three
  internal Checkout commands. These feed exact full-key `access.live_copy_transition`, source/role holds,
  immutable receiver gate, `commerce.creator_sale` and account-first inverse inventory. All four historical
  coverage frontiers and durable pending scheduling retain their own work. The live-copy owner lists direct
  and nested SQL in [Access](../../access/live-copies-contract.md#statement-and-row-bounds).
- Bound: one order per effect, <=64 distinct roles, <=1-KiB effect key, <=8-KiB payload and <=8-KiB roster; each
  foreign-home transaction is released before another home is acquired. Source event-role lookahead is 65;
  raw100 buyer backfill and raw1 historical work/receipt/sale frontiers never turn missing proof into coverage.
  On all eight axes above, role fanout, original provenance, nested SQL guards, inverse enrollment and DBOS
  persistence must be added to the same actual invoking frame. Candidate/identity/witness costs are the actual
  original native role lookups, not borrowed Semantic Source or erased-artifact History allowance. Point/row
  bounds are not examined-version bounds. Failed/duplicate admission, savepoint rollback, cancelled apply,
  consume repeat, operational rollback followed by a public command and retries all charge their entire dispatch.
  Complete end-to-end totals are explicitly unknown; no new funded parent allowance is claimed.
- Growth check: `test/access/live-copy.test.ts` authors positive default Commerce/foreign Library, exact repeat,
  crash-after-receive, cancel-before-apply, delayed result, payload conflict, native activation fence and deletion
  outcomes. Original History custody/source/inventory/recovery acceptance remains independent and unchanged.
  Measure native and composed cost including failures, repeats and rollbacks.
