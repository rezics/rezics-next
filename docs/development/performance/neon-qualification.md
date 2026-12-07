# Neon audit implementation and qualification

The tested application revision is `ff1be212dac5c` on `codex/rezics-performance`. The original audit reviewed
`dev@40d15c0ea0adf`. The decisions below cite installed source or the boundary that still needs proof. The
baseline throughput and the audit's 100× projection describe different evidence.
[Original Neon report](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/rezics-100x-performance-plan.md) ·
[Required-side-effect decisions](audit-side-effects.md) · [Capacity contract](../../goals/performance.md#acceptance)

## Original findings

| Neon item | Status | Installed work or remaining decision |
| --- | --- | --- |
| P0-1 HTTP process topology and ingress | Incomplete | Isolated four-listener runs exercise the ordinary server. The proposed default 4–6-process launcher still needs an aggregate admission and connection-budget qualification. The historical one- and four-process rates span distinct revisions and seeds. |
| P0-2 repeated Detail admission | Incomplete | `893008175033f` and `e40503be1a70a` share the native permit through Detail authorization and related labels. `1aeb3065c67c7` folds Link suffix evidence into its checkpoint. The all-route single-entry and one-checkout targets remain open. |
| P0-3 held permits, bearer and body admission | Incomplete | `9a0729ba29c38` releases Create admission during contention backoff. `74fdc08df10fe` bounds per-lane queue work and `4c6d0269c130f` moves route body budgeting to mount. Qualification still needs aggregate body, bearer and data caps across listeners under competing traffic. |
| P0-4 global standing ballot row | Implemented | `f46805780e1dd` and `424426a9f6437` derive standing ballot authority from the exact initialized Subject. `a3826c63dcb3d` records native savings. Revocation, explicit exceptions and temporal authority remain in the owner. |
| P0-5 two-lane retry gate | Implemented | `45bff9f53c8eb` and `afa26addee0ac` scope retry admission to the actual home. The ordinary Book gate test covers a held home and the historical stripe. |
| P0-6 revision-lane and freshness collisions | Incomplete | The lane-only expansion and detached freshness write experiments regressed matched mixed throughput. Ready dispatch, matched publication and WAL attribution are recorded in `bb565b71a9f10`, `d63b5587d860d` and `6e9192359e522`. Qualification needs fewer occupied commits and correct advancement in both owners. |
| P0-7 WAL during reads | Incomplete | Shared immutable Home ordering and exact retirement landed in `2b1dfc0af0663` and `21bb7620a00ae`. Retained and signed Book row projection landed in `ac5cd68345fca` and `11af549861a45`. Stateful retirement and ordered continuation still require native evidence. |
| P0-8 read SQL and verification amplification | Incomplete | `75ddca3938f37` and `33a90df20c762` use one warm Definition exchange where allowed and preserve individually metered admission for repair. `05729db721220`, `1aeb3065c67c7` and `b069ff8055592` reuse Detail and Discovery proofs. General single-snapshot and O(1) closing-proof claims remain unqualified. |
| P0-9 relation filtering and engine rounds | Incomplete | `042d3017c4c51` qualifies indexed name order. `e1f09599de0e4` and `1b8da7febb8b8` remove terminal and ranked-row work. The audit's own source review corrects the initial empty-array defect claim because the relation builder later appends disclosed statements. A general engine-round target still needs a matched trace. |
| P0-10 application CPU | Incomplete | `11af549861a45` and `ac5cd68345fca` remove unused result projection and `b069ff8055592` shares admission. The proposed application CPU target, registry cache and general byte-forwarding require complete Search timing and current disclosure proof. |
| P0-11 publication parking and empty maintenance | Incomplete | The installed Search worker passes the transport-home budget. Discovery classifies trusted maintenance and closes its exact checkpoint through `indexer.ts`. `bb565b71a9f10` dispatches ready cohorts without dwell, and `069199a1cf923` verifies the two owners through physical replacement. Durable-ready Subject transport still needs the combined recovery and load qualification. |
| P1-1 Book write amplification | Incomplete | `d6d0140b77541` and `77532b472e657` seed the final canonical name, retaining required invalidation and erasure captures. `a61a76079d983` removes the three redundant indexes. `ff1be212dac5c` shrinks persisted wake messages. Exact Source and History obligations still require their independently accountable roles. |
| P1-2 cold publication and sparse cut | Incomplete | `17481685cd043` and `9147dfcc499c4` combine certified empty Discovery steps. The Subject sparse bound supports 33 Books and budgets up to 92 raw keys. `33a90df20c762` repairs the reproduced metered startup failure. The larger C seed still takes minutes to open both aliases. |
| P1-3 physical scale and schema | Incomplete | Redundant-index removal and routed erasure work landed in `a61a76079d983` and `927a66338af11`. General 64–256 physical partitions, temporal GiST replacement and the 1B/3B/10B multi-shard design still require owner-specific layout and native scale qualification. |
| P1-4 Web and Reader waterfalls | Incomplete | `5c07b25862c29` uses the installed Hosted Catalogue `partPath` route for exact Reader ancestry. `b008c2b2eb99a` removes the Global Subject subview round trip. A combined Subject BFF and full Search/Reader route, hydration and asset measurements remain open. |
| P1-5 maintenance and unaudited domains | Incomplete | `07130bf576972` and `e09311e3d5ecc` add the committed Messaging wake and validate its recipients. `f12a46a3f9a3c` and `97f7b3d9c3ba7` close the Library export control. Keep the remaining domain growth and correctness items open against their own contracts. |

Source checks for topology and admission, both publication paths and Reader are in
[HTTP admission](../../../services/kernel/src/http/admission.ts) ·
[Search worker](../../../services/kernel/src/search/work.ts) ·
[Discovery and Subject intake](../../../services/kernel/src/search/indexer.ts) ·
[Hosted Catalogue route](../../../services/kernel/src/content/hosted-chapters-routes.ts) ·
[Reader ancestry](../../../apps/web/src/books/reader/native-mapper.ts).

## Phase and contract decisions

| Original recommendation | Status | Decision and evidence |
| --- | --- | --- |
| Phase 0 redundant indexes and strict admission reuse | Implemented | The three indexes were removed and selected Detail admission was shared in `a61a76079d983` and `893008175033f`. Preserve native guards for each admitted statement and erasure effect. |
| Phase 0 optional matcher, release, registry, double validation, engine profile and document/history budgets | Incomplete | `b069ff8055592`, `1b8da7febb8b8` and the bounded Definition commits cover selected work. Report whole-shape savings only after checking the active owner and iterator limits. The original P0-9 claim about every relation lane becoming empty is declined based on the actual builder. |
| M15 and M16 document table and History body ceilings | Implemented | `6a9bc19d85ab0` enforces table-map budgets at the document boundary. `a87f9e34be746` charges History revision payload bytes before hydration. These are bounded-input guards with separate owner receipts. |
| Phase 1 statement lifetime and read custody | Incomplete | Bounded native statement lifetime and warm exchange landed in `ed67d4187ff03`, `75ddca3938f37` and `33a90df20c762`. The global timeout-only replacement, blanket prepared-statement conversion and one-transaction targets still lack representative evidence. |
| Q2 universal stateless cursors and zero WAL | Declined | Exact retirement, lost replies, selected population and continued current disclosure require recoverable witness state. The selected bound-preserving Home and Search mechanisms are `2b1dfc0af0663`, `ac5cd68345fca` and `11af549861a45`. |
| Q3 reuse one snapshot or closing evidence | Incomplete | Owner-local reuse and current withdrawal proofs landed. The full external Search cut still needs source, disclosure and physical generation witnesses. A single cross-owner PostgreSQL snapshot cannot establish the current OpenSearch cut on its own. |
| Phase 2 transaction-only erasure pointer and local rate bucket | Declined | Immutable Source and each recoverable artifact/role must remain discoverable. Speculative replica credits can strand unused quota, and charging within a rolled-back command changes the accepted-attempt budget. Exact duplicate capture removal and birth name changes are installed. |
| Phase 2 asynchronous Context, effect receipts and Auth consent | Implemented | `1eacbebb65240` moves Context repair to its native worker, `be443686df82d` batches Source roles, and `c983f9575c006` groups contiguous receipt-only admissions. The current Auth consent worker advances a bounded account/client page. Higher fanout and release qualification remain distinct gates. |
| Q5 mandatory one physical index and checkpoint | Declined | Subject and Discovery independently prove complete visibility, versioned effects and withdrawal. Native ready dispatch and shared transport can retain separate outcomes. The two-corpus design remains current. |
| Additional checkpoint shortcut suggested by WAL attribution | Declined | The durable zero checkpoint pins original payloads against cleanup. The native retention test demonstrates that inserting the pin prevents the same cleanup previously allowed. A candidate can batch admission of already-ready homes, commit all pins, then re-read the input before applying it. |
| Q4 ETag/body cache, Phase 3.2 partition/temporal redesign and Phase 3.3 larger OpenSearch layouts | Incomplete | A body cache must prove current disclosure before returning bytes or 304. Shard layout, physical routing, ranking equivalence and hot-row widths still need matched scale evidence. |
| Parallel track and the eight uncovered domains | Incomplete | Reader, Messaging, Library export and Global Context increments are listed above. Economy, Geo, Messaging, Footprint, Incentive, Achievement, Launcher and Zones still need a combined three-scale audit. Q30, Q31 and R09 are outside the verified receipts here. |

Neon's nine rejected experiments remain outside the rollout. The retained decisions cover the strategy rewrite,
larger buffers alone, prepared statements without round-trip savings, a two-partition split, lane-only widening,
artificial batching dwell, isolated micro-optimizations, a single-route throughput strategy, and simultaneous
CSS/JavaScript preload. [Owner decisions and counterexamples](audit-side-effects.md) ·
[Capacity and mixed controls](capacity.md) · [Checkpoint retention test](../../../services/kernel/test/history/subject-retention.test.ts)

## Native checks and capacity

This section records the pinned run results and compares only the named workloads. The combined check uses a
private runner overlay for `fsync`, `synchronous_commit`, and `full_page_writes` on and the test OpenSearch
signer. The application code remains at the tested revision. The mixed diagnostic uses ordinary Subject and
Discovery publication and restores one source catalogue for both arms.
[Pinned source and commands](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification) ·
[Runner overlay](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/durable-check-overlay.patch)

The registered A preflight returned SSH exit 255 when the proxy closed the connection. The C diagnostic
keeps the 75/15/10 proportions and has its own host and offer rate. It cannot qualify the single-A floor.
[A preflight](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/host-a-preflight.json)

### Commands and revision custody

Run the combined check in the private detached checkout at `ff1be212dac5c7c6fa34821f5731c94fdfc79a54`.
The runner overlay SHA-256 is `5b2f098706298386cfd0a89f3ef78cdd03fcca80a740da5e6627933dbdbab399`.
The later fixture-only rank-key forwarding change is `11eafaa457595`. It does not change Kernel application code.
The recovery retest also includes `a65bb924659da`, which budgets cold opening separately from the
existing interruption and publication checks and records the actual generation phase on timeout.

```sh
bun scripts/remote-check.ts --allowed-hosts c --estimate-ms 470000 --max-ms 1500000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=2 bun run --cwd services/kernel check --tests-only \
  test/search/book-word-filter-http.test.ts test/search/book-rank-window-reader.test.ts \
  test/search/subject-current-visibility-recovery.test.ts test/semantic/book-canonical-birth.test.ts \
  test/semantic/book-create-home.test.ts test/search/discovery-projection-custody.test.ts \
  test/search/discovery-book-dispatch.test.ts test/semantic/public-filter-generation-completion.test.ts

bun scripts/remote-check.ts --allowed-hosts c --estimate-ms 390000 --max-ms 1100000 . -- \
  env BOOK_CREATE_PAIR=1 KERNEL_CHECK_CONCURRENCY=1 bun run --cwd services/kernel check --tests-only \
  test/search/book-word-filter-http.test.ts
```

Reuse the 14 canonical-generation and Effects assertions at the unchanged tested source and the 12
subject-retention and relay-order cases at the pinned application revision. These are functional receipts
from the standard native test fixtures. The combined check above uses the durable runner overlay.
[Canonical and Effects receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/side-effects-wave-16/coordinate-wakes-corrected-checks-c.log) ·
[Retention and relay-order receipt](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/side-effects-wave-16/checkpoint-retention-c.log)

### Results and open gates

The combined C run `mxd7c3vr-4e846cb0` passed the signed Book rank window reader, Discovery dispatch,
Discovery projection custody, durable canonical Book birth, and exact home admission files. The Book
filter case returned the correct first page and Detail, then failed to find a retained rank cut before
resuming the split page. The fixture had omitted the configured rank keys when constructing the worker
and HTTP environments. The retest at `11eafaa457595` supplies the same isolated signer to both.
[Combined check output](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/final-combined-c.log) ·
[Signed fixture retest](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/signed-book-filter-retest-c.log)

All six installed Subject recovery scenarios stopped at their initial 60-second readiness gate.
Those attempts did not reach their interruption, recovery or visibility assertions. The targeted
retest covers lost bulk acknowledgement and a withdrawn hit under the longer cold opening budget.
The separate Subject generation completion and Discovery recovery receipts cover their respective
native boundaries.
The C mixed capture is scheduled after the native checks release the host. Both A and B preflight SSH
connections closed before a workload started.
[B preflight](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/host-b-preflight.json) ·
[C mixed command and sequencing](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/run-mixed-c.zsh) ·
[Targeted recovery retest command](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/final-qualification/run-recovery-c.zsh)

The earlier matched C Create-only diagnostic used four listeners, 100 scheduled Create offers per second,
the same restored seed and actors, and a 20-second window. It recorded 53.45 timely durable Creates/s
with publication active and 70.45/s after stopping publication at the covered seed. The ordinary arm
ended the additional 30-second observation with 907 Subject and 808 Discovery positions still pending.
With both publishers active, a later retained-WAL control counted 1,489 timely durable Creates and
1,493 commits through client drain. Its later checkpoints still owed 1,264 Subject and 1,158 Discovery
positions, with oldest ages of about 44.1 and 42.6 seconds. That control used a fresh roster. Both
results price Create and publication on C ahead of the final mixed pair.
[Matched Create-only diagnostic](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/side-effects-wave-15/book-create-matched-comparison.json) ·
[Ordinary retained-WAL control](/home/edge/projects/rezics/rezics-next/.temp/neon-performance-audit/side-effects-wave-16/ordinary-wal-retained-c.log)
