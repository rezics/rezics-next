# Definition publication schedules and costs

[Kernel Semantic](../README.md) · [Definition publication](../definition-publication-contract.md)

## Native schedule matrix

No matrix row below is represented by a skipped test, optional driver, mocked successful validation, `true`,
`complete` or `noData` helper. They are outstanding native acceptance schedules. Assert actual original permits,
CPU waiters, live/idle/retired threads, outstanding jobs, owned/transferred/parent/result/cache bytes, held
connections/gates and effects after EVERY listed step, not merely at the end. Existing fixture pool/Auth ownership
must remain; do not swap another pool into its kernel to make measurement convenient.

| Schedule                        | Causal steps and required assertions                                                                                                                                                                                                                                                                                            | Available producer / precise missing owner boundary                                                                                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First publication and replay    | Validate current bundle and new three-type/twelve-property fixture independently; cold POST 201, native GET/body/digest, same-key 201/no effects, new-key 200/current command effects, changed-key-body 422, malformed 400; remove real grant, replay 403/no receipt disclosure; valid over-work POST 422/all effects unchanged | Delivered named HTTP test uses unmodified `createSemanticDriver`, its real shared Auth and fixture pool; direct fixture grant deletion follows real-access.ts, not a custom permission checker                               |
| CPU progress                    | Enter actual checker phase, hold its internal phase barrier outside command; complete unrelated ordinary GET and reserved Auth request before release; resume same actual proof; observe real active CPU separately from a parked barrier                                                                                       | REQUIRED Core/Definitions internal actual-job phase barrier and checker entry/exit producer; shared Semantic/Auth request producer already exists                                                                            |
| Ownership and digest binding    | Hold after snapshot/before proof; mutate original nested body (including partially frozen ancestor); release and require original digest/body/receipt, changed input conflicts; repeat Unicode, -0, aliases, cycles, holes, getters/toJSON and wire/canonical-byte/collection/cap boundaries                                    | REQUIRED Performance owned-wire producer and Semantic binding before BOTH hashes; HTTP driver serializes immediately and cannot prove internal ownership                                                                     |
| Publication authority           | Seed identical body in DB A; request in DB B must miss despite process cache; use different pool identities, composed-only body, restart and eviction; corrupt cold stored body must fail actual proof/digest before runtime                                                                                                    | Existing `readRelease(...,{composed:false})` and fixture pool; REQUIRED Semantic same-pool published-existence binding and separate runtime-read cache producer; independent two-driver schedule without retargeting Auth    |
| Digest context/transfer         | Use real account/delegated/anonymous Auth; maximum body/context fits; transfer detaches parent views; compare job digest byte-for-byte to existing requestDigest; change each identity field; hold/cancel and inspect no parent retention or late context echo                                                                  | Existing Auth registerClient and resolved delegated-token producer; REQUIRED native maximum admission, shared requestDigest core and Performance/Core transfer/disposal instrumentation; size witness proves arithmetic only |
| Capacity                        | Fill K jobs under original permits; fill at most permits-K CPU waiters; next admitted-capacity overflow uses existing overload; release one job, resume oldest admitted waiter without new permit/deadline                                                                                                                      | REQUIRED Core internal sub-lane accounting bound to actual Admission, not new public API or helper queue                                                                                                                     |
| Deadline and cancellation       | Enter actual proof, expire original 2,000 ms deadline or abort; return typed refusal/no effects; observe retired slot; inject late result, observe discard; only actual exit permits replacement                                                                                                                                | REQUIRED Core actual running-thread cancel/exit and original-deadline notification producer; default deadline and JobContext already exist                                                                                   |
| Error/startup/exit not observed | Fail startup, worker error and repeated deadlines; hold exit acknowledgement beyond approved cleanup bound; assert active+retired<=K at each transition, NOTREADY, no replacement, no unbounded bytes                                                                                                                           | REQUIRED Core/Work runtime physical exit/reclamation evidence and readiness observation; timer/close notifications cannot supply it                                                                                          |
| Shutdown                        | With live, idle and retired slots and a waiter, initiate normal shutdown; cancel/drain, await physical exit of every thread, counts/bytes zero BEFORE pool end                                                                                                                                                                  | REQUIRED Work/Core shutdown ordering and physical thread/heap evidence; existing service relay stop does not prove CPU disposal                                                                                              |
| Fresh Access and retry          | Hold actual preparation beyond evidence TTL; revoke/suspend during hold; release; record mint T then prepare Access then authorize before receipt, denied replay returns no stored result; force native contention retry and observe fresh T/evidence without repeating immutable proof                                         | Existing `runCommand`/real Auth/Access producers; REQUIRED Core CPU barrier plus Accounts internal per-attempt trace and native contention schedule; never transport T/Access into job                                       |

## Cost rows

### Diagnostic envelope size accounting

- Touches: existing bounded pure size witness, canonical receipt-envelope framing and this owning contract;
  no database, native authority, request, queue, runtime pool or persisted body change.
- Bound: fixed three-field context, at most 1,024 client UTF-16 units and 92 requested_by bytes; C includes
  the eight BODY-prefix bytes exactly once. Full input/checkpoint/native history obligations remain unchanged.
- Growth check: retain 64/512/3,993 changed-input diagnostics and every native HTTP outcome. This arithmetic
  correction supplies no new measured native Cost, maximum-body margin, heap slope or physical-exit evidence.

### Cold publication

- Touches: one owned wire buffer and parse; current distinct P_new proofs with actual A; all repeated byte passes
  and own input loops listed above; native current Auth/Access, published-row insert attempt and command effects.
- Bound: A <= 16,384; wire <=4,259,840 and canonical release <=4,194,304 bytes; linear own loops and
  explicit key/source sorting, fixed passes and no repeated growing membership scans. Statements constant in
  unrelated history. These construction obligations are not a delivered full operation counter.
- Growth check: full current bundle plus 64/512/3,993 changed properties (4,096 total at the boundary), retaining
  actual safe proofs/byte measurements. Independently seed prior publications 1/8/64 with changed input fixed.
  The own-loop observations above cover the copied index loops; remaining Library/filter counters and native
  SQL capture on original Kernel, shared Auth and all library pools are REQUIRED.

### Warm same body

- Touches: this request's own parse, both canonical hashes and indexed same-DB/pool published-digest existence
  probe; finite initialized fixed proofs supply zero new checkpoints on exact hits. Publication needs no body cache.
- Bound: O(owned bytes plus key sorting), constant native statements/history; byte work is not zero. Current
  existence and validation-policy authority remain necessary even if a digest was seen in another pool.
- Growth check: warm same-body native publication at independent history 1/8/64, actual existence statement and
  proof counters. Cross-pool, composed-only and cold stored-body schedules use real authority boundaries. REQUIRED
  Semantic publication binding and all-pools capture; existing GET only covers functional runtime reads.

### Exact replay and new key

- Touches: current native authentication, fresh T, Access preparation/authorization and receipt lookup; new key
  additionally uses the existing-digest command/event path. Both canonical digest domains still bind owned input.
- Bound: constant native statements/history; same key adds zero effect; new key adds one receipt/event/write basis
  and no duplicate release. No prepared data bypasses current Access or reads a receipt early.
- Growth check: native current-Auth schedules at independent history 1/8/64, exact 201 replay and new-key 200,
  conflict 422 and revoked 403. First named test is executable; REQUIRED all-pools capture and per-attempt trace.

### Resource schedules

- Touches: original permits/CPU waiters, K fixed threads, retirement, transferred input, ingress pre-admission
  reservations, parent/result allocations and physical shutdown. Runtime-read cache has its separate bound above.
- Bound: active+retired<=K after EVERY transition, CPU waiters<=permits-K, original deadline; no replacement before
  observed physical exit, shutdown zero before pool closes. Process bytes follow the formula above, not a Bun heap cap.
- Growth check: matrix schedules, repeated deadline/abort/error/late-exit cycles, H0/c job-heap observations at the
  three changed-input scales, actual ingress reservations and physical cleanup. REQUIRED Core/Work instrumentation
  and Performance memory/cleanup approval. HTTP success or shape counters do not prove cleanup/concurrency.

Native SQL must use `growth-capture.ts` and `catalogStatementBound`/`withoutCatalogTexts` from `growth-cost.ts`,
including nested captures for separate databases and all pools. `openGrowthDatabase` currently constructs its
own instrumented pool and owns the state required by `capture`; it cannot be retrofitted by assigning a different
pool to `driver.fixtures.pool`. REQUIRED Performance/shared-fixture capture attachment to the existing Kernel
and shared Auth/DBOS library pools, preserving ownership. Catalogue statements use the shared classifier and
background statements remain outside request cost. Old permissive-Access growth tests at 1/4/16 are storage
evidence only; no native 1/8/64 real-Auth statement counts are claimed here.
