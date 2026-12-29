# Semantic and Zones account erasure

Start with the Access coordinator below. Verify the [effect locators](docs/erasure-effects.md)
and [producer inventory](docs/erasure-stores.md) before [running bounded cleanup](docs/erasure-runtime.md).
Check [the native acceptance cases](docs/erasure-acceptance.md) before acknowledging closure.
For individual records use [deletion](deletion-contract.md).

One `semantic` participant covers Zones and Semantic editorial provenance under
[Deletion](../../../../docs/capabilities/accounts/deletion.md). Read fences apply immediately. Return `erased` or `none` only
after proving local source coverage and shared-copy custody. Unresolved copies stay pending.

## Native coordinator boundary

The authority is [Access erasure consumers](../access/erasure-contract.md#erasure-consumers) and
[erasure.ts](../access/erasure.ts). Native confirmation commits the account tombstone, one
`com.rezics.access.account-tombstoned.v1` with `data.accountId`, and `access.erasure` version 1 at the same barrier T.
There is no account grace or restore. Individual record deletion's thirty days do not postpone T.
`ERASURE_PARTICIPANTS[1]` already contains exactly one `semantic`; do not add Zones or modify the frozen list.

The sole Semantic WorkModule registers `semantic_erasure` for tombstones, `semantic_erasure_local` for bounded
native continuation and `semantic_erasure_locator` for source/effect delivery. The tombstone effect retains
agent synchronization, then calls `beginSemanticErasure`; the local continuation enqueues the stable native
`semantic.erasure.local` workflow on the effects queue. Short scheduling effects use
`semantic_erasure_local:<partition>`. The long workflow uses `semantic_erasure_local:<partition>:work`.
Each key preserves order on the account home. A long local scan leaves the short wakes free to settle.
Each persisted DBOS step calls one `stepSemanticErasure`. The local scan continues between steps without
another queue dispatch for every home.
They share the normal WorkContext, queues, ordering, retries, relays, startup, shutdown and drain. Identity
publication remains a separate protocol. No cleanup operation restores the deleted account's authority.

Only after the final local purge AND required shared minimization have committed may the real worker call
`acknowledgeErasure({ pool }, { accountId, participant: 'semantic', outcome: 'erased' | 'none' })`. This API creates
its own account-home command transaction. Never call it inside a purge transaction or restore the deleted
initiator. Exact replay is immutable/no-effect; a conflicting outcome is refused. No test wrapper may fabricate
an ACK. Observe the real record with `readErasureStatus(client, accountId)`, not an invented HTTP route; the value
is `participants.semantic = { outcome: 'pending', retained: [] }` until actual acknowledgement.

A direct account-authored Subject original can finish local enrollment in its own serializable commit.
The first eligible deferred native capture checks the sealed Source set. It binds the executor's actual
`subject.create` receipt, write basis, event zero, original Subject, Source commit, home, epoch and position.
The transaction-local receipt key is only an address. The receiving trigger starts at the exact
home commit. Its first event supplies the Subject address, its write basis the actor. On that
same transaction it verifies active placement, original receipt, sealed Source set, Subject,
initial revision, mapping and home gate at their native keys. A missing or mismatched witness
leaves the original on the expanded path. No actor or role is inferred from a caller's key.

For a new Subject, the sealed Source set can hold one to six first-version term or
contribution members in at most 4,096 bytes. Membership still names a native Fact.
The first revision supplies the owning transaction for reverse reads. Compare the
entire source key and merge that one possible address with later references in
transaction order. Edits, previous versions, inherited candidates, documents and
larger sets use indexed member rows. Never mix the two forms in one set.

Each first member has its own database-assigned erasure key. Receipt verification,
minimization and terminal readback use the original home, Source transaction and
member key to find its immutable image. Verify retention against the version of
the containing row. Opening a later revision cannot transfer that obligation.

One `erasure_original` row binds the common original, terminal and identity epoch. Its primary
array retains up to twelve immutable native images including the sole write basis. A full array
can have one continuation of up to twelve images on the same row. Five fixed images and the
basis leave room for nine Fact and Source member pairs. Seven to nine members keep their own
indexed Source rows. The limit of six applies only to inline Source membership. The creator
owns separate actor and operator roles per record. Only the actor owns the basis. Each image must
pass the same original and copy checks. All readers, including the private Links holder proof,
use both arrays. A tenth member or a twenty-fourth non-basis image forces ordinary scalar capture.

Before scalar capture the current native transaction can prove one store and opaque key against
its own original. For inline membership check all keys against the member images of that same
original. A single missing key keeps individual captures for the whole set. Inherited roles and
receiving budgets keep their own evidence.
Both parts of a continued original must independently fit the discovery key and byte limits before
the producer claims the basis. A refusal leaves scalar capture in charge. The receipt requires
all roles, no additional scalar delivery and the same signed command. If enrollment fails after
capture, the producer expands both parts before commit.
No existing cleanup home or Source seal can be crossed.
The resulting `erasure_delivery` row carries `original_transaction_id` and `original_epoch` and is permanent.
It needs neither an account inbox copy nor a second source checkpoint or terminal event. A replacement
gets a new position. Appending a role to the completed original is forbidden.

For each scalar role, check the Source seal first. A null or reserved nonpersonal actor owns
no locator. Stop there without observing the next command's position or reading a Link.
Personal roles on the same copy still establish their own delivery and original positions.

Every new actor sweep closes the account fence before walking the 4,096 homes. In each home, local
discovery records the individual late obligation before minimizing its payload. The home gate serializes
enrollment against the final pending-role check and Source seal, including when a commit races the sweep.
Before choosing children, discovery locks the first original in account and position order and expands
one part per command. It copies frozen source images first. A newer live locator wins without losing
that historical image. Retirement verifies every promoted image and live key in the same transaction.
Only then can the continuation clear, with the primary array and every other field unchanged. The
next command rediscovers the same original by its actor index. Only the final verified part can delete
the row. An interruption rolls back the current part. A lost reply leaves only the remaining work.
Normal discovery and late delivery recheck the actor index under the home gate. The native seal refuses
any remaining original.
First-term replacement and later Source-set enrollment read the prior Fact's exact key and originating
transaction in either representation. The original receipt certifies only that the roles are durably
discoverable. It never certifies cleanup, custody, account closure or completion of a foreign copy.

Without that proof, the locator effect registers up to 16 consecutive roles from one source position for
the same account in one open-fence account-home command. An initial Subject event admits 24. Every native
inbox row keeps its original home, store, key, role and delivery position. The source checkpoint transaction
reads one extra key in index order and advances only past the contiguous confirmed prefix. It emits the terminal event on exhaustion
or one continuation for the remaining work. A replay after a lost checkpoint reuses the committed inbox rows.
A closed account fence processes one late role with its existing child and minimization receipts.
