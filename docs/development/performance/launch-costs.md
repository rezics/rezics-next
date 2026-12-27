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

## Withdrawing a local credit

After Global replaces an author, delete and restore the old candidate. Vary passive
registrations, edited Contexts and current pins separately. Check immediate disclosure
and [both mirrors after interrupted delivery](../../../services/kernel/test/semantic/local-credit-withdrawal.test.ts).

For a Book author with one unfiltered target, five-digit revision and single-digit
security version, two fixed 1,508-byte keys cost 3,500 bytes per removal and 3,499 per
restore in the original event shape. [Packing](../../../services/kernel/src/semantic/link-changes.ts)
18 per event, 17,983 pins plus the decision exceed the 1,000-event limit.
Retrying the same expansion cannot commit.
The [local path](../../../services/kernel/src/semantic/docs/relations.md#withdrawing-a-candidate-selected-by-a-context)
switches at nine edited Contexts. That example now needs one 688-byte link event.
Local resolution needing expansion or full provenance can still require the full walk.

For E edits and D edge keys including filters, [delivery](../../../services/kernel/src/semantic/links.ts)
takes B = max(1, min(64, floor(64/D))) edits per page. P = ceil(E/B) pages need P+1 seeks.
Each page probes at most 2BD directional memberships before and again after up to 2BD writes.
With H delivery pages each for arming and settlement, allow 2P + 2H + 6 steps before
sparse scans, redirects or retries. At D = 1 the example takes 281 pages and at most
35,966 writes. Include reconstruction, receiving checks, replay of the frozen page and
terminal history minimization.

## Withdrawing a Global credit

Take one Edition contributor with position “1” and a detailed role. Each explicit
slot suppression adds two local keys, unfiltered and role-filtered. With those original
fixed-width keys and revision widths, [synchronous packing](../../../services/kernel/src/semantic/link-changes.ts)
would need 1,167 link events at 10,500 suppressions, including two Global changes.

The [writer](../../../services/kernel/src/semantic/slots.ts) seeks the last registration
and at most nine addresses. Through eight it keeps the inline reads. On overflow
it checks disclosure and records one versioned publication. The example takes one
1,013-byte withdrawal event or 1,011-byte restore event including id, plus 746 or 743
JSON bytes for the pending origin. Charge the decision, receipt and Page work separately.

Use the same B and step count as for local pins, with registrations in place of edits.
[At most 16 qualifiers](../../../packages/definitions/src/validate.ts) allow one base key,
up to 16 filter values and at most one extra character key per candidate.
Withdrawal seeks addresses only. Restore reads retained policy, latest selections
and rejections. At D = 2, B = 32 and P = 329. Allow 330 page seeks and 668 steps
for two receiving homes. At most 42,004 directional membership writes include four
Global writes. Before and after delivery probe both directions for each page plus
the Global keys, at most 86,640 membership probes here. Each full frozen plan takes
2,271 JSON bytes. Charge lost acknowledgements by the [interrupted cut or page](../../../services/kernel/test/semantic/local-credit-withdrawal.test.ts)
including renewed source checks and up to 132 directional probes per pass. Count
physical tombstones, custody and terminal minimization separately.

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
