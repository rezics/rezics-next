# Identity, command and account costs

[Kernel Semantic](../README.md)

Use the [shared notation and operation bounds](cost-model.md) when composing these costs.

## Subject identity reference

- Touches: one `core.partition` primary-key probe, one route-leading `semantic.subject` primary-key probe filtered by native visibility, and one descending `semantic.redirect` primary-key range limited to the latest row. The mandatory caller's Access check runs on that same snapshot and retains its own evidence cost. No projection, checkpoint, pending-member, definition, fact, relation, label, media or summary reads.
- Bound: two data statements and three transaction-control statements; at most three examined relation rows, O(log N) blocks, and constant result bytes independent of type/label size, unrelated subjects, redirect/editorial history and relation degree. Invalid ids perform no SQL; missing and nonvisible identities skip Access, and denied sources disclose neither identity nor redirect.
- Growth check: `test/semantic/growth-subject-reference.test.ts`: `reference resolution stays bounded as unrelated history and relation degree grow`.

## Identity epoch publication and canonical access

- Touches: actual source/current-route/control points, coherent cap collection, ordered local claims/attempt locks,
  fixed native mapping/Search/Library custody, complete structural scope registration and committed reader summaries.
- Bound: [the owning Cost derivation](../identity-epoch-contract.md#cost) names A/G/M/E/R/L/H, actual K+body and distinct
  OP costs, local Gq+4P/Aq+4P·4096 retention, page-fit/in-unit continuation and examined rows/blocks/statements.
  Same-backend standalone mapping is one RR/eight statements; cross-backend source<=10/control<=6,total16/pending11.
  Filtered pages share batched observations/two probes/candidate points within existing <=12/backend or8+4R composed
  budgets and one connection. Raw100 applies to durable steps only. No global observation or per-ID loop is hidden.
- Growth check: REQUIRED, UNDELIVERED `test/semantic/growth-identity-publication.test.ts` named cases in the owning Cost
  section,
  using checkGrowth series/leading SQL tags/native EXPLAIN, three-scale group/support and independent control/history/
  live-obligation axes. Reclaim/wakeup is in prepare and its own measured case. Native table counts and relation/index
  byte deltas cover every retained/crash/replay/abandon state; continuous disjoint jobs cannot stall finite owner pages.
  Complete producer/body/c_MAX evidence for all nine items remains required for full publication and Cost closure.

## Identity epoch domain composition

Merge journeys retain the initial 202 and pending poll, then use the managed default worker with the fixture's database, route/session keys and Auth endpoints to observe the same operation as published before redirect assertions; production composition stays unchanged because Semantic already registers the coordinator and fixed Search/Library participants.

- Public entries: `semantic/contract/index.ts` (identity, item, subject and domain ports), `semantic/core/index.ts`
  (next-step, receipt and item projection), `semantic/application/index.ts` (installed Semantic domain),
  `semantic/identity-core/index.ts` (mapping and rating-review classifier), `semantic/identity-core/rating-review-bounds.ts`
  (literal keys/locators/operand limits), `semantic/adapters/native-domain.ts`,
  `semantic/work-module.ts` and `composition/semantic.ts` (`composeSemanticIdentityParticipants`, `composeSemanticDomain`).
- Ports: Library custody (`stepIdentityEpoch`, `readSourcePage`), Search currentness (`stepCanonicalIndex`), Rating review
  (stale/unavailable constructors), Content lifecycle (`checkCover`, `checkCovers`, `importedTupleRoute`), hashing (`sha256Hex`) and routing
  (`routeOf`, `derivedId`, `partitionOf`).
- Touches: the fixed two-port participant composition plus Rating and Content adapters, bound once per worker pool at
  process composition; one job read and one control row per durable page for the next-step derivation; one producer result
  per page for receipt validation. Item projection hashes one reference body per statement and derives slot IDs from the
  routed subject. No new statement, index, table or background work is added.
- Bound: composition is O(1) with no I/O at construction; the next-step derivation is O(1) over the observed row; receipt
  validation is capped at 8 frontier keys, 2048 JSON bytes, 100 rows and one receipt per page; a workflow identifier is O(job
  identifier length); itemFacts/resolveItem are O(F) for F ≤ 512 facts. The existing 100-page segment bound and per-page
  producer call are unchanged, so scale stays with the identity growth checks (`test/semantic/growth-identity-epoch-coordinator.test.ts`)
  and item identity version (`test/semantic/growth-item-identity-version.test.ts`).
- Regression: the fewest tests that pin the composed surface — `test/semantic/domain-application.test.ts` (fake-port
  application without native modules), `test/semantic/domain-composition.test.ts` (native ports, sequencing, receipts,
  workflow identifiers, composed bindings and layer imports), plus the existing item unit and identity-core suites.
  The native composed path is covered by the identity epoch coordinator, terminal closure and item identity-version suites.
- Observed architecture: `--changed` against the assigned base reports no new errors; contract, core, application and
  identity-core have no outward behavior value edges. kernel-semantic baseline rule 2/3 is 361/383 (from 521/384);
  total baseline 8,513 (from 9,390). Kernel value-cycle files 398; largest value SCC 381. Adapter outward behaviour
  edges: Library 19, Search 29, Rating 4, Content 31. Full-graph inherited ratchet errors stay with their owners.

## Command and receipt

- Touches: `runCommand` reads time without a relation and 0/1 receipt by its full PK; fresh fence writes partition 1, outbox 1 (2 for bootstrap), basis 0/1, receipt 0/1 as above. Replay authorizes before receipt, returns its saved response, and skips body/fence. Grow total N and H; fix F, event count and authorization evidence.
- Bound: Fresh rows O(1), blocks O(C), statements K + 1 + body for receipted commands; replay rows O(1), blocks O(C), six framework statements, no writes.
- Growth check: `test/semantic/growth-subjects.test.ts`: `Command and receipt stays within its bound as N grows`, scales `[1, 4, 16]`.

## Subject creation

- Touches: `createSubject`: insert 1 `semantic.subject` via `subject_pkey`; one `insert-facts.sql` inserts F `semantic.fact` rows via `fact_pkey` and F subject FK probes; receipt stores the resolved item, fence emits 1 event. Grow total N; fix F, partition and command history size.
- Bound: Rows O(1 + F), blocks O((1 + F)L + C), two body statements, ten including receipted command; F <= 512 in `writeFacts` before any insert.
- Growth check: `test/semantic/growth-subjects.test.ts`: `Subject creation stays within its bound as N grows`, scales `[1, 4, 16]`.

## Account agents

- Touches: `ensureAccountAgent` reads the node by its derived id and writes at most the subject, its label and the back link. Label synchronization deletes the node's label rows and installs zero or one replacement, without reading or changing other facts. It records a name-free identity revision and subject event. Migration removes prior label history once. Verification is one merge. Inbound link moves append one reversal row per moved link row. The write-rule probe adds the back-link lookup to the batched target-type read. Grow total subjects and links; fix the account, label count, merge page and authorization evidence.
- Bound: Ensure and label erasure touch O(1) rows and statements, independent of previous name changes. Erasure touches only that node's label rows, plus constant revision, subject and command bookkeeping. The write-rule probe adds no statement per target. Both the combined type/ownership read and the account-agent batch read join by the full `(route, subject_id)` primary key. The combined read checks the requested route against the partition and carries that guard to the link through route equality; it supplies no independent back-link partition range. A small link table can be read once for the whole batch rather than once per absent key. Growing populations use full-key probes, including absent links. The account-agent batch read retains its correlated lookup boundary. Native widths 1, 8 and 64 examine at most one link row per key per read as unrelated accounts grow from 500 to 8000. Both use one statement per partition under the existing 257-input cap. Verification uses the existing merge page cost plus O(L) ledger rows for L moved statements.
- Growth check: `test/semantic/account-agent-cost.test.ts`: `account agent ensure uses constant statements as account agents grow`; `account agent ownership probe uses constant statements at targets 1, 8 and 64`; `native target widths 1, 8 and 64 probe exact account-agent keys as unrelated accounts grow`. The native check retains both original scenarios and grows unrelated linked subjects through 500, 2,000 and 8,000 rows. `test/semantic/growth-sourced-writes.test.ts`: `the native100 sourced batch probes account agents by route and subject key` requires full-key index conditions in every observed plan while the fixed 100-command batch retains its source-fence and series checks.

## Private statements

- Touches: one disclosure row per protected candidate, the existing hidden-candidate batch probes, and indexed audience ranges for private page overlays. A private inverse range spans holder partitions, indexed by target and account; its SQL declares that exception. Public background reads always exclude private candidates.
- Bound: no per-statement read is added. Anonymous pages add no statements or rows; authenticated public pages have a fixed audience-range query returning one aggregate row and no private entries. Disclosure updates one statement and performs its ordinary projection, including registered Context layers, O(1) plus that projection. Existing Context suppressions and replacements retain their pages and counts after disclosure or retraction.
- Growth check: `test/semantic/growth-private-statements.test.ts`: `public inverse rows stay flat with 64, 512 and 4096 private pen-name links`, scales `[64, 512, 4096]`, one warm-up per scale.

## Verification reversal

- Touches: the back link, account-node redirect, survivor membership, and the per-filter inbound link rows recorded as moved from the account node.
- Bound: Rows O(links moved from the node), independent of the survivor's in-degree; reversal processes the recorded links in pages and never scans the survivor's links.
- Growth check: `test/semantic/agent-verification-reversal.test.ts`: `verification reversal growth stays flat across survivor in-degree` with scales `[64, 512, 4096]`.
