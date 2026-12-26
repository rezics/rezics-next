# History

History records where a command receipt, event or durable workflow has copies. It checks that consumers
have finished with those copies before an owner can minimize them. A receipt identifies a transaction.
A consumer acknowledgement covers only that consumer. Erasure also requires current owner evidence
and physical checks for each affected family.

## Install or advance History

- [Bind the application and native adapters](docs/composition.md) before calling a facade.
- [Advance receipts and verify family coverage](docs/family-coverage.md) for the exact account barrier,
  home and cursor. The same guide covers Link delivery and physical inspection costs.
- [Verify Zone cleanup](docs/zones.md) against the original receipt, event and released holds.
- [Capture and replay Library Members preparation](docs/members.md) through [Work](../work/README.md).

## Trace an identity

- [Account identity recovery](docs/recovery.md) distinguishes original and recovery copies, then
  requires current Search enrollment.
- [Prepaid identity commands](docs/identity.md) bind the original grant and one native execution.
  [Cost composition](docs/identity-cost.md) lists the local prices, multiplicities and refusal conditions.

See [native commands](../command/README.md) for transaction and receipt storage, and
[Access](../access/history-contract.md#transfer-original-and-private-history) for the original authority.
