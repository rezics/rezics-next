# Compose identity History costs and verify coverage

[Kernel History](../README.md)

[The inventory adapter](../adapters/agent-identity-inventory-work.ts) declares local work. Combine every reached cost with the [original prepaid command](identity.md) and the actual owner operands.

## Known local declaration and composition interface

`IDENTITY_HISTORY_ACCOUNTS_DECLARATION`, exported by `agent-identity-inventory-work.ts`
and bound on `HistoryComposition` as a getter, publishes per-call Accounts local
and installed SDK dispatch prices plus finite reached multiplicities. Native composition
invokes that getter; Source does not treat a found value as the declaration object.
It is a **subdeclaration**, without a whole-parent `work` or nullable successful total.
Semantic owns composition of `IDENTITY_HISTORY_ORIGINAL_SOURCE_DECLARATION`; Library owns
`IDENTITY_HISTORY_ORIGINAL_LIBRARY_DECLARATION`. Missing terms cannot be filled by
zero, a configured allowance or the fully spent Accounts local allocation.

All eight axes are explicit. In the local table below, `candidateKeys`,
`identityMetadataRows` and `witnessKeys` are proven zero: these bodies address Accounts
native control/serializer rows, not Library candidate enumeration, Semantic metadata
sweeps or Library witness expansion. The remaining five axes are shown below.
`engineRequests` is separately zero. Native row/point/statement/byte bounds preserve
the literal bounded local SQL; each joined indexed relation contributes its own seek.
A bounded range contributes one empty seek, not one per possible returned row. Scalar
returns, transaction/settings controls and COMMIT/ROLLBACK contribute no index seek.
Source's nested native work is excluded and remains a named missing operand.

| Local call body          | nativeRows | nativePoints | statements |  bytes | emptySeeks |
| ------------------------ | ---------: | -----------: | ---------: | -----: | ---------: |
| command (independent)    |          3 |            1 |          8 |    256 |          1 |
| snapshot                 |          1 |            0 |          4 |    128 |          0 |
| physicalInspection       |        148 |            8 |         12 |  11888 |          8 |
| mapping                  |          4 |            4 |          3 |  16384 |          4 |
| receivingBinding         |         72 |           72 |          6 |  32768 |          8 |
| readiness                |         74 |           74 |          7 |  49152 |         10 |
| sdkReceiving             |        160 |           80 |          6 | 131072 |          8 |
| nativeWorkRead           |          1 |            1 |          1 |     64 |          1 |
| nativeWrite              |          1 |            1 |          1 |      0 |          1 |
| nativePairWrite          |          2 |            2 |          2 |      0 |          2 |
| nativeAuthoritySeal      |          3 |            3 |          2 |      0 |          3 |
| nativeLocatorWrite       |          4 |            4 |          4 |      0 |          4 |
| nativeGuardProbe         |          1 |            0 |          1 |    256 |          0 |
| durableReceiving         |         76 |           75 |         13 | 131872 |         10 |
| releasedDurableReceiving |         76 |           75 |         17 | 132000 |         10 |
| receivingInsert          |         72 |           71 |          7 |      0 |          7 |
| roleScope                |         65 |           65 |          1 |   8192 |          1 |
| selectedJob              |          1 |            1 |          1 |   4096 |          1 |
| selectedBarrier          |          1 |            1 |          1 |    128 |          1 |
| selectedProgress         |          1 |            1 |          1 |      0 |          1 |
| sdkWriterObservation     |          3 |            2 |          1 |   8192 |          2 |
| sdkFenceObservation      |          1 |            1 |          1 |   8192 |          1 |
| sdkWriterLock            |          4 |            2 |          4 |   8192 |          2 |
| nativeInventory          |        202 |          202 |          5 |  65536 |          7 |
| recoveryInventory        |        135 |          135 |          6 |  32768 |         10 |
| recoveryAssociation      |          2 |            2 |          1 |    512 |          3 |
| recoveryReceiving        |        100 |          100 |         36 |  24576 |          3 |
| seal                     |         16 |           16 |          7 |     64 |          7 |
| nativeGuardLocal         |         71 |           70 |          5 |  40960 |          6 |
| nativeAbsence            |          9 |            9 |          9 |      0 |          9 |
| recordedAuthority        |          1 |            1 |          1 | 122880 |          1 |
| previousReadiness        |          1 |            1 |          1 | 106496 |          1 |
| durableReadiness         |          1 |            1 |          1 |  65536 |          1 |
| sourceMappingSnapshot    |          6 |            5 |          8 |  16640 |          5 |
| retirementSnapshot       |          7 |            6 |          8 |  33024 |          6 |
| inventoryReceivingCopy   |          4 |            4 |          3 |   1024 |          4 |
| sdkObligation            |          1 |            1 |          1 |   1024 |          1 |
| familyTouch              |         12 |           12 |          4 |      0 |          4 |
| workInvalidation         |        846 |          846 |        261 |      0 |        326 |
| workWake                 |        128 |           65 |         65 |      0 |         65 |
| locatorInvalidation      |       1678 |         1678 |        518 |      0 |        518 |
| receivingInvalidation    |        845 |          845 |        261 |      0 |        261 |

The aggregate `physicalInspection` includes its envelope; `releasedDurableReceiving`,
`sourceMappingSnapshot` and `retirementSnapshot` also include theirs. For the other
local cuts an envelope is additional: selected native commands reserve the actual
Core `selectedCommand.total` above; independent commands reserve `local.command`.
Released snapshots reserve
BEGIN/settings/COMMIT/ROLLBACK. Recovery released snapshots now include that envelope
as well. Mapping is read initially and again by each receiving binding. Retirement
has two released binding checks and the writer observation before mutation, then two
binding checks around each fence observation. Owner readiness repeats per actual
owner call. Native inventory reads allow three copies and 64 roles plus a refusal
sentinel per copy; recovery inventory allows two copies with the same role bound.
Each initial and repeated current-cut check is charged, including absent/rejected cuts.
Per-copy final receiving/seal/locator/physical checks and each SDK obligation probe are
additional terms. Physical cleanup inspects eight tables twice, with limits
`1,1,1,64,8,64,0,0`; each probe reserves its LIMIT+1 rows, bytes and one empty seek.
Family/invalidation/wakeup terms include the actual native trigger fanout, including
65 locators and the nine-family touch bound. They are added on every reached write.
No successful or failed prefix resets the ledger.

The SDK single attempt reserves ROLLBACK before checkout, then BEGIN, settings, native
writer lock, action and COMMIT. Retirement has one action; deletion has the four
literal installed deletes, with `children=false`. Its exact dispatch declaration is:

| SDK dispatch             | nativeRows | nativePoints | statements | bytes | emptySeeks |
| ------------------------ | ---------: | -----------: | ---------: | ----: | ---------: |
| rollback                 |          0 |            0 |          1 |     0 |          0 |
| begin                    |          0 |            0 |          1 |     0 |          0 |
| settings                 |          1 |            0 |          1 |   128 |          0 |
| lock                     |          4 |            2 |          4 |  8192 |          2 |
| retire                   |          8 |            5 |          9 | 32768 |          5 |
| commit                   |          0 |            0 |          1 |     0 |          0 |
| delete-workflow_input    |          1 |            1 |          1 |     0 |          1 |
| delete-workflow_output   |          1 |            1 |          1 |     0 |          1 |
| delete-operation_outputs |         64 |            1 |          1 |     0 |          1 |
| delete-workflow_status   |         73 |            5 |          5 |     0 |          5 |

These terms follow the installed SDK native writer SQL, including the writer trigger
and four status FK cascades. Payload/operation tables have independent keys. Actual
SDK dispatch objects are recognized by identity and checked against these bounds at
the operation boundary. Copied five-field values and unknown SQL have no eight-axis
declaration and refuse before dispatch. The known local reservation calls the actual
`reserveIdentityOriginalSourceWork` once; it does not also debit independent Source
maintenance. Dispatched, failed, rolled-back and ambiguous work remains spent.
Library descendants use only the authentic parent's cumulative ledger.

## Required operands and refusal conditions

Source exports `IDENTITY_HISTORY_ORIGINAL_SOURCE_DECLARATION` for its owned schedule
bodies. Library exports `IDENTITY_HISTORY_ORIGINAL_LIBRARY_DECLARATION`. History's
typed getter publishes eight-axis children and reached multiplicities. Core's
`event-callback-source-association` profile is the complete prepare/checkpoint/finish
child (the fence event plus two Source callbacks). Original admission composes that
profile with Access original-source, participant reconcile, binding consumer and
Library hold from those owners' declarations. The known Accounts declaration remains
independently available for owner composition.
Account for each of the following terms independently.

- `SourceHistoryNativeAllReachedCalls`: installed on Source; History still composes nested
  native SQL inside its own guard, inventory and SDK bodies.
- `LibraryAllReachedCalls`: installed Library page/current/locked-plan/seal on the exact
  original ledger. An unavailable page is not successful free work.
- `SourceHistoryNativeGuard`: nested Source work reached by the History native guard.
- `RecoveryFinalReceiving`: disjoint local/Source composition of the two serializer
  current receiving verifiers; its legacy five-field bound does not classify eight axes.
- `RecoveryReceivingEnrollment`: genuine released Search enrollment and same-home
  current verification. Canonical-index redrive/release is insufficient.
- `SDKPhysicalWriterClosure`: independent homes and non-FK participants. SDK deletion,
  EOF, terminal workflow, ACK or local cleanup cannot discharge these obligations.

The selected adapter binds the Core lifetime. Missing complete partitions refuse before the affected
child performs I/O. Missing physical evidence or native enrollment blocks the affected final proof.
Neither a single successful consumer nor a closed SDK fence establishes account erasure.
