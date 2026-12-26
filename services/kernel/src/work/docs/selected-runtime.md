# Register and recover a selected workflow step

[Kernel Work](../README.md)

[Selected execution](../application/selected-runtime.ts) admits work once. Preserve the original deadline and identity across native transactions, SDK replay and failure handling.

## Selected execution producer

[Library Members preparation](../../library/members-preparation-work.ts) registers a server-only
[Work step](../selected-runtime.ts) and consumes genuine selected invocations. Ordinary callers keep
their original enqueue. [History](../../history/docs/members.md#private-selected-operational-association)
checks the native Library episode and still refuses `complete` without final Source and physical authority.

Work's shared History module and receiving compatibility export come from `history/application/index.ts`;
`HistoryRegistry`, selected-runtime shapes and durable locator scopes come from `history/contract/index.ts`.
`work/adapters/history-store.ts` records a durable locator through the History facade, and
`composition/work-modules.ts` installs the same shared History module used by native composition. History is
installed before worker dispatch by server and worker startup and the shared runtime defaults; these entry changes preserve existing admitted Work
bounds.

The exact consumer ABI is `WorkContext.getSelectedRuntime?(): SelectedRuntime`, then
`registerMembersStep<R>(body: (invocation: SelectedInvocation, locator: SelectedLocator) => Promise<R>,
children?: SelectedChildren): (locator: SelectedLocator) => Promise<R>`. Registration must happen in trusted Work
composition before launch. The returned function is the actual registered `library.membersPreparation.step`.
The actual registered workflow remains `library.membersPreparation`. A locator contains `route`, `ownerAccountId`,
`collectionId`, `episodeId`; workflow names, deterministic IDs and `accounts:[owner]` carry no authority.

`SelectedInvocation` has one immutable `deadline`, `select(locator): Promise<SelectedEpisode>`,
`source<T>((deadline) => Promise<T>): Promise<T>`, and `apply(episode, body)` / `failure(episode, body)` returning
`Promise<SelectedOutcome>`. Each body receives the genuine `OperationalTransaction`; it returns
`{kind:'continue'|'failure'|'obsolete'|'complete', version:string, continuation?:string}`. The selected Members
producer declares its complete released Source child in `scope-members-source-declaration.ts`; the declaration
composes Library metadata, bounded Search work, repeated Collection source-state reads and the source transaction's
commit/rollback envelope. It permits dispatch only. The producer rechecks current Source, Scope, owner fence and
episode before applying exhaustion. A selected episode is opaque and private to its original invocation. Replay
exposes only its committed `result` data. It cannot restart Source or apply.

The useful-work sequence is `select` (native first transaction), `source` (after that transaction releases), `apply`
(second native transaction). A reached failed apply may use `failure` in a third transaction on the same deadline.
Terminal SDK release follows lifecycle close and drains useful operations first; it retains the original native
identity and owner binding and remains available after useful-work expiry. The complete Source child must be
declared before registration and must use its own authentic Source port with this absolute deadline.
`SelectedChildren.native` enumerates exact literal SQL, finite invocation-wide
multiplicity (1..64), and complete nine-field child costs; up to 64 distinct statements are supported. `source`
is a complete child cost including its reached cleanup. These declarations describe dispatch; they grant no
Source or user authority. Unknown SQL, unknown Source cost and repeated phases refuse before dispatch. Native SQL
cannot consume an exempt local string: local queries require the same private identity recorded by the executor.

The pinned SDK patch adds `DBOS.registerSelectedStep(func, config, lifecycle)` and `DBOS.getSelectedExecution()`;
`DBOSClient.selectedExecutionIdentity(selection,pool)`, `consumeSelectedExecutionAdmission(selection,pool)` and
`checkSelectedExecutionInTransaction(rawClient,pool,selection)`. The `SelectedExecution` type is opaque. Only the
private executor body site in `callStepFunctionAt`, after completed-output replay, constructs its value. It binds
the real function registration, actual owner token, committed workflow/input, function index, argument bytes,
private attempt generation, restore UUID and deadline. A completed step replay never opens the lifecycle. Calls
outside genuine selected execution supply no capability. All completion/error/abort paths revoke escaped values.
Work's private original pairs this issuance with the exact `createWorkClient(url,pool)` enrollment. Matching URLs,
a copied object, another client pool, sharded/dynamic homes and a structural query object are refused. The native
held check also requires the actual pg PoolClient enrolled in that Pool; operational.ts alone checks it out and
constructs/live-registers the transaction. No other-home checkout happens while that client is held.

The append-only SDK migration is `20261102110241_selected_step_execution`, after all existing migration positions.
It adds `selected_step_executions`, `select_step_execution`, `hold_selected_execution`,
`consume_selected_execution`, `release_selected_execution`, and ALWAYS admission-preservation guards. The lifecycle
sequence is issue, useful work, close and drain, then one terminal release for that issued identity. It refuses issue
after close and duplicate release. Useful selection, Source, apply, failure, and escaped handles remain revoked or
deadline-bound. Issuance locks restore domain SHARE, actual workflow status SHARE, permanent writer fence UPDATE, then completed output/input
and the selected attempt. Held validation uses domain SHARE -> status SHARE -> permanent fence UPDATE -> attempt
SHARE -> committed input SHARE, and compares the locked current records and registration/input bytes. Queue recovery/replacement changes `owner_xid` by updating status;
that update conflicts with SHARE until the operational COMMIT. Retirement's unchanged status-before-fence ordering
also conflicts with that lock. Restore's domain UPDATE conflicts with domain SHARE. Reissuance advances the selected
attempt and conflicts with its held SHARE. A second held validation occurs before each COMMIT. Existing permanent
writer-state APIs retain their original meaning and are not selected execution proof.

Before the first operational transaction, native `consume_selected_execution` commits a once-only admission bit.
It never refunds on rollback, recovery or uncertain commit. Recovered execution may reconcile an actual committed
Accounts result; a pending/missing association with a spent bit refuses. Reissuance cannot clear the bit. This
chooses safe poisoning over a new allowance when the preceding commit outcome cannot be established. The local
original starts at actual body execution with a fixed five-second deadline. Dispatch admits declared SQL and
multiplicity against that identity; it does not debit a remaining ledger. A selection claim identifies execution
and does not fund foreign work. No request capability, original deadline or postcommit transfer is reused or
renewed. In-process operations drain before SDK release, and no private live map or heap committed flag is
evidence of native COMMIT. The admission-consume query joins the same drain before it is awaited, so an early
body failure cannot release while that native operation is pending.

### Selected local declarations

Every row below also has `candidateKeys=identityMetadataRows=witnessKeys=engineRequests=0` and
`emptySeeks=nativePoints`. These are documented static LOCAL bounds, not whole Members, Source, Access or physical
prices, and not a prepaid remaining balance.

| Local dispatch                       | nativeRows | nativePoints | statements |   bytes |
| ------------------------------------ | ---------: | -----------: | ---------: | ------: |
| issue                                |          8 |            9 |          8 |   49152 |
| release                              |          2 |            2 |          2 |    4096 |
| durable consume                      |          9 |            9 |          8 |   24576 |
| continuation lookup/association      |         10 |           12 |          7 |   49152 |
| SDK enqueue with exact-input capture |         10 |           10 |          9 |   18432 |
| held native check                    |          7 |            7 |          6 |   24576 |
| operational controls/fences          |          7 |            3 |         12 |    1024 |
| reserved two rollbacks               |          0 |            0 |          2 |     128 |
| immutable original verification      |          5 |            5 |          5 | 2097152 |
| actual native tuple verification     |          4 |            4 |          3 | 6291456 |
| durable selection association        |          6 |            8 |          5 | 6291456 |
| conditional result                   |          2 |            4 |          2 |   49152 |

`SELECTED_LOCAL_DECLARATION` is issue + consume + enqueue + four continuation branches + three times
(controls + two held checks + original + two tuple verifications + association + result) + cleanup.
Its full axes in the order candidateKeys/nativeRows/identityMetadataRows/nativePoints/witnessKeys/statements/bytes/
emptySeeks/engineRequests are **0/195/0/204/0/187/63505792/204/0**. Disjoint cleanup is release + three two-rollback
partitions: **0/2/0/2/0/8/4480/2/0**. Three phases is an absolute bound, not three new grants. Child declarations
are copied and validated at registration. Dispatch checks exact SQL and finite multiplicity; foreign cost fields and
local sums remain descriptive ceilings and never become remaining dispatch authority. Missing foreign declarations
close their dispatch. Dispatch uses the documented static ceilings; it does not debit a ledger.

Rows/points include full-key probes, negative seeks, insert/conflict/update index operations and FK checks.
Statements count outer function calls and nested SQL, both transaction BEGINs, time/settings, partition/account
fences, held checks, final setting, COMMIT and the separately reserved time/native ROLLBACK paths. Catalog lookup
and exact Collection/episode locks are counted in tuple verification. Continuation includes SDK status/input,
its insert, both FKs and deferred parent result validation. Release includes its outer call and UPDATE; native
functions bound lock waits to 200 ms. Issuance includes bounded input (8192), registration projection (4096),
step arguments (4096) and their serialization. The original declaration allows its existing bounded 262144-byte
projection, <=196608-byte canonical binding and repeated validation/digest projections within 2 MiB. Tuple basis
is bounded by that same original input limit before projection; JSON escaping plus fixed scalars, checkpoint and
observation fit 2 MiB. Three copies (projection/serialization/comparison) give 6 MiB for each tuple/association
partition. These generous byte partitions include empty/replay/collision branches; they are not measurements.

The native fixture covers actual issuance, completed-step fork replay, real cross-Pool/copied-client rejection,
owner-update lock contention through sequential COMMIT/ROLLBACK, attempt replacement, restore, permanent spending
and escaped-capability rejection. Recheck issuance, native lock interaction, rollback and physical
growth against the installed SDK.

## Recovery limits

Changing incarnation or generation requires its own bounded repair and authentic cleanup authority.
Library runs [idle cleanup](../../library/members-preparation-work.ts) separately. Preserve selected
controls and associations across restore. These records cannot certify all-copy absence or physical
and retention completion. The selected Source body requires its declared bound and current Source,
Scope, owner and episode checks before applying exhaustion.

The selected execution port is defined by the pinned SDK with the repository patch applied. Its bindings live in
`dbos`, `dbos-executor`, `client`, `decorators`, `system_database`, `serialization` and the SDK migrations.

The native first-issuance `admission_generation=1` is immutable. Consume additionally requires that generation to
equal the actual current attempt. Thus interruption before the first consume also poisons foreign dispatch on
recovery, even if `admission_spent` is still false. Recovered attempts can only reconcile an already committed result.
A selected transaction handle is frozen, and a returning body must have reached a durable apply/failure result or
replayed result. Escaped or unawaited phases cannot turn an incomplete invocation into a completed SDK checkpoint.

Held validation also rereads the actual committed SDK input and status registration projection under native locks;
changed arguments/name/queue/creator/serialization refuse. These bytes remain immutable in the selected native row.
The interrupted-before-consume native retry fixture proves that an unspent bit cannot create a recovered grant.
