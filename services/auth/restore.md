# Admit a restored Auth database

[Auth service](README.md) · [`restore-admission`](src/restore-admission.ts) · [`restore-live`](src/restore-live.ts) · [`receiving-closure`](src/receiving-closure.ts)

Keep the restored instance isolated until its generation, erasure replay and custody evidence pass the admission checks. Follow the [database restore procedure](../../docs/operations/database-restore.md) for the wider deployment.

## Ordinary receiving custody

Follow [live provisioning](../../docs/operations/live-receiving.md) for an independently verified new
installation or a new deletion on a previously admitted deployment. A managed fresh installation
requires `AUTH_RECEIVING_INCARNATION`. A restored installation requires only the production release
pin `AUTH_RESTORE_ADMISSION`. Both pins together close startup. An installation without a receiver
can still run ordinary native cleanup but cannot publish a current receiving closure. A read-only
[source inspector](src/live-custody.ts) returns only the original continuation and obligation IDs.
Physical closure, custody and acknowledgement remain distinct.

## Restored database admission

[Deletion](../../docs/capabilities/accounts/deletion.md#access-and-auth-participants) owns operational restore admission, coordinated
WAL/PITR recovery, deletion replay, fresh database incarnation and Access proof-key rotation. Auth reuses its
native erasure engine and original obligation, floor, applicability and consent cutoff; restored completion does
not certify reintroduced data. Old writers must be retired before issuer, workflow, maintenance or mail writers
open. Require separate evidence for a physical deployment.

`restore-admission.ts` stages original obligations and advances bounded native replay.
Replay advances at most one existing native unit per call: 48 raw keys, 1 KiB per locator and 64 KiB total.
Obligation staging admits at most 48 obligations on one native partition/page per five-second absolute deadline;
traversal/verification retains the fixed 4096-partition universe. Original receipt, continuation, source floor and
310-second consent due time survive replay without renewing source authorization or evidence deadlines.
Treat `restoredGeneration` and database-owner declarations as local inputs only. They cannot prove
a physical owner or generation. Missing trusted source,
consumer or custody facts remain unverified; declaration, local emptiness and elapsed TTL never supply them.
A fresh UUID alone cannot prove replay or physical isolation.

The [operator](../kernel/scripts/restore/command.ts) authenticates the external plan, custody records
and time-limited release seal under independent public keys. The [database owner](src/restore-database.ts)
checks the target and separate read-only tail against the plan. The [tail reader](src/restore-native-evidence.ts)
preserves the original native ID, consumer continuation, microsecond timestamps and consent cutoff. Original
progress is required even when the restored account is absent. File paths, signing keys and connections
stay in operator configuration.

The isolated restore host uses native Access obligations and live subscriptions.
It inherits the fixed obligation feed from trusted Access unless an explicit feed is supplied.
The source cut and live subscription prove enrollment only. Check the actual receiving system
and physical isolation independently before admission.
[`restore-erasure-contract.test.ts`](test/restore-erasure-contract.test.ts) covers source identity, original progress,
crash recovery and writer fences; [`restore-live.test.ts`](test/restore-live.test.ts) covers native live enrollment and host feed binding.

[Operator checkpoints](src/restore-operator.ts) bind each generation to one external plan hash and one
source cut. A maintenance-only SDK client can retire original copies without launching an executor.
After replay, the frozen sweep checks every home and re-verifies every account against independent
receipts before the operator can seal the run. Returning to replay invalidates this sweep. A new
materialization requires a new stamp, declaration and deployment pin.

[Ordinary admission](src/restore-release.ts) checks the current PostgreSQL identity and timeline,
latest declaration, operator-owned run, cut and pending work using the deployment's
`AUTH_RESTORE_ADMISSION` seal digest. Missing or stale pins block a marked image. New tombstones
on an admitted installation use the ordinary engine. Imported rows remain bound to their original
replay and cannot republish an image-carried completion through the ordinary worker.

At shutdown, close workflow admission before joining startup. Retain owned pools until startup settles and
workflow shutdown completes, then release them.

Native producer leases retain the physical pg client identity used by driver caches and method return values.
Each checkout renews its release hook; producer markers reset before that lease returns to the pool. Callback and
promise checkouts share this boundary, including ordinary client registration after native credential provisioning.

## Current receiving closure provenance

The private `auth.receiving-closure/v1` factory accepts an exact obligation key and rereads its original accepted
source continuation/receipt. Native consumption and copies-erased remain separate facts. Source acceptance alone
does not discharge the source; original consumers must finish or transfer their need under the permanent fence.
Copies-erased requires native/consent closure, complete creation coverage, actual result retirement, supported SDK
writer cancellation/deletion and raw-key absence. Final participant acknowledgement is independent.

Released preparation and same-transaction current verification retain exact source/account/barrier bindings and
native locks. No Auth checkout spans a Kernel call. Historical publications, registration, successful child status
and page EOF do not establish complete custody. Retained receiving guards currently refuse unavailable original
custody inputs. Use the [restore procedure](../../docs/operations/database-restore.md) to resolve missing evidence.

## Receiving producer and restore costs

The native local control bounds are in [Access](../kernel/src/access/auth-erasure-contract.md#bounded-receiving-sql).
The following additions use exact local keys and the existing original engines.
The indexed queues keep ordinary work separate from restored obligations. Key
visits count repeated keyed reads/writes and FK checks. `restoreDatabaseWithin`
executes BEGIN + initial settings, settings before each body statement, and
settings + COMMIT: a body of n statements costs 2n+4 client statements. A
standalone query through it costs six. Failure adds at most one ROLLBACK per
opened transaction. Advisory locks/settings access no product table keys.

| Local entry | Key visits | Client SQL bound | Derivation |
| --- | ---: | ---: | --- |
| Begin receiving work | Root, latest declaration and matching replay, work and FK, optional release check | ≤18 | One standalone root read plus up to four body statements in the bounded transaction. Access registration runs after releasing the root read. |
| Actual native terminal callback | 3 | 1, or 2 under restore wrapper | Exact erasure, latest work by reverse primary key and one work update |
| Record one SDK copy | 8 | 19 | One standalone latest work read, four transaction statements and a separate SDK fence read |
| Private receipt factory after begin | Exact erasure, latest work, coverage, replay, release and absence probes | ≤22 | One standalone preflight plus up to six transaction statements. An unfinished preflight also pays for one original native page. |
| Restored import | Point in the independent tail and exact image identity | Owner verification and original transaction | The original obligation and immutable progress bind under the account lock after Access control installation. |
| Restored replay | Exact source tuple, consumption and receiving work | Native page plus bounded proof reads | The first real source transfer may require a publication and its durable checkpoint. |
| Live home | One rotating home | Invalidate, install and read current control | Quarantine commits before live enrollment. |
| Frozen release | One partition or one indexed native obligation per step | Bounded owner calls | Independent signed documents are at most 64 KiB each. The final database update checks the seal, expiry and empty indexed queues. |

The release check uses the latest declaration by its unique sequence, one run and stamp, one generation,
two indexed pending probes, the two receipts' ownership and privilege checks, and two PostgreSQL control
function reads. A fresh installation checks absence of the operator schema and of a declaration.
Startup costs one standalone read. A later ordinary publication checks the release inside the existing
transaction or with a single native read. Catalog queries are independent of account volume.

The copy row bound above includes a successful immutable receipt insertion and
its composite FK. `getWorkflowWriterFence` is the installed SDK patch's single
`workflow_writer_fences(workflow_uuid)` query; it neither retires nor scans SDK
history. All calls occur with Auth and Access homes released. The existing
`eraseCopy` operation still performs genuine writer retirement and physical
absence checks before this extra read/receipt. Its original 139-row/10-MiB,
eight-locator page and one-execution limits remain unchanged and are additional
to this table. SDK status, callback or an earlier receipt alone never proves current physical custody. Local factory output is
bounded below 64 KiB; Access additionally rejects a current locator above 1 KiB.
The original 310-second cutoff, page sizes, source high water/floor and lineage
are unchanged. Factory registration and its native-page receiving hook retain
the same absolute deadline; they cannot renew its five-second budget. The retained factory invokes at most one original native page when needed; historical completion cannot
populate its fresh `native_xid`. Restore still requires separate admission.
