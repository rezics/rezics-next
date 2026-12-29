# How modules connect

Use [the manifest](modules.json) for exact paths and allowed imports. The examples here explain
which side declares a dependency, where it is installed and which owner can change the behavior.
See [service boundaries](services.md) for the effect of running the same code in separate processes.

## Benchmarks

A visitor can open a report, a contributor can request a run and a worker can dispatch a paid
request. These three operations share model identities. They deliberately have different inputs.

| Consumer | Entry | Responsibility |
| --- | --- | --- |
| Report reader | [Stored reports](../../services/kernel/src/content/benchmark-reports/reads.ts) | Read eligible records and check all referenced Subjects before passing values to the [comparison](../../packages/document/src/benchmark-reports.ts) |
| Version reader, run or match command | [Model availability](../../services/kernel/src/benchmarks/availability.ts) | Return release, provider name and output type only for an allowed account. Content checks visibility and queue admission |
| Claimed work | [Provider execution](../../services/kernel/src/benchmarks/provider.ts) | Recheck spending authority, send bounded inputs and validate each response before settlement |

[Content registration](../../services/kernel/src/content/register.ts) loads the worker during work
registration. Its provider adapter depends only on the route contract and the [strict JSON parser](../../services/kernel/src/http/strict-json.ts)
inside Kernel. The parser is a pure leaf used by HTTP, Library and Launcher as well. The adapter
has no dependency on Content, its SQL or the API server.

## Subject identity and editorial changes

[Semantic composition](../../services/kernel/src/composition/semantic.ts) binds Library custody,
Search currentness, Rating review, Content lifecycle, hashing and routing through Semantic ports.
The contract describes subject facts, item projection and canonical identity. An application can
load with substitutes for the native ports. Server and worker defaults install the native ones.

- Load cover references, including batches, through the composed lifecycle port in `adapters/ports.ts`.
  Keep concrete Content adapters at composition. Use `IdentityEpochParticipantPorts` for identity
  participants and keep numeric Rating review bounds in `identity-core/rating-review-bounds.ts`.
- Identity receiving exposes listing counts, subject sources, read operations, receiving effects
  and the production declaration. Resume and wait through `identity-epoch-coordinator.ts`.
  Search and Library use `identity-source-consumer-maintenance.ts` directly. Re-exporting maintenance
  from the identity adapter index closes a value-import cycle.
- Access reads mappings through `semantic/agents.ts`. The public identity overlay takes
  `IdentitySemanticPort.readPublicSubject` from `semantic/public-subject-facts.ts`. A missing binding
  leaves the overlay empty. Recovery, Source custody and identity repair keep separate entries.
  Use `identity-rating-repair-producer.ts` for Rating repair, `collection-native-work.ts` for Library
  custody and composition for raw Kind inputs.
- [Web subject navigation](../../apps/web/src/subject/load-subject.ts) owns canonical reads, redirects,
  return locations and links. Semantic Source takes the identity store through composition. The
  [statement editor contract](../../apps/web/src/features/catalogue/statement-editor-contract.ts)
  owns request and result types. The edit application owns read, propose and reload matching.
  Statement summaries use `StatementReadingPort`. The editor and page supply the live value renderer.

## Reading, publication and discussion

A catalogue reader can present facts without importing a whole Search page. Keep candidate advice,
value rendering and explanations independent of the page implementation. Search supplies the page
and visit context at the application boundary.

- The [work reading binding](../../apps/web/src/features/pages/work-reading-binding.tsx) supplies
  `CandidateValue` to game and manga evidence. Literary sections use [scalar values](../../apps/web/src/features/pages/scalar-value.tsx).
  Studio owns the route into its preparation and baseline readers.
- [Screen reading](../../apps/web/src/features/catalogue/screen-reading-application.tsx) owns
  profiles and episode continuation. Search binds the page values, spoiler policy, canonical links
  and return behavior at `OverviewRoot` and `ScreenReadingBoundary`. The visit owner consumes the
  navigation descriptors as values.
- [Character reading](../../apps/web/src/features/catalogue/character-reading-port.tsx) owns
  the presentation slots for previews, credited works and credit details. The [page binding](../../apps/web/src/features/pages/character-reading-binding.tsx)
  supplies Search adapters beside overview context. Pass only defined optional fields.
- Hosted reading uses Semantic's definition route type and Platform's route metadata. Hosted
  Subjects share the memoized UUID schema. Album identity, summary vocabulary and byte measurement
  have separate leaves so reading a document cannot initialize editorial route intake.
- [Thread reading](../../apps/web/src/threads/thread-reading-context.ts) exposes the immutable Post
  citation and the localized route. Subject and Thread readers consume the citation. Inbox uses
  the route. Media references keep the original Post's page order. Home and Threads share a
  session observer independent of the reaction widget. Recovery vocabulary stays with Threads.

[Conversation activity](../../services/kernel/src/content/community-projection/index.ts) is a pure
projection of selected values. Content adapters own source confirmation and disclosure. Community
keeps input errors, continuity, discovery descriptions and work identity in its contract.
`community/domain-ports.ts` supplies the runtime operations. Native bindings retain the actual
constructors and overloads. Keep reads and governance observations independent of container writes.

## Library, Search and Zones

[Library contracts](../../services/kernel/src/library/contract/index.ts) own work dimensions,
membership, ordering and application results. The core calculates grants, pages, ledger changes,
identity matches, publication admission and filter costs. [Library composition](../../services/kernel/src/composition/library.ts)
binds SQL and Access, Search, Semantic and Content adapters in `composeLibraryDomain`.

- The [portable contract](../../packages/library-contract/README.md) defines resource IDs,
  targets and queries for [Web](../../apps/web/src/library/resources/page.tsx) and the
  [desktop host](../../apps/library/src/main/resource-library.ts). Both reach the same
  [Kernel operations](../../services/kernel/src/library/resource-routes.ts) through the
  [account client](../../packages/client/src/library-resources.ts). [Library core](../../packages/library-core/README.md)
  owns the offline reader and device evidence. Launcher supplies installation identity
  and retains execution. See [device bindings](library.md) for the authority boundary.
- Use the Library Access port or contract leaves for errors, erasure, bounds, Collection policy
  and contribution attribution. Bind the native producer at composition. Access and Semantic
  retain the account and identity statements used for progress planning. Content owns cover
  downloads. The Entry and progress applications use these capabilities without loading producers.
- A Collection edit orders metadata, rules, publication and cleanup within the native command.
  Bind rule admission, publication start and Source retirement at composition. Share measured SQL
  bounds with core planning. Export and archive merge reuse command authorization. A management
  grant on one Collection cannot widen the public directory or the owner's public profile.
  Library owns the list filter and Access owns its residual authorization.
- In Kernel, Search filter classification is a composition port. In Web, [Search](../../apps/web/src/search/library-action-port.tsx)
  requests saving and following via `SearchLibraryActionPort`. [Library](../../apps/web/src/library/search-action-binding.tsx)
  installs the implementation once at `LibraryApplicationBoundary`. Search owns query selection.
  Collection comparison has a labels-only projection independent of Search fact metadata.
- Settings consumes [Library preferences](../../apps/web/src/library/settings-adapter.ts) for
  privacy and Shelf types, defaults and columns. Inbox uses the same port. Keep the view in
  `adapters/library-view.tsx` to avoid an emit collision with `adapters/library.ts`. Loans exposes
  `loans-current.tsx`, `loans-query.ts` and `loans-actions.ts`. Its route uses the Web session,
  personal query and shell entries and Search's shared page text.
- The Web [asset shelf](../../apps/web/src/library/asset-shelf.ts) supplies the same four Subject
  types to Search and Library that [Library desktop](../../apps/library/src/main/library-source-reader.ts)
  reads through the client. The [desktop host](../../apps/library/src/main/asset-project.ts)
  compares catalogue file evidence with a user-selected file. Distribution owns the
  [local file operations](../../packages/distribution/src/local.ts) and
  [project snapshot](../../packages/distribution/src/project.ts). File paths and bytes stay in the host.
- [Zone composition](../../services/kernel/src/composition/zones.ts) binds Collection reads and
  `CollectionSourceLedger` evaluation to a Zone port. [Resource access](../../services/kernel/src/zones/resource-access-port.ts)
  uses [the Access adapter](../../services/kernel/src/access/zone-resource-adapter.ts) for grants,
  accounts, parent creation, admission and public eligibility. Parent locks, owner fences,
  history enrollment and cleanup remain with the commands. Web reads appearance and language
  from the Zone contract and uses the public Search visit and slot entries.

## Process construction

The [runtime defaults](../../services/kernel/src/composition/runtime-defaults.ts), server, worker
and explicit preload install the process bindings. A normal constructor must work without a test
preload. Reuse exported Access, Bounds and Operations package entries. The generated client retains
the package identities used by its mounted declarations, including Money, Progress and Search Text.

| Capability | Binding and invariant |
| --- | --- |
| [Access](../../services/kernel/src/composition/access.ts) | The contract, core and application load without foreign behavior. The adapter binds owner capabilities for Content, Community, Semantic, Library and Search. Use the defining error and request leaves to preserve constructor identity |
| [Auth](../../services/auth/README.md) | The retention application owns preparation, checkpoints and maintenance admission. Native adapters bind SQL, SDK scans and retirement. Keep the cursor store independent of orchestration and pricing pure |
| [Rating](../../services/kernel/src/composition/rating.ts) | Install native functions and constructors in `rating/dependencies.ts`, including for OpenAPI. Use Semantic's Global context and the defining Content schemas |
| [Work](../../services/kernel/src/composition/work-modules.ts) | The process assembles product registrations. Work contracts, core and application stay independent of implementations. Platform owns native execution |
| [History](../../services/kernel/src/composition/history.ts) | Bind Postgres, commands, Access, Semantic, Search, Zones and Work. Library supplies a narrow receipt projection. Validate the full acknowledgement against the source. A missing acknowledgement needs the current barrier and recorded receiving proof |

Use memoized getters for shared computed values that require stable identity. Keep literals such
as Access account fences, Community identifiers and Rating page limits on their defining leaves.
See [dependency rules](scale.md#dependency-rules) for initialization timing.

## Earlier measurements

These observations record separate changes under different baselines. They do not describe the
current checkout. A file in a value cycle is counted once. A strongly connected component (SCC)
groups files that can reach one another through runtime imports.

### Library

Measured with `scripts/architecture.ts` against the integrated base `a0c2a25650` and the same value-import graph. The
changed-base check `--changed a0c2a25650` passes with no new violations; the full audit keeps errors that also occur on
that base, where `boundary-baseline.json` already lagged `main`.

| Measure                                                      |                Base |              Branch |
| ------------------------------------------------------------ | ------------------: | ------------------: |
| Full audit errors, rule 2 / rule 3 / rule 9                  | 853 (690 / 161 / 2) | 780 (631 / 148 / 1) |
| Boundary baseline entries                                    |               7,437 |               7,085 |
| `kernel-library` baseline rule 2 / rule 3                    |           676 / 373 |           582 / 361 |
| `kernel-library` current rule 2 / rule 3                     |           814 / 416 |           662 / 394 |
| `kernel-library-core` / `-application` current rule 2/3      |                   — |       0 / 0 · 0 / 0 |
| Kernel value-cycle files                                     |                 345 |                 323 |
| Library value-cycle files                                    |                  93 |                  90 |
| Largest Kernel value SCC                                     |                 326 |                 302 |
| Outgoing value edges: `kernel-library`                       |               1,593 |               1,586 |
| Outgoing value edges: `kernel-library-core` / `-application` |                   — |               3 / 5 |
| Outgoing value edges: `kernel-composition`                   |                  86 |                 107 |

Core and application value edges go only to `bounds`, the Library contract and each other; the composition root gains
the native Library adapter bindings. Against base the branch removes 352 baseline entries, 73 audit errors and 22 Kernel
value-cycle files, and the baseline only shrinks.

### Other Kernel boundaries

| Change | Observed effect |
| --- | --- |
| Access | Baseline rules 2 and 3 moved from 403 and 376 entries to 389 and 368, against 391 and 365 observed. Outgoing behavior edges fell from 69 to 61. Kernel cycle membership fell from 405 to 403 and the largest component from 388 to 386 |
| Work | Platform rules 2 and 3 moved from 190 and 155 to 180 and 155. Composition rule 2 moved from 24 to 18. Total baseline fell from 9,427 to 9,411. There were 398 Kernel files in cycles, a largest component of 381 and 22 outgoing Work adapter edges |
| Semantic | Rules 2 and 3 moved from 521 and 384 to 361 and 383. Total baseline fell from 9,390 to 8,513. There were 398 Kernel files in cycles and a largest component of 381 |
| History against `a311990286` | Violations touching History fell from 312 to zero and baseline entries from 8,496 to 7,437. The changed-base comparison passed. Unrelated errors remained on the full graph. History had 109 outgoing value edges and no files in cycles. Kernel had 345 files in cycles and a largest component of 326 |
| Web Settings and Library | Removed 14 rule 2 edges across performance (12), Library (1) and composition (1). The module dependency cycles were unchanged |

The initial full graph and baseline took 14.7 seconds for 6,876 production files. A separate
comparison with a Git revision took 14.6 seconds for 7,433 files.
