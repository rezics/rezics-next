# Public filter acceptance and cost

[Kernel Semantic](../README.md) · [Filter source](../public-filter-source-contract.md)

## Native acceptance and cost

`public-filter-projection.test.ts` checks the actual native producer. It uses the migrated DB,
real Access and HTTP create/propose/accept/adopt/moderation; no fixture SQL manufactures selected facts, hints or
consent. It requires 300 selected relation values, a descriptive facet, hidden prefixes and complete absence,
noncombinable crossed qualifiers, compact expansion, rank, retained frontier/replay, release A after B activation,
source mutation and foreign target reduction. Public audience is checked inside an editor AsyncLocal context.
Separate native cases preserve somevalue/novalue qualifiers on concrete values, their complete pin/identity and
concrete foreign qualifier dependencies through suppression, without requiring consumer execution.
The support fixture captures native rows (including removed rows), blocks, statements, backend IDs and wire bytes.

`privacy-reduction-log.test.ts` requires actual subject/tuple/consent/Collection reductions with ordinary
indexers absent, monotonic bounded history, same-home concurrency, receipt/revoked replay, nonreduction/noEffect
and a deferred COMMIT fault rolling domain/head/log back together. Independent home/history cases create/hide
one subject in every home without needing consumer execution. The deterministic tuple/subject-home collision
retains ALL ordered unique entries, scopes only subject assertions by `cause=subject`, and retains tuple impacts,
receipt replay, same-home concurrency and rollback assertions.

Population cases use the actual Search-owned helper/operations and real physical PIT/prepared observations.
They retain registered all4096-behind coverage and caught-up all4096 history, unrelated-key narrowing, own-row
reductions, excluded NOT/name-order changes and reduce-then-ACK. A controller waits outside the measured async
scope while native query/status work shares ONE inclusive capture. No synthetic heads, ACK, returned set, source
identity or casted ready evidence is used. Missing producers remain actual red assertions, never skips or success.
Primitive projection/home/append/log tests remain independent of consumer execution.

### Native measurement attribution

Capture WHOLE `operations.query` plus `readStatus` ONCE, including start/execution persistence, engine, original/
terminal own-row checks, final guard and result bookkeeping. All unclassified statements/plans/bytes remain in
whole-operation accounting. Independently assert both the existing whole direct/prepared/composed page bounds
for actual output slots and the privacy-coverage subset, without granting bookkeeping another allowance.

Actual native role SQL starts with EXACTLY ONE leading comment: `/* semantic.privacy-start */`,
`/* semantic.privacy-final */` or `/* semantic.own-rows */`. Tests select roles from existing `capture.statements`
and native `capture.plans` Query Text, match occurrences AND backend IDs, and require start plus final; missing
or untagged coverage FAILS rather than counting as zero. No table-name classifier, fake tagged SQL or new harness
API is used. Separate own-row work is one keyed statement bounded by page size plus those subjects' pending
reductions, outside the coverage subset but INSIDE whole-page cost. Own-row work merged with final uses
`semantic.privacy-final` and counts as COVERAGE in full. If a native plan needs a third coverage statement,
report raw medians as a failed bound; do not increase the two-statement or row limit.

### Native integration scenarios

| Required scenario                                                                                                                                                                                          | Evidence to capture                                                                                                                                                                                                           |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Complete projection, retained crash frontier, compact expansion, accepted release A after B, crossed qualifiers, hidden prefixes/absence, current dependencies/public audience/internal ineligible routing | `semantic/public-filter-source.ts:publicFilterSource` and native current-selection keysets/retained build.                                                                                                                    |
| Atomic home log, replay/revoked replay, noEffect, concurrency, tuple/consent/Collection immediate reduction                                                                                                | `recordPrivacyReduction` plus append in each listed authoritative writer.                                                                                                                                                     |
| All4096 initialized homes with genuine history; excluded-subject coverage; behind and changed pre/post capture                                                                                             | Native behind/commit-visible cut and complete owner coverage.                                                                                                                                                                 |
| Caught-up small-page observation with all4096 homes/history                                                                                                                                                | Real Search registered physical consumer, all local+foreign refresh-visible repair/ACK; zero behind/changed homes must fit shared 2 statements/64 rows, with native bytes/points/blocks measured. No fake caught-up callback. |
| Reduce then ACK during query: final current heads are clean but changed-since-start remains visible                                                                                                        | Same real consumer plus native commit-visible cut; pause actual query between engine result and final observation, reduce and genuinely repair/ACK, then require preparing/restart.                                           |
| positive harem, NOT harem and order remain preparing until local AND dependent foreign refresh, including excluded subjects                                                                                | Search complete admitted plan execution, native local+foreign sink refresh ACK and current key routing.                                                                                                                       |
| reduction between execution and disclosure: revalidated current head changes and prepares                                                                                                                  | Actual query execution/disclosure seam plus native start/revalidation.                                                                                                                                                        |
| late old source snapshot cannot resurrect an indexed or prepared row after ACK                                                                                                                             | Actual sink external-version fencing, dependent own-home refresh and prepared generation CAS.                                                                                                                                 |
| late foreign dependency registration checks already-reduced owner and blocks ACK until repaired                                                                                                            | Complete internal ineligible locators, actual native registration/publication barrier plus foreign repair routing.                                                                                                            |
| crash after sink effect with ambiguous response cannot ACK before actual winner refresh                                                                                                                    | Actual sink crash/ambiguous-response schedule, refresh-visible winner verification and guarded ACK.                                                                                                                           |
| pending identity epoch prepares independently; published epoch alone does not acknowledge privacy                                                                                                          | Actual Search query seam and independent identity epoch read.                                                                                                                                                                 |
| missing moved or unavailable owner is not pristine; explicit initialized empty home has head zero                                                                                                          | Native observation initialization/ownership-failure schedules.                                                                                                                                                                |
| privacy log rejected-key history resumes all keys under bounded pages and lossless positions beyond Number.MAX_SAFE_INTEGER                                                                                | Native history maintenance/pruning/rejected-key fixture and real counter boundary.                                                                                                                                            |
| Narrowing: unrelated key reductions do not block; matching-key reductions on excluded subjects do block; returned subject-wide reductions block every key                                                  | Actual admitted filter/order inputs, indexed complete reverse routing and real consumer ACK/revalidation.                                                                                                                     |
| Three-scale served share at 64/512/4096 with arrival rate rising with population                                                                                                                           | Search direct/prepared native plans, actual repair/ACK latency and served/preparing counters. Zero data, fabricated ACK, lowered mutation rate, omitted foreign work and permanent preparing cannot pass.                     |

Search owns its consumer, preparation, freshness, admission and default API behavior.
Semantic owns complete projection, authoritative append, native observation and the dependent
refresh on the original home. Capture actual physical work for both.

### Projection and preparation step

- Touches: native current-selection keysets, every raw/rejected/reread/dependency key, original/terminal Access,
  source/qualifier/consent owners, bounded records, retained build frontier and existing durable work.
- Bound: one internal `PublicFilterCost` per step; input keys at most 1000, result writes at most 1000, one frontier
  write, at most 8 Access plus dependency points per input, rows at most `64 + 16 × input`, blocks at most six per
  budgeted row, 16 statements per backend, four engine searches, one connection per backend, responses at most 4 MiB.
  Split large dependency work into retained phases. Finite total input is linear; replay rereads at most one step.
  Fixed scalar counters count actual work, not guessed Access exemptions. Harness captures backend work separately.
- Growth check: native captures at 64, 512, 4096 relevant items, history independently growing, hidden prefix,
  compact/expanded, interruption/replay and late dependency registration. Every step obeys exact ceilings, no slack;
  examined rows constant and blocks logarithmic for fixed step, total preparation linear. Initial red is not proof.

### Privacy append and history page

- Touches: one home head lock/increment, bounded cause/affected keys and append in existing transaction; bounded
  history keyset and retained repair frontier, with every rejected key/lookahead charged.
- Bound: one native command's bounded append, no cross-home fanout in reduction transaction. History/preparation
  pages use the step ceilings above, including rows/points/statements/bytes and failed work. Head positions never
  convert to Number. One connection per backend, released before another owner or external sink.
- Growth check: native commit/rollback/replay/concurrency and rejected-history pages at 64, 512, 4096 entries,
  actual owner pools and tuple/consent/target/Collection reductions while ordinary relays are paused.

### Public query head observation and revalidation

- Touches: logical all4096-home population/dependency coverage through indexed behind/changed reads, actual
  consumer-specific ACK, source-key routing, returned-subject reductions, current candidate/source authority and
  independent identity epoch. Include every raw/rejected/reread/removed row, byte, backend and owner checkout.
- Bound: both observations together at most 2 statements and
  `64 + 2 * (homes with unacknowledged reduction + homes whose head changed since start)` examined rows per PAGE.
  Never scan all heads or hide scans in aggregates/hashes/JSON. Physical bytes/points/blocks/connections are
  measured and charged; unresolved control byte/point allocation goes to Performance with actual capture, not an
  invented exemption or larger limit. Main direct/ready/composed page budgets in Filtered lists remain unchanged;
  the observation is shared once across composed reads. No connection is held across another owner or engine I/O.
- Growth check: genuine4096-home history plus caught-up zero/small pages, behind/changed and reduce-then-ACK
  schedules with native pre/post capture. Search additionally owns 64/512/4096 population/matches/sparse/history/
  owner/alias/deep-page and composed16-read/128-slot cases, actual repair/ACK latency and served share that does not
  fall as reduction arrival grows with population. Existing Source256 checks or this type-only fixture are not
  that evidence. Report exact missing primitive/capture before claiming feasibility or growth success.

### Shared interfaces

The canonical import/re-export is `PublicFilterQueriedObservation` from Search. Search consumes
`PrivacyReductionHead` and `PrivacyReductionObservation` through `semantic/index.ts`; those types remain defined here.
Source retains
`PublicFilterDependencyKey`, nullable `PublicFilterProjectionRecord.indexed`, `PublicFilterReadContext`,
`PrivacyReductionObservationRequest.population.{queried,start,execution,context}` and
`PrivacyReductionObservation.observed.blocking`. It removes duplicate requirements/returned-subject input types
and the live/null-consumer shortcut. The factory and exactly THREE Source readers are unchanged. These are
current shared interfaces, not native feasibility evidence. Their installed binding and captured-window
repair implementation are described below; the complete serving and growth obligations remain distinct.

### Required integration schedule

The native binding now resolves the registered Source identity and immutable read definition through the
installed Source and Search custody modules. Maintained population and the default page root have separate Search-owned acceptance. The following full
integration schedules remain required native acceptance obligations:

- A relevant local, tuple, foreign target/qualifier, consent or Collection reduction during actual PIT/prepared
  execution, with complete local AND FOREIGN repair/refresh/actual ACK before final; pending is empty but the
  ORIGINAL immutable execution still prepares/restarts. Repeat irrelevant excluded keys (serve), own-row unrelated
  keys (prepare), zero-hit NOT/name-order and a new query on an already unsafe old observation. Local/native
  narrowed races are executable here; Search's complete FOREIGN/native transport schedules remain required.
- No-trigger imported tuple repair: fence one tuple while Search is paused, withhold it immediately, resume with
  NO unrelated subject edit, injected anchor event or checkpoint advance; actual physical document removes only
  fenced support before ACK. Ordinary-trigger keyed repair does not close this red schedule.
- Delay real old writes before send and after native effect/ambiguous response; physically delete/refresh, allow
  native `gc_deletes` pruning, then release every old writer. After ACK no old/ambiguous write becomes visible,
  and deleted engine documents remain physically absent. Real drain and durable all-writer/retained-copy custody
  are required; checkpoint CAS, finite delete retention, permanent soft tombstones and candidate suppression
  cannot substitute. `aroundApply` is an actual enrollment/observation seam, not a coverage certificate.
- Retain original AND terminal own rows across real native redirects, full current subject/candidate/field Access,
  pending identity epoch, late registration/restoration and moved/missing ownership. Exact affected-subject and
  dependency locators plus minimized-source completion are still missing for all-role editorial/agent/Zone
  erasure. `accountAgentId` alone omits other roles and verified terminals. Accounts shared-history receipts/
  outbox/durable work and Content delivery retain their own custody obligations. Observe the FULL existing owner
  family: `session.lifecycle`, `holding.kind/status`, `entry.owner_write_seq`, including same-state writes.
  No private-fact mirror, permission certificate or fabricated completion port fills the Source erasure gap.

### Commit order and growth

A real producer needs indexed narrowed commit-visible behind/changed access with atomic registration and
maintenance, complete owner coverage and durable old-writer/retained-copy custody. Per-home sequences, UUIDs,
wall time and precommit allocation are not a global commit-order cut. Cross-table partial index predicates do not
exist. Colocated summaries only close lost-dirty with full atomic maintenance, and their definition/consumer fanout
must itself be bounded. Latest-key state loses earlier relevant reductions; key-leading indexes and history
classification multiply examined work. A global transactional UPDATE lock is a conditional one-database proposal,
not selected cross-home command placement or serialization.

Ordinary PostgreSQL statement visibility handles lower-XID late commits. Application work uses the original
indexed pending/behind/changed paths; it does not enumerate active XIDs or meter invisible engine versions.
Growth acceptance still counts every design-visible key, row, fanout and expansion under the unchanged bounds.
A lower-XID reduction visible after start must remain pending or leave a later applied change generation that
the current final observation detects, even after repair and ACK.

Refresh of a same-version external-write conflict may preserve the OLD winner: FOREIGN repair needs dependent
source-own anchored advancement and actual repaired winner/visibility. Native engine write-block verification
drains admitted writes only while installed, not delayed requests after unblock. Cold internal subject-key
traversal still needs lossless concurrent creation/change handover, pinned required-log retention and gap/epoch
recovery; legacy label/history hydration is neither public truth nor cheap key enumeration. Unknown custody or
registration cannot become none/erased/clean, and permanent preparation fails quiescent finite progress.

Exercise the installed binding, captured-window repair, all writers and retained copies. Measure
minimized-source completion across every role, direct, prepared and composed query costs, served share
and latency at 64/512/4096 with rising reduction rates. A working Source alone cannot prove the default page.
