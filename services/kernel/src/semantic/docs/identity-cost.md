# Identity publication costs

[Kernel Semantic](../README.md) · [Identity publication](../identity-epoch-contract.md)

## Scope and notation

The SINGLE limit authority is [Bounded job steps](../../../README.md#bounded-job-steps). All durable job operations
below adopt it, including continuation, workflow bytes, raw work and deadline. Raw 100 is a DURABLE STEP bound,
not a universal public page allowance. Public operation class, filtered-lists decision 5 and the ACTUAL Source
plan allowance govern public reads; Source's 256 per-call input cap is not proof of engine or complete-query work.

Define A current originals, G current groups, M pending memberships, E published epochs, R live minimized
obligations, L live scoped effect keys and H receipt/outbox/binding history. Let D registered dependency rows,
S scopes, F relevant native structural fact rows and n raw entries actually examined in a bounded step. q denotes
an actual physical partition; P=1 is its fixed initial production capacity. Logs mean log(2+size). Rows include filtered,
discarded, deleted, joined/materialized, overlap, lookahead and replay work; blocks include shared index/heap/
payload/catalogue work, not cache misses. O(n log X) means keyed points/writes against named X indexes, not scans.
R/L/H retain O(R+L+H) actual rows/payload plus indexes, while a point on them is O(1) rows and O(log(R+L+H)) blocks.

### Native statement accounting per attempt

Use current `runCommand`, not an imagined cheap command. The kernel Command-and-receipt derivation gives K=7
unreceipted and K=8 fresh receipted framework statements (transaction setup/timeout, native time, receipt lookup
when configured, partition fence, COMMIT). Authorization preparation/finalization, acting-account gate queries,
body SQL and separate wakeup SQL are ADDITIVE. The existing fence SQL already writes result receipt/event/outbox/
write-basis in that SAME statement: count those rows/index/FK effects, not another statement per inserted row. Replay's framework differs
(the kernel derives six plus current authorization); do not count fresh writes on a receipt hit or omit current
authority. Counts are PER ATTEMPT; contention retries to original deadline with jitter up to 100ms and no count cap.

For actual future SQL, let j be job/attempt lock/read statements, g exact group/version/header statements, v exact
claim/custody validation statements, i input/ref statements, p pending/summary/CAS statements, w wakeup statements,
r EXTRA receipt-result statements and o EXTRA event/outbox/write-basis statements beyond the existing fence SQL.
For the existing normal runCommand fence, r=o=0: these writes are already in K; only actual separate body SQL
can make those terms nonzero. These count executed SQL, including zero results,
not function calls; a batched statement may cover several fixed keys but still charges their rows. They are
schema-derived body terms to bind and measure, not invented existing exports or a new numeric allowance.

| Operation                  | Native normal-path statements per attempt                            | Derivation obligation                                                                                                                                                                                                                                   |
| -------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admit final local command  | K_receipted + j + g + v + i + p + w + r + o + authorization/gate     | Exact at-most-two headers/refs; planned-home receipts are fixed scope. Prior ordered acquire commands each pay their own K and body; they are not free or folded into one remote command.                                                               |
| Poll operation native read | K_read + owner + job + scoped-publication/result + current authority | K_read=3 from withReadTransaction BEGIN/SET/COMMIT; one actual owner point. No mutation receipt or durable wakeup. If implemented with a native command instead, pay that executor's K plus this body and prove why; no cheaper assumed port.           |
| Publish local command      | K_receipted + j + v + p + w + r + o + authorization/gate             | v validates mapping plus TWO versioned participant completion records and prior-home custody; p covers admitted-to-published CAS and committed scoped-summary work. Summary fanout happens in retained bounded steps, never all scopes in this command. |

These algebraic totals name EVERY statement category before measurement. Exact j/g/v/i/p/w/r/o native SQL counts
and c_MAX values require actual native storage/producer plan evidence for complete Cost closure. This is not a measured K+body pass. Bounded body size follows constant descriptors and
indexed point/continued work, not a blanket claim that a multi-command acquisition is one transaction.

Actual OP has a different framework: initial time snapshot BEGIN/SET/time/COMMIT =4; serializable transaction
BEGIN, lock-timeout SET, initial timeout SET, partition fence, final timeout SET, COMMIT =6. Thus OP pays
**10 + account fences + authorization/finalization + derived body + actual DBOS enqueue SQL** per attempt, plus
gate work. At most two actual fenced accounts are sorted by the executor; fenceOperationalAccount executes the actual
account-share.sql point once per account (one statement each), including its lock/owner rows and FK/index work. OP adds no command receipt/event/outbox/write-basis/position. DBOS SDK statements
and shared history are not zero and must be captured from actual WorkClient on the SAME native connection.

### Operation evidence

The growth cases below (**GI**) require whole-operation captures. The existing store, mapping, coordinator and
receiving suites establish only their own operations. The 1/8/64 values are harness scale factors over seeded
production-shaped populations of thousands of rows (usually 500 × scale), as described by the kernel README's
[Growth checks](../../../README.md#growth-checks), not populations of 1, 8 and 64 rows. The smallest scale must exercise
every continuation, raw boundary and first/next page shape exercised by the largest; use fixed-operation and
boundary fixtures as needed without exceeding group or slot caps. Keep the separate 64/512/4096 group and 100/101
raw-work axes unchanged. It must use existing `test/support/growth.ts:checkGrowth`
with `rule: 'series'` and native EXPLAIN examined rows/shared blocks/statements, all actual pools/engine captures.
Leading SQL tags `/* identity:source:<operation> */` and `/* identity:control:<operation> */` distinguish growing
statements. Returned/affected row helpers cannot replace plans. Periodic reclaim/wakeup belongs in `prepare` AND
its own growth case, with no subtraction, local catalogue classifier or exemption for untagged setup. Cold/warm
catalogue/DDL/trigger costs and installation waiting remain visible in their actual phase.

### Coherent cap, ordered prepare/acquire, admit and cancel

- Touches: double-collected at-most-two current
  headers/source versions, compact binding, local owner/slot/attempt/group claims, immutable refs and native
  receipts/closed-home fences.

- Bound: O(1) rows PER home command and O(log A + log G + log M + log E +
  log(R+L+H)) blocks; statement sums above per command, plus both effects-free collection passes. No full member
  scan or global history walk. Planned homes are a fixed descriptor from inputs, job home included.

- Growth check: GI `coherent admission and ordered cancellation stay indexed`, pending/control/history independently 1/8/64,
  group sizes 64/512/4096, P=1 cross-home contention, mixed-count/ABA, uncertain RPC and all-table 4097 no-effects.

### Poll, reconcile and publish

- Touches: indexed original receipt/job, current auth/disclosure, actual native
  mapping/two participant receipts, scope frontier and CAS/wakeup.

- Bound: O(1) rows per fixed native completion
  point; O(log M + log E + log(R+L+H) + log S) blocks; K+body per table, EACH released custody command separately.
  Growing scope/receipt fanout is a continued operation, not a poll scan.

- Growth check: GI `poll and publication
  custody stay indexed`, unrelated groups, E and H independently 1/8/64; native pending/completed/replay/revoked/
  hidden/unknown and out-of-order lower publication/cancel paths.

### Standalone current mapping

- Touches: source owner and mapping/birth basis, one relevant control owner,
  batched pending-membership probe and coherent current/scoped-revision probe; final source validation when
  cross-backend.

- Bound: O(b) rows for b requested originals, O(b(log A+log M+log E)) blocks, plus independently
  charged current privacy/Access. Same backend uses ONE RR: BEGIN, SET, source owner, source basis, control owner,
  TWO probes, COMMIT = **8 statements**. A snapshot is a coherent cut; no extra reread/snapshot without an actual
  counterexample. Cross-backend releases source before control and then revalidates source: source<=10,
  control<=6, **16 total**, or **11** pending before final source visit. A batch keeps TWO probes, not per-ID
  queries.

- Growth check: GI `current mapping remains scoped across released snapshots`, M/E/history independently
  1/8/64; all missing/moved paths, pending-after-source, publish-between-reads, newer pending and fresh self.

### Filtered page and cursor validation

- Touches: existing shared batched owner/epoch observation plus TWO
  control probes, existing per-candidate source points and complete source observation.

- Bound: no separate
  readMapping, extra snapshot/client/control SQL or per-ID loop. Fit direct<=12 statements/backend or composed
  `8+4R_reads` (`R_reads` is the number of DISTINCT ADMITTED READS of the common page, `R_reads <= 16` and total
  output slots `<= 128`), one connection/backend; resource leaves, conditions, dependencies, homes and retained
  `R` minimized obligations do not increase `R_reads`, and `R` has no page-read alias. A mixed `subject.search`
  request is one read with at most 12 statements per backend. The `8+4R_reads` formula applies only to composed
  pages. Existing candidate,
  Access, raw/native plan and physical-query allowances apply. Work is page-derived; no S/D scan.

- Growth check: GI `finite owner pages progress under continuous disjoint identity work`, source size/query support 64/512/4096,
  unrelated A/G/M/E and R/L/H independently 1/8/64, complete excluded/NOT/order changes and cursor start/final/
  current checks. The native Source bindings above are required reds until delivered; samples cannot make it pass.

### Register, arm, summary finish, revalidate and repair scopes

- Touches: actual source headers/structural
  dependency index, inverse `(original,owner,scope)`, OLD/NEW dirty capture, native claims, committed summary/CAS,
  receipts and source-local repair.

- Bound: O(n) examined dependency/effect rows, O(n(log D+log S+log A+
  log(R+L+H))) blocks and K_or_OP+body SQL per native home. Registration scans finite relevant source input in
  retained steps; discovery fanout is continued by original/scope, not a per-page scan. A source with arbitrarily
  many scopes gets in-unit keyset continuation with OLD/NEW custody retained.

- Growth check: GI `complete scope
  registration and reordered summaries stay bounded`, D/S/unrelated history 1/8/64, support 64/512/4096,
  registration versus first claim, move/cancel/delayed messages, all-group versus owner-source isolation.

### Mapping, Search and Library canonical effect steps

- Touches: shared immutable affected streams, actual
  source/engine records, structural directory/candidate/extrema, six drivers, OLD/NEW gate/effect/follow/support/
  total and exact native receipts.

- Bound: O(n) examined rows, O(n(log A+log G+log F+log D+log(R+L+H))) blocks;
  each one-home command pays K or ACTUAL OP plus all effect/wakeup SQL, Search pays native engine work/bytes too.
  Structural fanout follows relevant original/scope existence, not number of repeated session facts. No fixed
  per-fact 14-row formula is valid. Divide remaining durable allowance by captured actual elementary-unit cost;
  any original/scope/extrema with unbounded support has IN-UNIT keyset continuation for support/OLD/NEW halves,
  no requirement that the entire original fit once.

- Growth check: GI `canonical effect and first-apply custody
  stay bounded`, originals 64/512/4096, raw boundary 100/101, unrelated owner/support/history 1/8/64, million same-
  scope sessions, first/deep/empty/replay, legitimate first apply in both orders and follow ACK/directory negative.

### Birth and final writer guard

- Touches: actual revision-1/self mapping, native source fence/claim, OLD/NEW
  capture and same-TX deferred home handoff guard.

- Bound: O(1) additional fixed birth/guard rows, O(log A+
  log(R+L+H)) blocks; at most ONE indexed home-handoff-state lookup per guarded write including deferred check,
  actual native command body/receipt/event SQL additive. No Search/control checkout for birth; correct SOURCE
  home. Capture fanout uses continued dirty work.

- Growth check: exact Access birth/verify files above plus GI
  `native writer handoff covers old and queued transactions`, fixed-data open-XID 1/8/64 ONLY if mechanism probes
  active transactions; otherwise no invented active-XID axis. Catalogue locking and waits are not a free trigger.

### Bootstrap, export, receiving custody and exact-head ACK

A committed redirect can reach a native singleton without a terminal-directory enrollment. The
successor's home checks the certified birth, the current owner epoch, the clean captured revision
and the open group before capturing one dirty revision. The ordinary export and acknowledgment
establish directory custody before the predecessor can take a successor ticket. Replays leave a
pending revision in place.

- Touches: indexed topology slots, base/member/dirty
  keysets, source export, native control receipt/frontier, released source ACK.

- Bound: O(n) examined rows,
  O(n(log A+log G+log(R+L+H))) blocks, EACH actual command's K+body. Each saved page costs THREE distinct native
  transactions: export, custody, ACK. Legacy closure needs at least ceil(4096/100) topology pages before metadata, with empty homes
  included; actual capacity is smaller after metadata/lookahead. Large page payload/custody subdivides within
  unit, retaining exact source receipt/head across steps.

- Growth check: GI `all-home cutover retains exact dirty
  custody`, 64/512/4096 group/support and 1/8/64 export/history; h+1, lower keys, deletion/move/saved empty,
  crash export->custody->ACK and native failed/control-owner moves. No hidden export full-copy exemption.

### Minimize, reference acquire, reclaim and wakeup

- Touches: locked generation/ref/header, actual owner/shared
  minimizers, indexed retired generation and member keyset, frontier/receipt/wakeup.

- Bound: O(n) examined rows,
  O(n(log A+log G+log(R+L+H))) blocks and native K+body SQL including refusal/empty/wakeup. Reclaim selects and
  deletes each member (k_MAX=2 for that payload); metadata c_MAX explicitly equals the actual plan's owner/fence
  rows + locked header/ref rows + frontier rows + native receipt rows + wakeup/outbox rows + minimizer/custody
  point rows + empty-range sentinel work. These categories ALL count, including executor gate/body FK work.
  Exact maxima for each are a MISSING native plan binding, not c=0. Allocate at most floor((100-c_MAX)/2)
  members ONLY after Performance confirms c_MAX+2<=100. If metadata cannot fit, split minimization/custody into
  prior bounded native units with locked retained state; no zero-progress reclaim loop.

- Growth check: GI
  `reclaim and wakeup retain local physical bounds`, retained generations and R/L/H independently 1/8/64,
  memberships 64/512/4096, first/deep/empty/replay/ref refusal/minimizer failure/crash and other-partition progress.

### Accounts intent, delivery and durable publication probe

- Touches: one account-home intent insert in the
  existing decision/reversal transaction, primary and three role-first indexes, exact source/control custody,
  same-workflow indexed publication state.

- Bound: one additional intent statement with O(1) examined rows and
  O(log(R+L+H)) blocks, plus actual native command/authorization/receipt work already charged to that owner.
  Delivery commands each pay their actual K+body; each bounded read probe pays K_read plus native owner/job
  points, O(1) rows and O(log E+log H) blocks, never a history scan or request-held wait. Durable sleep adds real
  DBOS shared-history work, captured independently, no command effects.

- Growth check: existing
  `test/access/growth-agent-verification.test.ts` for verify/unverify and the unchanged birth tests named above;
  GI `account intent replay and publication probes stay indexed`, source intent/history and completed jobs
  independently 1/8/64, in-flight verify/reversal, outage/sleep and same-receipt busy/capacity recovery.

Every other page division `floor((100-c_MAX)/k_MAX)` above requires a captured finite c_MAX+k_MAX fit before
activation OR in-unit keyset continuation for arbitrarily supported originals. Continuations retain exact
original/scope/subphase/OLD-NEW custody in native storage and use existing bounded cursor/workflow limits; no
original vector in JSON. A unit too large to ever fit is a failed design, not permanent preparation.

At each three-scale capture, measure B as membership table PLUS ALL index `pg_relation_size` deltas per retained
membership; record generation headers and other relation/index deltas separately. Full membership payload bound
is `(Aq+4P·4096)B`, plus at most Gq+4P headers/indexes and actual O(R+L+H+D+S) payload/index bytes. Record physical
native counts after EVERY durable/crash/replay/abandon state, including bootstrap, unsealed/export/partial-delete/
abandoned and move copies. Measure MVCC, index and vacuum residue separately from logical deletion.

### Library allocation

The delivered Library allocator/schema and `test/library/owner-write-sequence.test.ts` are evidence only for
the primitive. Its test-only entry consumer is explicitly not production writer integration or a canonical
publication receipt. Composed producer Cost must add the two allocation statements and their counter/index
work to its actual command body where allocation is required; repair/rekey/purge must not allocate.
