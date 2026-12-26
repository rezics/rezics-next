# Publication and recovery acceptance

[Kernel Semantic](../README.md) · [Identity publication](../identity-epoch-contract.md)

## Acceptance and required integration matrix

Use migrated PostgreSQL, production pools and partition guards, actual native creation, merge and
verification APIs and `createRealAccess`.
The admission suite builds two legacy native groups of 2048/2049 originals and attempts an actual two-input merge,
checks no revision/redirect/member/receipt/outbox effect, and retains an actual stored follow original. That population
is fixture data, not a readiness certificate: STORE bootstrap must cover it before allowing admission, and a generic
bootstrap-unavailable error cannot pass the required overflow-code assertion. Another native test preserves stored
follow IDs on successful merge and requires current Global authority even for the same receipt replay.

The publication suite first executes unchanged Accounts inputs and checks actual subject/component DTO and receipt
idempotence, then requires real STORE records with mapping and both actual participant ACKs. The STORE-only case
admits a native authorized job, requires pending before mapping, rejects another receipt, reads affected/unaffected
points, retries saved mapping progress, and refuses publication without participants. A missing producer fails
explicitly at its native load; no fallback mapping, stub ACK, skip/todo or permanent unconditional throw test is used.
Native repeated delivery covers lost-result replay, not process-death or full DBOS recovery proof.

The cutover suite adds source-command rollback/retry, explicit larger-survivor/overlap/split/repoint replay,
independent in-flight reversal, both export/custody/ACK interruption boundaries, OLD/NEW-key capture and saved-empty
reopening. Its reclamation schedule preserves active immutable inputs, interrupts an actual native membership
DELETE after publication, resumes first/deep generations, repeats empty work, and replays minimized receipts before
later admission. The existing history schedule grows completed generations independently at 1/8/64. Erasure starts
with actual signed Access and account/agent creation plus native tombstone; missing control custody must leave the
same Semantic obligation pending. It does not claim cleanup completion from a status read or fabricate an erasure
ACK. The missing cleanup producer and the full directory/first-apply receipt schedule remain explicit owner
integration obligations; these tests do not certify those absent producers.

Check these outcomes independently with the real producer responsible for each observation.

| Required native schedule                                                                                                                                                                 | Needed producers                                             |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Fresh Global creation revision 1, exact self mapping without Search, denied/import authority; legacy coverage/moved/missing homes                                                        | STORE + creation hooks + bootstrap                           |
| 64/512/4096-original groups; 4096 admitted, 4097 rejected before pending/effects; overlapping groups and concurrent admissions                                                           | STORE + native mapping                                       |
| Larger survivor, merge->merge flat redirects, unmerge/repoint split after intervening revisions                                                                                          | STORE + mapping + caller binding                             |
| Pending-before-first-effect, crash before/after each home commit/frontier/ACK/publication, duplicate delivery same job, no competing epoch                                               | STORE + mapping + actual fixed participants + DBOS           |
| Affected point pending, unrelated point/creation stays local; cursors restart and lists prepare then fill after finite work                                                              | STORE + Search/prepared/list readers                         |
| One public terminal doc and unique canonical generation rows; hidden original with public terminal and last eligible original; immediate privacy narrowing                               | actual Search canonical + public-filter producers            |
| Entries/labels/sessions/copies/Collection originals, order/notes/multiplicity, latest seq conflict, Undo as new write, terminal new writes                                               | actual Commerce ordering + owner APIs                        |
| Follow support 0/1 transitions, merge/split, >100 rows, crash between withdrawal/addition, stale old-destination first apply, epoch-crossing terminal cleanup no resurrection            | actual Library producer + native source/account fencing      |
| Accounts same receipt waits pending->published in SAME DBOS merge/unmerge step, crash after effects before journal, no early approval/clear, exact moved-link reversal and unchanged DTO | coordinator + Accounts durable binding + actual participants |
| Ordinary API durable 202 admission, current authorized polling/replay, no false not_applied; native actor/denial/hidden/default worker personas                                          | async HTTP operation binding + final caller composition      |

No test changes a pre-existing/frozen acceptance or treats missing native ports as successful readiness.

### Mounted HTTP acceptance and unbound schedules

`test/semantic/identity-operations-http.test.ts` uses the actual shared `createSemanticDriver()` with its real
Accounts registration/token/suspension producer, Access, migrated kernel database and mounted production kernel.
Its support creates subjects through HTTP, uses actual grant administration for revocation, and writes personal
follows, entries and repeated Collection occurrences through their native HTTP routes. It creates no second fixture
database, substitute participant, fabricated runtime option or completion override. The overflow population follows
the existing native epoch helper's migrated historical rows in that same shared database; it is not a bootstrap ACK.
Existing native Search 13+6 outcomes and both epoch suites/support remain required and unchanged.

The frozen HTTP scenario titles are:

- `merge admission returns one durable operation with same-key replay and different-body conflict`
- `currently authorized pending poll exposes only operation id and done false`
- `polling after current merge grant revocation is concealed and denied replay has no identity effects`
- `polling a hidden original cannot disclose its public terminal or operation result`
- `cap4097 rejects before any pending job control epoch revision redirect receipt or outbox effects`
- `fresh unrelated revision1 creation remains usable without Search while an identity operation is pending`
- `admission and replay preserve stored follows entries and repeated Collection occurrences`
- `the pre-suspension revoked bearer receives401 invalid_credentials on merge admission`
- `unknown operation GET is concealed and pre-suspension revoked bearer polling receives401 invalid_credentials`

The first identity assertion is the actual POST status/DTO, before any absent-producer assertion. An absent STORE or
participant therefore exposes the current HTTP red, rather than failing only on a future export. Effect snapshots
include installed native identity tables, control partition, revisions, redirects, membership, receipts, outbox and
stored references. Missing identity tables are NOT evidence that the pending/control/epoch portion has passed.
The shared driver's own ordinary link relay is paused before effect snapshots so its unrelated commands cannot
race identity denial assertions; this neither pauses nor acknowledges an identity participant. Personal owner
authority comes from the production owner formulas, not fabricated Global grants. Receipt replay compares native
transaction ID AND component. The suite has no skip, todo, permanent throw or
successful test adapter. Admission preservation is not proof of preservation through completed maintenance.

The following checks require integrated native controls and both fixed participants.

| Scenario title                                                              | Required native schedule and producer prerequisite                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Published completed DTO only after actual fixed Search and Library receipts | Hold mapping, Search and Library separately before ACK custody; poll pending with either ACK absent; reconcile both actual receipts, publish once, then assert the exact completed DTO. Requires real adapters, STORE/coordinator and a controlled hold/release at each native ACK reconciliation and immediately before publication. Ordinary projection pause is not this port.                                                                                                                                      |
| Pending crash restart and same receipt                                      | Kill/restart the actual identity worker after admission commit/before dispatch; before and after each mapping/home-effect commit, frontier commit, local ACK commit, control ACK custody, publication commit and DBOS result journal. Replay the same POST and compare operation, job/epoch and native transaction ID plus component of every retained receipt. Requires worker lifecycle control and durable commit barriers; a lost returned promise is not process recovery.                                        |
| Completion custody includes every prior removal addition and fence          | Interrupt between withdrawal and addition at different homes, after each gate install and before published fence installation. Deliver duplicate, stale, wrong-transaction/same-position, wrong-component, wrong-job/epoch/version/scope and missing receipts; none may publish or forget a prior half-effect. Requires home effect/fence receipt enumeration and controlled barriers on the actual producers, plus real Search target/incarnation receipts.                                                           |
| Fresh creation has exact self mapping independent of Search                 | Hold actual Search unavailable during pending work; create revision 1 and read the exact native self mapping without advancing the structural epoch. Requires STORE creation hooks and actual Search outage control. The frozen HTTP case proves revision/read behavior with the shared driver's absence of a Search worker only.                                                                                                                                                                                      |
| Completed maintenance preserves personal originals                          | Run the real published merge/split/repoint with nonempty follows, entries and repeated occurrences, retaining stored IDs, notes, order and multiplicity byte for byte. Requires actual participants/publication; the frozen admission case does not certify completion.                                                                                                                                                                                                                                                |
| Native suspension authentication and Accounts sign-in evidence              | The two HTTP cases above require the actual pre-suspension bearer to receive 401 invalid_credentials with the exact invalid_token challenge on POST and GET, even for an unknown operation. Accounts owns correct-password 403 ACCOUNT_SUSPENDED/no-session and wrong-password ordinary401 evidence in its native suspended-sign-in suite; no still-valid suspended native persona or additional credential producer is required. The defensive verified-suspended403 branch is not a native integration prerequisite. |
| Accounts same native operation waits within its existing DBOS step          | Hold publication, crash after effects before step journalling, redeliver the same verify/unverify receipt and prove no approval/clear pending until publication, with unchanged successful DTO. Requires actual publication barriers and Accounts workflow inspection; no extra polling step.                                                                                                                                                                                                                          |

Require actual Store, coordinator, Search, Library and Accounts controls. A per-page replay cannot replace publication.

## Native schedule matrix

Retain the admission, publication and HTTP cases and all nineteen cutover outcomes with actual producer bindings.
Primitive/capacity/negative producer cases run separately from full coordinator/Search/Library publication so a
missing consumer cannot create a cycle or force fake ACK. An unavailable primitive may establish a specific red,
never full publication success. Native setup failures before a named assertion are not reached-case evidence.

| Native surface               | Required schedule and assertion                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admission fixtures           | Native 4096 success and 4097 no-ALL-table effects, coherent mixed count and non-ABA validation, hidden/unselected member and terminal/self, immutable inputs, native authorization before receipt and conflicting replay; no seeded readiness.                                                                                                                                                                                                                                      |
| Concurrent control           | Disjoint changed groups progress together; overlap alone busy including PREPARING; P=1 cross-home claims include first ordered job home. Crash/replay before/after remote acquire, uncertain RPC, cancel versus delayed acquire in BOTH orders at EVERY planned home, CAS admitted/cancelling exclusivity, no stranded capacity and no free binding/full job.                                                                                                                       |
| Mapping                      | Released real source connection; one relevant current route; pending-after-source, publish-between-reads/new pending, wrong/missing/moved/retired owner unavailable, unaffected/fresh Search-absent self; one-RR same backend and cross-backend cost capture.                                                                                                                                                                                                                       |
| Complete scoped Source       | Finite unchanged owner source produces useful pages while continuous disjoint jobs run. Complete excluded/NOT/order-only dependencies change before start, between start/final and before continuation. All-group catalogue's broader scope does not block that source. No returned-hit completeness proof.                                                                                                                                                                         |
| Scope summary custody        | First dependency registration versus claim/arm in both orders; lower allocated job publishes after higher, lower cancels after higher, delayed arm/finish/cancel, source move and repair, scope retirement/cursor ref release. Native committed scoped revision detects clean-to-clean change and has no global active marker.                                                                                                                                                      |
| Native receipt/effect        | Same position wrong transactionId, wrong owner/scope, unfinished prior page, actual per-home withdrawal/addition/fence custody. Crash after effect commit before DBOS result journal and before control ACK resumes SAME receipt once.                                                                                                                                                                                                                                              |
| First apply and Library      | LEGITIMATE old-epoch apply at the actual destination commits before gate and is included in rekey; gate-first atomically rejects/redrives it. A stale epoch at a guessed NEW destination is insufficient. Real follow ACK with directory incomplete refuses publication; all six structural drivers/first registrations/last eligible original then complete under SAME participant. No canonical_source_fact write assertion substitutes.                                          |
| Library owner write order    | Retain existing native allocator rollback/replay, wrong-home/authorization, bigint and independent-owner cases. Separately require actual set/equal-set/clear/Undo writer allocation, legacy-null readiness refusal and bounded cutover, live/archive distinction, and separate exact terminal counter cleanup under Library erasure custody. Helper-only consumer probes do not prove those production paths.                                                                      |
| Public HTTP                  | Native POST body/Auth/quoted key/202 ONLY after admitted/Location and same authorized replay; conflicting key; poll pending/completed/unknown/denied/revoked/hidden original concealment. Native held pre-suspension token 401 invalid_credentials/Bearer invalid_token and Auth sign-in 403 actual shape, never invented valid suspended bearer.                                                                                                                                   |
| Accounts publication         | Verify and reversal keep successful DTO and wait before approval/page/finish/clear. Busy/capacity retry same native decision/reversal intent, crash before/after job return; already-verified/reversal replay waits publication; no worker held during durable sleep.                                                                                                                                                                                                               |
| Cutover topology and birth   | Locked native absence custody for fresh installation, or EXPLICIT real legacy scheduler/bootstrap closure on all 4096 including empty/unselected homes and actual owner epochs; lower-key births after frontier, failed birth rollback/revision1, ordinary/import correct source home and named/unnamed person/org/software account-agent births. Legacy seed before final guard. Missing native bootstrap callable remains red.                                                    |
| Writer final handoff         | Actual verify AND reversal in flight before/after installed home barrier/deferred SAME-TX guard, queued merge/move/link/reversal continuations. Owner move shows availability retry only; separate legitimate native guard race proves handoff. Active-XID1/8/64 only when inspected.                                                                                                                                                                                               |
| Native structural semantics  | Larger survivor, split/restore/repoint, overlapping undo/replay preserve direct terminals and exact immutable counts; first/deep/empty/shared100/101 changes include overlap/lookahead/retries without free row101; current flat lookup never follows ancestors.                                                                                                                                                                                                                    |
| Export/custody               | Lower dirty head, OLD+NEW key-changing update, delete negative, saved empty replay, source export crash before custody and custody before source ACK; failed ACK of h leaves h+1; failed/moved control custody retains exact page and native receipt.                                                                                                                                                                                                                               |
| Retention EVERY step         | Assert Gq+4P and Aq+4P4096 from ALL native tables after every commit/crash/replay/abandon/bootstrap/unsealed/export/partial deletion/move; no fifth copy, false G=0 or R/L group. Minimize real undo/reversal/move/cursor refs, generation ref-lock races and missing-minimizer refusal. Local admission refused before native empty proof, succeeds after it; another partition progresses. Relation/index byte deltas and examined work, not three small jobs or delete.rowCount. |
| Terminal/late/failed custody | Require the native erasure schedules above, each owner's own fence and minimizer, shared custody, and participant-own ACK independent of overall state. Preserve actual Auth `deletePersona` full flow; direct tombstone proves barrier only. No Semantic ref exhaustion claiming Library purge.                                                                                                                                                                                    |
| Full publication             | Actual mapping + fixed Search + full Library receipts with all prior effects/fences custodied; missing/delayed receipt stays pending, crash/replay publishes once, public canonical uniqueness and cursor currentness, crossing-epoch delayed first positive/terminal purge cannot resurrect support.                                                                                                                                                                               |

Existing `test/semantic/identity-epoch-admission.test.ts`, `identity-epoch-publication.test.ts`,
`identity-operations-http.test.ts`, `identity-epoch-cutover.test.ts` and their three native support files are evidence.
Their globally sole-job assertion, implicit bootstrap via readEpoch, legacy-only snapshot, stale wrong-destination
first-apply case, legacy fact-table directory assertion and hypothetical suspended-bearer expectations cannot freeze
the new boundary. Preserve the original safety/DTO/custody outcomes in the REQUIRED schedules above; revise native
SPEC/executables retain their business and custody outcomes while native scoped STORE and bootstrap acceptance
replace the obsolete global-control assumptions. Earlier setup failures establish no native Cost result. Full
publication still requires the actual mapping and fixed participant producers.

Complete-query producer bindings, native custody and ownership require actual implementation evidence. All nine
Cost items and derived body/metadata/page-fit plans remain obligations for complete publication. Missing scope
producers, owner-transfer bounds, account source intent/delivery, minimizers/locators and fixed participant bindings
remain explicit native obligations. The implemented STORE/bootstrap producers do not replace those records.
