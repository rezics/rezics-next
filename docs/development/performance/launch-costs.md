# When a bounded request still has growing costs

Hold one [useful result](../../areas/performance/operations.md) fixed. Increase the
history, fan-out or number of interruptions. Count the work through recovery.
These derivations locate limits. [Serving evidence](product-serving.md) needs a
specific workload and deployment.

## A credited creator changes

A small [credit projection](../../../services/kernel/src/search/docs/works-and-credits.md#credited-name-projection-consumer)
per work still leaves every work by that creator to update. For each chunk of up to
256 creators, the [reverse walk](../../../services/kernel/src/search/account-discovery.ts)
takes `floor(D / 500) + 1` searches for D hits, including an empty seek at an exact
multiple. At 4,096 hits that is nine searches, at a million it is 2,001. Sum before
deduplication. Add mapping and [absence](../../../services/kernel/src/search/credit-dependent-batch.ts) checks.

At fixed D, vary home and kind distribution. Measure retained UUIDs, nonempty groups,
peak memory, CPU and time to first write. A later [page failure](../../../services/kernel/test/search/discovery-credit-dependent-batch.test.ts)
must leave zero writes. A failed [foreign write](../../../services/kernel/test/search/discovery-credit-relay.test.ts)
keeps the source pending. Replay the full walk. Check local precedence, targets,
qualifiers and order. A changing population still needs a stable cut or reconciliation.

## Repeatedly renaming one target

Use one million distinct, live, name-ordered assertions to one target. Keep each
statement, holder, Context and filter fixed. Give the target ten distinct new sort
keys, finishing one refresh before the next. Compare a first page and a deep page
before and after each change.

The [forward membership](../../../services/kernel/src/semantic/upsert-outbound-links.sql)
must still have one million logical rows. A key that includes the display name can
retain eleven million when prior addresses carry absence evidence. Measure heap
versions, index entries, WAL, dead tuples and cleanup separately. A constant
membership count still permits ten million key updates.

The [reverse walk](../../../services/kernel/src/semantic/list-inbound-key-reemit.sql)
can consume 100 rows per step and reread its sentinel. Each pass takes 10,000 pages
and returns 1,009,999 rows under those assumptions. Include receiver checks and
writes on every home. Repeat with concurrent edits and measure how long each
reader waits for current order while new work continues to arrive.

Interrupt between a Global change at row 100 and its Context override at 101.
Check [both directions](../../../services/kernel/src/semantic/docs/relation-visits.md#context-relation-page).
A known suppression must leave room for a tied neighbour within the raw budget.
Also withdraw a cast credit, interrupt between inverse writes, then restore after
renaming the actor. Check both actor and Character, order, counts and the durable
position from which work resumed.

## Withdrawing a local credit

Replace a Book author globally. Withdraw and restore the old author pinned by 17,983
Contexts. Vary passive registrations, edits and pins independently. Check immediate
denial and [interrupted mirrors](../../../services/kernel/test/semantic/local-credit-withdrawal.test.ts).

At position 1, one target, five revision digits and one security digit, an inline
removal or restore costs 512 or 511 bytes. [Packing](../../../services/kernel/src/semantic/link-changes.ts)
127 per event would take 142 events. The ninth edited Context switches to one
688-byte link event. Count 281 pages and up to 35,966 directional writes.

## Withdrawing a Global credit

One Edition contributor at position 1 with one detailed role has two keys. With
10,500 suppressions, synchronous packing including Global would take 167 events.
One repair event costs 1,013 bytes to withdraw or 1,011 to restore, plus 746 or
743 JSON bytes of retained origin. Price Page, receipt and decision separately.

Use the [delivery bounds](../../../services/kernel/src/semantic/docs/relations.md#credit-delivery-cost)
for both cases. The Global example takes 329 pages and 668 steps on two receiving
homes before retries. Allow 42,004 directional writes and 86,640 membership probes.
Interrupt after the outward write. Check the missing inverse, a changed pin,
supersession, current disclosure and final counts.

## An author removes their own posts

[Author erasure](../../../services/kernel/src/content/revisions-contract.md#reads-and-author-erasure)
uses four registered steps and one progress event, at most five SDK outputs including
errors and replay against [64 allowed](../../../services/kernel/src/work/contract/bounds.ts).
The 10 MiB limit still applies. Price the work inside the steps separately.

For P nonempty pages of up to 100 posts, sum `floor(r / 100) + 1 + r` cleanup commands
per post with r revisions. Split runs at page boundaries and each required storage
purge. Sum `ceil(commands / 32)` per run for B blocks. With M purge acknowledgements,
count P+B+M+O(1) [checkpoint loads](../../../services/kernel/src/content/author-erasure-checkpoint.ts)
and P+B+M saves before interruptions.

| Input | P | Commands | B | M |
| --- | ---: | ---: | ---: | ---: |
| [31 posts](../../../services/kernel/test/content/author-erasure-native-operation-http.test.ts), one revision each | 1 | 62 | 2 | 0 |
| 533 such posts | 6 | 1,066 | 38 | 0 |
| One post, 29 revisions sharing one image | 1 | 30 | 2 | 1 |

The last two used to cost 65 outputs. A restart can revisit 32 receipts or repeat
one unconfirmed purge. Charge Access, revision counts, status reads, every attempt
and the occupied governance slot through waits and denial cleanup. A stalled turn
allows eleven attempts and ten waits totaling 1,023 seconds by default. A restart
can renew that allowance.

## Sitemap assembly

[Export](../../../apps/web/src/sitemap/export.ts) finishes the source page before
enforcing 2,000 families or 20 requests per step. With short URLs and 1,000 items
per page, one family per item fills a shard every two pages. Four families give
two shards per page. The same [flat index](../../seo.md#sitemaps) holds 100 million
or 25 million items respectively before other feeds. Check [restart, duplicates
and the first excess key](../../../apps/web/tests/sitemap-export.test.ts).
Provisional uploads can exceed the final union.

For S keys and B XML bytes, [verification](../../../apps/web/src/sitemap/inventory.ts)
takes S shard HEADs. Allow `1 + floor(S / 100) + floor(2B / 24576)` conditional
range reads per inventory. Each pair of nonfinal pages advances 100 entries or
fills the byte window. At 50,000 keys, marking now parses 50,000 entries per inventory.
Reparsing the full index for each 100-key batch took 25 million. Sum over the active index and seven days of retained runs.
Include staging, commit rereads, polling, retries, listings, temporary references,
sweep checks and deletion. Measure elapsed time against daily publication.
