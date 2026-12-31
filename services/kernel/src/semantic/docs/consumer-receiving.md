# Original-funded consumer receiving

[Kernel Semantic](../README.md) · [Consumer custody](../identity-source-consumer-custody-contract.md)

This section controls consumer accounting and admission. The native Source locks and
[History handoff](consumer-history.md) retain their own authority and physical obligations.

The selected History route cannot use the independent configured Source admission.
The production receiving entry is:

```ts
withPrepaidIdentitySourceConsumerMaintenance<T>(
  deps: HistoryOriginalDependencies,
  parent: IdentityOriginalSourceContext,
  body: (funded: IdentitySourceConsumerMaintenanceContext) => Promise<T>,
): Promise<T>
```

Accounts calls it through its own prepaid History adapter **inside** the existing
`withIdentityOriginalSourceTransfer` callback. Source does not consume the original,
enter that transfer again, acquire a replacement job, or settle Account movement.
The installed producer owns immutable additive local/Source/Library/transfer partitions,
the pre-dispatch durable debit and eventual settlement. The local allocation is already
fully spent and cannot pay for either child.

`identityOriginalLibraryWork`, `currentIdentityOriginalTransfer` and
`identityOriginalRemainder` authenticate the private live grant, exact Pool/WorkClient/
registry, job, original identity, position object, native partition object, SAME Library
object and unchanged absolute five-second deadline. A private grant is one-shot within
Source, including callback failure. Copies of its opaque token, changed positions or
allocations, wrong dependencies, expired/ended/foreign async ancestry and nested receiving
refuse before IO. Copying context fields does not invent another private grant or capacity.

Each prepaid native reservation requires an explicit eight-axis declaration and calls
`reserveIdentityOriginalSourceWork` before IO. A five-axis legacy envelope is insufficient.
`IDENTITY_SOURCE_HISTORY_GUARD_DECLARATION` prices the installed standalone native guard:
0 candidates, 17 native rows, 0 identity metadata rows, 15 native points, 0 witnesses,
2 statements, 1 empty seek. Bytes include the exact SQL plus a worst-case JSON-escaped
2048-byte reference and 4096-byte expected address (six bytes per input byte, seven
array/string punctuation bytes) plus the existing 32768-byte result bound. Actual calls
charge their smaller actual serialized input size. No foreign History/SDK body inherits
these zeros or this price.

The producer's guarded Library object intentionally exposes no `withinAllowance` or
`close` method. `withNativeCollectionWorkAllowance` resolves an authentic receipt to its
existing private target solely to add the cumulative plan. All callbacks still receive
the exact producer object and its live checks. `bindNativeCollectionWorkLifetime` adds
Source callback lifetime to that target without replacing or closing it. Original
counters remain owned by Accounts. A Source end closes dispatch, not the counter snapshot;
independent non-History frames continue to close their own ledger. Receipt snapshots
precede child settlement; later counter changes cannot change a returned receipt.

Nested plans/instrumentation retain all ancestors. Escaped callbacks, held/query handles,
unreleased checkout/query methods and plans cannot dispatch after their Source or
ancestor callback ends. A manually held query retains its exact literal policy, admits
only one SQL dispatch covered by its full held vector, and cannot acquire a checkout. A failed plan
poisons the ledger. No helper refills work or extends the original deadline. The legacy
job-only receiving entry refuses because it has no delivered private child context.

`requireNativeCollectionFootprint` retains the Source parent's literal policy through
a producer's nested instrumentation. A permissive child cannot hide unknown SQL.
The current-dev dual COMMIT/ROLLBACK reservations and transaction-wrapper observation
remain: failed COMMIT retains its separately held ROLLBACK. Only undispatched controls
are cancelled. Failed/rejected/rolled-back transferred children retain their entire
prepaid partition, and dispatched SQL is charged before transport. Successful receipts
are snapshotted and validated before settlement; mutation cannot change the held
partition, reservation identity or receipt counters. Pool and Core transaction identity
are unchanged. This accounting is not currentness, discharge or physical proof.

A manually metered custody query suppresses observation only when the active observer
belongs to that same ledger. A local custody cap cannot hide dispatch from an enclosing
Source ledger; that enclosing observer still charges its literal footprint. This also
applies when the local cap has more spare work than the original planned remainder.

## Literal Source-side eight-axis costs

The exported `scopeConsumerFootprint` recognizes exact imported SQL or an exact literal,
not a query name, comment, prefix or arbitrary producer declaration. For the following
local SQL, candidateKeys=0 (no candidate enumeration), identityMetadataRows=0 (no
Semantic basis sweep), and witnessKeys=0 (no listing-witness expansion). Native rows
and points count admitted indexed work, including joins and constraints; they never
use returned rowCount or engine MVCC work. Engine requests are separately zero and
nonzero engine reservations are refused. Each read reserves one emptySeek, including
an expected successful zero; controls and the native commit INSERT reserve zero.
Bytes are exactly the SQL UTF-8 bytes plus serialized parameter bytes plus the stated
bounded result envelope. Repeated invocations repeat the whole declaration.

| Exact SQL                                                      | nativeRows | nativePoints | statements |            Result bytes | emptySeeks |
| -------------------------------------------------------------- | ---------: | -----------: | ---------: | ----------------------: | ---------: |
| scoped consumer work/current                                   |          7 |            7 |          1 | closed projection below |          1 |
| scoped consumer receipt                                        |          3 |            3 |          1 |                    2048 |          1 |
| scoped conflict/native, partition read, no-effect fence        |          1 |            1 |          1 |                    1024 |          1 |
| command time                                                   |          0 |            0 |          1 |                     128 |          0 |
| native commit INSERT/partition SELECT                          |          2 |            2 |          1 |                     128 |          0 |
| consumer fence INSERT, two FK probes, deferred seven-key fence |         10 |           10 |          4 |                       0 |          1 |
| receiving selection/native commit                              |          2 |            2 |          1 |                     128 |          1 |
| receiving lookup, including effect commit and exact step       |          7 |            7 |          1 |                    8192 |          1 |
| receiving plan/current commit/partition                        |          3 |            3 |          1 |                    6144 |          1 |
| exact receiving gate or expected-effect receipt                |          1 |            1 |          1 |                     128 |          1 |
| exact receiving custody/native commit                          |          2 |            2 |          1 |                     128 |          1 |
| BEGIN, settings, COMMIT, ROLLBACK                              |          0 |            0 |          1 |                       0 |          0 |

For receiving lookup, binding is limited to 4096 bytes, the actual writer constructs
plan/source-hold as fixed native receipt locators, and the effect frontier is limited
to 2048 bytes. It is not a reservation for arbitrary source payloads. The successful
new Source fence path, excluding its independent Library verifier and enclosing
command, reaches current + receipt + conflict + native SELECT + native INSERT +
native SELECT + fence INSERT: 25 rows, 25 points, 10 statements, 11392 result bytes,
6 emptySeeks, plus each literal's actual SQL/parameter bytes; its other three axes
are explicitly zero as classified above. Replay reaches current + receipt: 10 rows,
10 points, 2 statements, 8192 result bytes, 2 emptySeeks, plus SQL/parameters.

The released planning command reserves checkout (one nativePoint), BEGIN, timeout,
consumer-work and both terminal alternatives: 7 rows, 8 points, at most 5 dispatched
statements including failed COMMIT followed by ROLLBACK, one emptySeek, the closed work/current result
projection plus the five actual SQL/parameter bounds. This is a local term, not a page or
parent price. Nested native Source hold/release, role/outbox expansion, whole History
and real Library planner/verifier statements require their complete owner declarations;
unknown or incompletely bounded literals stay undefined before dispatch. In particular
the installed positive Library page/verifier does not supply this consumer with a
compatible complete literal declaration. `identity-native-planner-read` remains
refused; Source cannot adopt its permissive normalized-SQL classifier.

## Disjoint whole-parent composition and remaining operands

`composeIdentitySourceOriginalCosts` is arithmetic for adoption, never an
admission or funding parameter. It requires all eight explicit axes for every part,
rejects legacy five-vector substitution/overflow, and returns total=null with named
missing terms. A `total:null` disposition is never a successful installed declaration.
`composeIdentitySourceReachedCosts` additionally requires each named subdeclaration's
positive bounded invocation count and separate zero engine-request declaration. It
checks overflow before returning a complete eight-axis sum; missing children return
only `state:missing` with exact term names.

`readIdentitySourceOriginalCostDisposition()` publishes the callable local footprint
and guard declarations, the installed Accounts local/transfer-control operands,
the installed `IDENTITY_HISTORY_ORIGINAL_SOURCE_DECLARATION` (Source-owned schedule ×
local reads/controls/mutation bodies, directory plan, receiving selection/reconcile/command,
commit/role, binding-cut and accepted-account receiver), History's typed
`IDENTITY_HISTORY_ACCOUNTS_DECLARATION` getter with numeric reached multiplicities,
and the reached owner children: Access original-source, Mapping/Search/Library
participant reconcile, binding consumer work, Library `revalidateHold`, and Core's
`event-callback-source-association` executor. Fixture parent permissions
install as trusted grant rows rather than the grant command, because platform.governance
reach now requires `gate:any` on the acting token. Whole-parent admission follows those
installed declarations; independent receiving/accounting remains installed.

The whole parent before first discovery/control IO is exactly:

    AccountsLocalControl + SourceHistoryNativeAllReachedCalls
      + LibraryAllReachedCalls + AdditionalOriginalTransferControl

The retained Accounts declaration has these explicit local terms, in the order
candidateKeys/nativeRows/identityMetadataRows/nativePoints/witnessKeys/statements/
bytes/emptySeeks:

| Original local term              | Eight-axis declaration                |
| -------------------------------- | ------------------------------------- |
| selection                        | 0 / 10 / 0 / 8 / 0 / 15 / 10816 / 5   |
| validation                       | 0 / 7 / 0 / 5 / 0 / 12 / 6656 / 4     |
| settlement                       | 0 / 6 / 0 / 4 / 0 / 11 / 2304 / 1     |
| selected local alternatives      | 0 / 63 / 0 / 56 / 0 / 41 / 17152 / 10 |
| complete prepaid local allowance | 0 / 86 / 0 / 73 / 0 / 79 / 36928 / 20 |

These are body-derived local declarations, not spare funds. All eight native child
axes remain mandatory; native five-axis envelopes cannot implicitly supply the missing
classification. The existing History envelope 11588/9856/2731/6843136/0 is a separate
conditional native term and excludes initial staging/current verification and the
additional inventory/receiving call sites. Each actual H=377/293/57/507904/0, G=92/87/
11/40960/0, A=9/9/9/0/0, Source verify=100/100/22/139264/0 and Account verify=64/64/
15/65536/0 repeats at its real caller; included children are not added twice.
The two command/root prefixes, original-source/accepted/stage reads, released point
and inventory, receiving probes, copy lookup, current cut, up to three current copies,
SDK obligation, q<=2/c<=64 outbox expansions, recovery transitions and role mutations
remain the actual owner's independent reached terms. Their local controls do not
fund Source or Library. No single cached receiving probe replaces them.

Accounts' additive allocation/control/private grant and fixed child integration are
installed. History composition binds `IDENTITY_HISTORY_ACCOUNTS_DECLARATION` as a getter
and Access original-work reads the installed Source child. A complete numeric parent
sums Access original-source, Mapping/Search/Library participant reconcile, Library
hold, binding consumer and Core's event-callback-source-association profile from
those owners' installed declarations. Search recovery enrollment and the
physical owner's receiving/writer closure remain independent foreign prerequisites.
Source cannot classify invented foreign SQL, promote null to a grant, or count an absent
declaration as successful zero child work. The exact local formulas above are the available
composition, not an assertion of complete-parent sufficiency.

All existing native and Library defaults/ceilings remain unchanged, including the
100-row/200-point/36-statement/229376-byte directory envelope and its smaller split
children and configured limits. Old 577/577/173/630784 is not the whole parent. Same-home
Library verification remains mandatory on every page AND inside the exhausted-page
fence, even for zero effects. A changed seal restarts the checkpoint, never reuses
an earlier checked prefix. Final Source discharge/transfer, Account reversal receiver,
History generation-1 readiness versus generation-2 closure, same configured Pool/held
locks through receiving COMMIT, SDK permanent non-revival, root and all physical
copies remain independent requirements.

## Selected original: one irreversible custody advancement

The authentic receiver and whole-parent admission remain separate. Inside the
installed Accounts transfer, `claimIdentitySourceCustodyAdvancement` consumes one
private in-memory step bound to the genuine original, immutable job/position,
Account barrier, configured Pool, exact Library object and original deadline.
Accounts has already durably committed `child_entered` on its spent original
before that grant exists. This closes process restart and new-callback replay;
the Source claim closes sequential/concurrent public attempts inside the callback.
No Source durable ledger, caller UUID, environment option or refreshed deadline is
introduced. An unavailable answer, failure or rollback never cancels the claim.
The ordinary independent maintenance entry retains its configured behavior.

`IDENTITY_SOURCE_ORIGINAL_SCHEDULE` exposes the executable closed operation names.
One directory item and one effect page use limit one. The Library maxima, in the
owner's field order, are:

| discovery | plannerSteps | effectPages | currentVerifications | exhaustedPageRechecks | finalFences |
| --------- | ------------ | ----------- | -------------------- | --------------------- | ----------- |
| 0         | 0            | 1           | 1                    | 1                     | 0           |

`claimIdentitySourceLibraryCall` and `claimIdentitySourceScheduledCall` spend the
operation slot before awaiting. Zero entries cannot dispatch. The exhausted-page
recheck is the existing second verifier inside the Source fence, including empty
pages; it is never a third Library final-fence call. There is no inline plan repair,
discovery or ordinary Library finishScope on this selected route. A pending plan
stays pending. Exhausted receiving uses the installed single-source-fence profile
with both current checks in the same genuine transaction; a released currentness
read cannot stand in for that fence.
`identitySourceConsumerScheduleReceipt` returns an immutable counter snapshot,
which supplies neither admission nor a claim.

The prepaid page adapter resolves only the installed
`readLibraryScopeEffectsPageWithWork(pool, input, work)` entry, passes the exact
Accounts-owned `identityOriginalLibraryWork` object, and requires its installed
whole-child declaration. It rejects limit changes, replaced ledger identity,
changed deadline and noncumulative receipts. It never calls the ordinary entry
that constructs its own ledger. Missing entry/declaration is a named pre-IO gap.
The strict ancestor literal policy remains mandatory; a permissive normalized-SQL
producer callback cannot hide foreign or unknown SQL. This snapshot has positive
native Library execution but lacks that same-work entry and whole-child quote.

## Local literal components and genuine Core dispatch

`IDENTITY_SOURCE_LOCAL_SQL` and `IDENTITY_SOURCE_LOCAL_READ_DECLARATIONS` publish
closed literal bodies, exact maximum operands and full projected-result bounds.
`identitySourceCustodyFootprint` recognizes byte-for-byte literals with validated
positional arguments. It rejects comments, extra operands and the ordinary
unbounded published-job SQL. The selected accepted-claim query compares the exact
closed receipt in PostgreSQL and projects no arbitrary intent or source array.
Selected claim and publication literals explicitly bound scope_digest to 128 bytes
before projection. No truncation, schema change or foreign producer edit occurs.

Every local read declares candidateKeys=identityMetadataRows=witnessKeys=0 because
these bodies perform fixed native key joins, with no candidate enumeration, basis
metadata sweep or witness expansion. engineRequests is separately zero. The other
axes are:

| Local read                | nativeRows | nativePoints | statements | emptySeeks | bytes                                                                         |
| ------------------------- | ---------- | ------------ | ---------- | ---------- | ----------------------------------------------------------------------------- |
| retained custody          | 6          | 6            | 1          | 1          | UTF8(literal) + bounded 13 binds + five-scalar result                         |
| latest progress           | 3          | 3            | 1          | 1          | UTF8(literal) + bounded two binds + scalar result + 2048-byte cursor JSON     |
| selected accepted binding | 5          | 5            | 1          | 1          | UTF8(literal) + bounded six binds + generation/digest/home/transaction result |
| selected published state  | 4          | 4            | 1          | 1          | UTF8(literal) + bounded three binds + bounded digest result                   |

The scoped work/current result bound is the UTF8 JSON projection of two
19-digit bigint strings, a 256-byte generation, a null seal placeholder, plus
5*256 bytes of generation escaping and 4096 bytes of actual native seal. This
replaces the historical rounded 6144-byte result estimate.

The actual SQL includes locks, while reads fire no write/FK triggers. The key paths
are respectively custody/current-binding/claim/claim-commit/source-commit/partition;
latest custody sequence/source-commit/partition; accepted binding/claim/claim-commit/
admission/partition; and job/admission/partition/control. Bounds include failed
indexed seeks. UTF8 binds use the actual immutable serialized values at dispatch;
declarations include maximum text escaping. The original Source history authority
function separately publishes its fifteen indexed inputs, two statements, outer
result and closed native JSON construction, including bounded receipt/timestamp/
bigints. Its prepaid bytes use that actual projection instead of the old 32768
independent envelope. Repeated authority/handoff entries have closed schedule slots.

`IDENTITY_SOURCE_LOCAL_MUTATION_COMPONENTS` publishes only the disjoint INSERT
body work and names every FK/default/trigger child still requiring composition.
The two custody FKs and three terminal FKs are exact schema keys, not fabricated
zero-byte successful subdeclarations. Default erasure sequence, deferred erasure
capture, terminal binding fence, native source association, role/outbox and event
work stay separate reached terms. `IDENTITY_SOURCE_LOCAL_CALLS` names the local
read/mutation repetitions and foreign children of each real Source operation;
none is a successful whole command by itself.

`withIdentitySourceNoEffectCommand` supplies the genuine private grant to Core's
installed `withCommandDispatchLifetime`, with synchronous authentication and the
unchanged Pool/deadline. Core atomically reserves effect plus disjoint cleanup
from the SAME Source native partition before checkout. In the eight-axis field
order, the delivered total is:

    0 / 2 / 0 / 1 / 0 / 8 / 169 / 1 ; engineRequests=0

This includes the held ROLLBACK after failed COMMIT and is not added to the old
historical command aggregate. Source body SQL reserves its own complete literal
price before IO. Library bodies use the original Library object; the Core controls
are outside that Library observer. Scope admission similarly charges the exact
consumer-work literal on Source and returns the unchanged Library remainder.

Compatible retained discovery, accepted binding, bounded publication, progress
and currentness commands use this real adapter. Exhausted receiving instead binds
the actual single-source-fence profile to the same private original and immutable
barrier account, reserving its complete effect plus cleanup from Source. Its native
body SQL is charged separately on Source; both Library checks use the exact Library
ledger, and SEMANTIC_ERASURE_CHECKPOINT is preserved. Preparation, checkpoint and
finalization dispatch Core's `event-callback-source-association` profile: the same
progress event plus at most two callbacks for the optional Account finalizer and
the Source association. Source reserves the role declaration, both receipts and
the selected mutation body together before registering the association callback.
The Accounts inventory has at most one subject, actor and editor. Count the origin
setting result and three role keys. The role statements use 268 SQL bytes, 233
serialized bind bytes and a 55-byte result at the largest input. The receipt
statement costs three native rows and three points (one owner and two insert keys),
one statement and 573 bytes (517 SQL and 56 maximum serialized bind bytes).
Candidate keys, identity metadata, witness keys, empty seeks and engine requests
are zero. Each of the three scheduled calls has its own role and receipt terms,
including finish. The native title-input trigger and deferred Source custody
validation remain database work outside this disjoint body price.
History record-sources stay refused. Intermediate compatible
currentness can run without publishing a fence or advancing a checkpoint. Positive
receiving-selection hold/reconcile charges the Library `revalidateHold` declaration
and the Source selection/reconcile terms before dispatch.

`readIdentitySourceOriginalCostDisposition` now reports immutable local reads,
mutation components, closed callsites/schedule, actual Core controls, actual
installed History local/SDK components when present, and actual callable/declaration
presence independently. Whole composition still requires every reached History
caller's enforced multiplicities, bindings, original Account reader/technical and
reversal children, native directory and receiving/native-hold declarations, Library
same-work literal composition and wider Core executor profiles. The installed
History private callback/command adapter and Library selected declaration resolve
those specific operands. Whole-parent completeness follows the reached owner declarations, never
getter presence alone. Accounts' fully spent local allowance is not reused.

Original-source native cases install Search and Library participants, then run Accounts
verify/unverify through `mergeVerifiedAgent` so publication and participant receipts exist before
original-funded prepare/checkpoint/finish. The independent Library emptySeeks ceiling is 128 so
coordinator-wrapped Search publication can fund readJob and participant SQL. Admission-only cases
keep `prepareAdmission`. Library cutover Access retains `collection:delete` and
`library.collection` owner/type metadata.

The additional fixture cases cover genuine one-original/two-attempt/overlap/reentry,
unavailable/failure and real Core rollback, exact counter/ledger/deadline behavior,
zero/one-effect verifier guard arithmetic, strict literal rejection and disjoint
component/profile disposition. Guard arithmetic deliberately does not manufacture a
native seal.
