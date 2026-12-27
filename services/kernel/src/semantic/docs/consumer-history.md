# Native History guard and dispatch accounting

[Kernel Semantic](../README.md) · [Consumer custody](../identity-source-consumer-custody-contract.md)

## Original Source interface for the History native guard

The Source owner now exports the following implemented default composition, with no
injectable producer, proof setter, alternate ledger or foreign-table mutation:

```ts
lockIdentitySourceHistoryAuthority(tx, reference, expectedAuthority = null)
  : Promise<IdentitySourceHistoryAuthority | null>;
lockIdentitySourceHistoryHandoff(tx, stage, receivingBinding, expectedWriter,
  phase: 'readiness' | 'closure', actualSDKClient)
  : Promise<IdentitySourceHistoryHandoffResult>;
```

The first operation resolves and locks original authority through
`semantic.lock_identity_source_history_handoff(reference jsonb, expected jsonb)`.
The second re-runs the real History stage verifier (including its original Account
source, association, erasure barrier and opaque Source proof), checks the actual
receiving binding, resolves original Source authority and invokes Work's supported
`lockSdkWorkflowWriterState` on the **same command**. It uses the existing live
maintenance frame. It opens no checkout, dispatches no SDK retirement and performs
no History write. Generation 1 is technical readiness serialization; generation 2
requires the exact actual closure. Neither result establishes History readiness,
physical absence or receiving-copy closure.

`IdentitySourceHistoryAuthority` is a persistable **address**, not a certificate.
It includes the original custody key and terminal sequence, exact reference, actual
replay/undo/restore generations, disposition, original terminal native commit and
technical receiving commit, if any. Bigint fields are decimal strings. The
address is reconstructed from native columns and the actual claim receipt; extra
caller JSON is not copied into it. Barrier time uses the native timestamp text.
History's installed native guard resolves this address with `expected` on every transition;
an equal JSON value, a released successful call or a copied terminal is insufficient.
It must independently revalidate its own association, receiving identity and physical
roles, current erasure barrier, native Source/Account prerequisites and actual SDK
state. The returned `guarded` value describes locks held by the current command;
it is not itself a durable SDK-bound readiness or closure record.

### Native serialization and supported physical placement

The function uses the original accepted binding's immutable terminal pointer, not a
latest-receipt scan. It joins the original enrolled custody and terminal, exact live
claim/claim commit, original admission and undo native commits, both original
`erasure_source_commit` records, current partition, both native roles and both
physical erasure locators. The existing terminal-binding trigger must be installed
and enabled. The forward migration also fixes the existing terminal matcher to
select discharged for a subject and transferred for other roles; its previous
transferred-only predicate made genuine subject verification impossible. The Source
caller still invokes actual Account settlement verification before this matcher.
No historical migration, Account verifier or native provenance condition is removed.
Original transaction `xmin` provenance is required. All joined native
owner rows are locked through commit; the binding is locked for update. There is no
new trigger dispatch, write, receipt registry or coordinator. Missing evidence returns
null. The existing Source role rules remain: subject discharge and non-subject
requester/decider transfer with the actual technical receiver.
Account reversal settlement and technical-custody verification remain separate real
owner checks performed by the existing verifier.

Only genuine Source home **0**, erasure-barrier home **0**, receiving home **0**, and
the actual SDK client's identical configured Pool are supported. Work establishes
that pool identity in its existing worker composition. A separate client Pool,
matching database URL, colocated tables or another partition in the same database
does not establish this relationship. Source outside home 0 and moved/cross-database
Source stay pending. No cross-home transaction or durable atomic bridge is assumed.

Within this placement, the original Source binding lock serializes against undo and
terminal-pointer changes; retained/terminal immutable rows and enrollment cannot be
replaced through ordinary writes. The partition lock serializes with epoch changes;
source, owner, admission, undo and terminal restore epochs must all match its current
active, unmoved epoch. A changed replay, undo or restore generation cannot match the
stored address. Work's actual same-command domain/fence locks serialize against its
writer transition and supported restore-domain rotation. A later consumer must repeat
both native checks: Source authority contains no SDK observation and cannot keep a
released SDK lock alive.

The SDK's supported offline restore preserves permanent current fences and rotates
its native restore domain before work resumes. A rollback that discards those fences
is unsupported by that owner. This Source function likewise does not establish safety
for replacement of current Source custody/partition fences by an old backup. Missing
Source restore discipline, a missing original role/locator, discarded native custody
or independently restored homes must remain pending. No UUID or copied receipt
repairs that absence. These relationships are source-level locking arguments; native
concurrency/restore verification remains deferred.

### Exact bounded Source dispatches

Every entry reserves before dispatch from the existing live frame. Reservations are
never refunded after a miss, stale check, pool refusal, SQL error or failed SDK lock.
Malformed/home-incompatible inputs refuse before dispatch. Insufficient funding leaves
that operation undispatched; earlier reservations remain spent. Retries and repeated
checks charge again. SQL/serialization failures propagate for whole-command rollback.
There is no cached positive verdict, second frame, local ledger or engine request.

| One dispatch / allowance                                                    |    Rows |  Points | Statements |      Bytes | Engine |
| --------------------------------------------------------------------------- | ------: | ------: | ---------: | ---------: | -----: |
| New native Source guard                                                     |      17 |      15 |          2 |      32768 |      0 |
| History-only source/association recheck                                     |      32 |      32 |          8 |     131072 |      0 |
| Complete Source proof verification, independently reserved at its own entry |     100 |     100 |         22 |     139264 |      0 |
| Existing subject Account verification, independently reserved               |      64 |      64 |         15 |      65536 |      0 |
| Real receiving binding, including native mapping, roles and barrier         |     160 |      80 |          6 |     131072 |      0 |
| Work current same-command lock                                              |       4 |       2 |          4 |       8192 |      0 |
| **One complete new composed call, conservative subject maximum**            | **377** | **293** |     **57** | **507904** |  **0** |
| Work released observation, separately dispatched by its owner               |       3 |       2 |          1 |       8192 |      0 |

The native guard's fifteen keyed inputs include the installed trigger catalogue row;
its seventeen rows include the native and outer result. Two statements cover the
outer SELECT and joined native SELECT. PL/pgSQL comparisons and RETURN contain no
SQL and a read fires no row trigger. Reference and expected-address inputs are capped
at 2048 and 4096 bytes before dispatch and checked again natively. The row locks do
not enqueue work or dispatch nested owner writers. When called directly by a
native History guard, the Source function's nested body is 16/15/1/32768/0; the
standalone 17/15/2 allowance additionally counts its outer SELECT/result. History
must separately charge its own outer statement and native trigger work.

The History-only part of the recheck covers the barrier, Account row, original intent/partition,
optional technical-source fallback (technical source/partition/History domain),
accepted binding validation and its native joins, at most two physical technical roles,
and original History source/partition/domain association, including its input CTE.
That part allows eight statements for both original and fallback branches, with 32
bounded input/result rows and points. The existing Source verifier additionally reads
custody (7 input/result rows), accepted claim with its parameter CTE (7), continuation
including its subquery (5), current consumer claim with its CTE and nested native
trigger lookup (12), original Account source including technical fallback (20),
terminal match including its outer SELECT, nested hook and native joined SELECT (8),
and technical receiver/accepted binding/physical roles (15). Those are at most 74 rows
and 16 statements. The nested Source allowance rounds 74 rows to 96 rows/96 points/16 statements,
with sixteen Source projections of at most 8192 bytes (131072). Account identity
admission captures only its at-most-two closed endpoint records, not group membership.
`IDENTITY_SOURCE_CONSUMER_VERIFY_COST` combines that allowance with the prior
4/4/6/8192 reservation: **100/100/22/139264/0**, reserved at the entry to
`verifyIdentitySourceConsumerCustody` before any SQL, including a rejected opaque
proof. This is essential for initial History verification and Source post-commit
reconstruction, which do not enter the H wrapper. The H wrapper now reserves only
32/32/8/131072 for its History-owned work. Their combined charge is unchanged;
subject Account verification still reserves 64/64/15/65536 separately in its owner.
No previously spent charge is refunded or reallocated at runtime.
The receiving allowance covers three mapping/current-partition/domain statements,
one mapping/history-work join, the native locator read capped at 65 rows (including
its refusal sentinel), and one barrier statement. Counting 72 keyed input rows plus
71 returned rows gives 143 rows; 160 rows and 80 points conservatively cover them,
with six statements and bounded original association/role projections. Native JSON
contains only the owner's bounded reference, generations and locators, not payload.

### Installed History consumer and positive preflight

The original consumer is installed. Its exact call is
`lockAgentIdentityHistoryHandoff(tx, actualClient, stage, binding, writer, phase)`,
which invokes the unchanged Source export above. Its structural port accepts the
Source result, including the address's decimal bigint fields; the additional
Source `phase` field requires no adapter. The native function has exactly the
`(reference jsonb, expected jsonb)` signature used by
`core.check_agent_identity_history`. No second producer or Source operation is needed.

A supported positive handoff requires all of the following actual owner state:

1. The original native Account receipt, exact source tuple/digest and enrolled roles,
   accepted live claim/job, original admission/undo commits, current replay/undo/restore
   generations, and native retained/terminal Source enrollment must match. A subject
   needs actual discharged custody and a current Account reversal-settlement proof;
   a requester/decider needs transferred custody and the actual technical receiver.
   The terminal is produced only after the exhaustive original directory cut and
   durable scoped consumer fences, including the real Library seal where required.
2. The actual immutable History source association, receiving identity, role union,
   request digest, partition/domain generation and current erasure barrier must agree.
   Original source, barrier and receiver are all home 0, and the SDK client uses the
   actual same configured Pool. Matching URLs or table placement do not suffice.
3. Readiness uses actual SDK generation 1 with null closure fields under the current
   restore-domain/fence locks. History persists the returned Source address and
   binding/writer on its original association; its ALWAYS guards resolve the native
   Source function and SDK check again while setting its separate real work readiness.
   Locks last through that command's COMMIT. Technical generation 1 alone is not readiness.
4. Only committed readiness permits the one released bounded SDK retirement attempt.
   The next Source command re-enters the same producer with exact actual generation 2,
   closure UUID/time and the original readiness restore domain. History persists
   closure only under its native guard. Permanent SDK fences survive execution deletion.
5. Preparation, retirement, physical selection, absence and locator minimization each
   re-enter current Source/SDK authority. Two independent eight-table inspections and
   exact bounded SDK deletion remain necessary. Later receiving checks the actual
   selected job/cursor/barrier, re-enters Source/SDK twice, and writes the native proof
   and cursor in one receiving COMMIT. The native receiving guard repeats Source/SDK,
   original association/roles, physical absence and minimized-locator checks.

The [shared Core baseline](../../../db/migrations/)
persists authority on the original `agent_identity_work` association, rather than
creating a new ledger. It installs `core.check_agent_identity_history` and the native
readiness/closure/work/locator/receiving guards. The production call sites are
`agent-identity-sdk-fence.ts`, `agent-identity-retirement.ts`, `durable.ts`, `receiving.ts`
and `access/shared-history.ts`. A later native call with `expected` must reconstruct
exactly the stored Source address. Changed Source generations or supported SDK restore
rotation cannot revive a previous stage. Unsupported replacement of current Source
custody or permanent SDK fences by an old backup remains closed; no cross-home
atomicity is asserted. Source authority, genuine History readiness and physical
absence are separate facts throughout the sequence.

### Literal dispatch identities and failure prefixes

The Source native outer statement is exactly:

```sql
SELECT semantic.lock_identity_source_history_handoff($1::jsonb,$2::jsonb) AS authority;
```

Its only nested statement is the fixed fifteen-input joined SELECT in the Source
forward migration. It reads no foreign History/SDK table and fires no row trigger.
The Source verification dispatch identities are the tracked
`identity-source-consumer-custody-select.sql`, `-claim.sql`, `-progress.sql`,
`identity-epoch-binding-consumer.sql` and `-consumer-terminal.sql`. The consumer
claim calls the native installed-hook lookup; the terminal SELECT calls
`semantic.identity_source_consumer_terminal_matches`, which repeats that lookup
and its fixed dynamic joined SELECT. Current Account source verification uses
`access.account ... FOR SHARE`, `agent-verification-identity-read.sql`, and the
original bounded technical-source/binding/physical-role fallback when needed.
No Source verification writes or triggers are hidden in the read charge.

History-only H work is `lockHistoryBarrier`, the original current Account source
read, and `agent-identity-retirement-source.sql` (source/partition/domain with its
parameter CTE). Receiving uses `resolveAgentIdentitySDKWork`'s three statements,
the original `agent_identity_work/history_work` join, locator `LIMIT 65 FOR SHARE`,
and the current barrier. SDK dispatch is exactly Work's outer
`SELECT * FROM dbos.check_workflow_writer_state($1,$2,$3,$4,$5)`, its domain SHARE
and permanent-fence UPDATE locks, and native return SELECT. Their bodies and
literal identities remain in their original owners; unknown SQL is never admitted
by text similarity, structural footprint or a copied foreign statement.

Each H reserves History 32/32/8/131072 before its first read. If Source verification
is reached, its own entry reserves 100/100/22/139264. A missing consumer handle
stops before that entry; a copied handle spends it and returns false without SQL.
The subsequent conservative subject prefixes are:

| Last admitted operation                         | Cumulative rows / points / statements / bytes / engine |
| ----------------------------------------------- | ------------------------------------------------------ |
| History-only verification                       | 32/32/8/131072/0                                       |
| Independent Source verification                 | 132/132/30/270336/0                                    |
| Current subject Account settlement verification | 196/196/45/335872/0                                    |
| Receiving binding                               | 356/276/51/466944/0                                    |
| Original Source native guard                    | 373/291/53/499712/0                                    |
| Current SDK lock                                | 377/293/57/507904/0                                    |

These are admitted-prefix maxima, not guaranteed work on every early failure.
An insufficient next reservation dispatches none of that operation and leaves the
previous prefix spent. SQL/serialization/deadlock errors propagate for whole-command
rollback; there is no statement retry, refund or cached verdict. The History unit
uses its existing one-attempt command wrapper and prepays control/rollback work.
A later ordinary scheduling admission starts a new frame and reads committed native
state; it does not retry an ambiguous retirement inside the earlier frame.

### Full consumer counts and final-frame handoff

The owning [Access cost table](../../access/identity-custody-contract.md#cost-complete-selected-identity-unit)
and [Work dispatch table](../../work/docs/maintenance.md#bounded-selected-identity-maintenance)
own the installed foreign body and its literal dispatches. Its fresh path invokes
H eight times: readiness, closure, two preparation checks, bound physical selection,
absence and two later receiving checks. Six of these enter through
`lockRecordedAgentIdentityHistory` (L); each L adds its original capped-state read
and outer native guard SELECT. Thirteen G native guards repeat the original Source
and current SDK functions, independently of H. Their 92/87/11/40960/0 reservation
conservatively includes the standalone Source17/15/2/32768 and SDK4/2/4/8192.
Those native calls do not enter the TS Source verifier and must not be charged as
another H. Each current subject Account verification inside H remains paid once.

Eight H sum to **3016/2344/456/4063232/0**, including eight current subject Account
checks (512/512/120/524288/0). Together with thirteen G they cause twenty-one
current SDK checks, plus three independently charged released observations O.
The five R receiving calls include four bracketing the two SDK receipt reads and
one initial later receiving call. Two inspections, three work invalidations W,
two wakeups K, one locator invalidation T, one receiving invalidation P and two
seals remain in History's stated envelope. Its published expansion counts fourteen
separate C controls; accepted-original lookup already includes its three command
controls. Initial rows that include C must not be charged that control twice.

History's **11588/9856/2731/6843136/0** is a consumer dispatch envelope, not a final
Source allocation. It excludes independently reserved Source staging and current
Source verification, additional independent receiving/inventory calls, and the sole
Library producer's original declaration. The moved reservation leaves H's envelope
unchanged but makes each independently reached Source verifier explicitly spend
100/100/22/139264/0, plus subject Account 64/64/15/65536 when that stage is reached
(**164/164/37/204800/0** for a complete subject check). This applies to initial
History verification, terminal reconstruction and Source post-commit verification;
none may borrow the eight H calls' allowance.

Independent Source staging reserves 34/38/29/33470 before checkout. Its fixed
admission, progress and cleanup allowance is 20/26/23/31212. Each association
adds 4/3/2/556 for the producer roles and 3/3/1/573 for the receipt pair. Pay
once at preparation and once for either checkpoint or finish. A serialization
failure ends that attempt. Another turn must obtain its own reservation.
The selected prepaid schedule prices all three independently. Source limits
the number of calls and Accounts charges its own reader once on each call.
The original binding work reader additionally
reserves 9/9/5/8192, then 4/4/5/8192 before its two released snapshots; a missing
first result spends only the first reservation. A discharged terminal reconstruction
reads actual Account settlement at 64/64/20/65536 and invokes the independently
funded current Source verifier above. Newly finished Source custody likewise
re-enters that verifier after native COMMIT. Directory actual dispatches and scoped
Library work retain their existing reservations; a planning allowance is not a
reservation. The old four-point/six-statement directory holdback is only a planning
floor, not sufficient funding for the current full verifier.

Every extra released receiving read spends 76/75/17/132000 + G + A; its same-command
verifier spends 76/75/13/131872 + G + A, with caller controls paid separately.
Mapping inventory snapshots spend 6/5/8/16640; complete saved SDK/work/mapping
snapshots spend 7/6/8/33024. These are separate calls, never cached certificates.
An admitted delayed reschedule adds C + 1/1/1/0. A refused or rolled-back prefix
retains all reservations and the same cumulative remainder/deadline.

The existing final-frame composition owner must reconcile those actual call counts,
initial Source work, repeated Account checks, and the sole Library producer's final
literal page/verifier/locked-plan/seal/current-plan SQL and failure/repeat/rollback/
fence declaration before adopting fixed aggregate defaults, recognition and ceilings.
No final funding is inferred from 577, 585, the earlier conditional subtotal 1198, or History's 11588. Baseline configured/hard native limits remain 577/577/173/630784/0, so an
insufficient balance refuses. Directory parent 100/200/36/229376 and effective
children 50/100/18/114688, Library child caps and the native 100-row page ceiling are
unchanged. No extra local ledger creates Source funding.

### Verification and remaining admission requirements

The existing acceptance named in
[`identity-source-consumer-custody.test.ts`](../../../test/semantic/identity-source-consumer-custody.test.ts)
is preserved. The added direct-verifier regression covers repeated full reservations,
all four funded-axis refusals before SQL, and rejection of copied handles without
creating authority. The original real-default case covers stale source/job/role/
barrier, wrong association/writer phase, missing native custody and funding refusal.
The integrated original History positive journey in
[`agent-verification-reversal.test.ts`](../../../test/access/agent-verification-reversal.test.ts)
uses the actual selected unit, observes committed generation1 readiness before SDK
retirement, then requires exact generation2, physical absence, minimized locators,
native receiving proof and cursor progress. It also rejects changed source, receiver,
Source sequence, restore UUID and closure, and tests permanent enqueue refusal.
Remaining runtime admission conditions are real Source/Library consumer cuts and
Account settlement, supported preserved physical custody, final Source-frame SQL
recognition and funding, and independent History receiving and physical checks.
