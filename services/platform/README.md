# Platform ownership

Platform owns the durable identity used by [Account](../../docs/capabilities/accounts/README.md), the Global governance
bootstrap, the authoritative ledger of direct product grants and the decisions on hosted Vault entry.
Auth owns credentials, sessions and factor evidence in its own store. The issuer mounts native Access
commands in process. The authenticated private listener serves Vault admission and the optional
Main protocol on separate paths with independent credentials and checkout limits. A claim, a role in Main or a cached token cannot manufacture a product grant.

Account and Platform have separate release artifacts over **one** Platform authority. All mutations
use the native Access command, including its history, partition fence, receipt and idempotency key.
The shared command adapter currently lives in services/kernel. Its source location confers no ownership
on Main. The hosted Vault databases store ciphertext, pairing state and revocable device sessions.
Neither Main nor Vault has a login to the identity database. Platform cannot decrypt a user's Vault.

## Persistence

Use the dedicated platform database for Account workflows, Platform admission and governor commands.
The account database contains Auth. The kernel database belongs to the still-closed Main service.
Keep separate owners, connection permissions and backups. Do not point Main at Platform or run a second
governance bootstrap on Main.

[Shared DDL](db/shared.txt) selects the partition, Application Data, shared Core and Access baselines,
bindings and publishing grants. Even an [Account self read](../kernel/src/access/permission-self-read.sql)
filters out scoped publishing assignments. When a shared query needs new DDL, list it explicitly and
[exercise the query on Platform alone](../kernel/test/modules.test.ts). Keep Main-only files out of this list.

The [Platform baseline](db/migrations/) owns the installation marker,
the fixed Global anchor, local discovery hooks and recovery rules. The two application-data tables preserve
the account lifecycle erasure transaction. No catalogue, Library, Search or Content deployment is
required. Account's direct discovery census remains local. Main's search registration triggers and
public projection remain outside the issuer. Run the [release procedure](../../tools/release/README.md)
for storage changes and validate old readers, writers, authorization and revocation before promotion.

When adding a product, define its client identity, exact scopes, admission policy, revocation behavior,
service credentials and protocol capabilities. Protected resources remain subject to that product's
own resource checks. A private Platform outage must deny fresh approvals and remote disclosure.
Local encrypted data stays usable offline.

## Local erasure

The [Account origin](../auth/scripts/production.ts) starts [Platform maintenance](../kernel/src/composition/account-runtime.ts)
only while serving. Provisioning, migrations and offline binding checks do not start a worker.
Reserve two additional Platform connections per serving process. The service polls one bounded
page at a time on its own pool and drains the active page before Auth shuts down. The
[Platform migration](../kernel/scripts/migrations.ts) installs the local DBOS schema. History
opens a schedule-preserving client against that schema without launching another executor.
Registry or client failures leave separate Access and effects turns available. Login and Vault
readiness do not wait for cleanup.

The [local relay](../kernel/src/events/platform-effects.ts) discovers lagging homes, validates
up to 32 consecutive envelopes in one home and stops at the first operation requiring native work.
The [Account receiver](../kernel/src/access/platform-erasure.ts) checks the immutable Auth obligation,
floor, receipt and deletion barrier. Organization deletion also requires the original second event
updating the same account. Other tombstones, suspensions and reinstatements occupy a single slot.
It admits Access progress and shared history alongside their exact source dispositions. The
coordinator already owns the committed erasure row. Organization closure, operator pages and
session revocation must finish their own work before the checkpoint passes them. A stale source
or a former unresolved consumer holds that home. Check the `effects` checkpoint, the two due times
on `access.erasure` and the native progress and history jobs when diagnosing a pending deletion.

[Recovery](../../docs/operations/database-restore.md) calls the same [single-page operations](../kernel/src/composition/platform-erasure.ts)
with its own Platform client and installed Access family. A missing live continuation authority
keeps the source pending. Local dispatch and the workflow frontier can advance while other
[v1 participants](../../docs/capabilities/accounts/deletion.md) still owe evidence. Leaving Main
disabled never supplies an absent participant's acknowledgement. See the
[standalone replay case](../kernel/test/composition/platform-erasure.test.ts).

## Future Main admission

Main remains closed. The [v2 private protocol](../kernel/src/composition/main-transport.ts)
supports isolated qualification of direct, own-account progress sessions and hosted reading
checkpoints. It grants no other Main route or attributed command. Follow the
[release sequence](../../tools/release/README.md#adding-main) for provider and consumer compatibility.
The Platform host leaves Main disabled by default. Account and Vault need no Main connection.
The [isolation case](../kernel/test/access/platform-isolation.test.ts) exercises sign-in, exchange,
Vault entry and revocation during both a Main outage and independent schema maintenance.

Use a private authenticated network and a different bearer secret from Vault. Main API and worker
use only the Platform service origin. Main images require both the origin and secret.
The listener mounts `POST /internal/main/authority/v2` alongside Vault with a separate pool, eight
concurrent requests, a 512 KiB request bound for erasure evidence and a two-second deadline.
Main checks a fresh nonce and a 32 KiB response limit. Missing, malformed or late responses withhold
authorization. No decision contains an access token, caller key or progress value.

[Access](../kernel/src/access/authenticate.ts) verifies the original issuer, client, token expiry,
epoch and scopes. The [Platform vote](../kernel/src/access/main-authority.ts) checks the native
active, unfenced actor and its minimum authentication epoch. A valid delegation requires the current
assignment and principal. Progress additionally requires a direct actor, the current reading-progress
opening or exact direct Global grant, and the original operation scope. Main's resource checks still
run inside the native operation. A local lifecycle copy can refuse admission and cannot grant it.
[The operation map](../kernel/src/command/main-operations.ts) binds each supported HTTP operation,
method and action to its command when present. Other operations in the same exposure group stay closed.
Use the [offline coverage report](../kernel/src/command/README.md#main-operation-coverage) before proposing a change.

### Ordering a progress save and suspension

1. Main runs the native serializable command, including its exact changes, History, write basis,
   partition position, event IDs, response and receipt. A per-actor transaction lock excludes other
   writes. Reads probe it outside their snapshots before reading and again before disclosure.
   [PREPARE TRANSACTION](https://www.postgresql.org/docs/current/sql-prepare-transaction.html) locks
   the invisible result before any decision request. The name binds the Platform installation, home
   and attempt UUID to a digest of that installation, identity, client, expiry, epoch, operation and effects. The receipt covers the HMAC
   storage key and original request digest including the source revision.
2. Platform orders the decision against [suspension](../kernel/src/access/accounts-contract.md#suspend-or-reinstate-access)
   under local row locks. Contention fails fast without recording a denial. Platform calls no other
   service while locked. The durable decision is the commit point. If suspension wins, Main discards
   the preparation. If commit wins, only that prepared transaction can install the result.
   No command body is repeated by the recovery protocol.
3. On lost reply, the [worker](../kernel/src/composition/main-worker.ts) resolves the same name.
   If a first request was interrupted, recovery inserts a permanent cancellation under the original
   unique key. A delayed proposal and cancellation race for one outcome. A binding mismatch stops
   recovery. Silence or elapsed time cannot decide anything. Main acknowledges installation only
   from a marker committed with the effects. Repeating an acknowledgement is safe.
4. A fresh Platform check after settlement guards the original response and receipt replay.
   Suspension can therefore withhold an already committed result. See the
   [HTTP ordering fixture](../kernel/test/library/progress-http.test.ts) and
   [worker races](../kernel/test/command/main-reconciliation.test.ts).

### Storage and recovery prerequisites

Require separate writable databases with `fsync`, `full_page_writes` and `synchronous_commit` on.
Set `max_prepared_transactions` on Main to 1–256, with enough slots for the admitted concurrent
writers and matching failover capacity. The API and recovery worker use the same Main database
role, which must own the preparations. Keep the `rzmain1:` namespace exclusive. Require an active
recovery worker before admitting a writer. Main has no single-store fallback in a release image.

Installation and authorized reads can proceed without an active worker. Set the same 40-character
source commit in `MAIN_AUTHORITY_REVISION` on both Main processes. Use one active revision per
database. The [active worker](../kernel/src/command/main-reconciliation.ts) probes the authenticated
Platform listener every two seconds. It publishes a database-local observation only after both
decision and delivery polls have succeeded in the last five seconds. A private binding covers the
installation secret, service origin and revision. Each probe and actor vote also identifies the
[enrolled installation](../kernel/src/access/main-authority-installation.sql) through its persisted
history UUID. Platform checks that UUID inside each decision, resolution and acknowledgement so
changing the configured origin cannot let a different installation settle a pending attempt.
Credential or release rotation preserves the original obligation. Restored copies with the same UUID
still require [isolated admission](../../docs/operations/database-restore.md).
A drain never publishes. A clean stop withdraws
only that worker's observation and a crash leaves at most ten seconds of validity.

[Fresh staging](../kernel/src/command/main-delivery-insert.sql) checks this observation in the same
statement that inserts the delivery marker. It must match the database, server start, role and
private binding. Failure rolls back before PREPARE. Actor exclusion, current authorization and
receipt replay remain independent of worker availability. A database restart requires a fresh poll.
The writer reads one observation and at most 256 prepared slots. The worker samples both ends of
the delivery time index in logarithmic work, keeping queue reads outside serializable writers.

Watch [prepared transactions](https://www.postgresql.org/docs/current/view-pg-prepared-xacts.html)
and pending deliveries independently. The worker revisits both queues in finite sweeps. It gives live
senders five seconds, then seeks one decision per step under a three-second deadline. A preparation
owned by another role blocks fresh staging. A preparation or observed delivery marker older than
thirty seconds or more than five seconds in the future also blocks it. Marker age starts at insertion
before PREPARE. Alert on those conditions or [stalled lifecycle homes](../kernel/docs/worker.md#relay-health). Keep the recovery worker running, restore
connectivity and verify the correct issuer, timeline, role and slots. Outstanding preparations retain
locks during a prolonged outage. Never force commit, roll back on age, drop a database or retire a
decision to clear a queue. [Settlement](https://www.postgresql.org/docs/current/sql-commit-prepared.html)
runs outside a transaction block.

After an isolated restore, independently verify the latest WAL for both stores before calling
[reconcileRestoredMain](../kernel/src/access/main-recovery.ts) repeatedly. Each call rechecks from
the beginning without a clock cutoff. A pending acceptance without matching effects or an unpaired
store with outstanding work prevents reopening. Complete settlement before replaying deletions.
Deployment rollback preserves the decision ledger, pending deliveries and permanent enrollment.

### Lifecycle and erasure

[Lifecycle delivery](../kernel/src/access/main-lifecycle.ts) seeks the next 32 changes in one
of 4096 homes by discovery revision, with one lookahead. A source epoch change restarts that home.
The source limits serialized rows to 31 KiB within the 32 KiB reply. The receiver compares its
checkpoint and local epoch while installing the minimal account state and the public attribution
fields (handle, display name and automation indicator). It sends no operator identity or grant.
Main derives [catalogue attribution](../kernel/src/semantic/docs/agents.md) from this exact delivery
slot and the current locked account. Catalogue verification retains its own authority.
Each terminal row travels alone. Accepted effects awaiting installation hold
the original tombstone back. The receiver installs the original receipt, floor, version and PostgreSQL
timestamp including microseconds, creates the native barrier and emits one tombstone event.
A repeated barrier cannot recreate a retired receipt. The only historical omission is a deletion
proved complete before permanent enrollment with no unresolved late item, no remaining original
receipt and no Main footprint. Its checkpoint advances without writing an identity.

Main also queues [Auth transfer](../kernel/src/access/main-auth-closure-dispatch.ts) in the tombstone
transaction, before shared history can acknowledge. Each worker step claims one indexed due account
for five seconds and initializes at most one native Source page of 48 obligations. It releases the
Main connection before the authenticated Platform read. Both stores must have independent active
controls for the same Auth installation. Main checks its own Source, control revision, original
receipt, floor, version and timestamp again under lock. It can record the original native consumption
first so the operator can establish signed custody separately on both stores.

Main seals the local receipt only after Platform supplies both current closure and copy completion
and Main verifies its own matching custody. The seal and removal of the claimed retry commit together.
A lost response or missing proof leaves the account due again. A replaced claim cannot retire newer
work. The worker leaves installations to the operator and issues no participant acknowledgement.

[Main evidence](../kernel/src/access/main-erasure.ts) identifies the exact barrier and all nine
Main participants, including Main shared history. A positive observation requires the complete
effects frontier and no earlier open locator or unresolved late item. Main also checks the same
[local Access proof](../kernel/src/access/native-erasure-proof.sql) as restore under the original
barrier. Native completion and the Access acknowledgement wake a waiting delivery. Subsequent
late work sends a negative observation even if the frontier or local cleanup is blocked. Only a
positive reply for the current claim and revision ends Main's coordinator polling. A lost reply
retries the same revision. New work and resolutions reopen delivery without changing global
completion or issuing an Auth acknowledgement. Older observations cannot replace newer evidence. An enrolled issuer
retains its original receipt until transfer and checks its own Access, Auth and shared-history proofs
independently. Unavailable evidence keeps the deletion pending. See the
[lifecycle](../kernel/test/access/main-lifecycle.test.ts) and
[receiving](../kernel/test/access/main-erasure.test.ts) fixtures.
