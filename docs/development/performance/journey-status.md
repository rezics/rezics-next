# Which journey needs evidence?

Use these workload IDs to locate a failure and choose a check that can reproduce it.
All 17 still need evidence for the complete [release conditions](../../areas/performance.md).
The [P01–P17 browser diagnostics](../../areas/performance.capabilities.md#first-public-journey-evidence)
cover a different set of signed-in actions.

Start at scheduled arrival for API work and at input on a device. Keep the first useful
result, correct completion and subsequent visibility on separate clocks. Count every
original, including late, refused, unissued and interrupted work. A failed prerequisite
leaves dependent actions unverified.

Compare the [fixed product block](../../../scripts/performance/product-journeys.mjs)
against all seven original families, including one with no completed rows. For
[public](../../../scripts/performance/public-reads.js) and [mixed](../../../scripts/performance/mixed-api.md)
HTTP offers, report dispatch delay separately from service time. Count transport
timeouts, HTTP 408 and 504, and Kernel 503 `deadline_exceeded` as timed-out
failures. Keep overload and unknown unavailability separate. A dropped k6
iteration prevents reconstructing the exact due slots from dispatch order.
Retain missing counts and withhold timing qualification for that window.

## Shared Subjects

Open one public Character directly, follow the cited work and compare the same record
in two communities. Bring readers back after changing a source or a selection. Run the
[shared Subject cases](../../areas/performance.capabilities.md#one-subject-before-and-after-community-adoption)
with the [mounted Web checks](web-visits.md#read-and-reply-as-a-member).

| ID | End the visit only after checking | Where an apparent success can fail |
| --- | --- | --- |
| F1 | Home, Following, Realm and board have the correct order, membership, focus and return position. | A busy board, a concurrent post or removal of the focused item can expose a missing row or stale permission. Score a closed Home separately from an eligible Following request. |
| F2 | Guest and member open the discussion, continue and return. A member replies to the exact parent, retries a lost response and reads it back. | Verify the draft, ancestors, rights, paid access where applicable and viewer state. Check the author, another reader and subsequent withdrawal. |
| W1 | [Direct Detail](../../../services/kernel/test/community/character-reuse-http.test.ts) and the [complete Overview](../../../scripts/performance/README.md#character-overview) both resolve the work, citation, language and selection. | Inherited and pinned values can differ. Check each child on populated pages, with [source and association withdrawal](../../../services/kernel/test/community/character-reuse-source-http.test.ts) independently. |
| W2 | The [approved correction](../../../services/kernel/test/community/character-correction-reach-http.test.ts) reaches the right readers. They can explain it from the exact visible history. | Include [racing edits](../../../services/kernel/test/community/character-edit-race-http.test.ts), concealed evidence and cold history admission. A changed Global fact cannot rewrite a local pin. |
| R1 | The voter sees local feedback, a durable acknowledgement and the exact private choice on an independent read. | Force a [paused relay](../../../services/kernel/test/content/discussion-vote-journey.test.ts). Measure public count recovery separately and keep unavailable totals unknown. |

## Joint arrivals

**M1.** Compare the same arrivals alone, against shared targets and against unrelated targets
while a chapter, a reply and an editorial decision are published. The
[interference fixture](../../../services/kernel/test/performance/shared-subject-http.test.ts)
offers four arrivals/s per active lane for forum, Wiki, reading and voting. It raises
write-rate limits and omits OpenSearch. Use it to locate interference. Its internal
250 ms clock does not replace the [per-action targets](../../areas/performance.md#product-experience-and-freshness).

Run the [seven-family workload](../../../scripts/performance/README.md#product-journeys)
with ordinary authentication, workers, rate limits and serving indexes on restored
populations. Keep the [product shares](../../areas/performance.capabilities.md#product-mix)
fixed. Compare each family's first failure and tail, count same-voter waits, and check
publication age and the post-drain state. Repeat with new targets and a cold start.
A faster shared read earns no credit for a vote or a publication that never started.

## Search, reading and authorship

| ID | Decisive observation |
| --- | --- |
| J1 | [Start Search](web-visits.md#start-a-search) before hydration and after sign-in. Preserve input method composition, the first tap and the exact query through results. |
| J2 | [Choose an edition](web-visits.md#edition-paragraph-and-return) across two ranked pages, ties, empty results and concurrent writes. Check title, tag, quantity, destination and Back. Exercise [expiry and withdrawal](search-service.md). |
| J3 | Turn pages on one release. Time the first readable paragraph and stable text separately. Verify language, version, history, memory use and current access throughout a long session. |
| J4 | Save at depth and resume on both devices as the same reader. Check lost responses, competing saves, account changes and withdrawal. Reject a nearby paragraph or a different edition. |
| J5 | [Save a draft](web-visits.md#author-and-guest) and retry the same command after a lost response. Check the exact revision, conflict handling, preview and independent reader isolation. |
| J6 | Publish and confirm status, author readback, guest bytes, exact-ID Search and suggestions separately. Stop the worker between apply and acknowledgement. Check [freshness and recovery](../../areas/search.capabilities.md#freshness-and-recovery), then withdraw. |
| J7 | [Return from Inbox](web-visits.md#return-from-inbox) after opening the exact reply. Verify current account, row, scroll and mark state after an intervening change. |
| J8 | Reuse an exact [published revision](../../../apps/web/tests/native/knowledge-journey.host.test.ts) in a [private notebook](../../../services/kernel/test/content/knowledge-private-navigation.test.ts). Grow [history](../../../services/kernel/test/content/growth-knowledge-exact-reading.test.ts), conceal the source and exercise [account erasure](../../../services/kernel/test/content/knowledge-account-erasure.test.ts). Never expose private siblings or ancestry. |

## Capacity and growth

- **C1.** Keep [indexed reads and durable commits](../../../scripts/performance/README.md#database-controls)
  independent of [mixed Book capacity](product-serving.md#score-one-offer). Run the separate
  [public latency check](../../../scripts/performance/README.md#public-read-latency) at 12 journeys/s
  for 60 seconds with zero drops. Check per-class p95 below 100 ms and the two-request walk below
  200 ms. Report exact Search and durable Create tails independently.
- **C2.** At each [large-data placement](../../areas/performance.md#large-data-acceptance), derive
  the [record mix](../../../scripts/performance/README.md#mixed-record-placement) and peak physical
  footprint. Cross the memory-residency boundary. Include both projections, retained history,
  votes, nonresident reads, restart and [retirement](search-service.md#retirement-and-catch-up).
  Measure growth with the relevant result set fixed and with fanout rising.
- **C3.** Trace a visible change to its last required effect. Check [work limits](launch-costs.md)
  and [operation coverage](../../areas/performance/operations.md) against actual storage, replay
  and lifecycle costs. A bounded page can still leave unbounded total work.
