# Bootstrap and cutover

[Kernel Semantic](../README.md) · [Identity publication](../identity-epoch-contract.md)

The [installation receipt](../identity-epoch-bootstrap-install.ts) distinguishes an empty source
from one that already contains identities. An empty source records `absence` directly. When
identities exist, the scheduler needs native owner epochs and closure at all 4,096 partition homes,
including empty and unselected homes. Each home has sixteen routes. On restart, use the installation
receipt and the installed capture guards. Never manufacture a receipt for an empty home.

Seed fixtures before installing the final guards. `readEpoch` cannot schedule bootstrap.
An unsealed group still occupies space. Track each birth, changes to both sides of an update,
native custody and the deferred writer guard at the following sources.

- `subject.ts:createSubject -> writeSubject`: actual current Global `subject:create`, authored installation and
  native source fences remain in force. Bind `initializeSubject` after actual revision-1 insertion; same executor
  transaction ID binds revision, subject and creation evidence. An action string alone is insufficient authority.
- `bulk.ts:batchCommand` create/import: shared `writeSubject` binds actual new births. Preserve batch authorization,
  Global creation authority, source fence, tuple claim and receipt replay. A preexisting claimed tuple is not a birth.
  A failed claim, source fence or later native command fence rolls back self initialization too.
- `account-agents.ts:ensureAccountAgent -> ensureInTransaction`: BOTH named (`writeSubject`) and unnamed
  (`createUnlabeledAgent` direct `create-subject.sql`) paths, for person AND organization,
  bind actual deterministic `accountAgentId`, kind, account and existing platform creation command. Software retains
  its current definition/kind constraints. Native platform creation is a specific existing owner path, not arbitrary
  `basis === null` permission. No generic actor bypass or new action is introduced.

Birth hooks retain `test/access/growth-commands.test.ts`, `Account and organization creation stays within its bound as A grows`.
That case does not call `ensureAccountAgent`. Its actual birth coverage is
`test/access/growth-account-agent-effect.test.ts`, `account agent effect growth stays within its bound at [256, 1024, 4096]`,
for named and unnamed person, organization and software. Verification/unverification additionally retain
`test/access/growth-agent-verification.test.ts`. None substitutes for another or changes an existing bound.
Ordinary and imported subjects initialize at the SUBJECT SOURCE HOME, not their creator account home;
account-agent/account births use the account home. Birth and revision-1 initialization roll back together.

Every structural mutation and continuation below is in final writer coverage. Capture the logical source keys for
INSERT, DELETE and BOTH OLD/NEW keys for key-changing UPDATE, retaining negative/tombstone evidence after deletion:

- `merges.ts:mergeSubjectsInCommand`: `merges-insert-revision.sql`, `update-subject-release.sql`, subject counts,
  `merges-insert-redirect.sql`, projection-pending state and emitted `SUBJECT_MERGED` effects, for both ordinary
  merge and verification. A larger requested survivor remains legal; direct latest terminal replaces UUID preference.
- `account-agents.ts:verifyAccountAgent`: merge plus `account-agent-subject-verify.sql` reciprocal backlink changes;
  already-verified/same-receipt `existingVerification` also waits on the same published job.
- `merge-moves.ts:register` and `moveMergePage`: `merge-moves-insert-member.sql`,
  `merge-moves-insert-redirect.sql`, `merge-moves-update-member.sql`, links/outbound/members/done phase changes,
  inbound/outbound withdrawals and additions, source projection clear and verification moved-link ledger.
  `links.ts:linkProjection/applyLinkBatch` deliveries of old `SUBJECT_MERGED` and `LINKS_MOVING` are writers too.
- `account-agents.ts:unverifyAccountAgent`: `account-agent-unverify-revision.sql`,
  `account-agent-subject-unverify.sql`, `account-agent-delete-redirect.sql`, `account-agent-delete-member.sql`,
  release/count/backlink restoration and replay through `account-agent-read-revocation.sql`.
- `merge-moves.ts:reverseAccountAgentLinks`: saved provenance pages from `account-agent-reversal-page.sql`,
  node-home restoration and survivor-home `account-agent-reversal-delete-links.sql` cleanup. Preserve exact
  verification receipt/account/survivor/movedFrom/Context/property/source/statement/filter keys, current facts and
  security state. Replace synchronous exhaustion with retained bounded native work; do not adopt its planner pins.
- All direct structural SQL affecting subject identity, redirect, membership or account-agent backlinks participates,
  including account-agent creation/backlink insertion and deletions by lifecycle work. OLD home/key removal and NEW
  home/key insertion have separate capture/custody; phase-only updates retain unfinished work without recounting
  the original. A source-account terminal fence remains independently necessary for follow/support effects.

Old DML before the home barrier either commits under installed capture and is drained, or rolls back. At final real
handoff each native home updates its barrier and enforces a deferred same-TX guard on structural tables. The guard
requires the actual same-TX scoped effect/creation record and executor native receipt; a SQL XID may connect rows
inside that transaction but is not the durable receipt. A transaction that wrote before handoff but commits later
must conflict/retry or satisfy the deferred final invariant. Queued old relay/move/reversal work is drained or its
EXACT unfinished manifest is transferred to new native durable work. A saved half withdrawal/addition may never
vanish behind an empty member page. Guard refusal is retryable unavailable or durable redrive, NEVER a verification
or reversal denial. No process attestation, generic setter or global read grants an effect.

## Complete topology, export, custody and closure

The scheduler uses existing Semantic WorkModule/outbox/DBOS infrastructure and the fixed partition topology
**0 through 4095**, each with sixteen routes. Persist indexed topology slots and a bounded enumeration frontier;
visit empty homes as well as nonempty ones. Each slot binds actual native owner epoch and writer generation.
A missing/fenced/moved owner does not constitute empty coverage. A move transfers pages, fences, native receipts
and unfinished obligations under actual native custody or invalidates that slot until reestablished; it cannot
reuse an old owner cut. The actual move-transfer/scheduler callable is MISSING and must be supplied by its owner.

Per home, seek subjects `(route,subject_id)` then members `(route,subject_id,member_id)` using native indexes.
Resolve latest redirects through retained bounded terminal-closure work, including self, cycles, deleted targets
and missing owners. A one-hop `coalesce` or smallest UUID is not closure. Unique original membership counts once,
including terminal/self; duplicate member/move evidence is unfinished work, not another original. Install actual
legacy local mappings with captured revision comparison before claiming mapping coverage.

Capture installation precedes the base snapshot under native DDL locking. Lower-key births/updates/deletions after
the scan enter coalescing dirty heads keyed by `(route,original)` and `(route,terminal,original)`. Dirty drains start
at the beginning of the pending index each time, never behind a permanent `after` cursor. Bound raw keys BEFORE
filters, include lookahead/overlap/retries, and save captured head h with the source page, frontier and exact native
receipt. A page has three separate states:

1. **Exported:** source page/payload/native receipt is durable. It remains unacknowledged source work.
2. **Custodied:** after source release, a control native command has validated owner, generation, page, exact
   transaction ID plus component and taken complete durable page custody. Duplicate delivery verifies that SAME
   identity/payload and changes counts/frontier once. Only now may the source ACK run.
3. **Published:** complete all-home closure plus mapping and all fixed participant custody permits the structural
   publication. Source export or control custody alone does not publish a job.

After actual control custody, a separate source command ACKs ONLY the captured h with the current-head predicate.
A concurrently advanced h+1 remains pending. A crash source-commit -> control-custody, or control-custody -> source-ACK,
redelivers the same retained page/receipt and then that exact ACK. No next frontier/closure skips an unacknowledged
export. A replayed saved empty page proves only its captured generation; it cannot close a newer dirty head or new
writer generation. Closure binds exhausted base/member frontiers, drained captured heads, all exports in custody,
complete unfinished old work, installed mapping and native barrier/owner epoch. Reduce exact coverage incrementally
across all 4096 legacy slots, decrementing once per validated slot; a zero counter alone is not proof. A fresh
installation may instead prove native absence under the installation/writer cut described below; that proof is
separate from topology custody and never supplies fabricated home receipts.

Post-conversion births continue source-locally with exact self evidence. They need not keep a finite legacy drain
permanently open. Structural admission on a new original waits for actual enrollment custody and never guesses a
singleton from a missing control row. Current mapping observation does not wait for list/preparation/publication.

## Flat generations, retention and local reclaim

For each partition q, let Gq and Aq be its current groups and originals. At EVERY durable/crash/replay/abandon step,
full generations are at most **Gq + 4P**, and physically retained memberships at most **Aq + 4P·4096**. With P=1 these bounds are **Gq + 4** and **Aq + 16384**. Count actual
physical home, not logical job locator. Bootstrap uses actual native source group/original counts for Gq/Aq, never only the count of already sealed
new headers. Source legacy memberships, their retained exports and new shadow rows are included in the physical
copy ledger before each allocation. A bootstrap that cannot reserve the next bounded copy must reclaim or pause
locally; bootstrapReady does not excuse storage. Current groups share unchanged flat generations; each charged attempt
needs at most two retained inputs and two outputs. Current inputs are not double-counted as extra until retired.
The transactional allocation ledger names every physical copy and partial payload. Duplicated export pages,
outbox and workflow payloads spend the SAME membership allowance; a materialized member list is not free history.
Store exact immutable range/receipt locators where sufficient instead. Original basis belongs in the existing
source row/point where the native plan proves the bound; an inverse index is not another current membership copy,
and any alternative physical copy must be charged explicitly.
Merge reduces G by one, split increases it by one and repoint changes at most two groups; former current inputs
then consume the reserved extra allowance. Birth increases actual G/A with its singleton. Allocation reserves
against the post-transition bound before writing; no fifth copy or allocation-on-retry is possible.

The allowance includes bootstrap, unsealed/partially built output, source export, retained input, abandoned work,
partially deleted generations and ALL physically retained copies on source and destination. A full export copy
consumes that allowance too; reuse/ref/chunk custody must be proved, not hidden as R or L. General physical owner
transfer still lacks an actual bounded custody/memory/storage producer: keep it a named missing boundary until
native copy reservation and one-connection bounded streaming prove the same bound on BOTH homes through failure.
No transfer exception, hidden generation or full-group workflow JSON is accepted.

At a partition with unreclaimed retired or abandoned full copy, do not admit a NEW local attempt until that copy's
native empty-range proof commits. Existing P charged attempts recover/cancel/reclaim under their reservations;
reclamation needs no new slot. Other partitions admit and progress independently. Publication does not abandon
retained reclaim work on its fast path. Repeated jobs at fixed A/G cannot accumulate full-generation history.

Before retirement, minimize every live undo, reversal, move, replay, consumer and cursor reference into exact
native bounded scope/effect records with receiving-owner custody. Unmerge retains its explicit original and prior
before/after terminals, not an arbitrary historical group. Verification reversal retains exact moved-link ledger
Context/property/source/statement/filter provenance. Consumers finish or accept minimal remaining obligations;
no callable full-generation reader survives as an allegedly minimized locator. R live obligations and L effect
keys are history-proportional storage, as H receipts are, not constant space or a disguised group archive.

Reference acquire and reclaim share the SAME native generation lock. A reclaimable generation is noncurrent,
not prepared/active input, published or durably abandonment-fenced, with completed native minimizer custody and
indexed zero live references. Missing locator/minimizer blocks reclaim. Bounded keyset deletion commits frontier,
receipt and wakeup together. Child membership precedes header removal; final indexed empty-range proof and zero
refs occur under that same lock. Saved empty replay cannot close a newer generation or race a new ref. Before
commit a crash changes nothing; after commit it resumes exact progress. Delete.rowCount is not physical proof:
assert native table counts and relation/index size deltas through partial deletion/MVCC retention too.
