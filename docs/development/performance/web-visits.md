# Production Web visits

A reader can start from a post, a Character or a book. Give each a usable first action and preserve the
reader's position and permissions when they return. Measure the rendered page, the accepted action and
the result independently. A focused input that loses its composition or produces an unavailable result
still counts as a failed search.

## Replaying the checks

Use the [Web check runner](../../../apps/web/README.md#testing) on an admitted browser host, with
`NATIVE_WEB_BUNDLED_CLIENT=prebuild` in the registered environment. Select the relevant production
journeys with these flags.

| Journey | Host test | Selection |
| --- | --- | --- |
| J1 Search on Home and Books | [Search startup](../../../apps/web/tests/native/search-startup.host.test.ts) | `NATIVE_WEB_STARTUP_MATRIX=1` |
| J1 warm and compressed actions | Same test | Also set `NATIVE_WEB_STARTUP_REPLAY=1` |
| J2 Search after new account creation | Same test | Also set `NATIVE_WEB_REGISTRATION_MATRIX=1` |
| W1 Character and adoption | [Linked reading](../../../apps/web/tests/native/linked-reading.host.test.ts) | `NATIVE_WEB_CHARACTER_MATRIX=1` |
| W1, F1 Following, F2 replies, R1 voting | Same test | `NATIVE_WEB_CONTENT_MATRIX=1` |

```sh
bun apps/web/scripts/check.ts --host tests/native/search-startup.host.test.ts tests/native/linked-reading.host.test.ts
```

These shared check host B observations used Chromium with 40 ms latency, 10 Mbit/s down, 2 Mbit/s up,
and no CPU throttling. Phone and desktop runs used separate browser contexts. A repeat opens a new
page with the same viewer and HTTP cache. The Worker preview uses identity encoding. The separate
loopback gzip run estimates compression savings. Neither run establishes field percentiles, production
capacity or compliance with the [acceptance criteria](../../areas/performance.md#acceptance).

Keep an original slot for every planned action. Retain timeouts, terminal refusals and actions an earlier
failure prevented. A missing response cannot satisfy an offered percentile. Successful times below are
milliseconds, with the median and nearest-rank p95 and p99. For groups under 20, both tails are the
observed maximum. Longer comparisons need more samples on exclusive hosts.

For the A comparison use [whole offers](models/web_actions.csv), [action timings](models/web_visits.csv)
and [device and viewer splits](models/web_detail.csv). Rebuild with `models/browser_receipts.py`
and `models/browser_visits.py` using the control and candidate host logs in that order. The former
defaults to actions and supports `--table matched` for common successes. The latter uses
`--by-action` and `--detail`. Keep the linked test failure in the candidate result even when an
individual step passed. An observed interval can include other work in flight.

## What the initial reader downloads

The A comparison uses `4a2d1b12d7984` and `923d2ba421eb7` with the same production
client build settings. The [build observer](../../../apps/web/scripts/startup-graph.ts)
counts each reachable static chunk once per root and compresses each file separately at
gzip level 6. [All nine roots](models/web_graph.csv) became smaller. They overlap.
Adding Home, entry and results would count shared dependencies more than once.

| Root | Control gzip bytes | Candidate gzip bytes | Reduction | Body time saved at 10 Mbit/s, plain / gzip ms |
| --- | ---: | ---: | ---: | ---: |
| Entry | 744,684 | 709,361 | 4.7% | 107 / 28 |
| Home | 1,008,305 | 873,244 | 13.4% | 416 / 108 |
| Books | 772,462 | 737,069 | 4.6% | 107 / 28 |
| Results | 1,053,422 | 1,020,123 | 3.2% | 103 / 27 |
| Character Overview | 2,030,812 | 1,853,091 | 8.8% | 448 / 142 |
| Thread | 1,238,109 | 1,204,219 | 2.7% | 106 / 27 |

The time column divides the corresponding byte reduction by 1,250 B/ms. It assumes a cold
transfer with the whole body on the critical path. It excludes cache hits, prioritization,
parsing and server time. Use the independent browser observations below for the actual result.
The candidate narrows runtime schema imports, uses display metadata for Home and separates
the read path from the composer and Realm management. TypeBox's rendered module lengths on
entry fell from 387,230 to 160,219. The editor group still accounts for 417,749 in both.
Module lengths describe code ownership and cannot be subtracted from gzip bytes.

Use `python3 models/browser_receipts.py CONTROL_LOG CANDIDATE_LOG --table graph` here to
rebuild the ledger. The same reducer accepts `actions`, `discussion` and `discovery` for
the original offers, consecutive Next and Back, and native Search requests respectively.
Only a logged successful observation supplies a time. Missing results occupy the slow end of
offered quantiles. Keep the final case result with the observations since the browser can
reach the desired paragraph before an independent history assertion fails.

## J1 · Starting a search

The first production pair used `00b3062cf79e5` and `42c2893b8a350`. Each cell is a median across
three cold desktop visits. Script bodies count JavaScript completed by the root hydration marker.
The first candidate deferred Home recovery, isolated rating validation and private views, and grouped
the common shell. Server-rendered recovery still has to work when the public feed fails.

| Route | Scripts | Body bytes | Hydration | Largest contentful paint |
| --- | --- | --- | --- | --- |
| Home | 904 → 91 | 7,770,087 → 2,793,445 | 10,800 → 3,660 | 1,388 → 1,464 |
| Books | 729 → 36 | 4,696,660 → 2,493,301 | 7,697 → 2,939 | 1,040 → 1,092 |

Both uncompressed paint observations were slower. With gzip the initial candidate delivered
881,341 Home bytes and 766,250 Books bytes. Even these bodies alone exceed 600 ms at the test
bandwidth. Preserve native editing while the client connects. Reject any handoff that changes the
active scope, loses focus, requests suggestions for an incomplete composition or submits twice.

The baseline preserved 20/32 drafts and 0/16 early Chinese compositions. Only 1/32 results arrived.
The first candidate preserved 32/32 drafts and 16/16 compositions, but only 7/32 results arrived.
After the separate Discovery work in `b3693dfa66d8a` and `f42cc75d14db2`, the production replay on
Web `4325938b40a2a` delivered all 32 exact Book results with one submission per attempt. The input,
viewer and URL were checked on 24 guest and eight member actions. Eight additional warm and eight
compressed actions also passed. The following timings use the driver's observed result, which includes
locator polling. Browser result frames are tracked separately in later runs.

| Replay | Delivered / offered | Submit to result p50 / p95 / p99 | First action to result p50 / p95 / p99 |
| --- | ---: | --- | --- |
| All matched visits | 32/32 | 1,436 / 5,054 / 5,403 | 2,447 / 5,111 / 5,489 |
| Cold | 16/16 | 1,483 / 5,403 / 5,403 | 3,948 / 5,489 / 5,489 |
| Repeat | 16/16 | 1,407 / 2,963 / 2,963 | 2,199 / 3,064 / 3,064 |
| Traditional Chinese during startup | 16/16 | 1,427 / 2,003 / 2,003 | 2,905 / 4,078 / 4,078 |
| English Enter during startup | 8/8 | 3,771 / 5,403 / 5,403 | 3,868 / 5,111 / 5,489 |

Existing account sign-in and new account creation have different outcomes. The first kept both guest
probes available. The second caused real 503s. The replay's first stable exact reading was observed
at 30.5 s on a ten-second probe schedule. Treat this as a sampled recovery bound for that revision.
Keep [Discovery readiness](../../../services/kernel/src/search/default-discovery.ts) in force.

### Same actions on A

The two [production clients](#what-the-initial-reader-downloads) each completed 12/12 load
observations and [48/48 actions](models/web_startup.csv) on Chromium with 40 ms latency,
10/2 Mbit/s down/up and no CPU throttling. The public link, one submission, exact match and
Back were required. All 32 held Traditional Chinese compositions per arm survived, of which
28 and 32 respectively began with a tap before the hydration marker. The first 16 held
compositions belong to the main matrix. Eight warm replays and eight compressed actions are
additional observations. The ready and English keyboard rows had eight actions each.

| Original offers | Tap to observed result, p50 / p95 / p99 | Intent to browser result frame, p50 / p95 / p99 |
| --- | --- | --- |
| Early Chinese, 16 | 1,609 / 4,565 / 4,565 → 1,562 / 3,915 / 3,915 | 772 / 1,661 / 1,661 → 735 / 1,486 / 1,486 |
| Ready, 8 | 1,155 / 2,071 / 2,071 → 1,117 / 1,579 / 1,579 | 798 / 1,468 / 1,468 → 786 / 1,348 / 1,348 |
| English Enter, 8 | 1,678 / 4,667 / 4,667 → 1,780 / 4,061 / 4,061 | 1,528 / 4,349 / 4,349 → 1,585 / 3,608 / 3,608 |
| Home replay, 8 | 1,398 / 1,463 / 1,463 → 1,405 / 1,551 / 1,551 | 737 / 791 / 791 → 711 / 775 / 775 |
| Compressed, 8 | 1,658 / 3,058 / 3,058 → 1,639 / 2,947 / 2,947 | 758 / 1,331 / 1,331 → 757 / 1,271 / 1,271 |
| All 48 | 1,523 / 4,555 / 4,667 → 1,551 / 3,929 / 4,061 | 772 / 3,900 / 4,349 → 767 / 3,479 / 3,608 |

Of the 48 pairs, 33 improved after tap and 38 improved from submission intent to result frame.
The median paired change after tap was −47 ms. The two marginal medians rose by 28 ms.
At these sample sizes many tails are single observations. The largest submit regression was
827 ms on a repeat phone Books visit with English Enter. It started typing and submitting
earlier. Record early submission separately from a delayed result.

For cold early Chinese on Home, four pairs improved from a median 4,469 to 3,828 ms from tap.
Books went from 3,825 to 3,312 with three of four faster. On repeat Home, two of four got
slower and the median rose from 1,316 to 1,498. The two desktop taps began 446 and 206 ms
earlier. From tap to submit, including waiting for the composition to survive hydration,
they took 222 and 99 ms longer. From submit to observed result they cost +13 and −2 ms.
Adding the browser's time to tap to the driver's tap-to-result duration estimates the whole
navigation. All four repeat Home estimates fell, by 96–251 ms. Keep both clocks. The visitor
can see an input earlier and still wait longer after touching it.

The [native ledger](models/web_discovery.csv) uses `browser_receipts.py --table discovery`.
The control saw 55 starts, 51 successes and four unresolved by Back. Final status is unknown.
In the candidate, all 56 starts ended at 200, including two still open at Back. All 40 guest
actions had one start. Each of the eight signed-in actions had one anonymous result read and
one distinct account read. Seven account requests started before driver confirmation and one
after. No continuation, identical second request or extra request outside the recorded
intervals was observed. Keep the [account check](../../../apps/web/src/search/discovery-personal-server.ts)
and its current credential. A user submission and a native read have different denominators.
Rebuild the paired clocks using the same reducer with `--table startup`.

## J2 · Finding an edition after a new registration

A new account changes what can be discovered. An existing account signing in does not establish
that this path is healthy. B `mxjlt5e7-a84d9945` returned 503 on 109/109 post-registration
requests over 60 s. Waking both Discovery homes at `b3693dfa66d8a` reached a first correct
result on visit 66 after about 41 s in `mxjm5z8x-103f0c6e`. One untouched registration still
had to cover 4,096 homes. The bounded addition at `f42cc75d14db2` requires an exact,
complete count and acknowledgements. Retain the intervening writer, account and claim
checks in `285ea84026729`. In B `mxjn74fl-ad96ff77`, four cold 503s preceded readiness,
then an existing account and the first visit after registration both succeeded. The latter
included 204 ms of request and inspection time.

B `mxjnur0f-2401d628` also observed a race with more than 20 s of repair. The tail retained from
`mxjpb31h-35be619b` shows a single 503 at 14.68 s on probe 30 among probes 17 through 84.
The first 16 samples lack evidence and teardown lost its connection. Keep that run incomplete.
A single 200 cannot establish steady recovery. The production replay in J1 has its own clock.

Each A client logged twelve early preparation failures (503) before readiness. The drivers
made 116 and 103 rounds, probing each outstanding language once per round. Both languages were
still pending after round 101, so there were 218–232 and 205–206 requests respectively.
The historical logs only sampled every twentieth round from the first. Future runs retain each
probe, including incomplete responses. Count these outside the 48 actions.
After opening, new registration took 2,009 and 2,262 ms. Three guest/member pairs started ten
seconds apart in each arm. The first eligible pair finished in 451 and 406 ms after registration.
All six pairs passed, with the third pair ending at 20,470 and 20,483 ms. Most of this confirmation
interval is scheduled waiting. These two successful starts leave the earlier outage unresolved.

## J2–J4 · Edition, paragraph and return

The [mounted reader](../../../apps/web/tests/native/hosted-book-resume.host.test.ts) opens a
known Work through Search, chooses between two Editions, returns to the Work, opens the published
chapter, saves a block and follows Continue. It checks the exact block text and its position
below the controls on two animation frames. The desktop starts in a separate context without
cookies and signs in again. These B runs used the production client. Keep them separate from
the shaped J1 network. Each cell is one observation in ms. The two captures have different
revisions and fixture setup, so neither column is a percentile or a causal comparison.

| Action | `mxjmtyg6-68d36905` at `0e9d7a89ee381` | `mxjqegqq-50ce3c45` at `5773c6e6f4f26` |
| --- | ---: | ---: |
| Title to exact Work result | 2,654 | 3,476 |
| Result to Work | 2,010 | 2,258 |
| Back to result / Forward to Work | 430 / 892 | 1,033 / 937 |
| Work to both Editions | 1,366 | 1,398 |
| Open selected Edition | 3,401 | 3,226 |
| Edition to original Work | 1,843 | 1,670 |
| Work to catalogues / catalogue to link | 468 / 1,079 | 584 / 1,660 |
| Chapter to first readable paragraph | 1,384 | 1,438 |
| Back to list / Forward to exact chapter | 1,369 / 1,341 | 1,336 / 1,367 |
| Save to ACK / ACK to exact private read | 876 / 165 | 918 / 237 |
| New phone tab to Continue link | 2,379 | 2,299 |
| Phone Continue to exact paragraph | 2,058 | 2,414 |
| Desktop sign-in through Continue link | 23,729 | 33,518 |
| Desktop Continue to exact paragraph | 2,088 | 2,238 |

Each of the four measured returns restored the saved block. All four missed the provisional
one-second budget after activation. Isolate the route and paragraph alignment work before
attributing that delay to the [checkpoint selector](shared-subject-journeys.md#reading-and-withdrawal).
The first chapter opening has a different start from Next. Neither sample measures sustained
Next/Previous use. Long-session memory, competing saves and the full edition matrix remain open.

The two latest returns would need savings of 1,414 ms on phone and 1,238 ms on desktop
to reach one second. Define `D` as document-specific startup removed and `R` as extra
in-document transition work, including loading the chapter route. Holding chapter and
checkpoint work constant, a transition can meet that budget only if `D − R` reaches the
corresponding gap. No earlier observation isolates either term. Search and sign-in are
outside this clock.

[Continue](../../../apps/web/src/library/hosted-checkpoint-books.tsx) now keeps the document
on ordinary activation. [The reader](../../../apps/web/src/routes/books_.$id.read.tsx) still
loads the selected occurrence, checks access and asks for the current private position.
[The interaction case](../../../apps/web/tests/hosted-checkpoint-books-focus.test.tsx)
covers exact addresses and modifier keys. The mounted case counts main-frame navigations
and records activation to visible heading and heading to stable block separately in each
context. Reject a new document on same-tab resume, a wrong block, any added private
prefetch or a failure after account replacement.

### Returning from Library on A

Both production clients passed the exact block and private position case. Each reached 14/14
phone milestones and eight return observations. The return measurements overlap. These are
single visits per condition, without the network shaping of the separate Search startup case.
Control required a fresh document. Candidate required the same document. Other client code
changed with [the application bundle](#what-the-initial-reader-downloads).

| Action | Control ms | Candidate ms |
| --- | ---: | ---: |
| Phone title to correct Work result | 1,886 | 1,728 |
| Result to Work | 1,494 | 1,702 |
| Open selected Edition | 1,493 | 1,418 |
| Chapter to first readable paragraph | 1,397 | 1,410 |
| Save to acknowledgement | 879 | 895 |
| Additional private readback | 122 | 107 |
| New phone tab to Continue link | 2,310 | 1,679 |
| New desktop sign-in to Continue link | 23,893 | 28,630 |
| Phone activation to exact paragraph | 1,933 | 1,453 |
| Desktop activation to exact paragraph | 1,550 | 1,474 |

The desktop route to the link includes 17,466 → 20,408 ms starting the fixture's sign-in
application. From activation the phone and desktop saved 480 and 76 ms. Those returns still
missed one second by 453 and 474 ms. Only 19 and 4 ms came after the chapter heading.
Even eliminating all of that alignment work would leave 1,434 and 1,470 ms. Focus on work
before the heading while retaining an exact current read for the signed-in person.

#### A return without an owner witness

On A `9ddb05ea41aab` the reader saved in 888 ms. Independent readback
took 111 ms. The [Library offer](../../../apps/web/tests/native/hosted-book-resume.host.test.ts)
included two returns and one subsequent Contents action. Each return observed
one entry request and one body request. The final column counts function
submissions and completions within the observation interval.

| Existing member | Continue link ms | Activation to heading / alignment ms | Entry interval ms | Body interval ms | Browser starts / finishes |
| --- | ---: | ---: | ---: | ---: | ---: |
| New phone tab | 2,290 | 979 / 998 | 104–341 | 371–739 | 3 / 2 |
| Fresh desktop sign-in | 30,204 | 960 / 964 | 136–354 | 386–680 | 4 / 5 |

Both reached the required paragraph. Neither qualifies for the one-second
control. Both had a position read without an observed owner because the
fixture did not enable the witness. Also, interval totals alone miss a finish
in one case and include an extra finish in the other. Do not net these across
devices. The phone and desktop cost ten and twelve Kernel requests, with five
catalogue calls each. Desktop Contents took 903 ms with nine Kernel requests
and three completed function calls. Record only completions attributable to
original starts, keep the visible clock separate and prove the viewer on
the saved position before removing a shell refresh.

#### Proving the saved paragraph belongs to this reader

On A `bceae7a1f33f1` the reader completed all 14 phone milestones. The title
result took 1,770 ms, opening the Work 1,628, selecting the Edition 1,398
and opening the chapter 861. Saving took 368 and separate readback 95.
The [two returns and Contents](models/private/bceae7a/continue.csv)
paired all ten browser submissions with their own finishes. Each window
recorded one position for the same owner and no writes. One additional
desktop completion belonged outside the window. No requests remained open.

| Return | Ready link ms | Driver to exact paragraph ms | Browser heading / aligned frame ms | Entry / body / position duration ms | Web / Kernel calls |
| --- | ---: | ---: | ---: | ---: | ---: |
| New phone tab | 2,173 | 916 | 517 / 660 | 140 / 223 / 101 | 3 / 8 |
| Fresh desktop sign-in | 20,491 | 936 | 487 / 610 | 150 / 199 / 103 | 4 / 10 |
| Desktop Contents | — | 867 to Contents | — | 130 / 231 / 96 | 3 / 9 |

Both observed returns fit one second **from Continue**. The driver verified
the saved paragraph and its geometry. Frame marks are browser layout
observations after activation. Keep both clocks. Neither replaces the wait
to reach the link, which includes 14,810 ms of Auth application startup and
3,820 of sign-in hydration on desktop. Neither establishes a population tail.
The private observer also marked one session refresh per return. Do not infer
that the refresh can be removed. Run `python3 -B models/continue_visits.py LOG`
on the owner-instrumented offer. An absent visit stays in the three-row plan.

### Holding the same release through a long session

A signed phone reader on A was due to cross five chapters below 15 Parts five times in
both directions, then exercise the keyboard, history, a translation, a saved block, a replaced
release and immediate denial. The plan covers 50 moves plus a separate save. The first
production run at `923d2ba421eb7` emitted the plan and exceeded the 900 s case deadline during
setup. All 50 moves and the save lack usable observations. Keep this attempt out of successful
latency distributions and in the offer count.

A local reproduction with the installed Eden client and an in-memory transport showed why.
Returning the scoped `.v1` proxy from an async credential helper invoked its generated
`THEN` method. It never called the promise resolver. The same client inside a plain record
resolved immediately. The setup also discarded its paragraphs before the first text comparison.
Keep the record, retain the paragraphs and emit elapsed phase times without addresses or
content. The setup timeout measures neither chapter access nor the time to readable text.
The [repaired phone control](../../../apps/web/tests/native/hosted-book-sustained-next.host.test.ts)
at `32d9264e1e410` completed [50/50 moves](models/private/32d9264/reading_turns.csv).
The exact old link became unavailable after withdrawal. The pin retained the selected block,
language, release and revision without a readable body. All 49 allowed moves showed the first
paragraph. No sampled frame was blank. The first save took 830 ms and the exact private read
another 106 ms. No ordinary progress session started.

| Move | Offers | First useful p50 / p95 / p99 ms | Stable text p50 / p95 / p99 ms | First within 500 ms |
| --- | ---: | --- | --- | ---: |
| Next | 20 | 927 / 1,036 / 1,075 | 992 / 1,074 / 1,107 | 0 |
| Previous | 20 | 960 / 1,033 / 1,049 | 994 / 1,059 / 1,075 | 0 |

The [session](models/private/32d9264/reading_session.csv) included 585 non-fixture Kernel calls,
ten probes and two document openings. Of 175 server function requests, 173 finished and two
failed outside the timed moves. Do not assume cancellation. [Memory](models/private/32d9264/reading_memory.csv)
varied between 16.2 and 30.2 MB of used heap with one mounted chapter, 28 blocks and 554
visible document nodes at each sample. Keep longer sessions and a fresh profile separate.

Each Next showed the loading state. From the end of admission to body submission the median
gap was 290 ms. The [route](../../../apps/web/src/routes/books_.$id.read.tsx) now allows
the loading state to leave as soon as the loader permits. It still appears immediately.
Removing even the entire gap would leave significant body and render cost. Price the change
separately from closing the catalogue description. Run
`python3 sustained_reading.py CHECK_LOG --out DIRECTORY` from [models](models/sustained_reading.py)
for each arm. Retain invalid, absent and late offers.

#### Releasing the loading state on admission

A `bfb2379cc5ba9` [finished all 50 moves](models/private/bfb2379/reading_turns.csv),
including exact previous releases and denial. Next first text p50/p95/p99 moved from
927 / 1,036 / 1,075 to 831 / 1,022 / 1,111 ms. Stable text moved from
992 / 1,074 / 1,107 to 862 / 1,061 / 1,141 ms. No Next met 500 ms. Previous
first text moved from 960 / 1,033 / 1,049 to 838 / 1,032 / 1,063 ms.

The [Next gap](models/private/bfb2379/reading_components.csv) dropped from
290 / 333 / 349 to 15 / 19 / 23 ms. Admission median rose from 246 to 299 ms
and body from 373 to 489 ms. These are separate samples on a shared machine.
The shorter exposed gap survived completely, but the customer recovered only
95 ms at the median and lost 36 ms at p99. Removing every remaining gap would
still leave a first-text p95 of 1,006 ms on this offer.

The [session](models/private/bfb2379/reading_session.csv) still cost 585 Kernel
requests plus ten fixture calls, one save and two failed Web requests outside turns.
Keep 20 ordinary Next and 20 Previous turns at [220 calls each](models/private/bfb2379/reading_calls.csv)
as the starting point for separately reducing repeated catalogue work.
[Heap samples](models/private/bfb2379/reading_memory.csv) ranged from 15.8 to
35.8 MB at one mounted chapter, 28 blocks and 554 document nodes.

#### Before the chapter heading

A current chapter reads the title-bearing description in
[admission](../../../apps/web/src/books/reader/visit.ts), then two pairs of
frozen and current descriptions around [page work](../../../apps/web/src/books/reader/native-mapper.ts).
Each pair already overlaps. For a published Post these five
[descriptions](../../../services/kernel/src/content/hosted-chapters-reads.ts)
previously repeated the same closing procedure twice in succession. Keeping
the original opening and closing it immediately after immutable revision
selection removes five intervening rounds. An old selected release adds
another description. Private structures, originals and the optional release
stamp are outside this change.

If each omission saves d ms, the two parallel pairs expose 2d on the critical
path. Admission can add at most d under a loading indicator. Even at d = 25 ms
that predicts only 50–75 ms. Keep the independent body authorization and
[withdrawal during descriptor selection](../../../services/kernel/test/content/hosted-occurrence-metadata.test.ts).
Price this separately from the indicator, using the same first paragraph,
release, locale and browser start.

For the current release, one fresh description at each boundary can prove both
the exact selected publication and the live head. The Web reader requires
the same catalogue, release and source structure at that boundary. It repeats
the observation after resolving the body, navigation and media. A historical
selection still has two independent admissions at each boundary. A changed
or rejected head can add a sequential lookup so the retained selection keeps
its failure precedence. There is no reuse across boundaries or visits.

This predicts [at most 94 fewer calls](models/private/32d9264/reading_calls.csv)
in 50 turns, with 11 → 9 on each ordinary Next. Parallel work may hide the
entire saving. Even removing the whole wait between admission and body in
[each observed Next](models/private/32d9264/reading_components.csv) leaves
0/20 first paragraphs within 500 ms and a p95 of 758 ms. A further 50 ms of
exposed savings per pair predicts 6/20 and a p95 of 658 ms. These are
sensitivities. Measure the two cuts around one exact body, historical
denials, all visits, the enclosing session and first paragraph separately.
Reject any loss of withdrawal, selection or visible content.

#### One close per published Post description

A `9ddb05ea41aab` kept the original 11 calls per ordinary move. The Kernel closed
each ordinary Post description once after selecting the immutable revision.
[All 50 moves](models/private/9ddb05e/reading_turns.csv) passed including old links,
withdrawal and the changed head. Neither paired description in Web has been
eliminated in this arm. [The full session](models/private/9ddb05e/reading_session.csv)
still used 585 Kernel requests and ten fixture calls. The save took 847 ms and
private readback 79 ms. Two Web requests failed outside the measured actions.
[Mounted content](models/private/9ddb05e/reading_memory.csv) stayed at one body,
28 blocks and 554 DOM nodes. Heap reached 41.0 MB, above the preceding 35.8 MB.

| Move | First paragraph p50 / p95 / p99 ms | Stable p50 / p95 / p99 ms | First / stable within 500 ms |
| --- | --- | --- | --- |
| Next × 20 | 467 / 524 / 554 | 543 / 588 / 594 | 13 / 4 |
| Previous × 20 | 461 / 529 / 543 | 528 / 575 / 625 | 17 / 6 |

[Next admission and body](models/private/9ddb05e/reading_components.csv) medians
fell to 165 and 277 ms. The fall of 365 ms in first paragraph median exceeds
the earlier 50–75 ms sensitivity at 25 ms per close. Even the independent
[Auth startup](models/private/9ddb05e/private_segments.csv) median moved from
21.18 to 14.84 s. This is a different operating point. Do not attribute the
full improvement to the removed closes.

For each ordinary move let A be admission and B the body interval. Price one
of two equal admission rounds and one of four equal body rounds at A/2 + B/4.
Subtract the chosen fraction of this amount from that move's first and stable
times. Preserve the gap, rendering and stabilization. At half that price, the
[later sample](models/private/9ddb05e/reading_waves.csv) predicts 19/20 stable
Next within 500 ms, p95 498. The [earlier sample](models/private/bfb2379/reading_waves.csv)
predicts zero, p95 893. Even a full round from each leaves that slower arm at
one timely stable Next. Removing overlap alone cannot promise half a second.
Measure the 11 → 9 current-head change independently before joining native
operations. Preserve byte-free entry, new viewer checks and denial on withdrawal.

#### Fewer requests on the same release

A `bceae7a1f33f1` used the matching-head reader. The predicted 94
fewer calls on the [50 moves](models/private/bceae7a/reading_calls.csv)
matched 555 → 461. Each ordinary turn took nine calls. The two language
changes took 26 together. Both historical turns still took 13 each, the
refusal three and the changed head ten. Including the two opens and work
outside turns, [the full session](models/private/bceae7a/reading_session.csv)
fell from 585 to 487 Kernel requests plus the same ten fixture calls.
One explicit save took 327 ms and readback 67. No ordinary move wrote
progress. Of 175 Web submissions, 173 finished and two failed outside
turns. [The mounted reader](models/private/bceae7a/reading_memory.csv)
held one body, 28 blocks and 554 DOM nodes. Observed heap reached 46.6 MB.

| [Move](models/private/bceae7a/reading_turns.csv) | First paragraph p50 / p95 / p99 ms | Stable p50 / p95 / p99 ms | First / stable within 500 ms |
| --- | --- | --- | --- |
| Next × 20 | 475 / 525 / 537 | 527 / 591 / 611 | 15 / 4 |
| Previous × 20 | 488 / 543 / 611 | 543 / 611 / 641 | 13 / 5 |

All 50 outcomes matched. The previous half-price scenario gave 19/20
stable Next within 500 and p95 498. Only 4/20 made it and p95 was 93 ms
higher. [Next admission and body](models/private/bceae7a/reading_components.csv)
still took 167 and 281 ms at median. Both are slightly longer than before.
The eliminated calls did not remove equivalent serial time. The same
[half-price scenario](models/private/bceae7a/reading_waves.csv) now gives
18/20 and p95 510. Treat it as an optimistic screen. A stronger alternative
must remove actual waiting between current admission, immutable selection and
rendering while preserving independent current access on the body.

#### Does a faster Part path help the reader?

The production Web offer on A at `63ca37d2cc536` kept two independent changes
apart. Both arms used current release admission and an independently authorized
exact body. The second replaced separate ancestor rank lookups with a bounded
set on the same publication. A fresh reader repeated the comparison in reverse.
[All four sessions failed](models/private/63ca37d/part/manifest.csv) on the last
changed-publication visit. In each, 49/50 moves were valid and 48/49 submitted
Part lookups had matching proof. The denied visit consumed no Part lookup.
Do not qualify either change from this offer.

* The historical return kept the old text. The path observer expected the old
  publication even when that occurrence was present in the new placement. Require
  a positive current placement on the retained occurrence and a positive omission
  on the removed occurrence before pricing their respective paths.
* The changed publication returned the requested bytes. A second bare head arrived after
  withdrawal with no signed reader attribution. Saved-position recovery can request
  the public catalogue anonymously. The last visit needs proof of unavailable saved
  metadata, the recovery link, seven authenticated operations and the separate anonymous
  request. The anonymous read can never supply the signed closing observation.

All 80 ordinary Next moves had seven confirmed Kernel requests apiece. The
[Part receipt](models/private/63ca37d/part/path_price.csv) saved exactly 72 SQL
submissions on every Next. In each order its total fell from 1,940 to 500 across
20 movements. The following [measured components](models/private/63ca37d/wall/components.csv)
are conditional on these moves. Each time cell gives p50/p95/p99 in ms.

| Order and path | Part handler | First paragraph | Stable | First / stable within 500 of 20 |
| --- | ---: | ---: | ---: | ---: |
| First, scalar | 112/127/182 | 514/595/646 | 558/639/690 | 8 / 1 |
| First, grouped | 76/95/100 | 550/613/649 | 592/676/708 | 4 / 1 |
| Second, grouped | 81/112/132 | 561/695/708 | 594/721/741 | 5 / 0 |
| Second, scalar | 112/150/169 | 534/633/712 | 577/674/742 | 7 / 0 |

[Subtracting the entire Part handler from each observation](models/private/63ca37d/wall/sensitivity.csv)
would leave stable p95 of 508, 597, 627 and 552 ms. This gives full credit for
work that overlaps two other reads. At fixed admission, rendering and settlement the
entire body interval needs a uniform reduction of 45%, 52%, 55% and 55% respectively
to bring 19/20 within 500. Keep separate intervals for the guard, both neighbours,
ancestor path, final current publication and private position before moving any of
them. A neighbour closing before the target opens would miss a consent change
without moving the current head.

[Resume](models/private/63ca37d/resume.csv) separately returned to the exact saved
paragraph on phone and desktop in 962 and 1,000 ms from Continue. The link itself
took 1,617 and 24,092 ms including startup. Both visits and Contents passed.

Use [chapter_path.py](models/chapter_path.py) with a combined host log and
`--out` pointing to a new folder for all four ledgers, including unissued moves.
Use [chapter_wall.py](models/chapter_wall.py) with that log and another new
directory to price the repeated moves separately.

## J5 and J6 · Author and guest observations

B `mxjmtyg6-68d36905` completed three of seven mounted cases. Keep four Studio and prepublished
case failures, including the ones blocked during setup. B `mxjqegqq-50ce3c45` completed six of
eight cases. The reader saved a block, reopened a completed chapter on another device and
returned from Discussion. The author bound a Book, imported ordered drafts and published
selected English and French revisions through [Studio](../../../apps/web/tests/native/hosted-book-journey.host.test.ts).
The last case includes stale selection recovery, private changes after publication and exact
reader checkpoints. Its 146.26 s includes setup.

For the six saves, including one with cover, request to ACK took 966 / 1,044 / 1,044 ms.
Separate owner readbacks took 103 / 198 / 198 ms. Preview took 179 ms, confirmation through
activation 1,474 ms and the subsequent owner and guest check 237 ms. Keep this direct read
separate from [index visibility](shared-subject-journeys.md#capacity-controls).

Two cases failed. The [abstract contributor](../../../apps/web/tests/native/catalogue-authored.host.test.ts)
looked in the wrong comparison. The separate prepublished reader encountered three expired
credential responses. Revision `9515a8b5e65bf` scopes the selected comparison and renews the
fixture credentials. Neither repair has a new measurement. These observations predate the
current Manuscript contract. Require a current owner read, anonymous proof and explicit
withdrawal on the current contract before claiming release readiness.

### Manuscript and Inbox on A

At `32d9264e1e410` one [production author](../../../apps/web/tests/native/manuscript-publication-timing.host.test.ts)
completed [10/10 private and 10/10 public steps](models/private/32d9264/private_steps.csv).
The private Book and chapter took 992 and 995 ms. Owner readback took 28 ms. Preparing,
reviewing and activating the chosen revision took 112, 223 and 352 ms. Exact anonymous
bytes followed the published status by 75 ms. This proves one selected publication on
the direct route. Neither index has a freshness receipt from this visit.

One completed save response was discarded. The UI reported uncertainty at 444 ms. The owner
read the change in 48 ms. Explicit retry confirmed the same result in 251 ms, with the next
owner read taking 44 ms. The [three guest navigations](models/private/32d9264/private_clocks.csv)
took 804 ms after publication, 957 after the private change and 629 after withdrawal. The
first two showed only the selected bytes. Withdrawing took 351 ms and both old endpoints
were closed in the subsequent 27 ms. The [request ledger](models/private/32d9264/private_writes.csv)
has 114 real requests including one 4xx, 17 probes, seven observed write completions and
the discarded fetch. No Post or reaction call was needed. One sequence gives no tail estimate.

The separate [Inbox walk](../../../apps/web/tests/native/inbox-return-timing.host.test.ts)
failed at setup. Its obsolete Space creation returned 404. All four foreground visits,
12 scheduled Search arrivals and two independent controls were unissued. Keep the
[original offers](models/private/32d9264/private_offers.csv). The fixture now creates
a standalone Realm, publishes to that place and uses its owner's read grants for the
protected revocation checks. No Inbox latency was observed in this arm.
Run `python3 private_returns.py CHECK_LOG --out DIRECTORY` from [models](models/private_returns.py)
to reproduce both schedules. Count callback, first window, Next, exact reply and Back,
with and without concurrent discovery.

### Returning to the exact Inbox row

Run the same reducer with `--inbox-only` for A `bfb2379cc5ba9`. The fixture
created 32 replies. [Delivery](models/private/bfb2379/private_clocks.csv) took
1,311 ms after the final reply. The first exact Search took 70,038 ms and
123 setup probes. These clocks precede the four visits across device and
load. All [12 competing searches](models/private/bfb2379/private_pressure.csv)
were correct, p50/p95/p99 167 / 379 / 379 ms. Both independent controls
[passed](models/private/bfb2379/private_controls.csv). The explicit mark took
477 ms to local confirmation and 681 ms through readback. Back after withdrawal
took 541 ms and the saved notice no longer resolved.

Every [Inbox visit](models/private/bfb2379/private_inbox.csv) fetched the correct
second window twice, left unread state intact and restored focus to a visible
action. Each paid three page reads and one count. All four **failed** the
one-pixel position requirement. Desktop returned 41 px higher at scroll +77
and phone 95 px higher at scroll +131, with and without discovery. In both
cases the page coordinate moved down 36 px. Move the status from above the
list to the recovered row after the action. Restore the current row from
the [same-tab receipt](../../../apps/web/src/inbox/README.md) after re-admission.
Reject any lost focus, scroll theft after intervening input, stale viewer
or unintended acknowledgement.

[Segment times](models/private/bfb2379/private_segments.csv) include 27.05–28.86 s
for fresh sign-in with fixture startup. Starting the Auth app consumed 84.172
of 111.992 s **before browser page creation**. From opening sign-in to a
confirmed Web session took 6.16–7.41 s, including 4.86–5.92 s waiting
for the form to hydrate before filling it. Actual fill took 43–207 ms.
No competing Search overlapped app setup. Only one [window](models/private/bfb2379/private_inbox.csv)
overlapped Auth hydration, for 180 ms. Keep app preparation, cold startup and
retirement charged separately from visitor time. Reusing generated test messages
can only qualify as a fixture optimization.

After sign-in the Inbox took 285–393 ms. Next took
257–288 ms and opening the exact reply took 1,939–2,182 ms. The four failed
Back samples took 356–427 ms. Do not rank those as successful visits.

#### After restoring the current row

A `9ddb05ea41aab` kept the same devices, visits and arrival plan. All
[four returns](models/private/9ddb05e/private_inbox.csv) now had zero row
and scroll error, correct focus, three page reads and one count each.
No visit marked anything read. The [timed actions](models/private/9ddb05e/private_segments.csv)
from sign-in confirmation to Inbox took 256–304 ms. Next took 179–246 ms,
the exact reply 1,576–2,074 ms and Back 307–355 ms. The four Back times
had p50/p95/p99 of 321 / 355 / 355 ms. The earlier incorrect returns
supply no speed comparison. A second sample after intervening user input
is still needed to price cancellation.

All [12 competing searches](models/private/9ddb05e/private_pressure.csv)
were correct at 135 / 227 / 227 ms. Both independent
[controls](models/private/9ddb05e/private_controls.csv) passed. Acknowledgement
took 247 ms locally and 374 through readback. Back after withdrawal took 287 ms.
[Delivery](models/private/9ddb05e/private_clocks.csv) took 563 ms after the
last reply. First exact discovery still took 77,091 ms over 142 setup probes.
The 32 replies, setup work and fresh Auth app startup remain charged.
The full sign-in through return occupied 22.33–24.14 s. Opening sign-in to
confirmed Web session alone was 4.80–4.96 s. The largest post-login wait
was the exact reply on both devices.

## W1 · One Character across communities

The fixture creates an attributed Character and a linked work before founding a Realm. It records
the original identity and Global statements, selects Sources, follows appearances to the work, opens
Characters and credits, and returns to the original list. Two Realms can then adopt that same Subject.
A withdrawn selection must fall back to Global while the other Realm retains its Context.

The first graph pair `cf04b5494d5e3` → `709ebdb377809` moved private authoring code out of the ordinary
reader. The initial script bodies fell from 7,261,616 to 6,226,928 bytes. All 73 common steps passed
per arm. Eight after-adoption openings per arm took 5,916 / 8,104 / 8,104 → 4,713 / 6,680 / 6,680.
Twenty additional Context checks were unissued on the control after a duplicate grant failed. The
candidate issued all 20 but only four passed because the driver looked for labels inside closed Details.

### Optional reads on an open Character page

Production Web on A at `4a2d1b12d7984` completed 73/73 primary steps. The
[browser ledger](models/browser_visits.py) counted 1,005 Kernel requests in those intervals,
including 86 responses with status 403. These were 29 offers, 24 personal ratings, 21 Library
entries and 12 Following requests. The actions can succeed while optional reads are refused.
An interval may include a response to a request from the previous page. This count excludes
the separate twenty Context checks and requests outside the sampled intervals.

If authorization stays unchanged, consulting the application's existing viewer exposure
before mounting the optional purchase regions and before reading the viewer's rating could
remove at most 53 observed refusals, or 5.27% of the measured requests. This assumes no new
exposure calls and makes no claim about time saved. Preserve public figures, sign-in,
independent preferences and the existing native decisions on admitted paths. Any previous
private answer must retire on withdrawal. Reject a gain that loses a required action,
substitutes a stale read or moves an equal cost into another observation.

The [slot](../../../apps/web/docs/subjects.md#subject-library-slot) already requests the label gate for the
same viewer. A fresh omission can avoid up to 21 further entry reads. An admitted entry may start
later by the residual duration of the gate after the public page and credential complete. No
additional exposure request is funded. Keep the remaining 12 Follow lookups until there is a
current observation that cannot omit a newly admitted Realm from the person's rating sources.

### What happened to the link

The [A pair](#what-the-initial-reader-downloads) completed 73/73 → 69/73 primary steps and
20/20 → 20/20 Context steps. An original and second Realm adopted the same Character. After
withdrawal, the former selection fell back to Global, the second remained available and the
direct page still worked. The Context samples covered signed and anonymous phone and desktop
visits. Their 308 → 285 requests included 20 → 0 refused offers and 18 → 14 missing optional
states (404 on Following, the Library entry or a rating).

On the candidate the first signed desktop visit issued the click from Appearances to the Work.
After 35,335 ms the old page remained. All seven sampled requests returned 200. None was a
read of the target. Characters, cast and return to Appearances were unissued. The discussion
was reached separately. This fails the linked journey. Of 73 planned primary steps the candidate
observed 70 and made 834 requests. The [matched price](models/web_matched.csv) compares only
the 69 common successes. The calls fell from 907 to 827 and the 403s from 77 to nine. The
nine remaining refusals were Following. Median paired time **increased** 52 ms. After-adoption
opening medians were 7,059 → 7,069 cold and 972 → 1,055 on repeats. Avoiding optional calls
saved work without establishing a faster page.

All eight cold Appearances observations ended before the hydration marker. Seven still navigated.
All eight repeats after hydration worked. The failed document gained 26 elements and moved
focus from the body to a div. A replacement between press and release can move a
[click to their common ancestor](https://www.w3.org/TR/pointerevents3/#event-dispatch).
The original trace cannot establish that cause. Preserve the immediate click. Record the
pressed link, its relation group, connectivity at release, cancellation, focus and navigation
on the next offer. Require a new visit on an actual source, authority or language replacement.

## F1, F2 and R1 · Reading, returning and voting

On Web `4cbd38d844ead` with Kernel `499fa3b81f485`, 178 of 199 planned steps succeeded. Three source
selections failed and prevented 18 dependent steps. The corrected source journey was replayed in W1.

- Following passed 28/28 steps. Back retained all 20 ordered cards, the vote, position and focus on
  four keyboard or touch returns. A phone control missed by 3,684 px. The corrected returns had
  zero position error and took 488 / 527 / 527 ms.
- Thread reading passed 96/96 steps. Keep the same 20 replies visible. Eight exact openings took
  5,969 / 9,523 / 9,523 ms, versus 5,609 / 8,184 / 8,184 with 60 additional replies. The median DOM
  count stayed at 1,887 elements. The browser still needs most of the reading page before navigation.
- Both devices set, changed and cleared a reply vote. All six local selections, acknowledgements and
  independent private readbacks agreed. The HTTP times ranged from 66 to 337 ms, and the verified
  personal values from 270 to 971 ms. Missing public totals stay unavailable. Acknowledgement gives
  no evidence of aggregate convergence.

### Same discussion and votes on A

The two production arms completed 96/96 discussion steps each. Exact reply time across eight
cold visits per arm was 5,982 / 7,134 / 7,134 → 5,808 / 7,029 / 7,029 ms. The eight repeats
took 1,956 / 3,134 / 3,134 → 1,930 / 2,686 / 2,686 ms. The pair changes several imports,
schema preparation and rendering together. Keep their combined effect separate from the
attribution model below.

| Next and Back from the selected reply | Correct pairs | p50 / p95 / p99 ms | Calls | Reading pages / locators / titles |
| --- | ---: | --- | ---: | --- |
| Guest, control | 8/8 | 1,466 / 1,811 / 1,811 | 32 | 8 / 0 / 8 |
| Guest, candidate | 8/8 | 1,378 / 1,610 / 1,610 | 32 | 8 / 0 / 8 |
| Member, control | 8/8 | 7,138 / 8,256 / 8,256 | 184 | 24 / 16 / 8 |
| Member, candidate | 8/8 | 7,245 / 9,048 / 9,048 | 181 | 24 / 16 / 8 |

The [paired ledger](models/web_discussion.csv) sums Next and Back in each visit. Members wait for
the current reaction control before Next, on the new page and after returning. Six guest pairs
improved, only three member pairs did. No 400 was visible during sampling. Twelve control and
16 candidate Thread GETs were still open, all on signed entry or parent context. Require their
final outcomes separately. The subsequent [mounted driver](../../../apps/web/tests/native/linked-reading.host.test.ts)
records that wait and reconciles later replies after the visits. The
[page owner](../../../apps/web/src/threads/thread-page-view.tsx) now selects personal and favorite
targets from the admitted window on its first render. It no longer adds a separate effect to
replace the previous window's list. An actual appended reply still changes the ordered targets
through a current callback. Its timing is outside this pair.

Both arms completed 28/28 Following actions, including four exact Back restorations with zero
scroll displacement. The 75 and 77 calls included three and four refused Feed reads, respectively.
Keep these alongside visual success. In each arm both devices set, changed and cleared a vote.
All six keyed acknowledgements and independent personal answers matched in each arm.

| Vote clock from tap, six observations | Control p50 / p95 / p99 ms | Candidate p50 / p95 / p99 ms |
| --- | --- | --- |
| Local selection | 1.5 / 2.1 / 2.1 | 1.5 / 2.9 / 2.9 |
| Painted response | 15.1 / 29 / 29 | 14.2 / 25.2 / 25.2 |
| Acknowledgement | 84 / 114 / 114 | 103 / 179 / 179 |
| Independent private readback | 271 / 298 / 298 | 356 / 713 / 713 |

The largest private delay was the phone's first set. The six samples do not establish a vote
service regression or a public count deadline. Keep [independent traffic and relay
evidence](posts-and-reactions.md#r1-independent-votes) apart from these click intervals.

### Following the same links after the member target change

The follow-up at `32d9264e1e410` used the same signed and guest phone and desktop offers as
`923d2ba421eb7`. [All 73 Character actions](models/private/32d9264/linked.csv)
completed, including all eight Work activations and returns. Both communities adopted the
original. After one withdrew, 20/20 Context checks held. The successful Work navigations
left the old document. The destination cannot identify a replaced anchor on that document.
On the [69 common successes](models/private/32d9264/matched.csv), the median paired
change was −147 ms and requests rose from 827 to 857. Keep the earlier failed press and
three absent steps in the original count.

Both versions finished 96/96 discussion steps. In the follow-up all eight signed and eight
guest [Next and Back pairs](models/private/32d9264/discussion.csv) completed. Guest p50/p95
fell from 1,378/1,610 to 1,227/1,592 ms. Member p50/p95 fell from 7,245/9,048 to
6,222/7,706 ms. Each p99 equals its p95 in these samples. Signed requests rose from
181 to 184 with the same 24 reading pages and 16 locations. The
[member wait](models/private/32d9264/waits.csv) after returning to the reply took
1,954 ms at p50 before the Next click. Remaining Next took 1,648 ms and Back 2,421 ms.
Medians need not sum. The evidence does not isolate which change caused the difference.

Of [1,855 calls inside steps](models/private/32d9264/settled.csv), 56 settled after
sampling. All 17 late discussion calls succeeded. Three late Context failures raised the
Context total from 14 to 17. Twelve calls failed on the primary Character path and four
in Following, despite 28/28 completed Following steps. Another 90 calls fell outside
the steps, with seven failures. Nothing remained open at reconciliation. All six exact
votes returned with p50/p95 of 15/24 ms to painted feedback, 89/141 to acknowledgement
and 290/432 to independent readback. No public-count conclusion follows.

Run [browser_receipts.py](models/browser_receipts.py) with the earlier and later logs in order
and `--table linked`, `discussion` or `matched`. For `settled` and `waits` supply the later
log alone. Only it carries final response windows and the pre-click interval.

### Text and actions after connection

On A, `bfb2379cc5ba9` repeated the phone and desktop
[linked visits](models/private/bfb2379/linked.csv) from `32d9264e1e410`. Both finished all
96 discussion steps. Across [all matches](models/private/bfb2379/matched.csv) median
discussion time rose from 1,058 to 1,122 ms, p95 from 5,540 to 5,682 and p99 from 5,987 to
6,246. The [eight member Next and Back pairs](models/private/bfb2379/discussion.csv)
fell from 6,222/7,706/7,706 ms to 5,089/5,902/5,902 at p50/p95/p99. Requests rose from
184 to 186 with the same 24 reading pages and 16 locations. The eight guest pairs rose from
1,227/1,592/1,592 to 1,391/1,841/1,841 with 32 calls in each offer. Keep both regressions
in the comparison. This multi-change offer does not identify the cause of the member gain.

Members [waited](models/private/bfb2379/waits.csv) 1,877 ms at median for controls on the
original page before Next. After the click, text took 1,137 ms on Next and 1,589 on Back.
The action after text added 56 and 76 ms at median and 89 and 331 at p95. Compare
repeated page decisions first. A stale public score cannot remove the read and render
interval. Keep the original wait in the end-to-end clock and do not add separate medians.

Character entry stayed at 73/73 and adoption and withdrawal at 20/20. Their requests fell
from 950 to 927 and 293 to 288. Median time rose from 1,474 to 1,496 and 1,599 to
1,691 ms. Following finished 28/28 at 532/3,536/5,263 ms. Six votes reached painted
feedback in 15/27/27 ms, acknowledgement in 84/165/165 and separate personal readback
in 272/464/464. These are small samples with no public convergence clock.

Of [1,831 calls inside steps](models/private/bfb2379/settled.csv), 63 settled after their
step sample. All 15 late discussion calls succeeded. Failures include 11 on Character entry,
15 on Context, three sampled Feed refusals and a late Following failure with no recorded
route or status. Nine of another 103 calls outside steps failed. No calls remained open.
For `waits` and `settled`, `control` denotes this single supplied log. Other tables use
both logs. The full fixture also ran Inbox and correction cases that failed their independent
[return](#returning-to-the-exact-inbox-row) and
[withdrawal](character-journeys.md#keeping-the-local-explanation-through-withdrawal)
assertions. Its shared CPU and memory cannot be charged to discussion alone.

### Which page pays for the return?

On A `bceae7a1f33f1` paired disclosure and Watch ran with passive browser
and handler timing. Compare [the same actions](models/private/bceae7a/matched.csv)
with `bfb2379cc5ba9`. All 96 discussion steps passed on each. The median
increased from 1,122 to 1,135 ms, p95 fell from 5,682 to 5,331 and p99
from 6,246 to 5,900. [Next and Back](models/private/bceae7a/discussion.csv)
kept eight pairs per viewer and the same numbers of requests. Guest
p50/p95/p99 changed from 1,391/1,841/1,841 to 1,274/1,566/1,566 and
member from 5,089/5,902/5,902 to 3,972/4,751/4,751. All 515 discussion
requests succeeded, including 12 that finished after the sample.

Each member opened an off-page parent and returned in **two new documents**.
Across eight visits these steps and the following Next and Back used 276
requests. They included 16 guest pages and 24 signed pages. One signed page
restored the original controls before Next. The other two served Next and
the final Back. [The four steps](models/private/bceae7a/navigation.csv) took
6,389/7,218/7,218 ms, down from [7,348/8,583/8,583](models/private/bceae7a/prior_navigation.csv).
The [initial wait](models/private/bceae7a/waits.csv) alone was 1,451 ms at
median, down from 1,877. Next and Back median browser reads were 477 and
669 ms, with page handlers of 282 and 322 inside them. Even subtracting
both read intervals per pair leaves 2,850/3,414/3,414 ms. That remainder
includes driver observation time and the earlier recovery.

Price the parent, first Back and wait for controls as two fresh signed
returns, each costing the final Back **in the same visit**. This would save
540–1,413 ms with a median of 861. The signed path could also delay the
first text. Measure both exact destinations, current account, page size,
focus and location before adopting it. Preserve native navigation for guests,
modified clicks and independent windows. Use
`python3 -B models/reply_navigation.py LOG` for the 16 scheduled visits.
The passive handler timer and browser transfer overlap. A missing pairing
leaves that component unpriced.

[Other actions](models/private/bceae7a/linked.csv) completed 73/73 for the
Character, 20/20 for Context and 28/28 for the feed at medians of 1,530,
1,338 and 556 ms. Six votes reached feedback in 13/27/27, acknowledgement
in 75/118/118 and private readback in 279/441/441 ms. The
[settled ledger](models/private/bceae7a/settled.csv) charged 12 Character,
18 Context and four feed failures. Three of 103 outside calls failed.
[Each of the four 403 responses](models/private/bceae7a/feed.csv)
came from a credentialed Home request, including three during the Following
step. All 16 explicit Following requests returned 200. A credential alone
does not prove identity, and a 200 does not prove complete discovery.
Keep the closed setup, then separately cover admitted Home with its
actual producers, exact stream selection and ordered rows.

### Which reply is in view?

On A at `63ca37d2cc536`, [all 96 discussion text stops](models/private/63ca37d/matched.csv)
still succeeded, with 514 calls and [15 late responses](models/private/63ca37d/settled.csv).
The member route required a signed observation which was still pending when the visitor
followed the parent on the public rendering. All eight signed visits still loaded
two new documents apiece. The [four-step sequence](models/private/63ca37d/navigation.csv)
used 276 calls. The member Next and final Back pair cost 4,814/5,082/5,082 ms, up
from 3,972/4,751/4,751. The [wait before Next](models/private/63ca37d/waits.csv)
alone reached 1,884/2,049/2,049. This treatment earns no navigation saving.

[Check the exact row at the same stop](models/private/63ca37d/locations.csv).
All eight signed final returns were in view and focused. All eight guest final
returns had the correct focused row **outside the viewport**. Its top was
−4,114 CSS pixels on desktop and −4,685 on phone. Two earlier guest parent
visits were also offscreen. First Back kept the row visible for both viewers
but retained focus on only six guest and four signed visits. A positive text
lookup and matching URL do not prove a successful return. Repair only the
current, exact, disclosed target. Give new input priority over any delayed scroll.

### Switching to Following while Home loads

The connected offer still recorded four credentialed Home refusals and 16/16
successful Following calls in [its own ledger](models/private/63ca37d/feed.csv).
A separate fixture with a real Continue entry, two pages of Threads and public
Discovery gave [50 completed of 56 planned steps](models/private/63ca37d/home/feed_offer.csv).
It charged 39 Feed requests, including one extra anonymous Home taking 284 ms
between visits. Its setup used 128 probes in 45.28 s. Preparing the sparse case
took 214 more in 180.05 s and failed, leaving six steps unissued. A second
adoption can add a Subject activity to Following. To isolate removal, publish one
unrelated, untagged Thread in the spare Realm before withdrawing the other follow.
Keep exact page order, card count, focus and history checks.

On four full member visits [ready Home to Following](models/private/63ca37d/home/feed_actions.csv)
took 283/323/323 ms. Next took 359/379/379 and Previous 263/288/288. Both returns
to the same Thread succeeded. The [immediate switch](models/private/63ca37d/home/feed_steps.csv)
took 2,365 ms on phone and 2,354 ms on desktop. The control spent 1,077 and
1,006 ms disabled after it first appeared. The selected ready frame followed
the click by 192 and 221 ms. Admit an explicit choice during the initial unfiltered
member Home load. Charge an abandoned request even if it settles after the switch
and prevent its late result from replacing Following.

[reply_address.py](models/reply_address.py) accepts the host log with optional
`--summary`. [feed_visits.py](models/feed_visits.py) accepts the same log and a
new destination directory. It keeps the additional Following interactions distinct
from those of the connected visit.

## Cost model and next decisions

Use a separate stopwatch for each outcome. For Search, each action satisfies
`tap to observed result = tap to submit + submit to observed result`. Hydration can overlap typing.
Measure the first result frame in the page and the driver's later observation separately. On W1 and
F2 time each navigation until its own required evidence is visible. For every chain sum the durations
within one visit before calculating percentiles.

Let `r` be usable bytes/ms, `B` the body bytes carried on the link, and `S` a measured interval that
contains the work an intervention could remove. At fixed throughput, body time is `B / r`. Deleting
`D` bytes can remove at most `D / r` of that transfer cost. Round trips, browser scheduling, CPU and
server work can change independently. An optimistic latency screen sets the entire affected interval
to zero per visit and keeps the remainder. The intervention breaks even when its newly added cost
on the critical path is less than the part it actually removes.

The integrated control uses Web `16833dedf9209` for J1 and W1. F2 used `9077985c1145d` with
the discussion change from `4a02bf82ba9af` and the Kernel personal slot change. These are separate fixtures on the shared host. This table shows medians
of observed visit components. They overlap and cannot be added as independent median costs.

| Control | Visits | TTFB ms | Script transfer B | Hydration ms | Required outcome ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| J1 Home cold | 14 | 581 | 3,296,359 | 4,594 | 4,610 from tap on 8 actions |
| J1 Home repeat | 8 | 479 | 28,500 | 1,728 | 2,369 from tap |
| J1 Books cold | 14 | 78 | 2,579,325 | 3,087 | 3,806 from tap on 8 actions |
| J1 Books repeat | 8 | 54 | 10,500 | 546 | 1,921 from tap |
| W1 after adoption, cold | 4 | 435 | 6,813,759 | 7,154 | 7,458 from navigation |
| W1 after adoption, repeat | 4 | 370 | 506,596 | 3,226 | 3,590 from navigation |
| F2 exact reply, cold | 8 | 2,762 | 3,821,532 | 7,199 | 8,088 from navigation |
| F2 exact reply, repeat | 8 | 2,299 | 41,550 | 3,592 | 4,337 from navigation |

The browser's transfer metric estimates 300 bytes per validated resource. A local hit can report
zero transferred bytes with a nonzero encoded body. Use cold encoded bodies for byte targets.

- **J1 cold.** At 10 Mbit/s, `r = 1,250`. A 250-ms target with one 40-ms round trip could carry
  262,500 B before any other work. Home and Books delivered 1,010,242 and 789,875 B of gzip scripts
  alone. Meeting the separate 250,000-B proposal would require removing or deferring at least 75%
  and 68% respectively. Even the entire Home chunk carrying the definitions release was only
  396,910 B raw or 103,439 B at gzip level 6. A display-only lookup breaks even if the retained
  controls and display data cost less. The maximum body savings from this chunk are 318 or 83 ms.
- **J1 repeat.** Eight warm Home searches validated 95–96 scripts on entry and another 66–75 on
  submission. The 166 median validations represent an estimated 49,800 B or 40 ms of link time. Median submit to result
  frame was 1,314 ms. Removing the full submit-to-last-script window within each visit would still
  leave 548 ms median. This optimistic 2.40× ceiling assumes no later shifts. Actual savings depend
  on blocking revalidation and asset reuse. Versioned files must change names when bytes change.
- **W1.** The earlier 1,034,688-B graph cut represents 828 ms of transfer in a 1,301-ms median cold
  difference. Even eliminating all script transfer on the integrated repeat control removes at most
  405 ms of link time. Source and cast navigation also pay for new documents. Preserve canonical
  links, attribution and current Context selection when evaluating any transition change.
- **F2.** A member must reach a settled account action on each page. Earlier Next and Back pairs
  took 5,953 ms median for eight visits while transferring 770,182 B, equivalent to 616 ms of link
  time. Each pair issued four reading pages, two post locators and one point thread read. All eight
  pairs saw a late 400 despite the initial text appearing. The [cursor binding](../../../services/kernel/src/content/reads.ts)
  includes account, client and authentication epoch. Reusing an anonymous cursor as a member fails.
  Two current page reads and one post locator are still needed for a fresh member transition.
  The addressable cost is at most two page reads and one locator before new coordination overhead.
  Removing the review-only lookup alone cannot remove the separate current title check.

### J1 · Loading code after submission

On the `16833dedf9209` control, the result module started 101–221 ms after the
overlay on eight repeat visits and 65–90 ms later on eight compressed visits.
Use nearest rank for this calculation. Subtracting the gap within each visit
would move the submit-to-frame p50 from 1,273 to 1,149 ms and from 1,099 to
1,010 ms respectively. That assumes all the lag delays the result and no
competing work changes. Loading both modules can slow query startup.

The [request for code](../../../apps/web/src/search/search-visit-code.ts) starts
both imports on an admitted header navigation. A focus, incomplete composition
or input correction must never initiate a result read. Leave actual intake,
session ownership, errors, cancellation and the query with the rendered Search page.
Compare load starts, result frames, exact targets and Back after submission.
Reject premature data access, a lost draft, a second submission or a slower
full visit. The [A pair](#same-actions-on-a) includes other changes and cannot isolate this price.

### F2 · Rendering the opening and twenty replies

Each of the sixteen integrated F2 openings rendered 21 document frames. Median outcome time was
8,088 ms on eight cold visits and 4,337 ms on eight repeat visits. Median time to first byte was
2,762 and 2,299 ms. Median script transfer fell from 3,821,532 to 41,550 bytes. At 1,250 bytes/ms
the latter represents only 33 ms. Four phone member visits had a median longest task of 905 ms.
The browser and driver clocks cover different intervals and long tasks can straddle the stop.
These measurements cannot attribute the gap to a particular component.

The [static reader](../../../packages/editor/src/components/document-extensions.ts) constructs one
ProseMirror schema per loaded module. It still decodes a fresh node tree for each body. Tiptap
3.35.1 accepts that node directly. Its JSON path rebuilds the schema, including two loops that
visit the 37 extensions for each of 25 node types and 12 mark types. Across one server render
and one hydration of all 21 bodies, with fresh modules and one pass each, the candidate eliminates
40 schema builds and 54,760 extension visits in those loops. A 100 ms reduction would require
2.5 ms per eliminated build on the critical path. A cold chapter
with one body eliminates zero builds on the first pass.

The [Thread reader](../../../apps/web/src/threads/post-reading-body.tsx) keeps the image callback
stable while the exact media index and locale are unchanged. Resolve current mentions against
each exact source even when the result is empty. Only that empty result is shared. With identical
props the existing memo can skip up to 21 body renders on a page update. Preserve reader changes,
revision changes, spoilers, link focus, role changes and stale-cursor failures. Charge the full
visit through the current member action. Reject any disclosure or navigation difference. The
[A production comparison](#same-discussion-and-votes-on-a) includes schema and import changes
together. The focused regressions were not run separately.

### Waiting to open Save and Watch

A signed Following page with 20 eligible thread cards used to mount two closed dialogs per
row. [The card controls](../../../apps/web/src/features/feed/thread-card-menu.tsx) now
mount each on its first authorized activation. With N eligible rows, S distinct Save
actions and W distinct Watch actions during that mount, this avoids 2N − S − W dialog roots.
A reader who uses neither avoids 40. That would have to avoid 2.5 ms per root on the
critical path to explain 100 ms. It does not remove server reads or the vote controls on
individual replies. A guest still sees the sign-in links. After activation the dialog
survives closing to restore focus and allow a second activation. Keep the exact page
origin, account and target checks, and measure the first open as well as the page.

In the [linked visit](../../../apps/web/tests/native/linked-reading.host.test.ts), record
the final response against the window in which the request began. Separate a personal
Home request from a Following read, including default stream, continuation and late
responses. A refused Home can finish while the visitor is already paging Following.
A closed reading-progress capability can prevent Home even when Following is available.
Keep a closed case and price an admitted Home separately on the disposable fixture.
