# Bound the work behind a filtered list

[Filtered lists](filtered-lists.md)

Apply the [admission rules](filtered-lists.md#admission-and-useful-pages) before estimating work. A short response can still hide an unbounded scan.

## Cost

### Direct and ready-result pages

Measure the whole plan from the native catalogue or owner seek through final disclosure.
Record all candidates, Access and dependency points, actual engine work and output slots
internally for each page and preparation step. Include original and terminal identities,
source and viewer rights, summary hydration, control reads, duplicates, rejections and
lookahead. Keep these counters out of the response.

The shared harness captures examined and removed rows, buffers, statements, connections
per backend and request and response bytes. Apply [the budgets](#budgets) to each actual
plan and [the growth checks](#three-scale-checks) to the full operation.

### Preparation and index maintenance

Charge bounded input, frontier and result writes to their source owners. Include foreign
dependencies, outbox delivery, durable work and canonical mapping maintenance while an
identity change is pending. Retain progress between steps. Charge failures, discarded work
and rereads. Derived rows never supply reusable permission.

Exercise interruption, replay, catch-up, activation, concurrent withdrawal and terminal
fencing. For finite input, preparation must eventually return a useful page. A maintenance
change must locate its affected results without synchronous unbounded fanout.

### Budgets

Let `s` be the output slots of one read (`1 ≤ s ≤ 100`), `R` the distinct reads of one common page
(`R ≤ 16`, with `Σs ≤ 128`), `c` the candidates a read actually examined, and `ℓ` the admitted filter leaves
(`ℓ ≤ 32`). Count duplicates, rejected rows and lookahead as candidates, including discarded work and rereads.

1. **Direct catalogue and owner indexes.** Use these ceilings for each read.

   | Unit                                             | Per-read ceiling                                                               |
   | ------------------------------------------------ | ------------------------------------------------------------------------------ |
   | Candidates                                       | `min(600, 6s + 3)`                                                             |
   | Catalogue index reads                            | 6 engine searches, including count-only searches. At most two per refill round |
   | Owner index reads                                | 3 keyset seeks. At most one per refill round                                   |
   | Access and dependency points                     | `16 + 8c`                                                                      |
   | PostgreSQL examined rows, including removed rows | `64 + 16c`                                                                     |
   | Shared blocks                                    | Six per budgeted examined row                                                  |
   | Response bytes, PostgreSQL and engine together   | `16 KiB + 4 KiB × c`                                                           |
   | Request bytes, PostgreSQL and engine together    | `64 KiB + 1 KiB × c`                                                           |

   Use at most three refill rounds, each asking for at most `2 × remaining slots + 1`, the existing Search refill
   quota. A read that neither fills its page nor proves exhaustion within these ceilings returns preparation,
   never a short page. Per-candidate points cover original and terminal eligibility, source Access and tuple fence,
   viewer Access, consent and foreign target. Per-read points cover the Zone or Collection, source, epoch and
   safety state. A one-read page uses at most 12 statements per PostgreSQL backend. Each page uses one connection
   per backend, shared by all its reads.

   Measure catalogue engine iterator steps by summing `next_doc_count` and `advance_count` from
   the query profile over the whole query tree and all shards. These are the pinned OpenSearch 3.10.1 breakdown
   field names, as verified in its
   [query timing types](https://github.com/opensearch-project/OpenSearch/blob/8f41a7a09efd4fc25dfb52f8fa392a1bb930c260/server/src/main/java/org/opensearch/search/profile/query/QueryTimingType.java)
   and [timer serialization](https://github.com/opensearch-project/OpenSearch/blob/8f41a7a09efd4fc25dfb52f8fa392a1bb930c260/server/src/main/java/org/opensearch/search/profile/Timer.java).
   Iterator work must be constant or logarithmic in the population and in the number of matching
   documents for fixed `s` and `ℓ`. Sorting or counting every match fails that bound and requires
   preparation.

2. **Prepared public and owner results.** Each read within a page examines at
   most `2s + 2` candidates and performs at most 2 index reads. Ready rows are already filtered and canonical.
   Rejects arise only from disclosure changes since preparation, plus one lookahead. Beyond this budget the read
   returns preparation and the result is repaired, never a short page. Points, examined rows, blocks, bytes,
   statements and connections have the same ceilings as direct plans, using the read's actual `c`.

3. **Composed common page.** Sum the per-read budgets using each read's actual `s`. Read epoch and control once per page.
   Share the initial and final safety checks, one disclosure batch per round across reads and a single
   summary read. Statements per PostgreSQL backend are at most `8 + 4R`.
   Apply these page ceilings for 16 direct reads with 128 slots in all.

   | Unit                              | Composed-page ceiling |
   | --------------------------------- | --------------------- |
   | Candidates                        | 816                   |
   | Access and dependency points      | 6,784                 |
   | PostgreSQL examined rows          | 14,080                |
   | Statements per PostgreSQL backend | 72                    |
   | Engine searches                   | 96                    |
   | Connections per backend           | 1                     |

   Reject a page whose summed budget exceeds these ceilings at admission with `422 unsupported_query`
   or prepare the reads that put it over. Sixteen reads of 100 slots each exceed the slot budget.

   Charge the query-level privacy observation once per page across all reads. Record the privacy-reduction
   heads a public read starts from and revalidate them before disclosure. Coverage includes every home across the
   fixed 4,096 partitions, never only homes of returned candidates. Its ceiling is 2 statements and
   `64 + 2 × (homes with an unacknowledged reduction + homes whose head changed since the start)` examined rows.
   Reading all 4,096 heads at each observation (8,192 rows per page) is not admitted. Complete coverage must use
   an access path proportional to homes that are behind or changed.

   Include the query and `readStatus` in the same capture. Report privacy coverage and whole-page
   totals. Role SQL starts exactly with `/* semantic.privacy-start */` or `/* semantic.privacy-final */`.
   Separate keyed own-row SQL starts with `/* semantic.own-rows */`. Missing role attribution
   invalidates the measurement. If own-row work is merged into final, its full coverage work counts. Keep the one-read
   12-statement and composed `8 + 4R` limits, with own-row work inside whole-page cost.

   If a selected final split reads or probes active XIDs, independently hold 1, 8 and 64 native transactions
   with allocated `pg_current_xact_id()` across the inclusive measured read at fixed data scale. Judge examined
   rows, blocks and statements by series. The adopted bound has no active-XID term, so growth on this axis fails
   the bound. This check applies only to layouts that inspect active XIDs.

4. **Preparation.** Each durable step has these ceilings. For Members, approved C3 treats the 16 statements
   as the Members-owned body allowance, with constant History registration/receiving and all executor, Access,
   transfer, retry and cleanup costs charged separately to one finite prepaid parent. See the
   [owning composition](../../../services/kernel/src/library/members-preparation-contract.md#approved-c3-composition).
   Keep every retry and child allocation within the same prepaid parent.

   | Unit                                             | Per-step ceiling      |
   | ------------------------------------------------ | --------------------- |
   | Input candidates or keys read                    | 1,000                 |
   | Result rows written                              | 1,000                 |
   | Retained-frontier writes                         | 1                     |
   | Access and dependency points                     | 8 per input candidate |
   | PostgreSQL examined rows, including removed rows | `64 + 16 × input`     |
   | Statements per backend                           | 16                    |
   | Engine searches                                  | 4                     |
   | Connections per backend                          | 1                     |
   | Response bytes                                   | 4 MiB                 |

   In total, read each relevant input item once per build. Replay rereads at most one step's input. A source
   change touches only prepared results whose admitted leaves it affects, found through an index, never by
   scanning results or definitions. Admit at most 32 live prepared owner results per owner, evicting the least
   recently read first. An idle prepared result expires after 24 hours. A public prepared result keeps one
   current and one building generation per admitted read definition.

   Members preparation transfers all disjoint child reservations from one finite parent before checkout.
   Each child's unused capacity stays held until the whole group finishes. Missing declarations remain
   unavailable. Its native History adapter consumes registration, receiving and transfer prices from those
   children, with repeated phases charged to the original finite retry child under the unchanged deadline.
   Accounting completion alone establishes neither current Source authority nor a prepared result. The complete
   Source producer and bounded result/readback integration remain required before mounting the runtime.

5. **Authority.** These numbers are ceilings for admission and checks. Performance changes a number only from
   capture evidence. An owner needing more sends Performance the capture.

### Complete Collection visits

Use the [same Subject POST and reader](../../areas/search.capabilities.md#guest-collection-search)
from the opening through Next. Count direct overflow detection, source maintenance, all
preparation and validation turns, retries, serving, abandoned visits and reclamation.
Compare [native range work](../../../services/kernel/src/library/cost-collection-reads.md#shared-collection-ranges)
with [Search storage](../../../services/kernel/src/search/collection-visit-store.ts). A prepared
read still owes the whole page budget.

Consider one million distinct curated references with stable rights and a ready source.
Distinguish two [visitor plans](../../../services/kernel/src/search/collection-search.ts).

**Shared name order.** With the [title index](../../../services/kernel/src/library/cost-collection-reads.md#maintaining-shared-titles)
ready, the [reader](../../../services/kernel/src/search/collection-title-page.ts) seeks by name and
terminal, including the first unconsumed match from Next. With one visible support per terminal
and all rows matching, a full page needs 100 rows and one lookahead. A deep page does the same
work after index descent. First and Next need no private result writes in that case. Include the
support and membership checks, both disclosures, the [window lookup](../../../services/kernel/src/search/collection-title-window.ts),
change coverage and the closing proof. The number displayed does not price the whole request.

For a lower bound, put an unlisted list, its curator and the Books on one home. Give each Book
one direct support, the same English title, a description, author, date and keyword. Request
illustrator too, with no matching credit. Share the two visible targets. Assume an anonymous
visitor, installed ordinary Access, a warm release, direct editorial facts, a window miss
and no changes. Assume both title headers fit their parent reads. Price First and Next
separately. Each page needs **at least 45 PostgreSQL statements** including transaction controls.

| Work on one page | Statements |
| --- | ---: |
| [Parent and canonical authority](../../../services/kernel/src/access/collection-guest.ts) with [both headers](../../../services/kernel/src/library/direct-collection-guest-title.ts) | 3 |
| Two ranges, two membership proofs, four disclosures, window, barrier and two coverage reads | 12 |
| [Requested cards](../../../services/kernel/src/semantic/search-relations.ts) and their targets at two observations | 14 |
| Published figures | 2 |
| [Search gates and Global authority](../../../services/kernel/src/search/docs/cost-filters.md) | 7 |
| Release checks outside the card reads | 2 |
| HTTP response summaries | 5 |

Each standalone header adds one statement and checkout. Pairing preserves all six
header points. A changed publication or withdrawn parent still blocks delivery.

With no text, the published order needs **zero engine requests** on this page. Charge
[two input checks](../../../services/kernel/src/search/docs/cost-filters.md#shared-collection-title-pages)
per terminal, including the extra. A change to the spelling can leave its sort key
unchanged. Verify the exact visible input against the same build at both observations.
Text still needs live analysis and the matching installation. Charge policy, provenance,
media, cold data and fallback work separately.

The 12-statement and single-checkout limits both fail. The current reader acquires
separate leases for the parent, ordered ranges, disclosure and closing observations.
To remove a visit, show which later snapshot still observes a withdrawal during
projection. Include a tied name across the packet boundary and an intervening rebuild.

Unfinished work can retain one page and a resume position for the visit. A lost response can
also leave a ready page. At most 101 locators occupy 18,787 encoded bytes, plus metadata.
On replay, the last membership check also reads the current key and input proof. Count
the saved locators and each dispatched lookup even on failure. The shared build reads every
support and stores one key per terminal plus 32 proof bytes per visible terminal. Charge
[installation checks and analysis](../../../services/kernel/src/search/collection-title-projector.ts)
to publication and repair. Include [steady-state repair](../../architecture/scale.md#can-the-algorithm-keep-up)
and draining prior generations.
If the only match is last, even this index can examine the full million before delivery.

**Materialized order.** A first page without a ready title order, a sealed output or a
different admitted order can require a private result set. A continuation stays on its
original plan.

- A single matching Book at the end needs at least 10,000 advances at 100 references each.
  Even with four advances per request that is at least 2,500 POSTs before final exhaustion
  and delivery. A wait control cannot eliminate that work.
- With every Book matching and a six-byte order key, each retained result charges
  `256 + 2 × 6` bytes. The 64 MiB slot cannot hold even 251,000 matches. The implementation
  can discover this during preparation and retire the order before returning a page.
  With [relevance order](../../../services/kernel/src/search/collection-ordered-page.ts), a
  52-byte key charges 360 bytes. Match 186,414 exceeds the same slot. The highest scoring
  match can be last in source order, so truncating preparation changes the first page.
  This is a gap against [admission](filtered-lists.md#admission-and-useful-pages).
- Independent visits multiply both costs. The [shared pool](../../../services/kernel/src/search/collection-visit-create.sql)
  limits occupancy. It cannot ensure timely admission while abandoned orders await
  [drain](../../../services/kernel/src/search/collection-visit-drain.sql). Include empty release
  passes, physical storage, snapshot disposal and source repair in the recovery model.

These lower bounds leave timing and physical qualification open. Compare the same sparse,
dense, cold, changed and competing cases on each applicable path.

### Three-scale checks

Use three geometric scales, **64, 512 and 4,096** (ratio 8, capped at 4,096 by the growth harness). Seed growing relations
with production-shaped rows from [Growth checks](../../../services/kernel/README.md#growth-checks).
Keep the page's own neighbourhood fixed and check each axis independently.

- Catalogue population.
- Matching population: matches grow while `s` stays fixed.
- Sparse matches: `s + 1` matches behind growing non-matches.
- Unrelated history: revisions, retractions and suppressions.
- Owner pools: owners, and one owner's entries, states, labels and holdings.
- Aliases and duplicates: canonical groups up to 4,096 originals at the largest scale (the group admission limit),
  and duplicates on the page.
- Page depth: a deep page reached by cursor.
- Privacy reductions arriving at a rate that grows with population, each acknowledged after its actual repair.

Cover first, deep and sparse pages for each plan kind, plus one composed page with 16 reads and 128 slots.
Every counted unit (candidates, points, index reads, statements, connections, output slots and bytes) must stay
within its number at every scale, with **no slack**. Examined rows must be constant, shared blocks logarithmic,
statements constant, bytes constant in the population, and engine work constant or logarithmic. Each preparation
step must fit its step budget, total preparation work must be linear in relevant input, and an interrupted build
must resume from its retained frontier, rereading at most one step's input. The sparse case must end in a useful
page.

Under the growing privacy-reduction rate, the share of public reads served rather than answered with preparation
must not fall from one scale to the next. If every unacknowledged reduction anywhere blocks every public read,
the served share is about `e^(-λτ)` for reduction rate `λ` and acknowledgement time `τ`. It tends toward zero as
`λ` grows. That is permanent preparation and fails this contract.

Search writes the direct catalogue and prepared public checks. Commerce writes the direct owner and prepared
owner checks. The owner of `POST /v1/zones/{id}:readPage` writes the composed-page check, each using its native
plan. Performance owns the harness enforcing these counted-unit ceilings and reviews the checks.
