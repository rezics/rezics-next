# Sources for private ledger design

[Current contract](../../capabilities/economy/README.md)

The [Economy contract](../../capabilities/economy/README.md) separates the ledger, entitlements and trading. The following reference implementations illustrate how accounts, transfers, balances and reconciliation can fit together.

## Pinned source references

Read-only clones are indexed under `.reference/economy/`. The revisions are for design and test reference. Refer to
upstream contribution and licence terms before using any code.

| Upstream | What to study at the pinned revision |
| --- | --- |
| TigerBeetle 0.17.9 | Atomic linked events, immutable transfer IDs, pending resolution, balance invariants and safety under recovery. Production topology and the application metadata split matter to deployment. [State machine](https://github.com/tigerbeetle/tigerbeetle/blob/cc1c06a924e49b11089c521b2209d34c92caaf18/src/state_machine.zig) · [Cluster operations](https://github.com/tigerbeetle/tigerbeetle/blob/cc1c06a924e49b11089c521b2209d34c92caaf18/docs/operating/cluster.md) |
| Formance Ledger v2.4.18 | Account/asset locking, initialization and committed balances on PostgreSQL. The consistency notes identify the write cost of synchronous hash chaining and historical effective-volume maintenance. [Balance implementation](https://github.com/formancehq/ledger/blob/83cd8dc7a66ba02a0418a36ec45663b19e26dcb3/internal/storage/ledger/balances.go) · [Consistency notes](https://github.com/formancehq/ledger/blob/83cd8dc7a66ba02a0418a36ec45663b19e26dcb3/CONTRIBUTING.md#data-consistency) |
| Formance Ledger v3.0.0-rc.4 | Raft/Pebble implementation and versioned deployment/recovery concerns. Treat engine generations separately in a bake-off. [Architecture](https://github.com/formancehq/ledger/blob/fda3a57231ae68bd99ba2cf51d691c9e90105075/README.md) · [Release notes](https://github.com/formancehq/ledger/releases/tag/v3.0.0-rc.4) |
| Apache Fineract 1.16.1 | Savings hold and release with current account checks, and a distinct cash-based journal mapping. Study wallet controls and GL integration as separate concerns. [Savings commands](https://github.com/apache/fineract/blob/c643dab306fe29798951591ce825fd5e5272923e/fineract-provider/src/main/java/org/apache/fineract/portfolio/savings/service/SavingsAccountWritePlatformServiceJpaRepositoryImpl.java#L1880-L1969) · [Journal mapping](https://github.com/apache/fineract/blob/c643dab306fe29798951591ce825fd5e5272923e/fineract-provider/src/main/java/org/apache/fineract/accounting/journalentry/service/CashBasedAccountingProcessorForSavings.java) |
| Exchange Core 0.5.3 | Order-book fills and cancel/reduce, reserved value incorporating fee limits, and replay. The old tag serves as an algorithm reference. [Order book](https://github.com/exchange-core/exchange-core/blob/21b25d02e37edecdaa845e7231970a32f84d28b8/src/main/java/exchange/core2/core/orderbook/OrderBookDirectImpl.java) · [Risk engine](https://github.com/exchange-core/exchange-core/blob/21b25d02e37edecdaa845e7231970a32f84d28b8/src/main/java/exchange/core2/core/processors/RiskEngine.java) |
| Stellar Core | A co-located settlement comparison. The offer operation checks asset authority, crossing and offer liabilities inside one ledger transaction. [Offer implementation](https://github.com/stellar/stellar-core/blob/35bd0f9f66d3a1e5fe04ef34b32fc6ba81340692/src/transactions/ManageOfferOpFrameBase.cpp#L225-L559) |
