# When a bounded request still has growing costs

Vary history, fanout or interruptions for one [fixed result](../../areas/performance/operations.md).
Count through recovery. [Serving evidence](product-serving.md) requires a named workload and deployment.

## A credited creator changes

Each [credited work](../../../services/kernel/src/search/docs/works-and-credits.md#credited-name-projection-consumer)
needs an update. Per chunk of up to 256 creators, the [walk](../../../services/kernel/src/search/account-discovery.ts)
takes `floor(D / 500) + 1` searches for D hits before deduplication, including any empty
final seek. At 4,096 and one million hits expect 9 and 2,001 searches respectively.
Add mapping and [absence](../../../services/kernel/src/search/credit-dependent-batch.ts) checks.

Vary homes and kinds at fixed D. Track UUIDs, groups, peak memory, CPU and first write.
A [page failure](../../../services/kernel/test/search/discovery-credit-dependent-batch.test.ts)
permits no writes. A [foreign failure](../../../services/kernel/test/search/discovery-credit-relay.test.ts)
leaves the source pending. Replay fully. Check local precedence, targets, qualifiers and order.
Concurrent edits need a stable cut or reconciliation.

## Repeatedly renaming one target

Rename one target ten times, settling each new sort key. Keep a million live
name-ordered assertions fixed, including holders, Contexts and filters.
Compare first and deep pages at every change.

- [Forward](../../../services/kernel/src/semantic/upsert-outbound-links.sql) keeps a million rows.
  Including names in identity could retain eleven million with old absences.
  Ten million updates still cost heap versions, index entries, WAL and vacuum.
- [Reverse](../../../services/kernel/src/semantic/list-inbound-key-reemit.sql) reads 10,000 pages of
  100 per pass, 1,009,999 rows with lookahead. Count receiver checks and writes on every home.
  Measure time to current order under concurrent edits.
- Interrupt between Global row 100 and Context row 101. In [both directions](../../../services/kernel/src/semantic/docs/relation-visits.md#context-relation-page)
  a known suppression must leave room for a tie within budget. Withdraw a cast credit,
  interrupt between inverse writes, rename the actor and restore. Check actor and
  Character, order, counts and durable resume position.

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

The latter two formerly used 65 outputs. Restart can replay 32 receipts or one unconfirmed
purge and renew the default stall allowance of 11 attempts and ten waits (1,023 seconds total).
Charge Access, revision counts, status reads, retries and governance occupancy through denial cleanup.

## Sitemap assembly

[Export](../../../apps/web/src/sitemap/export.ts) checks its 2,000-family and 20-request step
limits after each page. At 1,000 items per page with short URLs, use these capacities.

| Families per item | Shards per page | [Flat index](../../capabilities/search/seo.md#sitemaps) capacity before other feeds |
| ---: | ---: | ---: |
| 1 | ½ | 100 million items |
| 4 | 2 | 25 million items |

Check [restart, duplicates and overflow](../../../apps/web/tests/sitemap-export.test.ts).
Provisional uploads may exceed the union.

For S keys and B XML bytes, [verification](../../../apps/web/src/sitemap/inventory.ts)
needs S shard HEADs and at most `1 + floor(S / 100) + floor(2B / 24576)` conditional
reads per inventory. Two nonfinal pages advance 100 entries or fill the byte window.
Marking parses 50,000 keys once, down from 25 million visits. Include the active index,
seven retained days, staging, commit rereads, polling, retries, listings, temporary
references, sweep and deletion in the daily publication time.
