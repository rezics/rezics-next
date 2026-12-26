# Configure optional product integrations

For the minimal API, omit these settings. Partial settings can prevent startup. Check the
[HTTP host](../src/server-host.ts) and [worker registrations](../src/composition/work-modules.ts) before
enabling a product on either process.

[Kernel](../README.md) · Paths and workspace commands start in `services/kernel` unless stated otherwise.

## Commerce

The [Stripe integration](../src/commerce/config.ts) is optional. When enabled, `STRIPE_SECRET_KEY`, `STRIPE_MANAGED_PAYMENTS`,
`CHECKOUT_SUCCESS_URL` and `CHECKOUT_CANCEL_URL` are required. The API also requires
`STRIPE_WEBHOOK_SECRETS`, and `STRIPE_API_HOST` is an optional endpoint override. With none set, the API serves
commerce reads but refuses order creation with `dependency_unavailable`. The
[worker](../src/commerce/work-module.ts) still registers erasure, Subject offer and creator sales
work without the checkout integration. Any partial Stripe configuration fails startup.

The provider account namespace `STRIPE_ACCOUNT_NAMESPACE` defaults to `direct` and
`STRIPE_LIVEMODE` defaults to `false`. Both `STRIPE_LIVEMODE` and `STRIPE_MANAGED_PAYMENTS`
accept only `true` or `false`. Use HTTPS checkout URLs. The API accepts one to four distinct
webhook secrets. Keep all private keys in the deployment's secret store.

[Money policy](../src/commerce/money.ts) validates `COMMERCE_SALE_CURRENCIES` and
`COMMERCE_SETTLEMENT_CURRENCIES` even without checkout. Each defaults to `usd` and accepts a
comma-separated list of distinct `usd` and `eur` values. Every sale currency needs a declared
settlement currency. EUR sales require explicit live-mode and managed-payment choices.
[Commerce](../src/commerce/README.md) owns the provider and product eligibility checks.

## Economy

`KERNEL_ECONOMY_BOOK_ID` and `KERNEL_ECONOMY_NODE` bind the ledger and its owner. The market
item home, prediction and test funding settings all require this pair. An
[item home](../src/composition/economy-market.ts) can be configured alone on that owner.
Once any fee setting is present, supply the item home, fee account ID, fee in basis points
(0–10,000) and positive policy version together. Use the
[environment index](../README.md#optional-product-settings) for exact names.

`KERNEL_FIRST_POST_TRIAL` enables an explicit [first-post trial](../src/incentive/trial-config.ts)
on a `test:` book. Its JSON object contains only `accountId`, `startsAt`, `programId`, `assetId`,
`issuanceSource` and a positive decimal `amount` string. Keep the same trial on the API and worker.

## Geographic projections, Steam and templates

- [Geo](../src/composition/geo-transport.ts) takes `KERNEL_GEO_SERVICE_URL` and
  `KERNEL_GEO_SERVICE_TOKEN` together. Supply a service origin without credentials, query or
  fragment. The client takes at most 12 seconds within the caller's remaining deadline.
- The HTTP host accepts `FOOTPRINT_STEAM_API_KEY` only as 32 hexadecimal digits.
- [Template availability](../src/templates/availability.ts) defaults to `active` for `board,document`.
  `REZICS_TEMPLATES` also accepts `read-only` for an export window. Other values disable the
  library. `REZICS_TEMPLATE_KINDS` selects enabled kinds from the comma-separated list.

## Development and test hosts

`NODE_ENV=development` enables the following configuration readers. See the
[development settings](../README.md#maintenance-and-development-settings) for their names.

- [Auctions](../src/composition/economy-auction.ts) require test mode, an eligible asset list,
  a `test:` book and a market. Fees default to zero and the policy version to one.
- [Predictions](../src/composition/economy-prediction.ts) require test mode, a `test:` book,
  an asset and a source. [Test funding](../src/composition/economy-test-funding.ts)
  requires test mode, a namespace and an asset.
- [Asset shop](../src/composition/asset-shop.ts) requires an absolute test directory, a `test:`
  book and the owner node. The test Library workspace accepts a nonblank node of at most
  255 characters. Use [local media](content.md#storage-and-sources) only with the fixed root.

For local [telemetry](../src/telemetry.ts), set `REZICS_KERNEL_TELEMETRY=1`. Use an HTTP endpoint
on `127.0.0.1` or `localhost` (default port 4318) and supply an Aspire key or the OTLP
`x-otlp-api-key` header. [Import tracing](../src/semantic/import-catalogue-link-trace.ts)
requires a non-production walk slot and both import and trace flags set to `1`.
Use `REZICS_MIXED_HOME_TIMING=1` for the separate Discovery diagnostics.
