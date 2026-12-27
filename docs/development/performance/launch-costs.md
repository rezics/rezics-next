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

The [workflow](../../../services/kernel/src/content/erasure-workflow.ts) records independent
command receipts even when commands share a checkpoint. Compare the complete execution
with the [Work retention limits](../../../services/kernel/src/work/contract/bounds.ts),
including 64 operation outputs and 10 MiB across the execution.

For a successful, nonempty execution without retries and with stable ordering, count
`P` nonempty 100-post pages, `E` the final empty seek after a full page and `M` actual
media prefix purges. A post with `r` revisions needs `floor(r / 100) + 1` revision
commands and `r` media commands, even if none owns media. Split those commands at
post-page boundaries and before each purge. Sum `ceil(commands / 32)` across the runs
to obtain `B` cleanup checkpoints.

The output count is **`3 + 4P + E + B + M`**. The three fixed entries cover source,
the workflow patch marker and final progress. Each page adds selection, the logical
decision, progress and cleanup selection. A [31-post fixture](../../../services/kernel/test/content/author-erasure-native-operation-http.test.ts)
with one revision each and no media has 62 command receipts, two cleanup checkpoints
and nine outputs. At 533 such posts the first five pages require
seven checkpoints each and the last 33 posts require three. Six pages and 38 cleanup
checkpoints give `3 + 24 + 38 = 65` outputs, above the allowance.

Count lost-checkpoint replay, status reads between commands and each
[prefix cleanup](../../../services/kernel/src/content/r2-storage.ts) independently.
A retry can shorten the block. A permission loss must stop new decisions and preserve
completed work. Check the original receipt, surviving authors, current authority and
terminal result after recovery. A missing workflow alone supplies no completion evidence.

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
