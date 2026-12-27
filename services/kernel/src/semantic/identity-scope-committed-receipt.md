# Committed identity scope receipts

`resolveCommittedIdentityScopeReceipt(pool, {locator, context})` resolves an exact
source/scope/registration/capture/revision in the admitted source home. It
returns `observed` evidence containing the actual `identity_epoch_native_commit`
partition, epoch, position and transaction ID. The receiving locator identifies
the local retained pre-arm projection by job, directory transaction, page and
ordinal. It is not verification of a foreign directory's current state.

Both calls accept `IdentityScopeCommittedContext`: the existing
`IdentitySourceConsumerMaintenanceContext`, or this admitted Library context:

```ts
type IdentityScopeCommittedKindContext = Readonly<{
  kind: 'collection-kind';
  tx: OperationalTransaction;
  preparation: CollectionKindPreparationLocator;
  work: NativeCollectionWork;
  deadline: number;
}>;

resolveCommittedIdentityScopeReceipt(
  pool: Pool,
  input: Readonly<{ locator: IdentityScopeCommittedLocator; context: IdentityScopeCommittedContext }>,
): Promise<IdentityScopeCommittedResolution>;

holdCommittedIdentityScopeReceipt(
  tx: CommandTransaction,
  pool: Pool,
  input: Readonly<{ evidence: IdentityScopeCommittedEvidence; context: IdentityScopeCommittedContext }>,
): Promise<IdentityScopeCommittedVerification>;

isHeldCommittedIdentityScopeReceipt(tx: CommandTransaction, value: unknown): boolean;
```

For Kind, Library must have called `bindCollectionKindPreparationStep(tx,
preparation, work)` and successfully `admitCollectionKindPreparationStep(tx,
preparation, work)` in that same operational transaction. The receipt producer
reads `currentCollectionKindInputAdmission` on every dispatch: exact Pool,
preparation, operational admission, Source identity, native capture and original
deadline must still match. The existing locator supplies the exact identity scope
observation and registration, plus the retained receiving locator and attempt for
a repair. These are locators, never substituted source-receipt native tuples.

Kind resolution uses `context.tx` without checkout. The caller returns the
observation from that home transaction and waits for its release before any foreign
work. For final hold, Library binds and admits the **same work object** in the
final Source home, with the unchanged `work.deadlineAt`; both the supplied `tx` and
`context.tx` must be that exact live transaction. A deadline extension or an escaped
admission refuses before IO. The producer directly reserves each existing literal
statement footprint on that ledger and settles the full bound on hit, miss or
failure. It creates no observer, child allowance, maintenance frame or publisher.
Returned work is cumulative: do not add it back into the original ledger.
Maintenance callers keep their existing released snapshot and accounting path.

`holdCommittedIdentityScopeReceipt(tx, pool, {evidence, context})` repeats resolution
under the supplied genuine command or admitted operational work-step transaction's
locks. It compares the exact native tuple, completion revision/version, source
generation and seal digest. It opens no connection. The locks survive through the
caller's commit or rollback. `isHeldCommittedIdentityScopeReceipt(tx, result)`
requires the private runtime association, the same live transaction and original
funding episode. Observations, copies, expired episodes and released results cannot
satisfy it. These operations are receipt production and currentness verification,
not permission, installed Kind/rating authority or five audience closures.

The supported sources are account-owned curated/private builtin Library captures.
The currentness query checks Collection incarnation/generation, account lifecycle,
both writer fences, owner epoch/movement, complete capture/frontier/native receipt,
committed unreleased registration hold, exact summary state and absence of active
attempts, consumer withdrawal fences and unresolved enrollment work. The verifier
holds the summary, partition, Collection, account, capture, receipt, hold and both
fences, plus every resolved association and native component, including the
initial capture-completion pair inside its bounded existence probe. All SQL stays
in that source home. Foreign receiving/capture work completes before the writer
takes its source-home transaction.

Locator validation uses the native UUID route and schema scalar domains before
routing or SQL admission. Invalid routes, owner epochs, oversized scope/source
values and noncanonical generations refuse as `source_binding` without IO or an
additional debit. This prevents malformed locators from throwing at the route
boundary or reaching PostgreSQL casts. It creates no source or permission evidence.

## Durable writer association

The forward migration adds only `identity_scope_native_association`, with primary
key `(partition_no,source_key,scope_id,registration,capture_id,revision,phase)`.
It stores the complete source identity and genuine native transaction, epoch,
position and purpose. Finish rows additionally retain job/epoch, attempt and
completion version. A foreign key resolves the native transaction in the same
partition. There is no migration backfill.

The exported internal writer operations are:

- `prepayIdentityScopeNativeAssociation(pool, deadline)` debits the genuine current
  private Source maintenance original before starting the narrow command. It returns
  an opaque one-command admission, never receipt evidence. The effective command
  deadline is the lesser of the supplied deadline and the immutable original.
- `bindIdentityScopeNativeAssociation(tx, admission)` checks that original's Pool,
  live async episode/deadline and the actual executor transaction. Reuse on a second
  transaction, a copied admission or an escaped callback refuses. Attributed
  commands refuse because their extra basis/receipt writes are outside this
  platform-command package.
- `recordIdentityScopeNativeAssociation(tx, admission, key, phase, binding?)` queues
  the existing executor native component and the association in that same command.
  Its return is the genuine additive closed `IDENTITY_SCOPE_NATIVE_ASSOCIATED`
  domain event. It is not a precommit receipt. Binding carries the exact job for
  completion work or dependency for enrollment work.

The insert locks the exact summary itself. It requires a real same-transaction
summary, completion or exact enrollment write. Finish additionally requires the
same-transaction finished attempt and complete sealed completion, exact capture,
attempt and revision. The executor's native callback precedes association insertion;
an original-liveness guard precedes that callback. The event, association and native
component commit atomically. Failure or expiry rolls them all back. No source
command position, newly read foreign receipt, summary `xmin` or hold `xmin` is used
to invent a native component. Matching transaction versions only validate already
retained native components.

Hooks are confined to registration, capture/enrollment progression, ready
advancement and finish/progress command results. A ready advancement now creates
its own actual registration-purpose native component. Unchanged registration and
ready replay use `noEffect`, retain the exact association and revalidate the
existing hold without rewriting it. Actual writes emit their association event;
they are never labeled `noEffect`. No Core/runner change or unrelated event is used.
The four reserved consumer accounting functions and scope types remain unchanged.

Initial resolution requires both the exact ready association and its preceding
complete capture association/native component. No repair job is fabricated. An
initial locator refuses if this registration has any retained receiving attempt.
Historical ready metadata without genuine associations stays unverified even after
read/replay. Completed repair resolution preserves the existing full-key durable
attempt/completion/native-finish binding, including transaction-version equality,
exact sealed source/scope/job, pre-arm transaction and prepared native component.
Those records already constitute a genuine repaired association; no backfill is
needed or performed. If the scope subsequently becomes ready, resolution also
requires its exact new ready association and returns that ready native component,
while retaining the actual completion revision/version/seal. Repair state itself
returns the actual finish component. Locked verification repeats all those checks.

## Literal local costs

All costs use the eight axes `(candidateKeys, identityMetadataRows, nativeRows,
nativePoints, witnessKeys, statements, bytes, emptySeeks)`. SQL hit, absence,
repeat and dispatched failure pay the same point bound. Unrelated registrations,
captures, revisions and jobs do not widen the keyed probes.

| Resolver operation                                  | Dimensions                |
| --------------------------------------------------- | ------------------------- |
| Current capture, released or locked                 | `(0,0,12,12,0,1,B+512,0)` |
| Ready association, released or locked               | `(0,0,7,7,0,1,B+512,0)`   |
| Exact completed repair, released or locked          | `(0,0,7,7,0,1,B+5120,0)`  |
| Released BEGIN, timeout SET, COMMIT, ROLLBACK, each | `(0,0,0,0,0,1,B,0)`       |
| Released checkout                                   | `(0,0,0,1,0,0,0,0)`       |
| Missing binding/source refusal before dispatch      | zero additional work      |

`B` is literal UTF-8 SQL plus serialized parameter-array bytes. Currentness has
nine keyed rows and three one-row absence probes. Ready has four keyed rows,
two exact capture-completion points and one attempt absence probe, prepaid even
when optional probes are skipped. Repair has six keyed rows and one partition
point; seal output is schema-bounded to 4096 bytes. Initial or repair-state released
resolution costs 19 rows, 20 points and six statements. Ready repaired resolution
costs 26 rows, 27 points and seven statements. Held verification costs the same
query rows/points without checkout or transaction controls. The existing
instrumenter reserves terminal alternatives before BEGIN and retains dispatched
charges on failure. Kind resolution and hold each cost 19 rows/points and two
statements for initial or repair state, or 26 rows/points and three statements for
ready repaired state, with the literal bytes above. They open no connection.
Caller transaction controls and Library admission remain the caller's responsibility.

`identityScopeNativeAssociationPrices` publishes additive writer bounds before IO:

| Added writer operation                                                                                | Dimensions                           |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Executor native insert, partition point plus component write                                          | `(0,0,2,2,0,1,S_native+320,0)`       |
| Association, including optional exact completion/attempt/forward points, conflict/write and native FK | `(0,0,8,8,0,1,S_association+6720,0)` |
| Event fence, partition update plus one outbox event                                                   | `(0,0,2,2,0,1,S_fence+2112,0)`       |
| Time point, checkout and seven control statements                                                     | `(0,0,1,2,0,7,C,0)`                  |

`S` is the corresponding imported SQL literal's byte length. Parameter/output
maxima are included explicitly. `C` is the literal time SQL, BEGIN, lock timeout,
two maximally bounded statement timeouts, COMMIT, ROLLBACK and a 128-byte scalar
parameter/output envelope. This fixed command package charges 13 rows, 14 points,
10 statements and the sum of those bytes on every admission, including unchanged
replay, refusal after admission, failure and rollback. Both terminal alternatives
remain charged. There is no success/absence refund, balance reset, new allowance,
configuration, independent parent or caller-provided callback authority. Each
released hook uses the existing single-command-attempt executor profile: a failed
fence or serialization conflict returns after rollback; it cannot start another
unfunded checkout or command before the admission is rebound. Existing
observation/foreign producer bodies keep their own original accounting; this
additive package cannot stand in for their whole-parent funding.

For stored curated enrollment, each Source command additionally binds its exact distinct original IDs
and registration to the admission. Its [callback probe](identity-scope-enrollment-written.sql) must find
every changed forward at the current transaction xmin before inserting the ordinary association. A
summary write alone cannot qualify. For B changed originals add 2B rows, B points, B possible misses,
one statement and the probe bytes plus 2048 bytes. One fresh turn after capture pays one register,
two Source and up to five independent directory command packages. Including both probes at width five
costs 122 points and 82 statements. Six would take 138 points against the usual 128.

[Enrollment body pricing](identity-scope-enrollment.ts) uses the current curated member ledger. The
ordered range pays its requested width, even on a short read. For a nonempty result the fixed part
covers two released read transactions and two Source heads and updates. Each admitted row funds
both mapping probes, membership, bridge, release and conflict checks, both consumer guards per
Source update, index and FK work, one subject role with erasure capture and the joined receipt read.
The per-row 24 statements include the two provenance callbacks and prearm insert. The 128 KiB
per row includes SQL, bindings, two scope copies and bounded receipt projections. At width five,
including the registration entry, this reserves 2,922 rows, 973 points and possible misses,
172 statements and 958,464 bytes before any replacement basis. Empty selection instead pays a
ready body and composes the actual hold separately. The adapter transfers this debit once on success
or failure. Maintenance packages remain independent and single-use.

Writer deadlines must be safe integer milliseconds within the original immutable
deadline. This also bounds the literal timeout representation charged above.

## Remaining foreign operands and verification

The writer and maintenance resolver use `identitySourceConsumerLibraryWork` from
the actual private Source maintenance frame; neither creates one. Kind resolve and
hold instead consume Library's admitted original through the context above. No
maintenance-only token is required for that path. A historical capture allowance or
an unbound work object cannot replace either admission. Commerce owns binding this
contract in `readCollectionKindWorkDefinition` and complete-definition dispatch;
the receipt is `observed.evidence.native`, pinned by the final held result.

Library alone owns positive `readLibraryScopeEffectsPage` and
`verifyLibraryScopeEffectsSeal`. Their current native bodies read the retained
sealed plan and exact native seal receipt. The final verifier also requires
`currentLibraryIdentityWork(tx)`: a repaired dispatch lacking that original
private binding continues to refuse. There is no unconditional positive seal
and this slice adds no replacement Library page/seal producer. Public population
and explicit public-output custody require their owners' native evidence and private admission;
this resolver continues to refuse those source kinds. Accounts owns origin/formula/
time and whole Kind composition, Content owns native tuple/disclosure, and Search
owns native population/custody. Local scope receipts supply none of those closures.

Original acceptance bytes are preserved. Appended native regressions cover funded
real initial registration, atomic event/native association, ready replay without
backfill, exact finish binding, ready advancement, native substitution, original
Pool/episode/deadline admission, rollback/expired callback, held-versus-released
currentness, capture-component lock retention, platform-only writer admission
and bounded revision growth. Source inspection and an authored regression do not
establish acceptance. Runtime, compiler, lint, build and native acceptance checks
are deferred under the code-only launch policy. Later Commerce/identity receivers
must exercise the contract in complete-definition dispatch with real native state.

`test/semantic/identity-kind-native-receipt.test.ts` exercises both initial and
repaired native writers, seeds the retained raw Kind input, and obtains real Core
and Library operational admission. It checks cumulative statement charging without
a maintenance context, unchanged deadline, refusal of a second ledger with the
same reservation ID, native completion/version/seal, no checkout, and lock lifetime
through commit/rollback. Closing the original also ends held evidence. Its seeded
Kind input supplies no audience proof or complete-definition acceptance.

Source material read includes current scope types and registration/advance/finish/
repair/revalidation bodies; identity epoch native writer/contract/schema and native
receipt reconcilers; Library custody and effects adapter; retained Kind scope,
evidence, catalogue and audience source; the full foreign operand disposition;
and both the Semantic native writer decision and Commerce regional consent. No
external reference project is prescribed for this surface.

The migration has its required `-- migrate:up` and forward-only `-- migrate:down`
blocks; existing migrations are unchanged by this continuation. The supported
foreground Kernel compiler can normalize this module's schema snapshot with
`bun run --cwd services/kernel typecheck --emit-schema=semantic` using its existing
placement and compiler database. Compiler success alone does not establish native
acceptance, source custody, a foreign dispatch grant or an audience closure.
