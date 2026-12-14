# Physical limits of a shared catalogue on A

At 3B and 10B objects the measured mix rules out the current PostgreSQL representation on
one nominal TiB. At 1B the result depends on the state of the retained records. Reject the
all-pending layout below under an 80% disk budget. A separate estimate using a mixture of
pending and minimized records exceeds even nominal capacity. No run placed any of these
populations. Keep the [physical acceptance criteria](../../goals/performance.md#large-data-acceptance)
and [throughput decision](unified-capacity.md#book-control-on-one-a) independent.

## Count a shared Subject once

Keep the [100-object mix](shared-subject-journeys.md#placement-rejection) and its
[measured fixed columns](../../../scripts/performance/mixed-record-placement.sql).
The two adoptions each add the association and its own current head. Neither adds a second
copy of a shared Character, its facts or its citation. Count the opening and its first revision
within a thread. The ten extra retained Post revisions are separate logical objects.
Thus 1B gives 60M Books, 40M other cited Subjects, 40M threads, 200M replies, 340M physical
Post revisions, 400M current votes, 120M private checkpoints, 20M adoptions and 20M chapter
releases. Both Subject and Discovery have at least 100M roots under this scenario.
Scale those populations by three and ten. Additional history and physical versions increase
storage without increasing the useful visit count.

The historical device held 1,099,511,627,776 bytes. Use decimal GB for costs. An empty
dedicated device at 80% permits 879.61 GB. A separate historical observation had 678.21 GB
free on a 1,082.04 GB filesystem. Reserving 20% of that filesystem left 461.80 GB. It says
nothing about current free space. The reserve is a planning choice.

## Cost of the current rows

Assume PostgreSQL 19, 8-byte MAXALIGN, a normal heap, B-tree primary keys and no underlying
storage compression. Add at least 24 aligned header bytes and a 4-byte line pointer per
[heap row](https://www.postgresql.org/docs/19/storage-page-layout.html).
With `F` bytes in mandatory fixed-width primary key fields, add
`4 + align8(8 + F)` per distinct live key. This uses the
[index tuple header](https://github.com/postgres/postgres/blob/REL_19_STABLE/src/include/access/itup.h#L29-L45),
[tuple alignment](https://github.com/postgres/postgres/blob/REL_19_STABLE/src/backend/access/common/indextuple.c)
and a line pointer. [B-tree deduplication](https://www.postgresql.org/docs/19/btree.html#BTREE-DEDUPLICATION)
can combine versions with identical full keys. It cannot fold these distinct keys into one.
Ignore internal pages, variable-length columns, padding between columns, fragmentation and
unneeded versions for the first three rows of this table.

| Required decimal GB under each assumption | 1B | 3B | 10B |
| --- | ---: | ---: | ---: |
| Fixed columns | 208.04 | 624.12 | 2,080.40 |
| Including heap headers and line pointers | 314.44 | 943.32 | 3,144.40 |
| Including primary-key leaves | 485.96 | 1,457.88 | 4,859.60 |
| Pending single-label inventory and selected indexes | 971.60 | 2,914.80 | 9,716.00 |
| Pending compound inventory and selected indexes | 1,333.16 | 3,999.48 | 13,331.60 |

[Each 100 objects](models/placement_per100.csv) require 380 rows, 20,804 fixed bytes,
10,640 bytes for heap headers and pointers and 17,152 bytes for primary-key leaves.
Subtract both Book erasure relations including their keys and the remaining cost is
282.56 B/object. A single-label Book adds 15 pairs of one locator and one source record.
Averaging over all nine object types gives 0.9 pairs per object. At 1B this leaves a
[maximum 663.39 B/pair](models/placement_rejections.csv) even if every additional byte
for both search engines, values, logs, History and maintenance were free.

The last two rows **replace** the erasure amount. Assume each pair is still pending and
has one current locator, its transaction UUID and position, the canonical UUID, slash and
at least one digit in the stored origin, and short inline uncompressed fields. Require
at least 4 ASCII bytes for store, 5 for role and 7 for state. Charge one-byte length
headers. For these [Semantic keys and indexes](../../../services/kernel/db/semantic/schema.sql)
the two rows use at least 108 + 140 bytes, their primary keys 52 + 100, and the event,
source, pending-work and origin indexes 60 + 68 + 60 + 100, or **688 B/pair**.
Add 69.84 B/object for two [Post page indexes and the revision cursor](../../../services/kernel/db/content/schema.sql)
and the [activity index](../../../services/kernel/db/library/schema.sql). Single-label now
costs `282.56 + 69.84 + 0.90 × 688`. The compound case adds two Facts and two source
members per Book at 522 B/Book and uses 23 pairs per Book. Other states need their own counts.

## Calibration and what could fit

The [separate inventory trial](neon-qualification.md#postgresql-partitions-and-index-constraints)
contained 524,288 rows of each relation with eight accounts, repeated origins and every fifth
locator minimized. Locator heap and indexes used 61,358,080 and 180,576,256 bytes. Source
heap and indexes used 91,381,760 and 168,968,192. That is 958.03 B/pair, rising to 968.52
on 64 leaves. Substituting the first price gives 1,214.63 GB at 1B before Search and bodies.
This is an extrapolation of that sample. Repartitioning alone did not reduce its footprint.

[Four mixed windows on A](shared-subject-journeys.md#initial-resource-roles-and-competing-searches)
had 418 acknowledged originals and ten successful additional writes. Over the full sampling
intervals the [estimated live deltas](models/placement_relation_totals.csv) included 422 Subjects,
1,281 Facts, 1,281 memberships, 9,821 locators and 9,798 source records. This motivates the
compound sensitivity. Actual relation growth includes page allocation. PostgreSQL
[statistics](https://www.postgresql.org/docs/19/monitoring-stats.html) and WAL positions do
not isolate an individual writer. The [window totals](models/placement_windows.csv) charge
362.72 MB WAL in 94.94 s for this group. The six process windows charged 165.74 MB in
155.33 s. [Measured engine deltas](models/placement_physical_search.csv) exist only for
the second group. Subject indexed 98 operations and Discovery 99 while 87 scored creates
committed. Both physical document counts grew by 294, including nested documents.

The separate [two-primary postings sample](neon-qualification.md#ranking-text-postings-and-attributed-evidence)
charged 1,005,398 / 1,055,043 bytes for 4,096 synthetic Books in the two merged indexes.
Use 245.46 / 257.58 B per root to test a favorable replacement. Real titles, multilingual
terms, nested values and deleted documents can make this price much larger.

The [replacement scenario](models/placement_budget.csv) is a storage budget for design.
It requires a durable journal and reversible, directly addressed metadata with all inverse
queries, independent current permission and immediate withdrawal. It prices a Book at
224 bytes plus inventory of 23 × 16 + 96 bytes, four History associations at 48 B, one
96 B set and up to one 24 B seal. Each Book gets one 256 B receipt, 18 event references
at 96 B and 21 consumer associations at 16 B. These are simultaneous stress assumptions.
Charge 48 B for non-Book History per object. Include 100,000 accounts and 4,096 Spaces at
4 KiB each plus their Discovery roots. With every stored Post revision averaging 256
unique compressed bytes and each chapter averaging 8 KiB, the bodies alone require
**250.88 / 752.64 / 2,508.80 GB**. Any new structure must prove lossless recovery and
erasure on physical owner data. No existing codec is credited with achieving these costs.

Budget overlap of the larger search index, pinned segments at 25% of active store and
merge scratch at 25% of active plus rebuilding store. Reserve 10% of primary for maintenance,
15 minutes of WAL at 18.1 pages per Create at 100/s, 4 GiB of translogs and 8 GiB of
temporary space. There are no replicas in this price. A second simultaneous rebuild or a
full primary rewrite needs more space.

| Hypothetical peak decimal GB | 1B | 3B | 10B |
| --- | ---: | ---: | ---: |
| Reversible compact representation | 818.54 | 2,402.07 | 7,939.40 |
| Same with twice the search sample price | 926.26 | 2,725.10 | 9,016.00 |
| Same with 64 B Post revisions and 1 KiB chapters | 589.03 | 1,713.56 | 5,644.36 |

At 1B the [illustrative limit](models/placement_frontier.csv) is 677.87 primary bytes per
logical object with that favorable search cost. Conversely, holding primary fixed at 622.35
B/object permits a search price of 1.567 times the paired sample. A 61.07 GB margin lasts
only 35.88 hours at 100 net additional Books/s under those prices. Do not aim a one-device
deployment at this edge without growth and restoration space.

### The cost of a converged vote

The compact estimate above depends on replacing both halves of the vote model.
Price the 40 votes per 100 objects as ordinary active Post or Thread votes with
distinct actor–target pairs. Each [accepted change](../../../services/kernel/src/content/reactions.ts)
retains an actor slot and the command's receipt and outbox event. A
[target contribution](../../../services/kernel/src/content/reaction-contribution-upsert.sql)
also fences late delivery by epoch and position. An aggregate count cannot identify
a previously applied change. The selected-path inventory above includes only the
first row in this table.

| State | Fixed columns B | Fixed PK fields B | Heap and PK B | GB for 400M |
| --- | ---: | ---: | ---: | ---: |
| Actor slot | 48 | 36 | 128 | 51.2 |
| Target contribution | 48 | 36 | 128 | 51.2 |
| Command receipt | 56 | 20 | 120 | 48.0 |
| Outbox event | 48 | 16 | 104 | 41.6 |

Use the same favorable tuple and leaf charges as above. Omit variable columns,
the generated actor UUID on account receipts, secondary indexes, counts, totals,
replacements and cleared tombstones. The receipt and event prices assume one
changed command per retained pair and both records still present.

At 1B the packed case allocates 48 B for each actor slot and another 48 B for
non-Book History. Give **both** back for votes. With just the two native state
rows the peak rises by `1.10 × 400M × (256 − 96)` bytes to 888.94 GB, 9.33 GB
over the 80% limit. Including those minimum receipts and events gives 987.50 GB.
Even granting free Book inventory and History, the selected native primary
paths with the illustrative bodies and favorable paired Search prices reach
952.44 GB for one label and 986.90 GB for the compound case.

The [native proxy](models/vote_placement.csv) already included a general
192 B surcharge per vote. Replace it with the three omitted paths at 352 B.
The modeled raw space at 80% utilization becomes 5.38 / 16.08 / 53.40 TiB
at 1B / 3B / 10B. These scenarios exclude replicas and give no measured
placement or serving credit. Run `python3 vote_placement.py` beside the original
[budget](models/placement_budget.csv). Any smaller design must still handle a
lost reply, an old set delivered after a clear, an actor change and erasure.

### Retaining the result of a vote

Keep the same 1B mix. Assume 400M different account and target pairs, one successful
post-cutover set each, an enabled sign and no erasure. Give back the packed model's 96 B
per pair as above. The **receipt alone** raises the peak to 924.14 GB. The current
tokenized command path cannot fit within 879.61 GB even with free vote state,
counts, history and responses. This is a conditional exclusion for ordinary new
commands. It does not establish the size of imported records or a running device.

| Retained native path per set | Heap and line pointer B | Unique key leaves B |
| --- | ---: | ---: |
| Account receipt | 220 | 116 |
| Present event | 160 | 28 |
| Write basis | 110 | 36 + 28 |
| Actor slot | 88 | 52 |
| Target contribution | 83 | 52 |

Use one-byte short field headers. The [receipt](../../../services/kernel/db/schema.sql)
includes 56 fixed bytes, 16 for the generated account, 28 for the heap header and pointer,
33 for the request digest and eight for the payload state. The command, account kind and
shortest [token](../../../services/kernel/src/command/receipt-key.ts) add 21, eight and
50 bytes including headers. The same three values accompany 20 fixed bytes in the primary
key. The [fence](../../../services/kernel/src/command/fence.sql) records a write basis,
here with a one-byte client ID and no delegation. The event retains its type and target
UUID text. Omit JSON payloads, padding on the heap, secondary access paths and page slack.

These five rows give 973 B and 1,204.42 GB. Spread two votes of opposite signs over
200M Posts. Each target now needs two source buckets and two totals, adding 119 B
and 115 B per vote respectively. The estimate reaches 1,307.38 GB. A second
attempt with the same key reauthorizes and replays. A new accepted key consumes space
even if it leaves the sign unchanged.

The [alternative calculation](models/vote_compact.py) asks how much a replacement
could retain. Run `python3 vote_compact.py` to reproduce [these scenarios](models/vote_compact.csv).
With 48 B restored for History just 186.80 B per pair remains. Start with a 110 B
actor-home receipt containing actor and target ordinals, flags, key version, full
32 B MAC and digest, epoch and position, transaction UUID and time. Add 34 B per
change for event identity and time, client reference and two ordered inverse references.
Assume one event and shared timestamps only where equal. Charge 16 B per current slot,
20 B per touched pair including clears, 23 B per bucket, 21 B per total, 16 B per
distinct target or account UUID and one MiB for client references.

Price 128 positions per group with an eight-byte shared epoch and high word, 16 B
exception bitmap and four bytes per low word. Exceptions restore another eight bytes.
Allow a partial last group per home and stream across 4,096 homes. Encode zero and
one in flags. A single retained bucket, including any zero, can stand for its total
only with identical count and frontier. A second source must expand it atomically.
Preserve the [per-actor order and actual prior sign](../../../services/kernel/src/content/reaction-projection.ts),
out-of-order work by different actors, independent payload erasure, seven retained
kinds, clear frontiers, account erasure paging and reauthorization before replay.

Under those assumptions the two-sign case falls from 885.75 GB to 878.19 GB.
The remaining 3.23 B per pair cannot cover even one four-byte reference. Ten million
more changes give 879.69 GB with unchanged final counts. A 15% exception rate alone
gives 879.77 GB. These optimistic prices omit stable inverse routing, current writes
during compaction, crash recovery and additional indexes. Reject this placement until
a bounded representation pays for all of them. An active-pair count does not bound
the number of accepted command keys.

## Separating current state from immutable bodies

**Decision for R1, J4 and C2.** Keep the authoritative vote, checkpoint, command and erasure records
on their routed homes. Prototype independent storage for immutable revision bytes and for Search.
Moving just the ten historical Post bodies per basket leaves **913.21 GB** on the hot device at 1B,
even with the compact design. Reject that layout. No existing codec or deployment has passed this screen.

Give each tier a separate one-TiB primary with 20% free. Each tier shows peak decimal GB.
The last column rounds each tier up to whole TiB devices, then adds one independent mirror of each.
These are minimum byte budgets with perfect placement. Additional devices can back one database.
They confer no independent transaction authority on the routed homes.

| Objects | Hot state | Immutable bodies | Search | Devices with mirrors |
| --- | ---: | ---: | ---: | ---: |
| 1B | 665.40 | 275.97 | 142.70 | 6 |
| 3B | 1,951.32 | 827.90 | 419.37 | 10 |
| 10B | 6,447.00 | 2,759.68 | 1,387.72 | 28 |

Run `python3 -B fleet_placement.py --tiers` in [models](models/fleet_placement.py) for the
[prices](models/fleet_tiers.csv) and [break-even populations](models/fleet_tier_limits.csv).
Hold the mix and the parent WAL assumptions fixed. For tier peaks P1 and P3 in GB at 1B and 3B,
the limit in billions is `1 + 2 × (879.61 − P1) / (P3 − P1)`. Hot storage fills first at **1.333B**,
bodies at **3.187B** and Search at **6.327B**. The hot crossing precedes saturation of the Book
seals. At 3B even removing the full modeled vote charge cannot fund the hot tier.

* **Hot state.** Start with the [packed](models/placement_budget.csv) metadata, inventory, owners,
  History and journal. Keep locator and seal evidence hot. Replace the 48 B vote slot with
  [183.57 B per pair](#retaining-the-result-of-a-vote), including the compact journal. Repeat the
  one-billion-object cohort price, including its dictionary overhead, for larger populations.
  Keep the separate 48 B History allowance. Add 48 B for a version ID and digest per immutable
  body and two [Discovery locator sets](#can-more-search-shards-carry-a-rebuild).
  Include 10% maintenance, 15 minutes of WAL and 8 GiB temporary space.
* **Resume.** Replace each hot 96 B checkpoint with a [selected native cost](../../../services/kernel/db/library/schema.sql#L5204-L5265)
  of 657 B. The mandatory checkpoint and fence fields take 124 + 44 B. One target UUID, digest,
  36-byte block ID, offset and two-byte language add 93 B with short headers. Heap overhead and
  primary keys cost 160 B. The [activity index](../../../services/kernel/db/library/schema.sql#L10904)
  adds a 236 B leaf. Charge one [save](../../../services/kernel/src/library/hosted-reading.ts#L444-L510)
  at the packed 256 B receipt and 96 B event prices. Extra accepted keys and clears need their own space.
* **Bodies.** Charge all 34 Post revisions at 256 B and two chapters at 8 KiB per basket plus
  10% for bounded rewrites. At 1B, current payloads occupy 225.28 GB before scratch. Hot space
  permits at most 194.74 GB of those bytes alongside the other commitments. Keeping them all
  local would exhaust the device at 0.962B. At 3B the cold tier permits a mean 8,975 B per chapter
  with Post prices fixed.
* **Search.** Charge 2.75 times the paired [segment sample](#calibration-and-what-could-fit) for
  both generations, reader pins and merges, plus 4 GiB translogs. Doubling the segment price brings
  the crossing to 3.163B. Separately enforce per-shard document limits, skew and retirement time.

**Stop before deployment.** At 1B change one price at a time. The vote budget is 670.41 B per pair.
Substituting the 1,207 B native spread raises hot storage to 1,115.71 GB. The Book journal budget is
5,565.60 B per Book. Applying the [observed allocation deltas](models/placement_relation_totals.csv)
per live receipt, event and consumer row to the packed 1/18/21 counts costs 19,816.81 B per Book,
raising hot storage to 1,820.19 GB. Page allocation in short windows can distort this estimate.
A negative allowance means the other costs already exceed capacity. Keep a candidate only if measured
peaks fit with write fences, retries, actual WAL from all writers, inverse access, compaction and copy repair.

Stage and verify the immutable version before committing its reference. Reject a design that loses a
confirmed vote on replay, revives a cleared checkpoint, substitutes a newer chapter or discloses bytes
without current owner and purchase checks. Exercise a lost reply, crash before activation, mirror loss
and concurrent withdrawal during rebuild. Keep unconfirmed copies fenced and inventoried through
[erasure](../../deletion.md#account-erasure) and [reference-safe reclamation](../../architecture.md#release-selection-and-retention).
Price cold reads, repair and backlog drain alongside ordinary traffic before moving any live data.

## Can more Search shards carry a rebuild?

Keep one authoritative PostgreSQL database for this comparison. The [command fence](../../../services/kernel/src/command/fence.sql)
commits position, events, basis and receipt together. [Book publication](../../../services/kernel/src/search/discovery-candidate-coverage.sql#L100-L131)
joins all 4,096 active homes and their enrollments, checkpoints and privacy evidence
in one database. Independent databases lack that proof. [Multiple Search primaries](../../../services/kernel/src/search/README.md#generation-discovery-and-bootstrap)
are supported through ordinary rebuild. Use the same count for both indexes and keep
[global scoring and complete shard responses](../../../services/kernel/src/search/public-filter-consumer.ts#L2990-L3007).
The optional single-primary receiver cannot supply the multi-shard price.

| Objects | Selected PostgreSQL floor, TB | PostgreSQL estimate, raw TiB | Busiest of four Search nodes, GB, even / skewed | Cold replay heap, GB | Prior locator drain, hours |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1B | 2.22 | 5.51 | 73 / 157 | 137 | 27.8 |
| 3B | 6.67 | 16.49 | 212 / 461 | 430 | 83.4 |
| 10B | 22.24 | 54.78 | 696 / 1,526 | 1,452 | 277.8 |

The [PostgreSQL floor](models/fleet_placement.csv) uses the pending compound rows and unique
bodies above. Replace the 128 B actor slot with the 1,207 B two-sign case. Charge
each Book one 120 B receipt, 18 separate event rows at 104 B and four
[History](../../../services/kernel/db/schema.sql#L2507-L2521) locator and
[copy](../../../services/kernel/db/schema.sql#L3232-L3244) pairs at 132 + 104 B.
Give each Discovery root an old and new [locator](../../../services/kernel/db/search/schema.sql#L3718-L3739)
at 46 fixed bytes, 28 heap overhead and two 44 B leaves. These are conditional
minimums before unused space or logs.

Separately, replace the 320 B vote allowance in the compound estimate with 1,207 B.
Allow one extra locator set, 10% primary maintenance, WAL, temporary space and 20%
free space. Price both Search generations together at 2.75 times the active paired
store including pins and merges, with 4 GiB translogs per node. Place one shard of
each index and generation per node. Concentrating 40% of slots and bytes on one node
and spreading the rest evenly raises its share from 25% to 55%. At 10B the busiest
node exceeds one TiB even though the even split fits. This prices no replicas and
establishes no deployment or [single-A qualification](../../goals/performance.md#large-data-acceptance).

A fresh [Subject replay](../../../services/kernel/src/search/README.md#rebuild-replay-and-activation)
starts at zero. Even unrelated votes must pass [envelope validation](../../../services/kernel/src/events/log.ts#L106-L177).
The [replay calculation](models/fleet_replay.csv) gives each present vote event 160
heap bytes and each Book event 76. Subtract an ideal 8 GiB already resident. At
10B, finishing 14.8B rows inside the [default one-hour observation](../../../services/kernel/src/search/generations.ts#L484-L505)
needs 4.11M rows/s before concurrent arrivals. The native CLI polls activation. Measure checkpoint drain separately and
preserve resumable work after timeout.
[Discovery](../../../services/kernel/src/search/generations.ts#L947-L972) starts from
current heads and owes a separate population and catch-up.

At `00ffd8fb4aabb`, after grace and confirmed removal, retirement deleted up to 100 individual
locators per turn. With one active and one retiring generation, a 100 ms delay and no extra
calls, even zero SQL time gives the [prior drain times](models/fleet_retirement.csv) above.
Old rows occupy a [generation place](../../../services/kernel/src/search/generations.ts#L875-L941)
until cleanup finishes.

The [worker](../../../services/kernel/src/search/runner.ts) now deletes a non-Account page as a
set under physical custody. Such a full page takes five SQL submissions including the initial
eligibility check and unlock, down from 105. An Account anywhere in the page keeps all
ordered steps. The default timer can start up to 24 pages within 100 ms. Each page still
pays for a new lock, current proof and an observation of the physical index.

Run `python3 fleet_placement.py` in [models](models/fleet_placement.py). The
[dispatch model](models/fleet_dispatch.csv) charges the 100 ms timer delay between
turns, a final delay before confirming empty, and 15 minutes of grace. With no Accounts,
zero competing maintenance and a uniform page price of 4 ms, the Discovery roots of the
10B object mix need 22.94 hours. At 5 ms the dispatch window fits 20 pages and the time
rises to 28.03 hours. Only 9.18 ms per turn remains for other work at 4 ms per page
on a daily cutover. These are conditional prices. Measure mixed pages, actual engine
time, WAL, locks, restart and competing foreground work. Reject a changed rank, lost
receipt, missed withdrawal, unfinished erasure or growing backlog.

### Actual retirement with a physical index

A `mxkqbyxl-e3f5078f` at `20dbe4ead5069` ran the previous per-key deletion,
one SQL statement for a non-Account page, then the default catch-up loop, followed
by those three in reverse order. Run each order with 2,500 settled Books, then
300 locators with one Account on the second page. The [12 trials](models/retirement_trials.csv)
removed 16,800 retired locators after physical deletion and confirmation. The
same keys in the active generation survived. Each trial verified the authority
advance, rank floor, population, checkpoint and final empty observation. These
numbers price maintenance, separately from setup and audit. WAL records the
observed log distance and can include other writers.

| Shape and treatment | Complete ms in both orders | Worker ms | SQL | Pool checkouts | Engine GETs |
| --- | ---: | ---: | ---: | ---: | ---: |
| Books, per key | 4,761 / 4,610 | 2,247 / 2,097 | 2,661 / 2,661 | 2,579 / 2,579 | 27 / 27 |
| Books, page | 2,832 / 3,203 | 319 / 677 | 161 / 161 | 53 / 53 | 27 / 27 |
| Books, catch-up | 422 / 545 | 221 / 244 | 138 / 144 | 30 / 32 | 27 / 28 |
| Mixed, per key | 566 / 573 | 265 / 273 | 331 / 330 | 314 / 314 | 5 / 5 |
| Mixed, page | 441 / 427 | 135 / 122 | 130 / 130 | 110 / 110 | 5 / 5 |
| Mixed, catch-up | 453 / 439 | 152 / 138 | 140 / 140 | 112 / 112 | 7 / 7 |

Charge one enumeration per turn, five SQL calls per page attempt, every per-key
delete, each Account status read and five statements at completion. This prices
11/12 trials exactly. The first mixed control paid one extra statement in the
Account turn. Its cause is unproven. In the [two orders](models/retirement_pairs.csv)
catch-up beat per-key deletion in both shapes. With an Account, it lost to one
page per tick both times. The 100 ordered deletions remained and the extra
probes reached the Account and the empty boundary early. Peak individual lock
holds for the two clean catch-up arms were 24.61 / 23.47 ms. Total holds rose
from 141 / 109 to 198 / 220 ms despite the lower wall time.

Use only [full clean turns](models/retirement_turns.csv) without physical
deletion, mixed or empty probes. The two middle turns paid 7.83 and 9.93 ms
per 100, of which 4.67 and 5.93 were the page statement. In the earlier timer
model, with no Accounts or competing work, this projects to **4.57–5.54 h at
1B, 13.19–16.10 h at 3B and 43.37–53.08 h at 10B**. A constant price strictly
below 100/23 ms allows 24 starts per burst. At the boundary the lost start
alone breaks the daily 10B scenario. Removing just the statement would need
over 74.47% and 94.16% of its time respectively. No measured arm establishes
a daily rotation or a large placement. Run `python3 retirement_projection.py`
to regenerate the [prices](models/retirement_projection.csv).

### One update per affected repair lane

A `mxksrhkz-cf155728` compared the [statement trigger](../../../services/kernel/src/search/README.md)
with the prior row trigger on top of catch-up. Only the trigger changed, outside
the clock in a disposable database. A Book invalidates older rank cuts. Put it
last in that lane's serial order when other kinds were also removed. The lane
advances by the **full** count. [Two independent cases](../../../services/kernel/test/search/discovery-copy-delete-cut.test.ts)
covered physical write counts, rollback, overflow, lock failure and retry. The
three Search cases passed. A separate forum case failed the same run.

All [16 trials](models/removal_trials.csv) retired the exact physical target,
removed 40,000 old locators in total, preserved the active sibling and closed
on a fresh empty observation. Each mixed trial kept 100 individual deletions
and one Account read. The [eight pairs](models/removal_pairs.csv) show the
following elapsed times in ms. Each cell is first / reverse order. These
two orders have no independent p95 estimate.

| Retiring locators | Per row | Per statement |
| --- | ---: | ---: |
| 800 Books | 374 / 370 | 353 / 343 |
| 2,500 Books | 1,540 / 605 | 552 / 551 |
| 6,400 Books | 5,744 / 5,839 | 5,476 / 5,340 |
| 300 mixed | 493 / 482 | 469 / 471 |

Across equal totals of 20,000 per arm, elapsed time fell 15.45 → 13.55 s,
worker time 8.41 → 7.12 s and lock occupancy 7.82 → 6.58 s. The first
2,500-row run alone accounts for 988 ms of the elapsed difference. Two
forward pairs had **longer** peak holds by 3.1 and 6.8 ms. SQL submissions
fell 1,411 → 1,404 with the same 226 physical reads. The earlier work formula
predicted 15/16 totals. Again, the first mixed control paid one extra call.
WAL distance was 4,419,064 → 2,384,504 bytes, a cluster measure including
other activity. Keep fixture and audit work separate.

### Does page price grow with the remainder?

Exclude turns with physical deletion, a mixed page or an empty probe from
the [turn ledger](models/removal_turns.csv). At 6,400 Books fit the first
order's mean SQL ms per 100 to a + bR. R is the mean number of pages still
present before each removal in that turn. Weight by the number of full pages.
The grouped trigger gave a = 5.19 and b = 1.13. On the reverse order, the
[absolute error](models/removal_cost.csv) fell from 15.51 ms with a constant
price to 2.14 ms. The row trigger also showed a slope, with errors 18.01 →
3.07 ms. At 2,500 Books the grouped fit still missed by 10.94 and 12.29 ms.
The relation identifies a change of cost regime. Do not extrapolate this
slope to billions of rows.

At 2,500, even making the entire page statement free leaves 5.34 and
5.00 ms per 100. At constant cost that would take 29.71 and 28.04 hours
for the illustrative 10B rotation. The daily case still needs progress
outside that statement. Inspect actual target rows, loops and join filters
separately from selecting 100 keys. Reject a range that merely filters a
broad scan. Retain current checks, mixed ordering and fresh physical custody.

Use [removal_receipt.py](models/removal_receipt.py) with the native JSONL
and a new directory, then [removal_cost.py](models/removal_cost.py) beside
the exported tables. See [PostgreSQL transition relations](https://www.postgresql.org/docs/current/plpgsql-trigger.html)
for the statement scope of the deleted rows.

### Which side of the locator join is growing?

On C, `mxktvk77-191eb1d3` kept the active sibling while retiring the old copy.
In a separate [plan comparison](models/private/mxktvk77/range_plans.csv)
every statement removed 100 keys inside a rolled-back subtransaction. Each order
restored the page before the next observation. Look at target rows multiplied
by loops, including join-filter losses. The selection was already bounded.

| Keys | Target rows before → bounded, inherited statistics | Rejected joins before → bounded |
| ---: | ---: | ---: |
| 800 | 800 → 100 | 79,900 → 9,900 |
| 2,500 | 100 → 100 | 0 → 0 |
| 6,400 | 6,400 → 100 | 639,900 → 9,900 |
| 12,800 | 12,800 → 100 | 1,279,900 → 9,900 |

When the target scan visits all R remaining keys and tries all 100 candidates,
the join rejects 100R − 100 comparisons. The [two-sided index bounds](https://www.postgresql.org/docs/current/indexes-multicolumn.html)
keep the full equality with the selected tuple and narrow the removable range.
At 12,800 both orders exposed 128 times fewer target rows. After fresh statistics
all four sizes used 100 target rows on both paths. This observation applies to a
particular plan and page, with no corresponding end-to-end ratio.

In the separate [16 physical trials](models/private/mxktvk77/range_trials.csv),
the 6,400-key rotation took 2,872 → 2,123 and 15,919 → 4,567 ms in opposite
orders. At 2,500 the second pair went from 610 to 625 ms. The [slope](models/private/mxktvk77/range_cost.csv)
on the first 6,400-key order decreased from +0.654 to −0.014 ms per remaining
page. It predicted the opposite-order price poorly. The **mixed** page lost in both
orders. In the two bounded trials at 300 keys, 100 scalar autocommits outside
physical custody consumed 3,009/3,033 and 675/691 ms of the mixed worker turn.
Price those directly.

### How much of the bounded price transfers to A?

A `mxkx5tvs-4a5f9e05` used the grouped removal trigger in both arms. All
[16 rotations](models/private/mxkx5tvs/c2/range_trials.csv) cleared the 40,000
retiring locators in total, kept the active siblings and confirmed empty.
The [separate plans](models/private/mxkx5tvs/c2/range_plans.csv) with inherited
statistics reduced target rows from 6,400 and 12,800 to 100 in each order.
At 12,800 rejected joins fell from 1,279,900 to 9,900. Both paths already
examined 100 target rows at 800 and 2,500 and at every size with fresh statistics.

At 6,400 the [two orders](models/private/mxkx5tvs/c2/range_pairs.csv) took
7,165 → 1,460 and 1,459 → 1,228 ms. On the reverse order the bounded path
paid four more SQL calls and one more physical GET. Across all eight pairs
the elapsed total fell from 12.67 to 5.49 s, but only 198 ms of the saving
came from the reverse order. The first ordered [slope](models/private/mxkx5tvs/c2/range_cost.csv)
of 1.613 ms per remaining page missed the opposite order by 44.62 ms per
page. With bounds the slope was 0.020 and the error 0.81 ms, close to
0.83 ms with a constant. Keep the bounds. The price depends on plan and order.

For the two bounded 6,400-key rotations, use only five and four complete
[steady turns](models/private/mxkx5tvs/c2/range_service.csv), 49 and 46 pages.
Each page cost 11.08 / 9.09 ms, including 4.86 / 4.03 for the page statement
and 3.48 / 2.85 for physical identity. At constant price the illustrative
all-root rotation takes 5.09–6.11 h at 1B, 14.77–17.82 h at 3B and
48.65–58.80 h at 10B. At 10B even zero page statement time leaves
28.19–33.87 h. Zero GET time alone leaves 33.93–41.19 h. Removing timer
delays alone leaves 25.50–31.02 h. Keeping other work fixed, the daily
case requires the combined statement and GET below 1.61 / 2.14 ms.
Preserve fresh physical custody. These rotations used seeded locators,
empty engine indices and no competing publication. The mixed page still
used scalar deletes, so this offer does not price the current 16-key groups.

Use [removal_service.py](models/removal_service.py) with the same retirement
ledger and a new CSV path. The lock and connection spans overlap the service.

### Retiring mixed pages in order

For A Accounts in a selected page and nonempty intervening runs of lengths L,
the old locator statements cost A + sum(L). The [new prediction](models/private/mxkv8nqc/shapes.csv)
is A + count(L). Never collect through an Account boundary. With a lost reply,
restart at the first remaining tuple and price the new page layout. A 49-key
prefix can disappear together before a lost reply. A scalar can lose only its
first key at that injection point. The next mixed page is different in those cases.
Include the original failure in both.

C `mxkv8nqc-494d6aa0` reconciled [44/44 rotations](models/private/mxkv8nqc/manifest.csv)
on the same bounded clean path, including all 37,600 old keys. Every prediction
for scalar and grouped mixed submissions matched. Each arm made 346 Account
checks. The [full trials](models/private/mxkv8nqc/trials.csv) include checks on
the sibling, the resulting revision cut, failure replay, the physical identity
and the separate terminal observation. Times below are full rotation ms.

| Layout | Mixed locator statements | Control first | Grouping first, control → grouped |
| --- | ---: | ---: | ---: |
| 300, Account at 149 | 100 → 3 | 1,135 → 445 | 1,123 → 420 |
| Ten spaced Accounts | 100 → 21 | 1,213 → 556 | 1,121 → 566 |
| Five across page boundaries | 300 → 9 | 3,446 → 454 | 2,586 → 441 |
| Lost committed reply | 149 → 3 | 1,596 → 533 | 2,847 → 550 |
| Alternating | 100 → 100 | 1,213 → 1,212 | 1,017 → 1,156 |
| All Accounts on one page | 100 → 100 | 1,228 → 1,049 | 1,139 → 1,221 |
| 6,400, Account at 149 | 100 → 3 | 2,790 → 2,921 | 2,198 → 1,897 |

Of [16 paired trials](models/private/mxkv8nqc/pairs.csv) with positive savings
predicted, all 16 reduced mixed work in ms, total worker time and process CPU.
Elapsed improved in 15. Including clean and dense controls, worker time fell from
24.58 to 8.15 s and elapsed from 32.34 to 16.31 s. SQL calls went from 4,295 to
2,297. The 2,000 locator statements saved differ from this total by two. Timer
and custody work vary. Physical lock time rose from 3.23 to 3.87 s. The conservative
sum of statement duration times selected row count rose from 20.63 to 22.01 row
seconds. It overstates overlap and cannot measure waiters. The maximum grouped
statement took 15.51 ms.

[PostgreSQL row skipping](https://www.postgresql.org/docs/current/sql-select.html)
can return only part of the locked set. Require **every** exact key before deleting
the run. Defer a missing or locked key and all later Accounts to a new ordinary
turn. Never use that outcome as an empty observation. A persistent blocker can
delay progress. These trials have no competing row writer. Compare shorter intervals
under a competing update and record actual unavailable keys, late-item resolution,
lost replies and retry time before drawing a placement conclusion.

For the range comparison run [removal_range.py](models/removal_range.py) with
the directory containing both ledgers and a new output directory. For the mixed
comparison use [retirement_runs.py](models/retirement_runs.py) with a new
directory and optional `--historic` pointing to the prior retirement ledger.
[retirement_runs_receipt.py](models/retirement_runs_receipt.py) takes the new
retirement ledger, a new directory and `--overlay` pointing to the captured change.
It emits per-phase charges in addition to the published tables.

#### What a concurrent writer actually loses

C `mxkvw6ew-8dd1839e` started all [66 positions](models/private/mxkvw6ew/trials.csv)
in eleven 300-row layouts. Within each layout use scalar, complete runs, capped, capped,
complete runs and scalar. All 54 clean, mixed, lost reply and competition positions
completed. All twelve positions requiring a late erasure item failed after registration,
including the scalar control. They stopped at 149 of 300. The recorded fence and
unresolved item remained present. Keep that [failed offer](models/private/mxkvw6ew/manifest.csv)
separate from any recovery. Do not extrapolate an erasure rate from the other 54.

Bound a mixed statement to 16 exact non-Account keys. A run of length 17 ends with 15 and
2 to avoid creating a blocking single-key tail. The [prior work](models/private/mxkvw6ew/work.csv)
charges one statement per Account plus the sum of ceiling(run length / 16) across nonempty
runs. Price a retry from the surviving prefix. A lost reply or skipped group can change the
next page and the number of later runs. With a competing locator holder, all six scalar
deletes waited. All twelve grouped deletes at the contested position returned zero rows
before release, then recovered in ordinary turns. The previous groups stayed committed.
[Separate peers](models/private/mxkvw6ew/occupancy.csv) observed the exact locked set
and confirmed a free unrelated writer in all thirty competition positions.

| Layout and worker time in ms, both orders | Scalar | Full run | Cap 16 |
| --- | ---: | ---: | ---: |
| Sparse Account, mixed statements | 100 | 3 | 9 |
| Sparse Account, worker | 835 / 1,428 | 127 / 106 | 158 / 145 |
| Blocked maintenance lane, 49-key prefix | 865 / 898 | 196 / 195 | 259 / 236 |
| Blocked maintenance lane, 99-key prefix | 929 / 852 | 194 / 172 | 259 / 239 |

The lane owner held a conflict for a further 80 ms after contact. On the wide prefix the
second peer observed 99 locked tuples together for both complete runs and 16 in both capped
ones. During the measured statement the upper bound on locked row time fell from
9,467 / 8,588 to 1,387 / 1,392 row-ms. A scalar held just one row. The cap deliberately
pays for six more commits than the full run on the sparse page. The evidence supports
a smaller simultaneous footprint under contention. It does not prove shorter end-to-end
rotation in every layout or an upper bound on waiting time under a permanent conflict.

Rebuild the [two price estimates](models/private/mxkvw6ew/sensitivity.csv) and planned
work using [retirement_lock.py](models/retirement_lock.py) with the earlier mixed trials
and a fresh directory. Use [retirement_lock_receipt.py](models/retirement_lock_receipt.py)
on the original JSONL and a new directory with `--overlay` pointing at its change.
The reducer preserves [unmatched pairs](models/private/mxkvw6ew/pairs.csv) and exits
unsuccessfully on the incomplete offer.

#### An erased Account among other locators

For C `mxkw5bfk-4970b236`, all [12 isolated positions](models/private/mxkw5bfk/trials.csv)
reached the same missing receipt configuration before the second command checked out
a connection. The worker normally installs the ring during composition. The isolated
fixture had created its own pool without the native test setup. Preserve the failure
and the durable pending locator. The correction configures that pool only.

C `mxkw9u0l-d5bd4a17` repeated [those twelve positions](models/private/mxkw9u0l/trials.csv).
All 12 finished. Six deliberately interrupted the resolution after the update, before
commit. Independent reads observed the unresolved item and the remaining 151 old keys
after the rollback. On the next turn registration was idempotent. The peer saw resolution
commit before the Account deletion and every rotation kept all 300 live copies.
The [complete turns](models/private/mxkw9u0l/pairs.csv) include the 100 ms dispatch gaps.
The two trials using a cap of 16 took 483 and 489 ms versus 1,142 and 1,212 ms scalar.
After interruption they took 639 and 781 versus 1,791 and 1,519 ms. The full-run
comparison took 553 and 975 after interruption. Two observations cannot resolve its tail.

The [regression](../../../services/kernel/test/search/discovery-retirement-page.test.ts)
keeps the real Access and database steps with a scripted physical engine. The separate
[configured offer](models/private/mxkw9u0l/manifest.csv) used the native search engine.
Its 39.63 s also includes database creation, setup, inspection and closeout, of which
24.48 s was clone release. Do not charge that release to a foreground request or count
the partial earlier offer as passing. The same reducer recognizes the separate pins for
the diagnosis and correction and expects exactly twelve positions in each.

## Locality and catch-up

For each of four additional Detail paths, put 128 bytes for each Subject on 8 KiB pages.
At 1B this is 47.68 GiB over the four paths. Give them an effective 8 GiB cache. Uniform
independent accesses have an ideal hit fraction of only 16.78%. When 90% of visits target
a densely packed top 1%, first cover the hot fraction, then spend any remainder uniformly
on the rest. This gives an ideal 91.59%. The same controls at 3B give 5.59% and 90.46%.
Shared memory, other readers and fragmentation can reduce both.

At 1,000/s the [provisional device model](unified-capacity.md#a-falsifiable-budget-for-the-replacement)
needs 665 of 800 budgeted ms/s at 35 µs per miss. As a sensitivity, add a second search shard
with two extra misses per page and 25 extra list visits/s with a 20+2 candidate merge
at one miss per candidate. The remaining 94.75 ms/s buys 3.008 additional misses per Detail
at 900 Detail calls/s. Four extra paths must hit at least 24.80%. Forced non-resident traffic
alone adds 126 ms/s. The per-device prices are hypotheses. Shard-local ranking cannot
replace an exact global result. At two shards, 150 independent retained visits/s with the
[assumed lifetime](unified-capacity.md#independent-publication-storage-and-visibility-limits)
would already consume 300 contexts on one node.

At 100 Creates/s and two Discovery grants of 14 ms each, a 30-second outage leaves 3,000
obligations. With at most 40% of work on one serial home, modeled capacity at 80% is
114.29/s. Clearing that debt with new work arriving needs at least 210 seconds.
At 80% on one home the same ceiling drops to 71.43/s and the queue grows.
These estimates retain every acknowledged Create on each projection.

Reproduce in [physical_placement.py](models/physical_placement.py). Select
`--table rejections`, `per100`, `placement_budget`, `populations`, `frontier`, `locality`,
`retained_growth`, `shard_pressure`, `device`, `wal` or `recovery`.
Use `--catalogue` for the JSON result of the measured basket. At a changed schema or
object mix, update the per-relation path counts first. For a replacement, start with the
measured 1B pair budget on actual retained records. Keep a design only if it fits with
both projections and reserve and preserves ordered lookup, replay, current disclosure and
erasure. Then measure hot and cold fixed-result visits across the memory boundary during
normal ingestion, maintenance and recovery. The larger populations still need their own
measured placement.
