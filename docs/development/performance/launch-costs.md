# When a bounded request still has growing costs

Use these checks when a small change causes work across several owners. Price the
complete operation, including failed attempts, background work and cleanup. Apply the
[Kernel units](../../../services/kernel/performance-contract.md) and vary unrelated
history separately from the number of affected items.

## A credited creator changes

A creator's new name can require updates to every work that credits them. The
[forward projection](../../../services/kernel/src/search/docs/works-and-credits.md#credited-name-projection-consumer)
bounds the selected credits for **one work**. That says little about the reverse fanout.

The [reverse lookup](../../../services/kernel/src/search/account-discovery.ts) processes
up to 256 creator IDs together and reads 500 hits at a time. For a stable chunk with
`D` hits, a complete ordinary walk costs `floor(D / 500) + 1` searches. An exact multiple
needs the final empty seek. At 4,096 works this is nine searches, at one million it is
2,001. Sum over chunks before deduplication. Add the mapping check and any speculative
[absence lookup](../../../services/kernel/src/search/credit-dependent-batch.ts).

Hold the number of works fixed and compare one home with many. The
[ordered walk](../../../services/kernel/src/search/credit-dependent-run.ts) retains
one validated UUID per address, up to `min(D, homes × kinds)` nonempty groups and the
page, directory and local keys. A writer chunk of 256 bounds one dispatch. Peak live
storage still follows the full retained set. Measure retained heap, peak process memory,
first write and CPU separately. A smaller representation can add decoding work.

Use the [continuation and union cases](../../../services/kernel/test/search/discovery-credit-dependent-batch.test.ts)
and [relay failure cases](../../../services/kernel/test/search/discovery-credit-relay.test.ts).
Fail a later page and require zero earlier writes. Fail a foreign write and require
the source position to remain pending. Replay with a fresh complete walk and check
local precedence, exact targets, qualifiers and order. Cross-page consistency under
a changing population still needs a stable observation or equivalent reconciliation.

## Withdrawing a local credit

Choose a credit retained by a local replacement after Global selects another candidate.
Delete, replay, restore and replay in order. Verify direct disclosure immediately and
check both mirror directions after delivery. Use [current and superseded selections](../../../services/kernel/test/semantic/context-default-current-reading.test.ts).

| Change one input | What should grow |
| --- | --- |
| Retained registrations at fixed active editors | Registry or index work. Passive registrations alone should add no slot reconstruction on the eligible path. |
| Distinct edited Contexts at fixed current matches | [Latest-head seeks](../../../services/kernel/src/semantic/relation-context-replacements.sql), including superseded selections. Count visited rows and blocks as well as submissions. |
| Current matching replacements at fixed editors | Before and after reads, events, changed edges and mirror work. |

For a candidate still in the raw Global display, a slot requiring expansion or full
provenance, the [Semantic selector](../../../services/kernel/src/semantic/docs/relations.md#withdrawing-a-candidate-selected-by-a-context)
retains the full registration walk. Price it separately. A small number of changed
edges cannot bound the underlying scans.

## An author removes their own posts

One [author erasure](../../../services/kernel/src/content/erasure-workflow.ts) uses **at most five
DBOS operation outputs** against [64 allowed](../../../services/kernel/src/work/contract/bounds.ts).
Four registered step calls cover source binding, the first decision or skip, the remaining
logical decisions and cleanup. Between decisions and cleanup a single progress event uses
the fifth slot, one key and one history row. An error can occupy the failing call's slot.
Denial after cleanup and the workflow result use native terminal status. Restart reuses
the same function IDs. No retry, timer, per-page event or Content command receipt allocates
another ID. The 10 MiB execution limit still applies.

For a successful execution with stable ordering, let `P` count nonempty logical pages
of up to 100 posts. Each post with `r` revisions costs `floor(r / 100) + 1` revision
commands and `r` media commands. Sum these to get `C` independently receipted cleanup
commands. Split at post-page boundaries and before each required storage purge. Summing
`ceil(commands / 32)` over the runs gives `B` block advances. Count each acknowledged
[prefix purge](../../../services/kernel/src/content/erasure-job.ts) separately as `M`.
Only a confirmed purge of the same immutable media ID can suppress a repeated deletion.

| Stable successful input | P | C | B | M | SDK outputs |
| --- | ---: | ---: | ---: | ---: | ---: |
| [31 posts](../../../services/kernel/test/content/author-erasure-native-operation-http.test.ts), one revision each, no media | 1 | 62 | 2 | 0 | 5 |
| 533 such posts | 6 | 1,066 | 38 | 0 | 5 |
| One post, 29 revisions sharing one owned image | 1 | 30 | 2 | 1 | 5 |

Five full pages of 200 commands take seven blocks each. The last 66 commands take
three. For the shared image, two commands precede storage and 28 follow it. Both
large examples previously used 65 outputs.

Price [checkpoint work](../../../services/kernel/src/content/author-erasure-checkpoint.ts)
in addition to the commands. After initialization there are `P + B + M + O(1)` loads,
`P` atomic page advances and `B + M` separate saves without interruptions. Each load,
fresh command and save checks the native status, writer, domain, absence of this
step's output, original operation and cursor by key. Each advance writes one version.
Charge partition anchoring, current Access on each logical page, the revision counts
for all selected posts and every storage attempt. Before the event an authorized
status read can add one anchored lookup of the current committed counters.

On each interruption recovery reloads the [committed boundary](../../../services/kernel/src/content/revisions-contract.md#reads-and-author-erasure).
A lost page reply needs no full replay. Cleanup can re-seek one page and revisit
at most 32 command receipts or repeat one unacknowledged prefix. A short saved block,
a failed save and a restart each cost additional work. Eleven attempts per stalled turn
allow ten waits totaling 1,023 seconds at the default delay. A restart can renew that
allowance. The callback occupies a governance slot throughout. Neither total elapsed
time nor revision-count work is bounded independently of the author's history.

## Sitemap assembly

The [packer](../../../apps/web/src/sitemap/pack.ts) caps a shard at 3,000 families or
40,000,000 uncompressed bytes. The [export](../../../apps/web/src/sitemap/export.ts)
finishes a source page before enforcing 2,000 families or 20 requests per step.
For a 1,000-item page, one family per item gives one shard every two pages without
byte pressure. Four families per item give two shards per page. With no other feeds
the 50,000-entry index then covers 100 million or 25 million items respectively.
Treat these as packing examples. Longer URLs and other feeds consume the same budget.

Use the [assembly cases](../../../apps/web/tests/sitemap-export.test.ts) to check
repeated keys, cursor rejection, a restart and the first excess distinct key. Retain
the previous [public index](../../seo.md) on overflow. A bounded final map leaves
source reads, provisional uploads, segment storage, verification and cleanup to measure.
