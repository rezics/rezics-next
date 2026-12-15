# Performance

## Outcome

People and API consumers receive predictable work bounds as catalogue, history and tenant populations grow,
including the first release's [several-billion-record design scenarios](../architecture.md#first-release-growth).
Contributors demonstrate logical bounds with shared native evidence and derive physical capacity separately under
that architecture contract, rather than treating machine speed or small fixtures as deployed capacity evidence.

## Done when

- Every owned read, write, authorization, validation, projection and cleanup derivation names its anchors, examined
  work, admitted expansion and complete nested native cost, and links to a native growth check.
- The shared harness measures statements, examined rows, buffers and other relevant engine work at three seeded
  scales. It grows unrelated data and history independently of the selected neighbourhood, including Auth workflow
  and request history at 256, 1,024 and 4,096 records.
- Kernel command execution, keyset reads, receipts, outbox and relays, Access/Auth, semantic/content, search, library,
  commerce, imports, lifecycle jobs including Auth workflow-history retention, and control-plane operations meet
  their stated bounds.
- Large jobs make bounded resumable progress. Denied, empty, deep-page and cleanup paths obey the same principle,
  including Auth zero-eligible and post-drain repeated-empty retention batches.
- Filter, source and order plans have derived budgets in honest work units, including preparation, rereads, discarded
  candidates and native disclosure. A shorter returned page or deduplicated terminal set cannot reprice raw work.
- Every violated derivation or growth assertion is corrected with its owner and verified through native acceptance.
  Load-sensitive classification and background-work attribution preserve visible diagnostic evidence.

Decision: Board mappings name the real producer and caller, retain raw candidate preparation and nested disclosure work before filtering, cover both created-at directions, rank orders, deep/empty/withheld pages and projection, and leave native execution open until the original integrated-dev selections record revision-qualified evidence.

## Scope

Includes the shared native growth harness, fixtures, operation derivations, hot-path corrections and cross-owner
receiving across [public scope](../scope.md). Slow engine constants are distinct from work growing with unrelated
data. Wall-clock thresholds alone do not prove asymptotic behavior.

The assigned website work covers signed-in account Settings, notices, preferences, section navigation, safety, and
the assigned Profile/Watches journeys through the existing real typed Web shell. M1 is the signed-in Settings
Profile/Watches path. Product owners retain policy, database schema and SQL semantics, Source contracts and admission
authority. Do not enlarge production exposure or native/browser admission.

## Ownership

Performance owns `services/kernel/test/support/growth*`, growth suites under module test directories, shared bounds
and cross-owner receiving. Kernel Library domain composition (contract, core, application, native/foreign adapters
and `composition/library.ts`) is the Collection Source/member/publication and Entry/progress admission unit; layer
ownership and counters live in [Library](../../services/kernel/src/library/README.md#module-layers-and-measured-boundary).
The [runtime performance investigation](../development/performance/README.md) records current cross-module
mechanisms, measured and rejected candidates, external precedents and the next falsifiable checks.
[Kernel performance](../../services/kernel/performance-contract.md) owns shared harness
and native evidence rules; [Library performance](../../services/kernel/src/library/performance-contract.md) owns
Collection derivations and custody. [Work](../../services/kernel/src/work/README.md#selected-execution-producer)
and [History](../../services/kernel/src/history/README.md#selected-native-executor-binding) own their execution
adapters. [Architecture](../architecture.md#modules-and-boundaries) owns pure-package and adapter direction, and
[verification](../development/verification.md#native-growth-evidence) owns evidence and check placement.

Performance owns the assigned Settings/Profile/Watches interface journeys. [Settings](../../apps/web/src/settings/README.md),
[Inbox](../../apps/web/src/inbox/README.md) and the [profile editor](../../apps/web/src/accounts/profile-editor/README.md)
own their recovery semantics. Web owns the shared shell, patterns and visual acceptance. Accounts, Auth and Content
retain their native backends.

## Dependencies

Native owner operations and realistic fixtures with isolated resources are required. Other Goals own their local
derivations and consume the common harness. Semantic supplies disclosure dependencies; Search and Commerce expose
concrete admitted plans. Performance derives and verifies their budgets without reproducing owner logic in a
benchmark.

Decision: Semantic domain composition is proved by a fake-port application load and one ordinary native identity
epoch through the composed participants. Public ports are Library custody, Search currentness, Rating review,
Content lifecycle including batch cover reads, hashing, routing and the fact store. Inward subject, summaries and
bulk HTTP resolve Content lifecycle through `adapters/ports.ts`; composition binds the native cover adapter even
when identity participants are absent. Rating-review keys 2 / locators 2
/ operand 16,384 bytes live in identity-core `rating-review-bounds.ts`. Observed counters remain item facts 512, those
rating-review limits, identity page 100 originals, epoch segment 100 pages and frontier 8 keys / 2,048 bytes / 100
step rows. Cost derivations stay on the existing identity-epoch and item growth contracts. Compact tests pin the
fake-port domain and ordinary native composition; kernel-semantic baseline rule 2/3 is 361/383 (from 521/384).
Composed native identity owns the worker pool and max-one relay sharing that yields a held command lease;
terminal-closure growth binds a non-owner home role with leakproof indexable RLS after BEGIN. Preparing jobs own the
prepare reservation.

Decision: Native Source custody charges descendants against the supplied caller ledger, retaining the original
Pool and deadline, actual SQL and bind bytes, failed dispatches, and distinct COMMIT/ROLLBACK reservations.
Public-output capture composes those descendant receipts with its own SQL footprint. Publication and preparation
observations carry their already verified native identity as `CollectionSourceObservation.sourceIdentity`, reusing
the existing current-owner reads without extra queries. Original native plan, growth and lifecycle acceptance remain
open independently of this identity projection.

## Acceptance

The [capability acceptance](performance.capabilities.md) owns user cases and frozen scenarios. Use the
[shared growth harness](../../services/kernel/performance-contract.md) and module suites through their owning check
runners. Measure at three scales, such as 1×, 8× and 64×, against constant, logarithmic or change-proportional bounds
derived before implementation; use the prescribed Auth scales above where applicable. Count native examined work,
not only calls, and observe projection or worker work within its operation context. Report independently owned
background work separately.

First-public capacity acceptance on single host A requires at least 2,000 indexed database reads/s,
500 durable database commits/s, and 1,000 successful mixed API requests/s. The initial reference ranges
are 2,000–15,000 indexed reads/s, 500–5,000 durable commits/s, and 1,000–8,000 successful mixed requests/s.
After meeting these floors, advance toward 5,000–20,000 successful mixed requests/s.

Pin the hardware, dataset, request mix, and durability. Use [pgbench](https://www.postgresql.org/docs/18/pgbench.html)
for the two database controls. Use the [fixed-arrival API workload](https://grafana.com/docs/k6/latest/using-k6/scenarios/executors/constant-arrival-rate/)
with the ordinary authentication and search workers active and Search able to serve the selected catalogue.
For the current mix, 1,000 useful requests/s requires 750 exact detail reads, 150 correct search results,
and 100 unique committed creates per second. Record successful throughput and p95/p99 by route, missed
arrivals, retries, and indexing freshness. Search's [cold publication acceptance](search.capabilities.md)
applies independently.

### Large-data acceptance

This is a release criterion, not a follow-on optimization. The single-A throughput result and the
[architecture's 1B and 3B logical-record scenarios](../architecture.md#first-release-growth) prove different
things, and neither substitutes for the other. Do not credit B or warm shared edge API cache to single-A
throughput. The first-release population scenarios are not a promise that all their data fits on A; pin the
physical placement and workload for each scenario.

For this Performance assignment, also qualify a scenario with ten billion logical records placed on A. Define the
object mix, retained history, both search projections, working set and peak physical footprint before scheduling
that qualification. Use the 1B and 3B scenarios as intermediate controls. Holding the complete response and
durability fixed, measure the normal high-frequency lists and filters, Search, Detail, Create and both publication
lanes. A derived footprint and work bound can reject a design before placement. The single-A deployment claim
requires evidence at the actual resource boundary.

1. **Bound native work.** With page, bytes and actual dependency neighborhood held fixed, independently
   grow unrelated population, retained history, partition size and partition count. Ordinary exact point
   and indexed cursor operations may pay accounted index descent; reject an unexplained population-sized
   scan, sort, prefix replay, authorization expansion, or shard fanout. Vary relevant fanout, skew and
   authorization selectivity separately to find the legitimate cost boundary. Require empty, denied,
   sparse/deep and hot-key controls, and derive query-specific exceptions for exact global analytics.
2. **Find the physical capacity knee.** Run the same useful workload at several named storage/working-set
   sizes, including around the memory-residency boundary of the actual configuration and beyond it.
   Test ordinary hot traffic and deliberately non-resident access, with concurrent durable commit,
   indexing/refresh/merge and normal maintenance; include per-shard skew and catch-up after restart.
   Pin data mix, fanout, resident bytes, free space and device limits. Report correct operations/s,
   p95/p99, missed work, CPU/memory, disk IO and queue age/drain. Predeclare the target or
   deployment-specific envelope for each scenario; a fully resident fixture is a baseline only.
3. **Keep the claim honest.** At 1B/3B report what was actually run, what was derived from matched
   physical evidence, and unmeasured gaps. An estimate must show sensitivity to skew, locality,
   amplification and shared resources. It cannot be marked as full-scale qualification. Any
   unbounded ordinary-path cost, unexplained throughput collapse in the declared envelope, or
   unstable required worker queue leaves the relevant acceptance open. Preserve authorization,
   ordering, recency, provenance and durable acknowledgement across changes.

Prioritize physical work removal, not hidden work: for distributed list/rank paths explain what
routes the request to the affected partitions or what admissible bound excludes others. If exact
results genuinely depend on every partition, price that fanout, or use a maintained semantic
index/proof or explicitly bounded execution path. Do not silently replace an exact result with
stale, truncated or approximate data.

### Product experience and freshness

Measure three independent outcomes. First, can a person complete each action promptly and safely?
Second, do those actions still work when readers, authors and publishers compete in the
[product mix](performance.capabilities.md#product-mix)? Third, does the pinned deployment meet the
[capacity](#acceptance) and [growth](#large-data-acceptance) gates? The following targets are provisional.
They grant no release credit and do not relax existing deadlines, freshness, precision or exposure.

| User action | Design target | Clock |
| --- | --- | --- |
| Open a public Wiki, work or Character | p95 ≤ 100 ms | Due to complete correct API body |
| Read a discussion | p95 ≤ 150 ms | Due to complete page with the requested viewer state |
| Start a search | p95 ≤ 250 ms | Due to first usable ranked page. Also score continuation and destination |
| Post or reply | p95 ≤ 300 ms | Due to durable acknowledgement. Time subsequent reads separately |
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

Give each answer a stable ordered cut. A sequence of pages shares the cut and the original expiry.
Insertions after that cut can appear in a new visit. They cannot cause a duplicate, a missing original
or a different position on Next. If a withdrawal or a changed original makes the sequence unsafe,
require a restart before disclosing that result. Personal actions remain immediately readable by their
author. A public total can have a different observation time from the viewer's own choice.

For an exhaustive anonymous [Book relevance window](../../services/kernel/src/search/discovery-query.md),
admit a new visit to the same public order for up to five seconds measured from the **original**
observation, including preparation. Preserve its public observation time. A hit cannot extend the cut.
The search owner must prove current result membership, physical identity, reader and disclosure for
every visit. A possible new winner requires another opening. During the short interval, disjoint corpus
updates can change global relevance statistics without forcing a second engine ranking. Compare the
returned order to that exact cut. Keep the original engine and publication checks for other requests.
The interval adds no time to the 15-second publication deadline.

Require separate evidence for a held Next across a new winner, a fresh First that sees the winner,
withdrawal while a window is warm, expiry without renewal, and recovery after the process loses the
window. Report refusals, fallbacks, backend work and oldest unpublished input alongside the visit rate.

### Workloads and scoring

Do not use the mixed write stress workload as a product traffic forecast. In particular, 100 unique Book
creates/s is an explicit write stress budget, not an estimate of activity at 400 simultaneous users. Do not
convert user concurrency to requests/s without a measured or explicitly modeled per-journey arrival profile.
Database control results likewise do not qualify the API workload.

Score capacity, interactive latency, and publication separately on named workloads:

- **Capacity:** Retain the mixed successful-throughput floors above on the pinned host and production-shaped
  correctness, authorization and durability. Count errors, drops and late completions, and report p95/p99 by
  route. An isolated or low-load latency pass cannot qualify this workload.
- **Interactive reads:** Retain the 100 ms default of the [public-read journey workload](../../scripts/performance/README.md#public-read-latency)
  at its specified load. An all-route 100 ms budget in the mixed run is an optional strict diagnostic, not a
  universal latency SLO for ranked Search and a durable Create under saturation. Report exact-ranked Search
  and Create acknowledgement tails separately. Adopt a separate threshold for either only with a named
  user journey, measurement point and representative workload; do not set it from a failed stress run.
- **Publication:** Measure durable acknowledgement to exact-ID public visibility independently, and compare
  active-generation births, settlements and oldest pending age under sustained load. A quick response or
  sparse visibility probes alone do not prove a stable index; retain [Search freshness and recovery](search.capabilities.md#freshness-and-recovery)
  and preserve revocation, ranking and durable acknowledgement. Do not move index refresh into Create just
  to make one latency number cover both.

[Google SRE](https://sre.google/sre-book/service-level-objectives/) recommends different objectives for
different workload classes. [The Tail at Scale](https://research.google/pubs/the-tail-at-scale/) motivates
a responsive interaction budget, not a bound on durable write latency. [OpenSearch](https://docs.opensearch.org/latest/api-reference/document-apis/bulk/)
documents the independent refresh/throughput tradeoff. These delineate the measurements; none establishes
a Rezics-specific throughput ceiling on the assigned hardware.

Root, module and native evidence retain separate meaning. Root SQL acceptance uses the supported Reylo types through
the affected Web/root checks; fast copy-on-write preparation does not establish SQL closure. Infrastructure failure
or unavailable evidence is neither denial nor a product pass. Use [verification](../development/verification.md)
for evidence and check-host placement.

## Kernel Work domain inversion

Decision: Compact `domain-composition` tests are the fewest pins for Work enqueue, registration, selected admission
and retirement against fake ports; worker and kernel landing tests carry `KERNEL_RECEIPT_KEYS` through
`workerTestEnv`. The existing growth-work-client, selected-runtime-native, sdk-transaction-fence,
sdk-retirement-fence and growth-retention fixtures remain the bounded-work proof. Retention growth uses folded
capture so a 1,000-id SDK delete stays inside the 32 MiB and 20,000-entry caps; selector-plan notices come from
acquired pool clients, payload tables share the 32,768-row planner floor, and measured nonempty batches are five
application statements plus two BEGIN/COMMIT control. Independent family-count, payload-byte, mixed-maximum and
sparse/deep series prove nested FK cascades; the already-passing operations-only fanout remains a distinct series.
Observed statements, rollback/replay and `classifyEngineWork` pin the complete envelope; native evidence stays open
after typing.
Payload bytes use harness scales 1/8/64 mapped to admitted 1,024/8,192/65,536; inventory readback is after capture.
The installed finite `retireWorkflow(id, invocation)` overload funds actual SDK dispatches.
Auth shares one caller deadline/cancellation through result consumption, copy custody,
closure, receipt persistence and one-shot native deletion. Failed closure/replay charges
remain on that operation; the saved raw frontier and permanent closure identity support
later maintenance. The legacy one-argument overload retains its retry behavior. Auth
[acceptance](performance.capabilities.md#auth-workflow-retention) remains open for integrated
revision-qualified native/growth execution.
Bound revision `e06e70f8c26d1f3175633ca1ecf08507f0ccd5b0` passed empty 0/1, short 90/5+2, full/backlog 107304/5+2,
operations fanout 90/160/720 and sweep 41868/10+4; selector Index Only Scan; background 0.
Search tombstone registration
includes both `search_account_erasure` and `search_erasure`. Contract/core/application load no downstream
implementations. Native adapters are bound by ordinary `createKernel`/`server`/`worker` composition, with product
assembly in `composition/work-modules.ts` using `ratingNativeWorkModule`. The split adds no query or extra
statement; observed cost stays the existing admitted-path declarations.

## Kernel History domain inversion

Decision: `history-complete-current-architecture-receiving` keeps History contract/core/application implementation-free
and binds its typed native capability in `composition/history.ts`. Server and worker install it during startup, and so do the shared runtime defaults;
`composition/preload.ts` exposes that binding for test and command preloads. Compatibility callers use the declared
History application and contract entries, including Work registry, selected-runtime, receiving and durable-locator
paths and Access `shared-history` re-exports. Native adapters import those owner facade leaves, not the application barrel.
Test choice: use the focused causal History regressions for application/native composition, prepaid identity,
identity-history recording, Zone receiving, record purge, agent verification reversal and receipt-key cutover, plus
the architecture test; do not add a duplicate synthetic suite. Original native acceptance remains open after
land-first verification. Decision: only typed History vocabulary imports the contract; comment or string matches of
`Pending` are not consumers. The inherited ZoneWorkLedger ClassDeclaration load-time read is `membership.ts:90`.

## Kernel Library domain inversion

Decision: Compact causal tests pin Source capture, member preparation, owner-query Search preparation, publication
staging and Entry/progress admission against fake capabilities, including actor, deadline, private working versus
activated public, repeated ordered occurrences, nested admission and original/terminal disclosure. Contract, core
and application load no Access, Search, Semantic or Content implementations. Ordinary
`createKernelRuntimeDefaults`/`server`/`worker` composition binds native SQL catalogs and foreign adapters.
Compatibility command-support and publication-staging entries use those adapters. Search filter-leaf classification is a
composition port. Unbound Access defers composed collection-read to the native owner; an explicit deny still refuses.
Journal date preparation stays before the owner transaction. Fewest tests: one domain-composition suite, including
unbound deferral and catalogue/owner filter leaves; existing native identity and growth cases keep unchanged assertions. The split adds no query or extra statement; identity-native cost stays the
existing producer declarations composed through `identityNative`.

Decision: Library Source, member, owner-query, publication, presentation and Entry/progress admission are composed applications over
typed capabilities; `composeLibraryDomain` installs the native adapters in ordinary composition. Against base `a0c2a25650` the
architecture audit falls from 853 to 780 errors, the boundary baseline from 7,437 to 7,085 entries and Kernel value-cycle files
from 345 to 323; the Library core and application load no foreign implementation.

## Kernel Access domain inversion

Decision: Compact causal tests pin Access allow/deny, identity recovery with the original actor/request/deadline, and
original-work admission against fake ports; the existing native membership growth check remains the bounded-work
proof. Contract/core/application load no downstream implementations. Native adapters are bound by ordinary
`createKernel`/`server`/`worker` composition. The split adds no query or extra statement; cost stays the existing
producer declarations composed through `admitOriginalWork` and Kind-audience work vectors.
Decision: pin this increment's user-visible check-infrastructure behaviour with the existing remote-check, check-ssh,
compiler-database, Kernel script and page-data unit files rather than a second suite, including the 120s host-lifetime
`docker rm` and detached SIGTERM cleanup. Observed bounds: one OpenSSH
ControlMaster per configured host under a short owned `$XDG_RUNTIME_DIR/rezics-ssh` (relocated under `/tmp` when
unix_listener would overflow), recovered from a hung placement probe at most once per host per minute; throwaway PostgreSQL `--rm` plus owner-pid cleanup; `docker run`/`rm -f` spawn 120s (Auth
`DEFAULT_RUN_TIMEOUT`) and exec/ps/port probes 5s, because a 10s cap timed out a live host-b `database-image` at 10.012s
and a 3s host-lifetime `docker rm -f` timed out on SIGTERM cleanup; signal-path removal is detached so the 200ms
supervisor SIGKILL cannot abort it;
labelled volume not 1 GiB tmpfs; a failed create reaps its nonce; `container:<id>` isolated-stack
attachment with an independent TCP-to-Unix forwarder; migrations wait for in-container `pg_isready` and a protocol
reply, not a TCP accept that EOFs; empty-directory manifests hash `directory\0`; page-data boot keeps the first
substantive error after Task `$ ` echoes. After output-tree restore, candidate fingerprints ignore the published
kernel-client root. Inherited Library `@rezics/bounds` imports and the two ClassDeclaration `extends` reads stay with
kernel-library and kernel zones.
Decision: `spawnOwnedSshTransport` preserves Bun's inferred stdin/stdout/stderr types from each caller's options, so
piped output remains readable and inherited remote-check output retains its actual child type.
Decision: Management walk setup idle-in-transaction and Access-deadline termination is received through that same
throwaway/isolated-stack database lifetime. Content keeps the launcher, stack and cleanup. Original walks remain
open. Driver main versus canonical publication is a control-plane owner item.

Decision: a signed-in member follows a supported target through the native command and recovers that exact private
edge on FULL list and point reads; replay returns the acknowledged result; a changed Source withholds the target and
keeps the edge; empty, other-member and anonymous views use their own admission; return from a target restores the
original list frontier with the current session. Web binds list GET and the callable point separately. Point FULL
skips contribution attribution after the Source gate withholds `target: null`. The native host fixture encodes Auth
sign-in, served follow/removal, replay, FULL reload, deep continuation, return, empty exhaustion and session
replacement; native/browser execution remains the post-integration controller check. Fewest tests: extend
following-kind-growth, personal-http and full-views withhold, plus one transport bind and one return-frontier pin.
Decision: pin Kernel check combined type, Reylo, lint, format, module CREATE EXTENSION and selected-test failure
reporting with the existing runner tests in `scripts/check.test.ts`, `test/check-file-mode.test.ts`,
`test/check-reylo.test.ts` and `test/check.test.ts`, plus changed-workspace typing in one worker-check, rather than a
second suite. Named `*.test.ts` arguments run, including `scripts/check.test.ts`; full-module discovery stays
`test/**/*.test.ts`. Module CREATE EXTENSION is a product failure that still reaches tests; future/duplicate
migration versions and schema dump mismatch remain infrastructure.
Decision: admitted stacks fetch issuer JWKS from native Auth, start Kernel without watch, and defer Auth pages and Web
until seeding finishes; Web installs the declared Reylo mapper so local and remote typing share one identity. Pin that
startup, Docker string|Buffer output, original-plus-cleanup diagnostics, seed-journal database identity, same-host
preload and mapper-resolution seams with the existing compiler-database, walk-stack, Kernel check, Auth stack and
ratings-walk unit files rather than a second suite. Original native acceptance remains open.
Decision: mapper-enabled workspace typechecks run one at a time so Kernel, Auth and Web compilers do not share an
admitted 6GiB slice; remaining workspaces stay parallel. The compiler database uses 32MB shared_buffers and 40
connections. Admitted runs reclaim inactive file pages in the run slice after install and before each mapper compiler.
Pin that order with the existing root typecheck and remote-check unit files. Original native acceptance remains open.
Decision: generate Paraglide messages before Vite starts and treat `/en` as ready only when it returns HTML without a
missing-module overlay. Readiness reports the observed probe, fetch or child-exit cause; only an actual ECONNREFUSED
is hydration startup. A closed-listener probe does not invent that code. Pin with the existing walk-stack,
messages-ready and storybook-dev unit files. Original native acceptance remains open.
Decision: Web official typecheck and the check gate both run `tsc --noEmit --runExternalCode` for `tsconfig.json` then
`tsconfig.scripts.json`; the scripts program still runs after a red web program. Fewest tests: one shared-program pin
and one continue-after-red pin in `apps/web/scripts/typecheck.test.ts`. Original native acceptance remains open.
Decision: leftover History callers import the contract and application public entries; placement-path units inject a
refusing recognizer so they relocate on check hosts; Kernel/Auth map host 75/124/130/143 and placement exceptions to
infrastructure 75. Pin with the existing typecheck-placement and root-typecheck-placement files. Original native
acceptance remains open.
Decision: keep the existing placement composition tests; inject a refusing recognizer into `runOnCheckHost` and skip
nested-candidate refusal for injected remotes so those tests still relocate on an admitted checkout. Type repairs for
bulk write payloads and the ratings-walk assert import add no new tests. Original native acceptance remains open.
Decision: Published Log nested Source/Semantic units come from reached `sessionSourceWork` and Follow summary
producers with actual/ceiling subject IDs and the original remaining deadline; aborted attempts keep that envelope;
SQL leaves stay at zero engine/witness axes. FULL public snapshots withhold a changed Source. My Logs return uses
history-state frontier so the public log URL never carries the private cursor. Seven Log suites plus five Search
scope/work-context suites own the check; 64/512/4096 growth remains deferred. Fewest tests: extend operation-bounds
and retract causal, plus one FULL withhold and one return-frontier pin.
Decision: keep database ownership in the existing compiler and Kernel preparation paths. Readiness is rechecked for
each admitted mapper consumer; the first failed probe retains its container identity and stops later consumers, while
compiler and cleanup results remain independent. Same-run remote returns retry only the transfer and publish terminal
status only after observed process and Docker-resource settlement. Auth prepares a schema/toolchain/content-keyed SQL
view for Auth plus imported Kernel sources, seeding from a compatible Kernel snapshot and preserving explicit owner
Reylo configurations.
Decision: native development preparation reuses the existing Kernel SQL analysis producer and shares its private view
with ordinary runtime children; only a real-mounted website projection is cached by database/schema/source/configuration.
The existing catalogue/configuration and cancellation fixtures are the fewest tests for fresh/repeated preparation,
refresh, binding and original failure attribution. [Local stack](../development/local-stack.md#native-preparation-before-useful-web)
owns anchors and every nested setup/runtime cost. The measured 156896ms cold import precedes Worker launch at about
250332ms of the unchanged 270000ms fixture lifetime; it cannot establish a Worker/Vite stall. Original native
sign-in/out and full Worker/Web qualification run after integration through their retained controller selections.
