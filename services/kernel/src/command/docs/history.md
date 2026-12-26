# Declare and minimize command history

[Kernel Command](../README.md)

Declare every covered account before the first write. [History](../../history/README.md) owns durable copy inventory, acknowledgements and family coverage. [Receipt storage](execution.md#receipt-storage-keys) keeps raw caller keys out of new records.

## Shared-history erasure

The supported native sink is `declareCommandHistory(tx, kind, { response, events })`. Owners declare typed
`HistoryScope` / `AccountReference` subjects and related parties before their first write, independently of identity.
The executor unions the genuine actor/principal/human/delegate evidence supplied by that attempt's verified Access
proof. Scope validation caps the whole production unit at 64 distinct accounts, 1000 events, 256 locator bytes and
64 KiB per copied payload. No JSON search or account-looking string inference occurs. A registered producer without
its declaration or verified identity evidence fails closed. HTTP input cannot provide either declaration or proof.

`access.account.preferences` has permanent command-kind ID 1. The mechanical
`library.entry.retention.purge` receipt has ID 2, with its original account episode principal and subject,
normalized deletion key and original native deadline digest. It synthesizes no active Actor.
`registerCommandHistoryKind` binds other permanent owner IDs (at least 1000) before composition.
IDs never follow runtime registration order. Receipt locators encode the actual persisted `rk1` version/token:
`(partition, principal kind/id, command-kind ID, key version, HMAC token)`. Version zero retains its exact native
meaning. Outbox locators encode `(partition, position, event sequence)`. Raw caller keys and private payload values
never enter locator keys. No-effect receipt locators use the same identity, even at position zero.

Guard materialization and SHARE locking precede owner writes and last until commit. The source fence and every
receipt/event association commit in that same serializable artifact-partition transaction. Foreign account roles
are recorded locally with their real route/id, without opening the account's home partition. An eraser seals the
same guard exclusively using the committed permanent erasure obligation, including an empty locator prefix.
A covered late producer commits no source, receipt, event or locator. Receipt hits create no new associations;
rollback and every serialization retry discard the declaration and acquire fresh verified evidence.

The default preference minimizer clears the physical response to JSON null and marks `payload_state=minimized`.
A matching authorized retry raises HTTP 410 `command_result_erased`, `retryable=false`, `effect_status=applied`,
without invoking the body or returning response/scope provenance. Authentication and current authorization still
precede receipt lookup. Metadata-only own completion remains a boolean/digest port, including position zero.
Other receipt kinds stay pending until their owners register actual result completion/transfer dispositions.

The preference path covers receipt and outbox custody and receipt-response minimization.
Other artifacts depend on their own registered consumers and physical minimizers. An empty prefix
cannot certify unrelated families or complete account erasure.

Custody costs O(declared accounts × artifacts × log H) local index work at the existing envelope/payload bounds.
Minimization touches one exact receipt and its at most 64 associations via `history_locator_artifact`, one committed
barrier and a native progress anchor. No receipt enumeration, account-prefix inverse scan or global ACK lookup occurs.
The native acceptance is `test/history/command-custody.test.ts`; `growth-command-custody.test.ts` uses the shared
harness/catalog classifier with unrelated same-partition receipts, locators and history at 64/512/4096.

[Shared History](../../history/adapters/shared-history-work.ts) visits the fixed homes and invokes
the corresponding receipt, outbox and SDK minimizers. `HistoryRegistry.registerOwner` supplies
consumer readiness. Unregistered kinds retain an explicit gap. [Ordinary record purge](../../history/adapters/record-purge.ts)
requires [Semantic authority](../../semantic/record-purge-authority.ts) and the original record-to-copy
inventory. Account receipt custody alone cannot identify a record’s copies.
