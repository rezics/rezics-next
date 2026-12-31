# Effect locators and terminal closure

[Kernel Semantic](../README.md) · [Account erasure](../account-erasure-contract.md)

The delivery cursor belongs to the source partition and position. For a committed Subject birth the
relay joins the immutable original delivery to the Source transaction, epoch, position and slot-zero
event. Without an existing workflow it closes that exact primary coordinate at admission. Otherwise
the primary keeps its ordinary locator barrier. Each new Links or Subject Page companion transfers to
that same delivery, preserving its own history receipt. History checks the completed parent and either
the closed barrier or the original Source proof again. An earlier dispatch always keeps custody.
Uncovered roles, including a late role or another account, go through their own receiving fence.
A continuation naming a different position always runs independently. Its coordinate-only step uses the
workflow receipt to select the exact scheduled slot, checks its own Access locator work and recovers
the earlier position from the existing native delivery. Completing the current slot does not transfer any
previously registered companion. Failed enqueue leaves the barrier open and the checkpoint behind.

A reverse Subject Page update can finish in its original transaction. The relay can complete the
coordinate receipt only for the exact work event with a same-epoch, same-position terminal event in
slot one and a complete native delivery. Missing evidence leaves normal delivery in place. Replay
rechecks those proofs. Direct enqueue has no admission decision to reuse.

The committed log may contain a single canonical delivery, Link projection or Subject Page
progress notice. After all deferred capture triggers have run, admission checks the exact event,
epoch and committed position. It seeks the first locator by home and delivery position. With
zero roles, no opened workflow and no existing page cursor, the completed coordinate receipt
is the full terminal evidence. No empty page, continuation or new command position is needed.
An existing role, including a minimized one, takes the ordinary delivery path. The check excludes
mixed envelopes, actor events and every continuation. A later capture has its own native delivery
position even when the original role belongs to an earlier source.

An account-agent record can have separate actor and subject obligations. When the locked
backlink is already unverified and has no receipt, advance the locator without a new identity
mutation. Clearing a verified link still requires terminal capture and the worker wake.

## Late items and participant acknowledgement

Close the per-account native fence **first**, retaining the exact native T. Then enumerate and handle copies
located in another home by an effect. The fence and locator locks must serialize against the actual producing
transaction: an effect already writing a locator when the fence closes cannot fall between an empty page and
completion. Fence/locator evidence must identify the same native transaction; a returned flag is not proof.
No locator-first command, exported locator or caller-created completion is authority.

A late item is recorded in its locator transaction, minimized through the actual owning producer, and only then
resolved through Accounts' coordinator. Resolution before the payload minimization commit is forbidden. A prior
empty page cannot discard a subsequently committed locator. Release each home before acquiring another; retain
the native locator and minimization receipt across crashes and duplicate effect delivery.

Participant closure and overall completion are different predicates. The Semantic worker closes its own fence,
handles **every located item and known local role**, and obtains every required local/shared minimization commit
receipt before its separate account-home ACK. It never waits for `readErasureStatus.state`, `completedAt`, another
participant's ACK, or an overall frontier predicate that requires its own ACK. That dependency would be cyclic.
The overall coordinator additionally waits for all fixed participants, no open late item, and the Accounts-owned
effects delivery/open-work barrier. All ACKs plus one open late item is still incomplete. Closing a fence,
exporting locators, queueing work, one empty read or a checkpoint alone proves neither payload minimization nor
overall completion. Retention and backup/delivery status remain separate obligations.

The delivered [Accounts coordinator](../../access/erasure.ts) supplies these exact ports:

- `recordLateErasureItem(tx: CommandTransaction, { accountId, participant, locator }): Promise<void>` requires a
  LIVE command in the account home holding the participant's own locator fence in the SAME transaction. It locks
  the erasure record but neither creates nor closes that fence. The locator contains IDs only, 1–255 printable
  ASCII characters. Repeated recording of the same key, including a resolved key, is idempotent.
- `resolveLateErasureItem({ pool, clock? }, { accountId, participant, locator })` creates a native internal
  platform command AFTER the owning payload minimization commits. Unknown keys are refused; resolved-key replay
  has no effect. The caller supplies no completion flag or restored account authority.
- `advanceErasureCompletion` owns frontier snapshot/delivery/cutoff/completion. Consumers do not compare native T
  to envelope position, epoch or wall-clock milliseconds and do not manufacture frontier certificates.
- `resolveLocatorWork(tx: CommandTransaction, workflowId): Promise<void>` requires a LIVE platform command that
  emits its own event after the owner has handled the copy. The actual executor callback records the native
  resolution transaction. Unknown IDs are refused; an already done/resolved row remains unchanged.

## Failed, replayed and delayed work

The delivered [effects relay](../../events/effects.ts) commits `access.erasure_locator_work` BEFORE each registered
locator enqueue. `opened_at` and coordinator `workflow_until` use the SAME database-millisecond expression,
`ceil(extract(epoch FROM clock_timestamp()) * 1000)::bigint`. An open row holds EVERY erasure whose
`workflow_until >= opened_at`, regardless of account. A missing cutoff is incomplete anyway; a row opened later
than the frozen cutoff is outside it. The snapshot vector covers backlog delivery, not old already delivered
failed work. Status/completion query the actual open-row index, not DBOS pending/history/status tables.

Inflight, ERROR, CANCELLED, exhausted recovery and deleted DBOS history leave the permanent row OPEN. Only success
under that SAME workflow ID or explicit platform resolution naming that row clears it; a successful fork never
clears its origin. The delivered SDK leaves ERROR unchanged on resume; cancelled/max-recovery runs can resume under
the same ID. Failure evidence survives until actual resolution. Deterministic IDs, partition keys, per-key order,
retry policy and the existing dedicated `WORK_QUEUES` locator queue remain unchanged.

`ERASURE_LOCATOR_EFFECTS` includes the implemented `semantic_erasure` tombstone and `semantic_erasure_locator`
names. Their normal effects relay
opens and closes native locator-work rows. It pages exact committed source positions, emits one continuation
with its checkpoint, and rechecks the account-home fence on replay. Source-role capture and the native record
commit together; foreign effect delivery records the account-home inbox and any late item while holding that
fence. The local payload commit precedes late resolution. After an ACK,
each new late item also waits for the new generation's receiving evidence. The shared owner records the
physical payload disposition and exact receiving proof. Each managed Semantic delivery receives
log coordinates. Book cards, Context directory and tombstone handlers use the unique relay
workflow receipt to reread the corresponding event sequence. Equal event types at one position
can therefore address different subjects. The locator owns the whole position and verifies
the committed delivery, including an exact parent handoff for Subject births.

The inbox emits an empty `com.rezics.semantic.erasure.locator-admitted.v1` marker only when
new obligations commit. Cleanup emits `com.rezics.semantic.erasure.checkpoint.v1`, with an
optional opaque job ID in its data and no subject. The scheduler carries only that job ID. The
identity Source protocol uses the same marker with no subject. Core compares the private binding
to the account admitted by its dispatch frame before accepting a prepaid command.

The dedicated Subject page reverse dependency command writes one membership tuple without an actor,
retained copy, native role, deferred capture or callback. When it would emit only the dependency work
marker, the same serializable command may insert its empty delivery receipt for the position it
fences. The marker stays first. A second event in that envelope records terminal advancement only
on a successful insertion. The original effect still runs and observes the durable cursor. A prior
receipt, role, source commit or repair request retains the ordinary path. This rule is private to
that command. Any new role capture or source write there must remove this early insertion.
Forward dependency changes, payload operations and scheduled locator pages retain separate checkpoints.
Search cannot use a mixed envelope as a single-event maintenance proof.

Canonical generation announcements and delivery scheduling continuations only change delivery counters
and schedule the next receive. The locator effect registers the receiving events and the ordinary
Semantic source mutations that can commit locators.

Identity bootstrap can advance through every home even when it creates no erasure work. A solitary
Identity epoch progress event can use the same post-commit empty lookup as projection progress. The
relay must match the exact committed slot and epoch, see no Subject, role, delivery or prior open
workflow, and record the completed coordinate receipt in its own transaction. Events carrying locators,
mixed envelopes and scheduled continuations retain ordinary delivery.

## Native closure schedules

| Schedule                                                                                                                  | Native observations required                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Effect already writing its locator when the native fence closes                                                           | Actual owner lock/barrier interleaving, same-transaction locator/fence proof and exact T; the copy is either prevented or remains a recorded cleanup obligation.                                |
| Late locator after the previous page was empty                                                                            | Actual locator commit is durably open; no empty-page completion; owner minimization commits before coordinator resolution and participant ACK.                                                  |
| Crash after locator commit before minimization                                                                            | Restart finds that exact open item and invokes the real owning minimizer; payload and coordinator remain incomplete until it commits.                                                           |
| Crash after minimization before resolution                                                                                | Replay proves the committed minimization receipt, then resolves once; no payload resurrection or premature ACK.                                                                                 |
| Crash after resolution before the frontier passes T                                                                       | Participant ACK may already exist; overall completion stays pending until Accounts proves its delivery/open-work barrier. Never advance a checkpoint manually.                                  |
| Duplicate effect replay, including after final closure                                                                    | Actual producer rechecks the native fence and preserves minimized payload; locator/resolve replay cannot reopen activity or create a second ACK.                                                |
| All actual participant ACKs plus an open late item                                                                        | Overall completion remains pending until actual owning minimization then late resolution; never fabricate ACKs in participant acceptance to reach this state.                                   |
| No open item with delivery/open-work barrier still outstanding                                                            | Overall completion stays pending; the participant ACK depends only on its own closed-fence/local/located/shared obligations.                                                                    |
| Registered failed locator predating cutoffs for multiple accounts, including a partition absent from the backlog snapshot | Actual permanent open row holds all affected erasures; later rows outside a frozen cutoff do not. Native failed effect records remain until same-ID success or named platform resolution.       |
| CANCELLED/max-recovery same-ID resume; ERROR resume; successful fork; named resolution                                    | Observe actual relay/DBOS/native owner records. Same-ID successful resume can clear its row; ERROR resume and fork cannot; platform resolution names the original and retains failure evidence. |

Accounts' existing `test/access/erasure-late-items.test.ts` and
`test/access/erasure-failed-locator-work.test.ts` cover coordinator primitives, including all ACKs/open item,
failed work/cutoffs, same-ID resume and fork behavior. Their seeded coordinator fixtures and test-only effect
registrations are not Semantic participant acceptance. Those cases do not attest any Semantic payload cleanup.
Full participant closure schedules above remain required when actual Accounts shared-history custody exists;
the [local runtime cases](erasure-acceptance.md) exercise the normal registered Semantic producer without fabricating that custody.

These schedules require native owner records and commit barriers, not callback truth, a test-generated tombstone,
a fake ACK adapter or a manually advanced effects checkpoint. Existing agent synchronization proves only its
own field-clear replay behavior.
