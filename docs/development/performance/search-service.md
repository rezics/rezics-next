# Search under change

Suppose a reader has page one open when another author publishes a stronger match.
A safe continuation keeps the original order and expiry. A fresh search has to find
the new winner. If any result becomes private, the current disclosure check takes
precedence on both visits. Apply the [Search contract](../../../services/kernel/src/search/discovery-query.md)
and measure the complete result, including refusals and recovery.

## Prepare public lists

Separate three kinds of work when pricing a shared [Discovery population](../../../services/kernel/src/search/discovery-candidate-coverage.ts).

1. **Before the first visit.** Count input capture, compilation, registration, publication
   and receiver catch-up on a fresh store. Include first use after restart. Restoring a
   populated index skips some of these costs.
2. **On each visit.** Compare cold and overlapping Home, Kind and Book pages. A name-ordered
   page needs the actual sort dependencies, Definitions release, kinds, physical allocation
   and settled coverage. Let each reader prove its predicate, position and disclosure.
   Test missing coverage, another locale and a generation swap. Keep fallback costs.
3. **After the visit.** Count retained readers, memory, release calls and cleanup through
   drain. Measure application CPU separately. Sharing an engine reader saves only the
   openings it displaces. Compare [overlapping requests](../../../scripts/performance/search-capacity.md#overlapping-published-search-pages)
   with independent openings. A missing or ambiguous reader proof cannot establish equality.

## Expiry under load

The [anonymous Book window](../../../services/kernel/src/search/docs/book-publication.md#public-book-rank-publication)
may reuse an exhaustive relevance order for at most five seconds from the original opening,
including initial admission. Preparation, hits and waiters cannot extend it. This rule
grants no additional publication lag or privacy allowance.

- Use a matching First and Next, a new winner between pages and a fresh First. Check exact
  order, ties, exhaustion and the linked Detail. Repeat with a disjoint birth, an alias
  change and withdrawal. Check each [borrower's own closing proof](../../../services/kernel/test/search/book-rank-window-reader.test.ts).
- Hold arrivals across expiry. Lose the opener before Next, cancel the last waiter, let
  the process restart and send a fresh caller. Count refused, queued, reopened, shared
  and timed-out visits. Charge the real replacement and independent fallbacks. A reserved
  turn cannot supply a missing page or authorize a reply.
- Check a [live rebuild](../../../services/kernel/test/search/book-word-filter-http.test.ts)
  and a [moved publication](../../../services/kernel/test/search/book-pit-rank-copy-cut.test.ts).
  Compare setup, reader work and replacement time with the same disclosure and load.
  Keep the original safe window or require restart before disclosing changed results.

## Publication work

Measure the author's own read, the two [physical and public observations](product-serving.md#score-one-offer)
and suggestions independently. A single successful term search cannot establish the word
filter, tag, ordering or suggestions. Check [owner deadlines](../../areas/search.capabilities.md#freshness-and-recovery)
for new Subjects, healthy edits and lag that requires readiness.

For each physical target and home count opening debt plus births minus first confirmed
covers. Reconcile the result with closing debt and the oldest unresolved input. Inspect
the [worker receipts](../../../scripts/performance/search-capacity.md#search-worker-capacity-receipts)
for retries, idle intervals and lag during issuance. Charge preparation, command and
checkpoints, engine writes, refresh and closing verification separately. A cheaper
projection can still leave the worker behind. If a candidate abandons a fast read,
include that work and the entire replacement snapshot.

## Withdrawal and restart

Use the [released cases](../../../services/kernel/test/search/freshness-recovery-user-cases.test.ts).
Adopt a quantity and a keyword independently and verify each query within 60 seconds.
Start from two correct positive first pages, one anonymous and one signed. Pause indexing,
hide a matching Book and exercise direct reads, positive and negative predicates, both
sort orders and held cursors. No current read may reveal it. A bounded text or prefix
scan with incomplete evidence cannot establish a negative result.

After resume, time recovery from the original restart request. Check fresh pages through
exhaustion, both readers, the unchanged original deadlines and both old cursors. For a
disposable fixture, stop a worker after application but before acknowledgement. Require
the outstanding position to survive, the correct target to settle once and subsequent
eligible reads to succeed. Keep delayed indexing separate from immediate concealment.

## Incremental catalogue receiver

The [withdrawal receiver](../../../services/kernel/src/semantic/docs/baseline-serving.md#incremental-catalogue-withdrawal-on-a-new-store)
requires a fresh, explicitly enrolled fixture. Keep it opt-in. For the released comparison
set the following before the first publication.

```sh
export KERNEL_SEARCH_CATALOGUE_PROPERTIES=schema:keywords,schema:wordCount,wdt:P7937,schema:suitableForDiet,schema:cookTime
export KERNEL_SEARCH_CATALOGUE_WITHDRAWALS=1
```

Repeat with `KERNEL_SEARCH_CATALOGUE_RESTART=1` on the fixture's owned child worker.
Check one exact delete, an unchanged bootstrap, one matching receipt and one contiguous
home acknowledgement. Compare the same [catalogue jobs](../../areas/search.capabilities.md#catalogue-jobs)
before and after. A visible result can precede the acknowledgement. Verify both.

Count membership work on **every** enrolled write, the extra cold preparation, per-step
frontier writes, receiver retries and full repair after an ineligible change. Keep the
original publisher's deletion and refresh in the total. A referenced target, a gap or
a different publication needs independent repair. A successful isolated hide leaves
sustained capacity and retention of the membership evidence open.

## Retirement and catch-up

Hold the selected 100-key page fixed while increasing the suffix, sibling populations
and competing reads. Compare a clean page with a page containing an Account. Measure
examined rows, affected repair lanes, lock time, retries, foreground tails and time
to remove the full generation. Include a busy generation and a lost commit response.

The [ordered page cases](../../../services/kernel/test/search/discovery-retirement-page.test.ts)
require fresh physical custody for every page. An Account holds later work behind its
erasure checks. A locked or missing key withholds its group. Verify the committed prefix,
retry from the remaining keys and check the [lane increments](../../../services/kernel/test/search/discovery-copy-delete-cut.test.ts).
Even successful catch-up needs a fresh empty observation and a final proof that no copies
remain. A bounded page cost alone says nothing about the full retirement time.
