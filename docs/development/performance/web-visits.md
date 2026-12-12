# Production Web visits

A reader can start from a post, a Character or a book. Give each a usable first action and preserve the
reader's position and permissions when they return. Measure the rendered page, the accepted action and
the result independently. A focused input that loses its composition or produces an unavailable result
still counts as a failed search.

## Replaying the checks

Use the [Web check runner](../../../apps/web/README.md) on an admitted browser host, with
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
capacity or compliance with the [acceptance criteria](../../goals/performance.md#acceptance).

Keep an original slot for every planned action. Retain timeouts, terminal refusals and actions an earlier
failure prevented. A missing response cannot satisfy an offered percentile. Successful times below are
milliseconds, with the median and nearest-rank p95 and p99. For groups under 20, both tails are the
observed maximum. Longer comparisons need more samples on exclusive hosts.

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
