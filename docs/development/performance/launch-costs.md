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

For a credit outside the raw Global display on an expanded slot, vary passive
registrations, distinct edited Contexts and matching pins independently. A positioned
Book author uses [two 1,508-byte keys](../../../services/kernel/src/semantic/link-keys.ts)
per mirror change. With one unfiltered target, a five-digit revision and single-digit
security version, a serialized sparse removal costs 3,500 bytes and a restoration 3,499.
[History packing](../../../services/kernel/src/semantic/link-changes.ts) fits 18 per
event. Expanding 17,983 pins in the command would exceed 1,000 events including the
lifecycle decision. Retrying the same expansion cannot commit.

The writer seeks the last edited Context and up to nine distinct non-Global edits
under (route, subject, slot, Context, head), skipping Global in one additional seek.
Each edited Context costs a registration point and at
most one latest selection of 32. Up to eight edits retain two slot reads and defaults
per match. On overflow price one candidate, before and after disclosure, one registered
origin and its bounded address events. The same example takes one 688-byte link event
including its id. No Context views are reconstructed in that command.

Let E be edited Contexts encountered through the captured upper key and D the candidate's
edge keys, including filters. The [local repair](../../../services/kernel/src/semantic/links.ts)
takes B = max(1, min(64, floor(64/D))) edits at a time. Charge ceil(E/B) pages and a
final empty seek. Each page pays the same indexed head checks, Context state, at most
2BD directional membership probes before and again after changes, and at most 2BD
writes split by home. Include source checks, redirects, positive payload reconstruction,
receiving custody, generation arming and settlement. At 17,983 edits and D = 1 that is
281 pages, 282 seeks for pages and at most 35,966 directional membership writes.
With P pages and H delivery pages each for arming and settlement, count 2P + 2H + 6
publication steps without retries, sparse scans or redirection. Include preparation,
arming and projection transitions, exhaustion, settling and completion. Each page has a
durable plan and checkpoint. A restart rechecks the frozen page and sends only missing
directions. Final settlement releases the ranges and clears the retained input. Price
terminal minimization separately over historical physical rows.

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
the previous [public index](../../seo.md) on overflow. Source reads, provisional
uploads and segment storage can still grow past the final union.

The [scheduled caller](../../../apps/web/src/server.ts) pins each completed feed
by ETag. Assembly reads one list at a time (up to 6.4 MB per registered feed),
deduplicates keys and stages the flat XML once per run. For `S` distinct keys
and `B` XML bytes, final verification costs `S` shard HEADs. The commit rereads
the same staged version once, up to 40,000,000 bytes. An uncertain write can
also read the public index once per attempt. Retries repeat the failed step.

[Verification and retention](../../../apps/web/src/sitemap/inventory.ts) seek
after the last complete entry, with one conditional range of at most 24,577 bytes
and up to 100 HEADs or marks per step. The first 101 keys used to require 202
entry parses during marking. At 50,000 keys this was 25 million per inventory.
Each complete entry now advances the cursor once. Each nonfinal page either
advances 100 entries or fills the byte window together with the following page.
Allow `1 + floor(S / 100) + floor(2B / 24576)` pages for valid generated indexes.
An entry that cannot fit the window stops the walk. Only the ETag, byte offset
and count carry verification progress. Parent polling still consumes steps.

[Cleanup](../../../apps/web/src/sitemap/workflow.ts) sums this linear work over
the public index and each retained run independently. Count one private index
of `B` bytes per run in addition to feed outputs, one temporary reference write
per visited key, paged storage listings, sweep checks and reference removal.
Charge all runs inside the seven-day window. A changed public ETag
stops the sweep. These bounds give no measured daily completion time.
