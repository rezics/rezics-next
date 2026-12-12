# Costs on the first public paths

The [historical inventory](../../research/performance-cost-audit.md#inventory) grouped related
operations at one source revision. Its counts remain historical. The rows below identify the
current operations behind the 39 Content and Commerce families selected for C3. They overlap
with [the proposal decisions](neon-proposals.md#phase-3-and-parallel-work). A source inspection
can establish a limit or find a missing case. It cannot supply a runtime receipt.
Use [product scope](../../scope.md) for admission and the [growth contract](../../goals/performance.md#large-data-acceptance)
for the cost of a successful, denied or unavailable visit.

## A reader encounters an image or a cited field

The 23 selected Content rows contained 17 matches, five partial matches and one mismatch.
Keep the [Content owner](../../../services/kernel/src/content/README.md) responsible for
the current cost of each operation. The numbers in the first column refer to the original
audit lines. The last column identifies the limit of the evidence.

| Rows | Current operation and source | What the evidence covers |
| --- | --- | --- |
| 140–148, 150 | [Media lifecycle, claim, exact cover, image publication, collection and source fence](../../../services/kernel/test/content/growth-media.test.ts) | Fixed pages, bounded input and changed set. A cover on a public page does not open a general upload or import capability. Charge image processing and retries to their own owner. |
| 149, 151–152, 171–172 | [Imported fields, author erasure, fence transition and purge](../../../services/kernel/test/content/growth-lifecycle.test.ts) and [initiation authority](../../../services/kernel/test/content/erasure-initiation-provenance.test.ts) | The local SQL boundary excludes external object enumeration, workflow history, redelivery and the total cost of retiring all of an author's records. |
| 169–170 | [URL reservation and status](../../../services/kernel/src/content/media-import-routes.ts) | The two [native growth cases](../../../services/kernel/test/content/growth-lifecycle.test.ts) have distinct owner rows. Each has 1, 4 and 16 scale units. A mounted reservation also records ownership and reads current status even on replay. A status poll rereads the source fence. Price the worker and any repeated polls separately. |
| 173–175 | [Authored append and read](../../../services/kernel/test/content/authored-fields.test.ts), [erasure](../../../services/kernel/test/content/authored-field-erasure.test.ts), [document read](../../../services/kernel/test/content/document-http.test.ts) | The missing owner rows now exist. The [HTTP authored read](../../../services/kernel/test/content/authored-document-http.test.ts) and the native tuple operation have distinct costs. A bounded page does not cap the sum of all viewer requests. |
| 176 | [Avatar selection and owner check](../../../services/kernel/test/content/avatar-media.test.ts) | The two owner rows now cite independent 64, 512 and 4,096 populations. The summary case uses 64 present and 192 missing keys. The separate 256-hit case spans two partitions. Neither measures every caller's identity fanout. |
| 196 | [Delivery, enqueue, status and registered steps](../../../services/kernel/test/content/work.test.ts) | The collection series holds its page fixed and separately grows actual changes. Reachable enqueue, status, image and cleanup jobs also have behavioral cases. Growth and recovery under unrelated workflow histories remain open for those paths. |
| 200 | [HTTP source fence](../../../services/kernel/test/content/source-fence-http.test.ts) | The owner now has a separate row for real HTTP authorization, both roots and current tuple evidence. The selected source scope is fixed. This does not qualify the importer. |

On a populated notice list with 50 distinct eligible avatars, each media pass can use
50 home submissions and up to 600 live variant rows. The [Media query](../../../services/kernel/src/content/read-avatar-summaries.sql)
aggregates before application validation. The database enforces the twelve-slot bound via
the format, width and unique slot constraints, including sub-320 images. Another limit in
the aggregate would not reduce that bound. Measure the occupied connections and physical
page reads at fixed visible authors, including recent deletions. Preserve the second
identity and media observations where the caller requires them.

## An entitlement check on a discussion

[Selling and purchasing remain closed](../../scope.md). The presence of a mounted route or an
old receipt grants no new sale. A signed reader can still incur
[exact Post benefit checks](posts-and-reactions.md#reusing-plans-on-a-long-discussion).
These are charged to the discussion even when no grant exists. Do not charge an ordinary
reader for the entire seller lifecycle or omit the cost of current benefit evidence.

The 16 selected Commerce rows contained nine matches, six mismatches and one missing
growth case. Keep the [current Commerce inventory](../../research/commerce-cost-lifecycle-quality.md#current-suite-inventory)
and [domain contracts](../../../services/kernel/src/commerce/README.md) authoritative.

| Rows | Present evidence | Remaining scope |
| --- | --- | --- |
| 122–129, 136–137 | [Orders and Access](../../../services/kernel/test/commerce/growth-orders.test.ts) and [entitlement paging](../../../services/kernel/test/commerce/entitlement-page-growth.test.ts) | Command envelope and authorization both exercise offer creation. They are not independent measurements of every caller. Keep temporal overlap, settlement dependencies and retries separate. |
| 130–133 | [Payouts](../../../services/kernel/test/commerce/growth-payouts.test.ts), [transactions](../../../services/kernel/test/commerce/growth-transactions.test.ts) and [payout pagination](../../../services/kernel/test/commerce/payout-page-growth.test.ts) | Recording eight new transaction keys with a fixed anchor bounds one change set. Price larger affected sets, provider completeness and retained history independently. |
| 134–135 | [Payment paths](../../../services/kernel/test/commerce/payment-path-growth.test.ts) now include signed ingress, reconciliation, settlement and the previously missing price revision. | Four independent populations at 1, 8 and 64 units use a local provider. Preserve the [reconciliation evidence](neon-qualification.md) for R09. General provider and recovery ceilings remain separate. |

R10 concerns configured money units and amount policy. Keep the
[current writer](../../../services/kernel/src/commerce/money.ts) in charge. R11 remains a
contract gap behind the selling grant. The [request](../../../services/kernel/src/commerce/routes.ts)
admits up to 1,024 characters, while [storage](../../../services/kernel/db/commerce/schema.sql)
allows 200 on the offer and captured order. Resolve with the seller form, command, wire
schema and uncertain replay before enabling the feature. Test exact Unicode boundaries
without truncation. Neither issue justifies opening the gate for a capacity experiment.

## A reader follows a credit

For a Person's works or a Character's voice credits, inspect the two directions
separately. The [Global link reader](../../../services/kernel/src/semantic/links.ts)
admits 20 incoming rows by default and at most 100. For page width `s` it
requests up to `s+1` primary keys or `4s+1` with a type. The special qualifier
path admits 20 with a sentinel. Forward relations require a property and
default to 25. Neither limit prices pending changes, foreign disclosure,
Context overlays or per-source authorization. The [measured credit
prefix](character-journeys.md) still lacks the full three-scale physical proof.

The [graph](../../../services/kernel/src/semantic/graph.ts) has a deliberate
limit of eight properties, two directions, depth two and at most 25 entries
per branch. With 400 different first neighbours the potential descriptors
reach `16 + 400 × 16` before the shared limit of 500 selected edges. Keep
the two summary chunks, current reachability, branch lookahead and terminal
checks in the cost. See [relation cost](../../../services/kernel/src/semantic/current-relations-cost.md).
One author panel requests a typed inverse row hoping for a total. The current
route can omit it. Never replace a [missing total](../../../services/kernel/src/semantic/aggregate-disclosure.md)
with the returned length or use the viewer's private follower count as proof.

Global adoption uses one registry existence lookup and an origin in the
same command. Subsequent repair of `d > 0` dirty keys takes at most
`max(1, min(64, floor(64/d)))` Contexts per page. The [adoption evidence](audit-side-effects.md)
does not cover [withdrawal and restoration](../../../services/kernel/src/semantic/contribution-lifecycle.ts),
[moderation](../../../services/kernel/src/semantic/moderation.ts) or
[disclosure](../../../services/kernel/src/semantic/statement-disclosure.ts).
These still enumerate [all registered Contexts](../../../services/kernel/src/semantic/relation-context-list.sql)
for an affected slot. Keep the current visibility cuts and compare a single
withdrawal at fixed work width as registrations grow.

### A credited creator changes

The [outgoing credit projection](../../../services/kernel/src/semantic/credit-search.ts)
has four raw windows of 32 plus lookahead and a closing seek of at most 129.
Limits on names, bytes, witnesses and qualifiers can bind earlier. A role stays
on its own statement. Preserve missing evidence. The [search gate](../../../services/kernel/src/search/request.ts)
excludes qualifier queries from the narrow public Book exception. Keep the
grant checks even where the Web can construct such a request.

[Reverse publication](../../../services/kernel/src/search/account-discovery.ts)
runs when a cited Subject changes even when advanced search is closed.
For a stable population of `D_i` matching works per 256-creator chunk the
ordinary nonempty path needs `Σ(floor(D_i / 500) + 1)` search requests plus
mapping and any speculative [absence lookup](../../../services/kernel/src/search/credit-dependent-batch.ts).
One creator with 4,096 works takes nine requests. At a million it takes
2,001. The distinct works remain live through enumeration and the updates
are serial within a home. Publishing each page during an unstable search
can change later membership and reveal a partial walk after a shard error.
An incremental design needs a stable cut or equivalent reconciliation,
durable continuation work and the existing failure barrier. Keep N152 open.

### Holding credited works before the first write

A `mxke5pzs-03dcb1d2` compared `6a8dd5fb1332c` with the binary representation
in `254d9298de3d6`. Each of the [84 processes](models/credit_ledger.csv) was
issued and closed. The 92 attempts include four second-page faults, four
second-write faults and all eight fresh replays. All outcomes, input and
request fingerprints, exact order and completed rows matched their independent
expectations. Count 84 setup mapping reads and 2,536 search requests, including
2,420 continuations, 1,218,056 hits and 329,739,176 input bytes. The sink completed 125,016
of 125,020 calls. The four missing completions are the injected write failures.

This isolates native decoding, registry validation, the ordered walk, joining
local work and chunk construction on replayed responses. The sink records
writer order and cardinality. There is no live index, publication or durability
measurement. Each primary cell has two observations per representation, ordered
control, binary, binary, control. Timing includes the work through the last sink
call. Report both paired differences. Two samples do not establish a tail.

| Hits and home distribution | Elapsed ms, binary minus control | Process CPU ms change | Peak RSS growth change, MiB |
| --- | --- | --- | --- |
| 65,536 on one home | +156.4 / +133.8 | +153.3 / +131.1 | −13.5 / −13.8 |
| 65,536 on 4,096 homes | +97.9 / +129.5 | +125.5 / +168.0 | −8.0 / −2.9 |

At 4,096 hits the [primary comparison](models/credit_price.csv) also got
slower in both directions, by 14.7–27.0 ms across distributions. The binary
format packed each validated UUID and kind index in 20 bytes, doubling blocks
up to 256 records per home. Its 65,536-hit distributed case needed 20,480
buffers. In [separate samples](models/credit_retained.csv) with collection
forced at the live scan boundary, JavaScript heap growth fell by 5.4 MiB
on one home and 2.7 MiB on many. Do not sum these counters with process RSS.
The price rejects this form as a general speed improvement. Reproduce with
[credit_walk.py](models/credit_walk.py), the returned reverse-credits directory
and `--table ledger|price|retained`.

### Separating route extraction from credit storage

The second comparison on A used the original array walk, the same walk with
[direct route extraction](../../../services/kernel/src/route/contract.ts)
after whole-ID validation, then that extraction with the
[grouped walk](../../../services/kernel/src/search/account-discovery.ts).
Each block ran in that order and then in reverse. The [ledger](models/credit_routes_ledger.csv)
closed 126 children and 138 attempts. The 126 successes include 12 fresh replays.
Six incomplete shards stopped before any write. Six second writes failed as intended.
Inputs, order and completed rows matched. Charge 126 setup mapping reads,
3,804 search requests including 3,630 continuations,
1,827,084 hits and 494,608,764 input bytes. The sink completed 187,524 of 187,530 calls.
The enclosing W1 case failed. Its host resource record was absent. These are isolated
process measurements on replayed pages, without live search or durable publication.

| 65,536 hits, forward / reverse | Elapsed change, ms | Process CPU change, ms |
| --- | ---: | ---: |
| Route minus original, one home | −70.2 / −58.2 | −95.1 / −77.4 |
| Route minus original, 4,096 homes | −88.3 / −82.9 | −93.5 / −95.9 |
| Grouped minus route, one home | −9.8 / +3.1 | +4.6 / +17.0 |
| Grouped minus route, 4,096 homes | +22.6 / +8.9 | +48.1 / +49.1 |

Keep direct extraction in the shared route parser. It reduced [elapsed time](models/credit_routes_price.csv) in
18 of 20 primary pairs. The separate Library parser was outside this offer.
Grouping added CPU in all 16 primary pairs that exercised it.
Grouping also changes order validation and batching, so this comparison cannot
isolate string storage. At 65,536 hits on one home it reached the first sink 55.5 / 37.2 ms earlier.
With 4,096 homes the first sink came 21.2 / 8.0 ms later. At that distributed size
grouping reduced ordinary peak RSS growth by 7.7 / 6.3 MiB. In [separate forced collections](models/credit_routes_live.csv)
at first sink, live heap growth fell 3.1 MiB both ways while RSS growth rose 6.3 / 5.2 MiB.
Two observations per cell establish neither a tail nor a general speed gain for grouping.

Reproduce with [credit_routes.py](models/credit_routes.py), the returned credit-routes
directory and `--table ledger|price|live`. Compare each row's original, word and run
columns. The shared counts apply once per arm. A million distinct addresses still
need a million retained IDs and 3,907 Semantic batches on one home before local work.
Next compare arrays of validated keys by home under the same strict page, identity and
sort checks. Preserve the complete walk before writing, local precedence, home floors,
cross-walk union and fresh replay.

### One validated key per credit

A `mxkmf89l-1cf47741` compared the grouped walk with retaining the four validated key fields
in arrays of up to 256 entries per home. An accepted key no longer needs a second UUID
decode at dispatch. Each walk still checks full UUID and canonical document identity,
strictly increasing sort keys, complete pages, local priority and the union of multiple
walks. Nothing writes before an entire survey succeeds. Each paired observation ran
grouped, arrays, arrays, grouped in fresh processes with identical recorded inputs.

The [ledger](models/credit_array_ledger.csv) closed all 84 children and accounted for
92 attempts. Both arms produced the same order and accepted rows. There were 84
successes including eight fresh replays, four incomplete shards with no writes and
four failed second submissions after 256 completed rows. Count 84 mapping reads,
2,536 searches including 2,420 continuations, 1,218,056 hits, 329,739,176 bytes and
125,016 of 125,020 sink completions. Of 590,644 accepted appends per representation,
589,616 otherwise reached a second decode. This is an operation count from the input
and failure schedule. The timed process includes response decoding and the ordered
sink, with no live index, native database, durable writer or checkpoint.

| [Array minus grouped](models/credit_array_price.csv), forward / reverse | Elapsed ms | Process CPU ms | First write ms |
| --- | ---: | ---: | ---: |
| 4,096 keys, one home | +0.6 / −1.0 | −6.9 / −3.1 | +1.8 / −0.5 |
| 4,096 keys, many homes | −5.2 / −3.0 | −11.0 / −6.7 | +1.1 / −1.4 |
| 65,536 keys, one home | +14.9 / −26.0 | −3.2 / −61.7 | +9.8 / −16.7 |
| 65,536 keys, many homes | −28.8 / −6.9 | −92.6 / −27.0 | −7.5 / −0.5 |

Elapsed time fell in 16/20 primary pairs. Their total fell from 829.1 to 765.4 ms,
and process CPU from 1,586.7 to 1,362.3 ms. Whole child CPU including startup and
all other cases was 36.293 versus 36.277 s. The controller used another 9.918 CPU s
over 45.339 s. The [enclosing run](posts-and-reactions.md#paired-reading-on-a)
failed the separate ancestor observation. Its 892.991 CPU s, 1,145.490 s wall and
6,226 MiB peak cover all selections, retries and setup.

At 65,536 keys spread over 4,096 homes the [forced collections](models/credit_array_live.csv)
showed 2.81 MiB more live heap at the first sink in both orders. Resident growth there
increased by 5.62 / 7.77 MiB. A linear sensitivity at 45 extra bytes per key would
consume another 42.9 MiB per million keys before concurrency. Keep the grouped storage.
Compare avoiding the second parse without retaining a second full representation.
Two observations per cell cannot establish tail latency. Use
`credit_routes.py RETURNED_DIRECTORY --arrays --table ledger`, `price` or `live`
on the credit-array return. Require the original 23 input and outcome proofs.

### Passing grouped IDs directly to the credit writer

A `mxkpafk5-45187df1` compared a direct batch emitter with the existing
grouped iteration on `98a0007051185`. Both retained route validation and
iteration decodes. Only the transfer of each surviving key into a second
generator changed. [All 84 processes](models/credit_stream_ledger.csv)
closed, including 92 attempts, eight fresh attempts following the planned
errors and 16 forced collections. Each arm received 609,028 hits, submitted
62,510 writes and completed 62,508. Each accepted 599,428 out of 599,920
offered rows. The four writer and four shard stops across both arms remain
part of the offer.

The model bypassed 573,296 handoffs. On the [20 ordinary pairs](models/credit_stream_price.csv)
the emitter used 1,124 against 1,227 ms of process CPU. Aggregate elapsed
time fell by only 4.12 ms from 647.71 ms. Just 11 pairs finished faster.
The first write improved in seven and took 9.55 ms longer in total.
At 65,536 distributed keys the first write regressed by 4.73 and 1.83 ms.
[Live heap at the first write](models/credit_stream_live.csv) changed by
less than 0.01 MiB in either order at that size. Keep the existing grouped
iteration. These are isolated query and writer boundary costs, with no
measurement of end-user visibility. Run
`python3 credit_routes.py CREDIT_STREAM --direct --table ledger` and repeat
with `price` and `live`.

## Withdrawing a local credit

C `mxkxgfy1-dda990a4` and `mxkxmr4e-81c46d21` at `cdb3143d4867` priced
a contributor withdrawing a credit retained by a local replacement. Global had
already selected another candidate. Each Subject had two live Contexts on one
slot. Synthetic retained registrations brought the slot to 64, 512 and 4,096.
Each scale owes delete, replay, restore and replay, in order. On failure charge
the lost dependent actions. The [current selector](../../../services/kernel/src/semantic/README.md#withdrawing-a-candidate-selected-by-a-context)
preserves the direct disclosure check, sparse suppression and mirror duties.

| Registrations | Delete status before → after | Original elapsed ms | Ordinary statements | Restore elapsed ms | Restore statements |
| ---: | --- | ---: | ---: | ---: | ---: |
| 64 | 200 → 200 | 509.16 → 95.23 | 1,081 → 71 | 467.90 → 67.49 | 1,083 → 73 |
| 512 | 503 → 200 | 2,032.76 → 64.87 | 5,116 → 71 | unissued → 58.45 | unissued → 73 |
| 4,096 | 503 → 200 | 2,028.46 → 57.19 | 5,125 → 71 | unissued → 56.85 | unissued → 73 |

The [12 original slots per arm](models/private/mxkxmr4e/slots.csv) improved
from 4 to 12 accepted and 2 to 12 within 250 ms. Six control attempts were
unissued. The original control median and tails are unavailable. Candidate
p50 / p95 / p99 were 14.52 / 95.23 / 95.23 ms overall and 58.45 / 95.23 /
95.23 ms for the six changes. Two seconds was the real failure boundary.
The [automatic retry](models/private/mxkxgfy1/summary.csv) of the control
cost 12,660 more dispatches for the same 4/12, also 2 timely. Reprints of
the same event stream are not more attempts.

Each extra passive registration cost sixteen ordinary statements over the two
reads, plus eighteen removable calls from the other live Context. At 64,
16 × (64 − 2) + 18 = 1,010 matched [both changes](models/private/mxkxmr4e/pairs.csv).
The residual 71 / 73 predicted all four fresh results at the larger scales.
8,178 and 65,522 are hypothetical full-path eliminations. Both corresponding
controls stopped early. Replays still cost 10 / 14 ordinary statements. The
registry statement examined 64 / 576 / 4,672 rows as the database accumulated
the three populations. The new statement examines 74 / 18 / 26 including
adoption probes, with six / nine / nine blocks. Compare scan work and returned
Contexts separately.

The [two primary offers](models/private/mxkxmr4e/summary.csv) cost 12,479 and
602 dispatches including control and catalogue. Setup took 2.28 / 2.27 seconds.
Post-response proof including drain and mirror reads consumed another 645 /
1,818 ms across four / twelve successful commands. This is separate work, not
a propagation estimate. The two outer jobs took 189.0 / 151.7 CPU seconds in
171.4 / 241.5 s, peaking at 2,687 / 4,229 MiB including preparation and retry.
The control failed and the changed native command passed. Grow distinct editors
and genuine matches independently before extrapolating. A Global withdrawal
still walks the complete registry.

Reproduce with `python3 withdrawal_evidence.py CONTROL CANDIDATE --out DIR`
and `python3 withdrawal_evidence.py CONTROL --attempt 2 --out RETRY` in
`models`. Both retain incomplete control evidence and return a failing status.
The paired comparison grants deltas only where both actions succeeded.

### Holding registrations fixed while the number of editors grows

B `mxky4s7t-55900d42` held 512 registrations constant, with 33 real Contexts
and 479 retained addresses. The other editors selected a different candidate or
had a superseded head. Their old selections did not receive a change.
For M current matching replacements, the previous local price predicted 59 + 12M
ordinary submissions on delete and 61 + 12M on restore. Replay costs 10 and 14.

| Editors | Matches | Actual delete / restore SQL | Original delete / restore ms | Selector scan work on delete |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 1 | 71 / 73 | 104 / 70 | 13 |
| 8 | 1 | 71 / 73 | 72 / 61 | 233 |
| 32 | 1 | 71 / 73 | 66 / 74 | 1,570 |
| 32 | 0 | 59 / 61 | 59 / 60 | 2,658 |
| 32 | 8 | 155 / 157 | 99 / 101 | 3,746 |
| 32 | 32 | 443 / 445 | 206 / 201 | 4,834 |

All [24 original slots](models/private/mxky4s7t/edited.csv) met 250 ms at
20.33 / 201.10 / 205.66 ms including replays. Changes alone took 72.02 /
205.66 / 205.66 ms. The estimate matched exactly, including all 1,896 ordinary
calls. Add 180 control and 16 catalogue calls. All 22 events and 86 changed
edges matched. Direct disclosure, replay and 816 pairs of direction checks
passed. The proof and drain cost another 41.98 s across these actions.
The scenario took 79.98 s including setup. The whole job used 200.82 CPU s
in 468.61 s and peaked at 5,836 MiB. Run `python3 edited_evidence.py LOG
--out NEW.csv` to reproduce.

The selector price in rows remains open. Scan work includes filtered rows
and joins with per-loop rounding. The database accumulated six independent
Subjects in that order. At 32 editors the price still rose with each new
population. The matched submission formula cannot bound this internal work.
Before projecting to more editors, isolate latest-head and registry seeks at
fixed matches and independently growing unrelated populations.

## Sitemap assembly

The [SEO contract](../../seo.md) publishes a single index. Google's
[index format](https://developers.google.com/search/docs/crawling-indexing/sitemaps/large-sitemaps)
allows 50,000 locations per index. Each family occupies eight URL records
with 64 alternate links. The [packer](../../../apps/web/src/sitemap/pack.ts)
limits a file to 3,000 families and 40,000,000 uncompressed bytes. The
[export](../../../apps/web/src/sitemap/export.ts) finishes a source page
before testing its step limit of 2,000 families or 20 reads. At 1,000
eligible items per page, one family each and no byte pressure, two pages
fit one file and exhaust an otherwise empty index at 100 million items.
At four families each, a page produces two files of 3,000 and 1,000 and
the same index fits 25 million items. Other feeds and byte limits compete
for that space. These are packing examples, not catalogue size forecasts.

While the cursor can be rejected, keep at most 50,001 distinct file keys
per accumulated feed or segment. One real excess key is sufficient proof.
A restart clears it with the prefix. On completion a single feed is a
subset of the final union, so its 50,001st distinct file already precludes
publication. Bound both the completed-feed and final maps at 50,000 and
avoid a flattened copy of every feed. Repetition retains the last upload
time at the first key position. An overflow leaves the prior index live.
[Regression cases](../../../apps/web/tests/sitemap-export.test.ts) cover
restart, excess parts, duplicate keys, and refusal before shard verification.
This bounds those maps only. Count page reads, uploads, metadata decoding,
segment storage, verification and cleanup separately. A single flat index
still cannot serve an arbitrary number of families.

## Cited imports

The [on-demand importer](../../../services/importer/src/on-demand/index.ts)
acquires one record, can inspect up to nine distinct ISBN originals to admit
eight possible editions, then [prepares a proposal](../../../services/importer/src/on-demand/proposal.ts).
It validates the JSON including the newline within 1 MiB. A 201 records a
candidate. Selection, public readback and dependent freshness are separate.

| Finding | Reachable cost and boundary |
| --- | --- |
| M36, O18 | [Statement validation](../../../packages/definitions/src/validate.ts) admits 16 qualifiers, 16 reference groups and 16 parts per group. The [transport](../../../services/importer/src/api/import-fetch.ts) admits 1 MiB responses, up to five attempts, at most 30 seconds per wait, 60 seconds of waits and a 120-second deadline. Acquisition, lookup and proposal use one ordinary attempt. Count a renewed authenticated send after a 401 separately, preserving the command identity. |
| M23, O16, O19 | Provider converters, alias registration and dump acquisition have separate input limits. The [registry](../../../services/importer/src/providers/source-registry.ts) selects Bangumi, VNDB, Wikidata or Open Library. A cited edit does not execute the dump reader. Its 256 KiB default and 1 MiB maximum chunks cannot establish the cost of that edit. |
| O14, O15, O20, O27 | The operator's comparison truncates after 4,096 parts per record. Preview and comparison stores default to configurable 256 MiB quotas. Batch manifests admit 16 jobs and 64 KiB. Progress clamps at the largest safe integer. These are operator limits. Keep [imports](../../goals/imports.md) and public request capacity separate. |
| O17 | The development Bangumi episode planner retains a gap for each otherwise valid row above 64. This grows linearly with fixture size. It is outside the [ordinary contributor path](../../../services/importer/tests/on-demand.test.ts). |
| O28, O29 | [Goal operator defaults](../../../tools/goal/README.md) and [generated client types](../../../packages/client/README.md) describe different scopes. Charge real request bytes and parsing once at [ingress](../../../services/kernel/src/http/app.ts). |

No reviewed input bound proves constant end-to-end work. Measure externally
rejected, renewed, proposed, approved and withdrawn edits separately with
fixed payloads as unrelated catalogue and revision history grow. Keep the
[existing component decisions](neon-proposals.md) for N137–145 and N148.
Their adoption does not authorize closed products or replace missing
cross-owner receipts for N153.

## An author removes their own posts

The [author workflow](../../../services/kernel/src/content/erasure-workflow.ts)
and the [Work retention budget](../../../services/kernel/src/work/contract/bounds.ts)
meet at the native execution ID. Work prices 64 operation outputs, eight
event keys and 64 history rows plus one status, input and output, or 139
rows in these families and 10 MiB total. A page-size bound alone cannot
establish this. Both a registered step and an event write consume an output.
The [SDK patch marker](https://docs.dbos.dev/typescript/tutorials/upgrading-workflows)
also consumes an entry for a new nonempty cleanup.

For a successful run with stable ordering let `P` count nonempty 100-post
pages, `E` the final empty seek after a full page, and `M` the actual prefix
purges. Each post with `r` retained revisions costs `floor(r/100) + 1` revision
commands and `r` media commands, even if none own media. Let `C` be their sum.
Selection, the logical command, progress and cleanup selection cost four
entries per page. Source and final progress cost two. Individual checkpoints
therefore use `2 + 4P + E + C + M` outputs. For one revision per post and
no media, 29 posts fill the allowance and 30 exceed it.

With [bounded cleanup](../../../services/kernel/src/content/README.md#reads-and-author-erasure),
split commands at post-page ends and after each nonempty media result.
Sum the ceiling of each run length divided by 32 to obtain `B`. New nonempty
executions use `3 + 4P + E + B + M` outputs and pay `C − B` additional active
status reads on fault-free paths. Neither the cleanup receipt count nor the
number of purges falls. The [model](models/erasure_work.py) and [cases](models/erasure_work.csv)
predict 68 to 9 outputs for 31 posts, with 62 receipts and 60 additional
status reads. Retry can shorten a block and add entries. A lost checkpoint
can replay up to 32 commands. Inspect the original receipt, current authority
and terminal outcome independently.

Two posts with 32 independently owned objects each can still require 73
outputs. 533 posts with a single revision and no media require 65. R2
[prefix cleanup](../../../services/kernel/src/content/r2-storage.ts) admits
at most 2 MiB and 1,000 entries per list, 10,000 pages and 100,000 distinct
keys. It validates the complete prefix before deletion. One workflow step
can therefore contain many storage operations. Track retries and sweep work
separately. O11, O13 and M25 remain open for full-operation qualification.

The first [four A attempts](models/erasure_a.csv) at 31 posts on
`mxk9umqm-ecc9a017` failed during population with HTTP 403. None submitted
the operation. The fixture asked the erasing author to revise the surviving
author's post. `5ab7fddb90ad6` uses that post's author for the revision.
Retain the surviving post and its history as positive controls. No runtime
saving or production permission change follows from these four attempts.

On [the next four](models/erasure_own.csv), `mxkh35sv-49af3c8f`, both controls
and both grouped runs populated the independent authors and acknowledged
submission in 26–68 ms. None reached a serving worker or a verified removal.
The fixture's generic three-digit match in the child exception is a source line,
outside the HTTP operation. Only record HTTP status for an actual request.
The [child entry](../../../services/kernel/test/content/author-erasure-native-operation-fixture.ts)
now installs the native domain bindings before creating Content Access. Bun's
parent test preload does not run in the standalone process. Measure again with
the original operation, workflow, checkpoints, status and surviving author.

A `mxkpafk5-45187df1` at `98a0007051185` ran the same 31-post case
individual, grouped, grouped, individual. [All four](models/erasure_bound.csv)
reached a serving worker, bound the original operation, completed removal,
preserved the other author and retained 62 cleanup receipts and two history
records each. Individual workflows wrote 68 outputs occupying 22,344 and
22,088 bytes in the sum of PostgreSQL output row sizes. Grouped workflows wrote nine outputs
occupying 4,816 and 4,824 bytes. Only the grouped pair met the 64-output
budget. The predicted counts matched in both orders.

| Interval ms | Individual first | Grouped second | Grouped third | Individual last |
| --- | ---: | ---: | ---: | ---: |
| Request through acknowledgement | 55 | 34 | 27 | 25 |
| Acknowledgement to serving worker | 7,403 | 8,026 | 8,145 | 7,246 |
| Workflow binding to terminal result | 993 | 862 | 713 | 1,103 |
| Request to terminal result | 9,134 | 9,667 | 9,698 | 9,116 |

The complete cold request took longer in both comparisons. The binding
interval excludes startup and work already in flight. Keep the reduced
output count for its storage bound. Price a running worker separately and
include the cost of idle service. Retain the earlier failures. Replay after
a lost group checkpoint and verification after execution retention remain
open. Run `python3 erasure_work.py --artifacts ARTIFACTS` for the four rows.

The [operation view](../../../services/kernel/src/content/operations.ts)
can show an empty pending state when the content binding survives removal
of the native execution. An absent record alone cannot distinguish that case
from a not-yet-enqueued workflow. Preserve the original operation identity
and never infer success. Content and Work need terminal evidence that lasts
as long as the authorized operation view, and recovery across retention,
before qualifying Cost 196.
