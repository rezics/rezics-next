# Economy

## Outcome

A person individually admitted to Economy can see and use a wallet, move eligible units, follow the lifecycle of money
and item trades, and resolve failures without double effects. Authorized operators can reconcile and repair obligations.

## Done when

- [Inventory](../capabilities/economy/inventory.md) lets a holder identify retained and reserved items, inspect confirmed
  quantities and open the exact copy in Market. Verify restricted copies, independent admission,
  owner changes and a personal Library record that survives a sale.
- Wallets show exact per-asset posted, available, held, restricted and pending values with an auditable statement.
  Issuance, spend, transfer, partial capture, final capture, expiry and release uphold conservation under concurrency,
  lost responses, retries and restart. Unavailable or unauthorized calls disclose no wallet facts.
- [Hosted AI](economy.capabilities.md#hosted-inference) binds one approval to one bounded
  dispatch. Two reservations that individually fit can exceed a combined reader budget.
  Resolve the uncertain request without repeating a provider call or exposing a prompt.
  A [personal agent](../capabilities/knowledge/ai.md#choose-a-provider) needs no Wallet authority.
- Points and credits have versioned eligibility, source, transfer, expiry and redemption. Funding, refunds, disputes,
  creator accrual and payability, withdrawal and settlement use separate identities and reconciled evidence. Ambiguous
  external operations recover under their existing identities. A duplicate provider event cannot repeat an effect.
- Eligible items can be held, listed, bought, canceled, delivered or repaired through a durable trade decision.
  Spot instruments match admitted orders with bounded continuations, exact fees, protected partial fills and idempotent
  settlement. Own statements and price history distinguish recognized, pending and completed outcomes.
- Every Economy request and capability disclosure is gated by current explicit per-account platform admission in the
  production composition. Native cases prove closed default, ordinary-login denial, authorization for the granted
  principal only, denial after revocation, and denial of another account's receipts. Production stays inactive by default.
- Source, native API, any served wallet/market/operator journeys, growth, reconciliation and restore evidence are tied to
  the integrated candidate. Test funding and withdrawals use deterministic provider evidence. Live instrument activation
  requires its financial and operating approvals.

## Scope

The [Economy owner contract](../capabilities/economy/README.md) defines the later private track. Deliver ledger, wallet and admission first,
then issuance and Commerce evidence, external settlement, item market, spot exchange and operating readiness. Implement
behind grants and test rails throughout. [First-public scope](../products/scope.md) owns release exposure.

## Ownership and dependencies

Economy owns `services/kernel/{src,db,test}/economy/**` and later wallet and market journeys. Platform/Accounts owns
admission and current-account authority. Commerce owns its source evidence and existing entitlements. Content and Access
own resource use. Kernel owns composition and durable work. The credited, reserved and settled balances always have one
ledger owner.

## Acceptance

Record the current personas, fixtures and executable surfaces in the [Economy capability evidence](economy.capabilities.md).

Run outcome cases at the owner ports and through the real, granted Kernel routes. Exercise double spend, exact replay,
concurrent transfer, holds racing expiry, conflicting provider data, outage after external acceptance and interruption
at each cross-owner settlement step. Prove page and statement bounds as unrelated data grows, and measure hot book and
instrument contention. Reconcile independent totals and restore in-flight obligations before any activation. Follow
[phase ownership](../development/delivery.md#implementation-and-acceptance) for integration and native validation.

### Timed item auction

The [Economy auction contract](../capabilities/economy/trading.md#timed-item-auction) owns the adopted rules, currency, fee, custody,
funds and close invariants. The increment uses the existing test-book Market handoff and private Economy admission.

- Economy owns a native witness for two admitted bidders and an unfunded bidder using one exact item generation
  and one test asset. Race bids and close across native cutoff. Lose the close response, restart with the retained
  decision, and interrupt a custody or funds effect after its owner commits. Check one result, one delivery or a
  no-sale, the exact winner debit, seller proceeds and any fee, and released losing holds against independent book totals.
- Native acceptance uses a second admitted test asset with a different scale. Exercise zero and nonzero fees,
  reject a bid in the wrong asset, change the configured policy after listing, and reconcile each asset after
  replay. Verify the listing retains the original fee version, rounding, fee account and seller proceeds.
- Kernel composition and Web owners prove the admitted journey through the installed client and shared Economy
  surface. Exercise an ordinary account, revoked admission and a receipt requested by another participant.
  Verify the winning, losing and no-sale states against the native result. Use the same deterministic asset and
  isolate the fixture from published commerce.
