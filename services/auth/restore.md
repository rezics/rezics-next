# Admit a restored Auth database

[Auth service](README.md) · [`restore-admission`](src/restore-admission.ts) · [`restore-live`](src/restore-live.ts) · [`receiving-closure`](src/receiving-closure.ts)

Keep the restored instance isolated until its generation, erasure replay and custody evidence pass the admission checks. Follow the [database restore procedure](../../docs/operations/database-restore.md) for the wider deployment.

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

The isolated restore host uses native Access obligations and live subscriptions.
It inherits the fixed obligation feed from trusted Access unless an explicit feed is supplied.
The source cut and live subscription prove enrollment only. Check the actual receiving system
and physical isolation independently before admission.
[`restore-erasure-contract.test.ts`](test/restore-erasure-contract.test.ts) covers source identity, original progress,
crash recovery and writer fences; [`restore-live.test.ts`](test/restore-live.test.ts) covers native live enrollment and host feed binding.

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
The following additions use exact local keys and the existing original engines;
they do not scan retained obligations, restart a cursor or renew consent. Key
visits count repeated keyed reads/writes and FK checks. `restoreDatabaseWithin`
executes BEGIN + initial settings, settings before each body statement, and
settings + COMMIT: a body of n statements costs 2n+4 client statements. A
standalone query through it costs six. Failure adds at most one ROLLBACK per
opened transaction. Advisory locks/settings access no product table keys.

| Local entry | Key visits | Client SQL bound | Derivation |
| --- | ---: | ---: | --- |
| Begin receiving work | 5 | 18 | Root point 1 (six statements); advisory lock, exact restored generation 1, marked-image LIMIT1 1, work INSERT + erasure FK 2 (four body statements, twelve with wrapper); PLUS native registration at released Access home |
| Actual native terminal callback | 3 | 1, or 2 under restore wrapper | Exact erasure 1, latest work reverse PK 1, one work UPDATE 1; no reset or new native erasure algorithm |
| Record one SDK copy | 8 | 19 | Latest work point 1/six statements, then root 1, advisory lock, work/copy INSERT SELECT 2 + receipt INSERT/two-column work FK 2, exact reread 1 (four body statements/twelve with wrapper); PLUS one actual SDK fence PK read/one statement/one key. The FK is one composite-key lookup; total local visits seven plus the SDK key |
| Private receipt factory after begin | 12 | 20 | Exact work/erasure preflight 2/six statements, checking account/version/T before any native page; then five body statements: explicit settings, advisory lock, coverage 1, exact work/erasure 2 + marked-image LIMIT1 1 + exact replay/generation 2 + copy/consent absence prefixes 2 + coverage 1, then work UPDATE 1. Fourteen includes all transaction wrapper settings and controls. Every factory call first repeats begin receiving work (5 local keys/18 statements plus native registration 17 keys/9 statements), including historical obligations with no local work yet. Thus the complete Auth factory has 17 keys/38 client statements plus that native registration. If the preflight lacks a current native xid, one original native page and its existing producer fence run first, with their original separate bounds and no cursor reset; its receiving begin and terminal callback are additional, not included twice for free |
| Restored import addition | native invalidate + register | no added Auth SQL | Owner recovery and existing source floor/lineage validation precede control operations; exact database identity/generation must match verified inventory before the original import transaction |
| Restored replay addition | 1 + native invalidate + register | 6 added Auth statements | Exact original source tuple read through deadline wrapper before existing native replay; original replay/copy costs remain charged on every reached invocation |
| Live home addition | native invalidate + read-control | no added Auth SQL | One existing rotating home; quarantine commits before any original live enrollment |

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
