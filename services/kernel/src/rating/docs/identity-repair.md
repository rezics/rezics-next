# Repair counted votes after a Subject redirect

[Kernel Rating](../README.md)

[Repair](../identity-repair.ts) works on a finite set of observed votes. [Work frames](../identity-work-frame.ts) keep interrupted pages recoverable.

[Personal answers](personal-questions.md) have no counted identity. Frame admission, page selection
and later-vote detection exclude them. Before placing a nonempty shared answer, merge and repair
[read](../question-target-read.sql) one exact question and destination Subject by primary key. A
[grain mismatch](votes.md#target-types) withdraws the prior count and preserves the original row.
This adds at most one statement and two indexed lookups per selected vote, including failed probes.

## Subject redirect resolution

The existing adding segment resolver performs one indexed redirect lookup and reads source and terminal
home epoch states in the voter command. These home states describe availability; they do not prove an exact
original-to-terminal mapping or authorize identity repair. Released `readMapping/readMappings(Pool)` observations
also provide no authority for vote effects.

## Identity repair

`createRatingIdentityRepairCommands` exposes explicit admission, selection, commit and cancellation steps to the
controller. The controller owns process reconciliation and replacement. Rating retains one active work frame per
voter with a monotonically increasing generation; replacement must match that generation and cannot replace active
work. Each selected page is durable and immutable, binds its original vote revisions, counted identities and cursor
in a digest, and visits at most 64 votes through the admission's finite upper key. A separate empty terminal page
proves completion. The same native voter transaction writes counted vote changes, outbox events, a page receipt and
the checkpoint. Receipt replay recovers a lost response without repeating effects. Changed selected votes invalidate
that selection without advancing its checkpoint. Existing account, authentication-epoch and `rating:vote` scope
checks apply before all work and receipt replay. Original vote keys, units (including explicit clears), timestamps
and revisions are retained; only counted identities and their ordered effect revisions change. A terminal's own
vote, including a clear, takes precedence over redirected originals; otherwise the latest original wins, with the
existing original-ID tie break.

Cancellation stops eligible repair without changing votes; ineligible cancellation starts bounded local
withdrawal pages, and repeated cancellation preserves the withdrawal checkpoint.

Semantic's `createIdentityRatingRepairProducer` implements `RatingIdentityProducer.hold/complete`: in the actual authorized voter
`CommandTransaction`, hold exact original-to-visible-terminal mappings and their epochs against concurrent changes,
including rollback and repoint and at most 64 competing originals, then atomically hand a retained Rating repair obligation to the native page receipt.
The receipt retains the obligation ID and exact mapping digest. That obligation covers later identity changes and concurrent vote creation beyond the captured upper key; it
must remain held until Rating's effects and checkpoint commit, including the empty terminal page. Home state reads
and released observations cannot implement this contract. Same-home voter commands lock the partition owner through COMMIT. Foreign source or control homes persist a preparing
obligation and continue through one-partition prepare/handoff and bounded drain; tests that omit the producer on
`createRatingIdentityRepairCommands` still see
`semantic-exact-currentness-and-held-repair-obligation-unavailable`. That omitted-producer factory call is the
transaction/page seam, not ordinary installed composition. Pending or unavailable producer observations
never advance work. The port is service configuration, not caller input, and supplies no authorization. A failed
obligation handoff rolls back the entire page. Withdrawal uses local counted identities and requires no mapping
observation. Repair has finite page, selection-byte, membership and event bounds, with no runtime funding, prepaid
quotes, no-refill rule or foreign-price availability gate. Production composition binds the Semantic producer onto
Rating's port through `installIdentityRatingRepairProducer` (runtime defaults, default-worker work-module composition,
Semantic adapters and kernel test preload). HTTP `createKernel` consumes the bound Rating port through
`createRatingModule` and does not import the composition installer. Ordinary `application().identityRepair`
uses the bound producer and `createIdentityRepairRead` for independent counted-vote, ordered-outbox, receipt
obligation/mapping-digest and checkpoint observations. Native installed-composition acceptance is
`test/rating/identity-repair-native.test.ts`. Cost vectors in `identity-repair-bounds.ts`; page size
`identity-work-frame-limits.ts`. `test/rating/growth-identity-repair.test.ts` keeps injected seam series distinct from
installed native growth of the bound producer.

The installer binds `createIdentityRatingRepairProducer` through `bindRatingIdentityProducer` before
exposing commands. Verify that later identity changes and votes beyond the captured upper key stay
on the retained obligation and converge through another admitted generation. Exercise later votes and
pending events in the native identity and Realm rank suites.

## Cost: identity-repair admit

- Touches: Library own-account envelope (BEGIN, lock/statement timeout, authoritative time, account SHARE and
  state, receipt probe, partition fence, COMMIT) then one identity-work-frame lock, the finite upper-key limit and
  a frame save. Admission captures the last current vote key; votes inserted after that key never join this
  generation. No mapping hold, vote write or obligation.
- Bound: `IDENTITY_REPAIR_ADMIT` in `identity-repair-bounds.ts`. One voter frame. Engine MVCC is outside the claim.
  Unrelated voters, retained receipts and later input do not expand examined rows or statements.
- Growth check: `test/rating/growth-identity-repair.test.ts` injected seam admit is a prefix of every measured
  commit/cancel path; installed growth reuses the bound producer through `createInstalledIdentityRepairCommands`.
  Scales 256/1024/4096 on voters, receipts and input independently.

## Cost: identity-repair select

- Touches: The same own-account envelope, frame lock, one `segment-identity-page` seek of at most 64 votes between
  the checkpoint and the captured upper key, and a frame save of the immutable selected page. Empty completion is
  the same seek returning zero votes.
- Bound: `IDENTITY_REPAIR_SELECT` / `IDENTITY_REPAIR_SELECT_EMPTY`. Page size 64; selection encoding 65,536 bytes.
  A shorter returned page cannot reprice the 64-row seek.
- Growth check: same suite; nonempty pages stay 64 votes while input grows past the upper key; empty completion
  grows later input after the first committed page.

## Cost: identity-repair commit

- Touches: Envelope, receipt read, frame lock, page re-seek, eligibility, Semantic `hold` (same-home owner lock,
  page obligation, owners/sources/control/current, insert) or a preparing hold with at most eight continuation
  events, capped memberships (100), per-vote vote/winner locks and at most three counted writes, receipt insert,
  frame save and `complete` handoff. Failed complete rolls the page back. Pending without events rolls back;
  pending with continuation events commits the preparing obligation under the original actor, request and deadline.
  Withdrawal skips hold/complete.
- Bound: `IDENTITY_REPAIR_COMMIT_NONEMPTY`, `IDENTITY_REPAIR_COMMIT_EMPTY`, `IDENTITY_REPAIR_COMMIT_REPLAY`,
  `IDENTITY_REPAIR_COMMIT_ROLLBACK`, `IDENTITY_REPAIR_COMMIT_PENDING_EVENTS`, `IDENTITY_REPAIR_WITHDRAWAL_COMMIT`
  and `IDENTITY_REPAIR_UNAVAILABLE`. At most 64 originals, 100 memberships, three effects per vote, eight
  continuation events. No runtime funding gate.
- Growth check: seam series cover commit, replay, rollback, cancel, withdrawal, empty and unavailable pending.
  Installed series cover nonempty commit on all three axes and empty completion as later input grows, reading
  mappings, counted identities, effects, receipt/obligation and checkpoint independently. Injected hold/complete
  results are not installed proof.

## Cost: identity-repair cancel

- Touches: Envelope, frame lock, eligibility and a frame save. Eligible cancel stops without vote writes;
  ineligible cancel starts withdrawal pages and a later cancel keeps the withdrawal checkpoint.
- Bound: `IDENTITY_REPAIR_CANCEL`.
- Growth check: the seam cancel and withdrawal scenarios in `test/rating/growth-identity-repair.test.ts`.
