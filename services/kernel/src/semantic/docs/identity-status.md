# Reading identity status and recovering work

[Kernel Semantic](../README.md)

A point mapping, a verified effect and publication are separate observations. Use the original operation identity to resume work.

## Identity epoch status

The adopted receiving `IdentityEffect` alternative is implemented by the existing Store through
[the native receiving producer](../identity-receiving-effects.ts). Its closed receiving records
are declared in [identity-receiving-effects-types.ts](../identity-receiving-effects-types.ts).
[Receiving custody](identity-effects.md#receiving-effects-and-local-custody) binds the exact admitted
job/step/version/scope, Source incarnation/generation, owner epoch and OLD/NEW/first-apply/handoff effect.
Original structural and ordinary follow branches retain their semantics. The
[native Source seam](identity-effects.md#receiving-effect-interface-and-native-source-custody)
uses only the actual `library/native-source-custody.ts:createNativeLibrarySourceCustody` implementation and
its closed owner declarations. Capture is resumable; preparation re-resolves the completed native frontier and
takes a strict fresh hold. Admission revalidates that retained native hold on the actual receiving transaction,
including current owner/account fences, even if the live Source generation changed. Retained custody grants no
new Source observation or ordinary destination-disposition authority.
Effect/control/consumer records precede native hold release. Native acceptance and growth run after integration; declarations alone are not admission readiness.

`identityEpochStore.readMapping` is bound to the Library subject resolver. Revision-1 births store a self mapping in
their source command, including unnamed account-agent births. `stepIdentityEpochBootstrap(pool, partition)` exports
bounded native source pages and installs mappings only when their source transaction receipt is taken into control
custody. The resolver rechecks original and terminal visibility independently; mappings do not grant Access.

Before DBOS launch, the default Semantic WorkModule calls `installIdentityEpochBootstrap(pool)`. A one-time
READ COMMITTED installation transaction drains structural writers under relation locks, inspects all native
source relations and installs a deferred source-local birth guard. Its immutable cut survives interruption;
it is unavailable until a separate home-0 native command commits closure custody. The exported result contains
`mode`, `installationXid` and the actual committed `native` receipt. Restart verifies that custody and all
installed capture/birth guards without inspecting the source population again. Every subsequent birth must
commit revision 1 and exact self mapping/gate custody in the same native transaction, including account-agent
births. A legacy insert delayed across the cut cannot commit without that custody.

The installation check looks for a pending dirty head, retained bootstrap work or another direct
legacy witness first. Any such row requires the same complete topology walk. If those probes are
empty, the birth proof joins each subject to its exact first revision, mapping, home gate and owner.
A missing row fails the proof. Checking the transaction and custody fields after the unique key
lookups avoids an unbounded join between records that share only a route.

With no historical source, valid absence custody closes installation without exporting empty homes or
rewriting the legacy topology counter. Native birth mappings remain independently usable. Pending source keys
discover new dirty homes through the existing indexed dirty frontier, even if no bootstrap-home row exists yet.
Missing, interrupted or invalid installation custody never supplies absence readiness. Actual legacy sources
retain the complete 4096-home topology obligation, including empty homes, before structural cutover.

Native fixtures call `stepIdentityEpochBootstrapWork(pool)`; legacy default Semantic work batches at most
100 of those same bounded steps with eight released native-home pipelines during initial closure. One bounded
topology-home frontier command advances the cursor; one later local command takes at most 100 separately
verified native closure receipts. Four initial native wake events seed bounded chains. A batch continuation is
committed by its first actual source ACK, so successive batches use the existing source-home queue partitions
rather than serialize at topology home 0. The durable DBOS effect recovers a crash before that ACK. Dirty-home repair retains its
individual scheduler steps. For an installation with existing identities, all 4,096 homes, including empty
homes, retain their actual source export, receiving custody, source ACK and native closure. Native source changes retain dirty heads and wake the same scheduler.
Initially empty homes in that installation fuse local SQL statements while preserving three separate native commits and
the same retained page, receiving custody/basis and source closure. Interrupted stages recover through the
ordinary retained-page protocol. New dirty homes join the ordered repair cursor before it wraps to earlier work.
Fair home/target cursor rotation uses a short native transaction; it does not emit a domain event or advance
the partition log. The selected repair still runs its existing authorized native source operations.
`readIdentityEpochCutover(client)` observes valid native absence closure or retained full topology custody;
point mappings do not wait for a legacy sweep.
The shared relay refills completed worker slots from the current fixed-topology scan. Its normal concurrency and
poll interval stay unchanged; initial all-home closure no longer waits one poll for each four native homes.

Admission captures exact native input generations before effects, checks the 4096-original cap, and reserves P=1
at the local control home. Overlapping input claims are busy; a different job occupying that home is locally
unavailable. Disjoint homes retain independent progress. `identityJobPartition(job)` resolves routed job custody.
Search and Library participant completion is never inferred from a receipt locator or bootstrap exhaustion.
`prepareIdentityEpochAdmission(pool, authority, {intent, receipt})` double-collects released current input bases,
then commits the exact receipt/digest and pending job locator at the routed actor/account binding home, releases,
reserves the first ordered native control home, releases, and publishes the immutable accepted pointer at the
binding home. Explicit callers use `bindReceipt(pool, authority, input)`, `admit(tx, {...input, binding})`, then
`bindReceipt` to reconcile the first committed reservation. `findJob(tx, receipt, binding)` requires current
native authorization and an actual released proof; old signatures require genuine binding/job co-location.
Same-key changed intent conflicts across job homes. Failed provisional generations retain exact all-home close
custody before a later current-basis generation under the same public receipt/digest. `stepIdentityEpochAdmission(pool, job)` acquires one planned
home and reconciles its actual committed receipt into job custody. The default WorkModule runs that same step.
`cancelIdentityEpochAdmission(pool, job)` selects cancellation before admission; bounded steps close every planned
home, including uncertain or never-acquired homes, before releasing immutable input references. Delayed acquisition
checks an irreversible receiving fence. Cancellation needs no new slot; admitted jobs cannot be cancelled.
Output generation maintenance/retirement and the real mapping/Search/Library completion participants remain separate
producers. Successful public merge and account verification/reversal delivery are not established by a pending store job.

### Source-funded consumer maintenance

`withIdentitySourceConsumerMaintenance` creates one ephemeral frame for the complete History default-maintenance
callback. It binds the configured allocation to the actual Pool, deadline and async invocation, then invalidates the
frame in `finally`. Source read/work contexts accept optional `identityConsumerWork`; absent, forged, wrong-Pool,
expired and ended frames return pending before consumer Source I/O. Same-command verification obtains the live frame
from the command's Pool and deadline. The frame grants no Source, permission, erasure, receiving or cleanup authority.

NativeStepWork and Library WorkDimensions remain independent. Each directory child keeps the existing 100-row limit;
the parent native allocation funds the bounded read, current-cut verification, fixed Source control probes and cleanup.
The Library side uses the same `NativeCollectionWork` and its existing composition/SQL instrumentation for both the
effect page and receiving/seal checks. The owner's allowance is only a per-child ceiling; it never creates a second
ledger. Missing frame or unknown SQL footprint refuses before dispatch, and dispatched work is not refunded by
result row counts.

The deployment may override these bounded defaults with the exact `KERNEL_IDENTITY_SOURCE_MAINTENANCE_` keys:

| Key suffix                       | Default | Derivation                                                                                                           |
| -------------------------------- | ------: | -------------------------------------------------------------------------------------------------------------------- |
| `NATIVE_ROWS`                    |     236 | Two native child ceilings of 100, 32 fixed Source control touches and four same-command verification touches.        |
| `NATIVE_POINTS`                  |     236 | Same bounded point probes as the native row allocation.                                                              |
| `NATIVE_STATEMENTS`              |      70 | 18 directory read, 17 current-cut verify, 29 Source control/failure/cleanup, and six same-command verify statements. |
| `NATIVE_BYTES`                   |  270336 | 32 KiB Source controls, 8 KiB same-command verification and two 112 KiB native child reservations.                   |
| `NATIVE_ENGINE_REQUESTS`         |       0 | This path dispatches PostgreSQL work only.                                                                           |
| `LIBRARY_CANDIDATE_KEYS`         |       1 | The existing effect page requests one selection.                                                                     |
| `LIBRARY_IDENTITY_METADATA_ROWS` |       0 | No identity metadata sweep is dispatched by this path.                                                               |
| `LIBRARY_NATIVE_ROWS`            |    8192 | Existing bounded Collection Source row-work ceiling.                                                                 |
| `LIBRARY_NATIVE_POINTS`          |     128 | Existing bounded Collection Source point ceiling.                                                                    |
| `LIBRARY_WITNESS_KEYS`           |       1 | At most one selected effect is reconciled per invocation.                                                            |
| `LIBRARY_STATEMENTS`             |     128 | Existing bounded Collection Source statement ceiling.                                                                |
| `LIBRARY_BYTES`                  | 1048576 | Existing bounded Collection Source response ceiling.                                                                 |
| `LIBRARY_EMPTY_SEEKS`            |     128 | Statement-axis bound for Search/Library publication SQL; page-end/sealed-empty probes still use two seeks.           |

Configuration values must be canonical non-negative safe integers within the listed bounds. Zero is rejected for
required work; the zero defaults are limited to dimensions with no dispatch on this path.

## Admitted identity Source support

`identity-source-support.ts:createIdentitySourceSupportReader(config)` exports the closed
[request, record and page declarations](../identity-source-support-contract.ts). Configuration is exactly
`Parameters<PublicFilterSourceFactory>[0]`. `readPage` accepts the actual `IdentityJobRef`, FAA
`PublicFilterSourceDefinition`, opaque frontier/null, examined `inputLimit` and existing read context.
A record identifies the admitted original, its actual installed terminal and native projection page, or an
actually withheld null projection. Progress retains the native projection sub-frontier. Complete closes all
immutable input generations and their projection continuations; it grants no query permission or publication.

The reader walks the same `identity_epoch_input` generations and `identity_epoch_original` keyset as
`identityEpochStore.pageChanges`. It examines one original per step so even `inputLimit: 1` remains an upper
bound. Exhaustion requires an actual end-of-keyset read for every retained input, including destination/self and
unchanged originals. A current mapping supplies the terminal only after actual complete native mapping custody;
it never supplies population coverage. The scoped projection operation in `search-source.ts` uses current
anonymous original eligibility and the native Source's own Type, release, candidate, tuple, field, account and
related-item guards. Exact-job installed mappings become available only inside that asynchronous operation;
ordinary pending reads retain their existing behavior. Hidden originals cannot borrow visible terminal facts.

Fixed Search receiving declares the transitive Semantic Source, Access public-read and projection SQL with bounded
costs; each projection call advances one selected key through the sealed support frontier. Coordinator recovery
appends a deterministic segment for the same native job after terminal SDK failure, preserving its source cursor and
receipts.

Source and Access receiving statement costs are materialized through memoized first-use getters, preserving
the common inventory and production declaration without evaluating imported SQL values during module loading.

[The binding](../public-filter-source-binding.ts) resolves the registered Source and immutable definition.
[Admitted support](../identity-source-support.ts) uses [the public producer](../public-filter-source.ts).
Preserve the separate `subject-source-key-pages.ts` rebuild interface. Neither a history fold, sampled
scalar array nor caller-created registration can supply native binding and projection. Check those
and the actual admitted job before accepting support. No support page certifies Search writer drain,
participant receiving or control completion, identity publication or account erasure.

Native identity mapping resumes from its admitted original selector. Each accepted mapping row carries the
transaction ID of its actual native mapping commit. Receiving keeps one persisted page cursor, and terminal custody is
independently re-read after the committed transition.

Public COMPLETE output capture is implemented by
[identity-public-output-capture.ts](../identity-public-output-capture.ts), with literal work plans, immutable SQL
receipts and an additive migration. The [epoch contract](identity-output.md#public-output-capture-execution-and-composition)
records bounded continuation, current validation, persisted successor staging, native disposition, monotone
enrollment fencing and literal eight-axis composition. Unknown enrolled receiver/writer closure and admitted
Subject inverse removal remain precisely refusing and retained. Generic registered public Source capture remains a separate variant.
Verify composition with `test/semantic/identity-public-output-capture.test.ts`.
