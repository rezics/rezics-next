# Performance

## Outcome

A reader can find a Book, open the right edition, resume at the same place and see
a saved change even when the catalogue grows or another person edits the record.
An author can retry a timed-out post without publishing twice. A withdrawal takes
effect even if a list or search index still contains the item.

## Done when

| Question | Decisive evidence |
| --- | --- |
| Can the person finish? | Check the exact result, authority, order, destination, recovery and timing of each [complete visit](performance.capabilities.md). Count failed, late and unissued visits. |
| Does it still work during other activity? | Replay the [product mix](performance.capabilities.md#product-mix) with ordinary workers. Measure competing readers, authors, publishers, restart and drain. |
| Does one operation stay bounded? | Derive and check [native work](performance.capabilities.md#growth-harness) as unrelated records and history grow. Include denied, deep, empty, replay and cleanup paths. |
| Can the deployment sustain it? | Meet the [independent capacity floors](#acceptance) and [large-data obligations](#large-data-acceptance) under the named durability and freshness rules. |

The [journey ledger](../development/performance/journey-status.md) records evidence and remaining
gaps by workload. [Runtime investigations](../development/performance/README.md) retain the
deployment, measurements and rejected designs. Each result belongs to its recorded revision.
A fixture, passing substep or proposed target alone leaves the corresponding release claim open.

## Scope

Cover [public scope](../scope.md) and the work it causes, including reads, writes, validation,
authorization, receipts, projections, relays, retention and resumable jobs. Include all nested work
and discarded candidates before filtering or deduplication. Keep independent background work
visible. No timing target changes access, recovery, disclosure, precision or product availability.

## Ownership

- Performance owns workload design, the [shared harness](../../services/kernel/test/support),
  operation growth suites and comparisons across owners. Each module owns its algorithms,
  Cost derivations, native fixtures and fixes.
- [Kernel](../../services/kernel/performance-contract.md) defines measured units.
  [Filtered lists](../search/filtered-list-cost.md#cost) and [Library](../../services/kernel/src/library/performance-contract.md)
  define their work budgets. [Operation coverage](performance/operations.md) connects callers
  to producers. [Lifecycle work](performance/lifecycle.md) covers Imports, Work, Rating and Auth.
- Web owns the shell and interaction. [Settings](../../apps/web/src/settings/README.md),
  [Inbox](../../apps/web/src/inbox/README.md) and [Profile](../../apps/web/src/accounts/profile-editor/README.md)
  specify what must survive navigation, retries and account changes. Accounts, Auth and Content
  own the underlying effects.

## Dependencies

Use the same production operations, policy, authentication, index and worker configuration that
serve the journey. Pin the revision, fixture, permissions, deployment and starting state. Restore
independent resources between comparisons. Apply [native verification](../development/checks/native-growth.md#native-growth-evidence)
and [check placement](../development/verification.md). Obtain approval before generating load
against a real account or production service. An unavailable dependency leaves its outcome
unmeasured. Report setup time and failed recovery separately.

## Acceptance

Qualify a single host A without serving help from a second machine or a warm shared edge API cache.
Pin hardware, population, request mix and durability. The three controls have separate floors.

| Workload | Required useful throughput | Initial reference range |
| --- | ---: | ---: |
| [Indexed database reads](../../scripts/performance/README.md#database-controls) | 2,000/s | 2,000–15,000/s |
| [Durable database commits](../../scripts/performance/README.md#database-controls) | 500/s | 500–5,000/s |
| [Mixed API](../../scripts/performance/README.md#mixed-api) | 1,000/s | 1,000–8,000/s |

Use the two pgbench controls independently of the fixed-arrival API workload. The API floor needs
750 exact Detail reads, 150 correct ranked Search results and 100 unique committed Book creates
each second, with ordinary authentication and Search workers active on the selected catalogue.
Report p95/p99 and successful throughput by route, errors, missed arrivals, retries, late completions
and indexing freshness. Keep [cold publication](search.capabilities.md) separate. The next
throughput aim after these floors is 5,000–20,000 successful mixed requests/s.

### Large-data acceptance

Apply the [1B and 3B logical-record scenarios](../architecture.md#first-release-growth). Each needs
its own placement. Also qualify 10B logical records on A, using 1B and 3B as controls. Before
scheduling, specify the object mix, retained history, both search projections, working set, peak
physical footprint and target envelope. Keep complete answers and durability fixed for common
lists, filters, Search, Detail, Create and both publication lanes.

1. Hold page, bytes and selected neighborhood fixed. Grow unrelated records, history, partition
   size and partition count independently. Vary relevant fanout, skew and permission selectivity.
   Include hot keys and sparse, deep, denied and empty results. Account for index descent. Reject
   unexplained scans, sorts, prefix replay and authorization expansion. Show how a partition is
   selected or safely excluded. Charge exact global analytics for every dependency they need.
2. Cross the memory-residency boundary with hot and deliberately non-resident traffic, durable
   writes, indexing, refresh, merges, maintenance and catch-up after restart. Record skew, resident
   bytes, free space, device limits, CPU, memory, disk I/O, successful rate, tails and queue age
   through drain. A resident fixture establishes a baseline only.
3. Separate measured results, matched extrapolations and unmeasured gaps. Show sensitivity to
   locality, skew, amplification and shared resources. A model can rule out a design. Deployment
   qualification requires observation at the actual resource boundary. Unbounded ordinary work,
   unexplained collapse or an unstable required queue keeps that claim open.

### Product experience and freshness

The design targets below are provisional. Start a scheduled API action at its due time and a
device action at input. Keep the first useful response separate from completing the journey.

| User action | Design target | Clock |
| --- | --- | --- |
| Open a public Wiki, work or Character | p95 ≤ 100 ms | Complete correct API body |
| Read a discussion | p95 ≤ 150 ms | Complete page with the requested viewer state |
| Start a search | p95 ≤ 250 ms | First usable ranked page. Also score continuation and destination |
| Post or reply | p95 ≤ 300 ms | Durable acknowledgement. Time subsequent reads separately |
| Vote | ≤ 50 ms | Input to visible local feedback. Confirm the durable personal choice separately |
| Turn a chapter | p95 ≤ 300 ms | Input to readable next text. Report the body API separately |
| Load and interact on Web | p75 LCP ≤ 2.5 s, INP ≤ 200 ms | Field visits by route and device |

Start publication clocks at the owner's durable commit. If only acknowledgement is observable, label that
interval separately. Measure first confirmed visibility and oldest unresolved change, including after restart.
The windows below are proposed healthy-service budgets, with the shorter end as a design aim. An existing
stricter owner contract wins. Adoption of a delayed read requires proof of recovery, bounded work and the
specific user-visible behaviour in that owner. No general stale-read allowance follows from these numbers.

| Change | What the user can rely on |
| --- | --- |
| Own post, reply or vote | Immediate after acknowledgement, including a fresh eligible read. Retry cannot duplicate or undo a newer action |
| New post for other readers | Aim for 1–3 seconds. Keep location, order and reply identity stable |
| Public vote and reply counts | 5–30 seconds. Keep personal choice separate. An unavailable total is unknown |
| Ordinary Wiki correction | Aim for 3 seconds in derived views. Keep exact revision, evidence, language, selection and author readback |
| Search publication | Aim for 5–30 seconds within [Search's stricter limits](search.capabilities.md#freshness-and-recovery), including 15 seconds for new Subjects and suggestions |
| Ranking and recommendations | 1–5 minutes for popularity, minutes for recommendations. Current visibility applies to every result |
| Reading progress | Local feedback immediately. Track remote acknowledgement and cross-device readback independently. Preserve edition, revision, position and conflict handling |
| Deletion, withdrawal, privacy, access, draft, moderation, payment and asset changes | No grace period. Check the current owner before disclosure or exercise of a right. Withhold on uncertainty |

### Consistency inside a published window

A sequence of pages shares one ordered snapshot and the original expiry. A later insertion
may appear on a new visit. Next cannot duplicate, omit or reorder an original. Require a
restart before exposing an unsafe changed or withdrawn result. Personal actions remain
immediately readable even if the public total has a different observation time.

For an exhaustive anonymous [Book relevance window](../../services/kernel/src/search/discovery-query.md),
a new visit may reuse the order for up to five seconds from the **original observation**,
including preparation. Keep that timestamp. A hit cannot renew it. Prove membership,
physical identity, reader and disclosure for every visit. Disjoint updates may change global
statistics. A possible new winner requires a new opening. Keep the original ranking and
publication checks elsewhere. This window adds nothing to the 15-second publication deadline.

Check Next held across a new winner, a fresh First that sees it, withdrawal on a warm window,
expiry without renewal and recovery after process loss. Record refusals, fallbacks, backend work,
oldest unpublished input and visit rate.

### Workloads and scoring

- **Capacity.** The 100 unique creates/s are write stress. Inferring traffic from 400 concurrent
  users requires a measured or explicitly modeled arrival profile per journey.
- **Interactive reads.** The [public-read run](../../scripts/performance/README.md#public-read-latency)
  defaults to 12 journeys/s for 60 seconds. Each request class must stay below 100 ms p95 with
  correct content and no dropped iterations. A two-request cursor walk has twice the journey
  budget. Applying 100 ms to every mixed route is an optional diagnostic. Evaluate exact Search
  and durable Create tails on their own workloads.
- **Publication.** Time durable acknowledgement to exact-ID visibility separately. Compare
  active-generation births, settlements and oldest pending age under sustained load. Sparse
  visibility probes cannot prove queue stability. Keep refresh work out of Create and retain
  [Search freshness and recovery](search.capabilities.md#freshness-and-recovery).
