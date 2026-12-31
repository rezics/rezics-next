# Semantic installation and access

[Kernel Semantic](../README.md)

Check operation exposure before authorization and authorize the exact resource again when executing the command.

## Public exposure boundary

Existing active/released definitions, common editor/profile data, subject creation, proposal, acceptance,
adoption, reads and their native disclosure remain public through their current Auth, scopes and resource
Access. Public exposure changes neither those authorities nor admitted command quotas.

Custom definition publish/activate and Context extension publish/activate declare
`gate:definition_publication`. Reviewed Person merges use the current admitted paired contract: both originals must show Global-selected identifiers, and the caller needs `subject:merge` plus `gate:subject_identity` on Global. Subject merge, the mounted identity mutation command, declares
`gate:subject_identity`. Anonymous and ungranted accounts receive `403 platform_closed` before command
receipts, revisions or domain effects. A native explicit platform grant admits development commands only;
the existing action scopes and Global/Context resource authority still apply. Built-in active/release reads
remain public. Native grant APIs, visible-operation filtering and served OpenAPI use the existing platform
system; declarations alone prove no runtime, source or CPU outcome.

Grant-controlled catalogue publication is the author workspace at `/catalogue/definitions/publish`:
`POST /v1/definitions/imports` reviews native validation and exact digest identity, then existing publish,
build, activation and independent GET continue the same immutable bodies. Source metadata and
reviewed vocabulary seeds require explicit platform authority and seed review. Ordinary imports
cannot seed them.

Verify publication, named stories and the emitted import contract
(`test/openapi.test.ts` definitions.import, `packages/client/tests/definitions-import.test.ts`,
and the existing closed-controls operation-map); `expansion.test.ts` remains the ten-Type and
one-hundred-manifest measurement. The OpenAPI generator attaches any mounted operationId the
plugin omitted and restores the TypeBox import body, because an authored `type: null` schema
fails OpenAPI 3.0 SchemaObject typing on the route detail. A finite route type keeps the client
method when emission drops it. Finite client typing composes the producer ImportedPreview from
Definitions publication types rather than an operations-only copy; generation remains the
installed OpenAPI and client wire. Catalogue binary parameter bytes stay `byteLength` because
Buffer is Uint8Array; bulk response casts stay type-only.

### Definition publication admission cost

- Touches: the existing keyed temporal exposure lookup for `definition_publication`, followed when closed by
  exact `gate:definition_publication`/`gate:any` Global checks for the authenticated actor and any principal.
- Bound: one native group admission, using the original request deadline and configured clock; constant keyed
  work under the existing Access admitted-key cap, with logarithmic index probes and no semantic scan.
- Growth check: reuses `test/access/gates/growth-admission.test.ts` for native keyed gate work; native refusal,
  no-effect and granted publication evidence is in `test/semantic/public-slice-exposure.test.ts`.

### Identity mutation admission cost

- Touches: the existing exposure point for `subject_identity` and exact Global gate authority before merge work.
- Bound: one native admission under the original deadline and clock; constant gate rows/statements and
  logarithmic index probes. The existing bounded merge command retains its own resource and mutation costs.
- Growth check: reuses `test/access/gates/growth-admission.test.ts`; native closure, zero receipt/revision/domain
  effects and explicit granted identity execution are covered by `test/semantic/public-slice-exposure.test.ts`.

## Worker lifecycle

`semanticWorkModule` in `work-module.ts` is registered once as `semantic` in `KERNEL_WORK_MODULES`, after
community and before search. Registration adds publication maintenance and one relay starter through
`WorkContext.addService`. After the single DBOS launch, the relay starter runs `linkProjection` and the publication
Relay through `startRelays` on the same native worker pool, retaining the `semantic_links` consumer, event handling,
checkpoints, freshness and relation disclosure.

[Subject page repair](../publication-work.ts) runs one native page of up to 32 items at a time. The worker
returns to pending pages after 1 ms, idle work after 100 ms and a failed page after one second. A restart
uses the stored claims, leases and checkpoints. Shutdown waits for the current page.

[Periodic maintenance](../maintenance-work.ts) retires the three previous SDK schedules on current executors.
Originals-only executors preserve them. Each task claims the current UTC interval against the database clock
with one keyed write to `semantic.maintenance_slot`. The table holds at most three rows. The worker releases
the connection before processing a page and skips missed intervals. Only the domain cursors record progress.

| Task | Interval | Work per interval | Attempts per page |
| --- | --- | --- | --- |
| Book Cards | 10 seconds | One sweep of up to 256 keys and four cards | 1 |
| Context directory | 1 minute | Up to 100 pages from unfinished homes | 3 |
| [Identity scopes](identity.md) | 1 minute | One pending scope at each of up to 16 homes | 3 |

Retries wait one second after the first failure and two seconds after the second. The worker leaves unfinished work
on the native frontier. A slot cannot satisfy a History obligation or retire a prior workflow.

Canonical generation recovery dispatches up to 32 homes per page. Its continuation carries only the original
coordinates through the SDK. The [effect reader](../effect-source.sql) matches the consumer, workflow ID and
event sequence to the original outbox row before reading the page boundary. The receiver checks the original
home, page limit and optional announcement flag. A missing original leaves the delivery pending, even for a
Book creation that needs no card invalidation.

The module registers `semantic_erasure` for native tombstones, `semantic_erasure_local` for bounded local
continuation and `semantic_erasure_locator` for native source delivery. Tombstones synchronize the real agent
and close the participant fence before discovery. Source-home role locators, payload minimization and permanent
checkpoints use the same native worker lifecycle. Completed local work enters `pending-shared-custody`.
The durable owner verifies Source and shared receiving proofs before committing the Semantic ACK. The outer worker relay owns effects
delivery and the actual locator open-work protocol.

The service returns the actual relay stop handle. Work shutdown stops scheduling and drains in-flight projection
before SDK, client and pool teardown; a later starter failure also drains this service. Repeated stop and worker
signals use the existing worker lifecycle. Relay cadence, concurrency and pool-size validation retain their existing
bounds. Projection cost remains the existing [Links projection write](links.md#links-projection-write) Cost entry.
This module composes the native relation projector, publication repair and Relay, delivered identity workflow and
local erasure effects. It does not create another process, queue or participant.
Native registration, convergence and drain evidence lives in `test/semantic/work-module.test.ts`.

`identity-epoch-coordinator.ts` exports `resumeIdentityEpochJob` and `waitIdentityEpochPublished` with the adopted
`(pool, job) => Promise<void>` signatures. Trusted registration installs the fixed version-1 Search/Library
composition once, using the existing Search configuration and membership route key. Missing configuration is
unavailable when resumption is requested. Admitted events enqueue the same job through the existing maintenance
queue and return-existing workflow ID. Admission, mapping, Search, Library, receipt reconciliation and publication
run serially with released native homes. Finite 100-page workflow segments retain only job/segment/receipt locators;
waiting releases native connections and checks actual job/control publication rather than workflow success.

The mapping declaration remains provisional and fails unavailable. The integrated Search and Library
participants preserve their producer-owned unavailable boundaries until their native coverage is complete.
Registration therefore establishes neither readiness nor a native ACK. The frozen positive fixture and native publication,
replay, growth, default-worker and all-copy/privacy/nine-physical-Cost evidence remain outstanding; no native-tested
coordinator revision is claimed. Accounts additionally needs its real immutable decision/reversal intent verifier,
the co-owned admission binding and the original caller's publication-before-completion step. Existing publication,
cutover and operation outcome suites remain unchanged downstream proof. This composition grants no Accounts
authority and supplies no legacy merge fallback.

## Composition and native workers

Subject page and Book Card publication use the original Access root from `context.getAuthorization().access`
and the validated membership route key. The native root retains the shared header snapshot and opening lineage
that Book Cards require. Content keeps its Realm-aware adapter over that same root.
Work installs its authorization factory before registration. The installed WorkModule journey records
authorization, registration, SDK launch and service phases before startup cleanup. A failure retains the first
producer error and its last phase. Readiness, native convergence and shutdown keep their original deadlines.

`composeSemanticIdentityParticipants` installs Search native ports before constructing the fixed worker
participant because Semantic registration precedes Search service startup. It passes the real typed
`createIdentitySourceSupportReader` into the receiving configuration; each receiving adapter creates its own reader
from the supplied `{pool, routeKey, access, clock}` tuple. Native Source mapping, Access, custody, transaction and
cost authority remain with their owner commands.

Direct Search hosts and workers open a separate [native Access root](../../composition/search-native.ts)
using the same default declarations as Work. Search adds the Realm association check for Content reads.
Configured-host fixtures serialize the same dedicated receipt ring used by native command fixtures.
Lifecycle observers collect every registered effect batch before asserting the complete effect set.
Native write fixtures submit valid boundary bodies and the current revision returned by publication transitions.

Summary: Composition installs the sole native `SubjectReadingApplication`; server and Search-worker runtime defaults
inject it into Kernel, tests pass it explicitly, and direct compatibility hosts resolve the same installed binding.

Semantic outcome fixtures use a separate schema-group presentation namespace for Music; Content's public subject-document adapter resolves immutable authored or imported field lineage in the same command and preserves unavailable when neither owner row exists; link assertions cover current assertion and related metadata and follow one redirect Location to verify the canonical subject.

Native outcome drivers install the shared production preload before Kernel mount; it binds Community's Content Realm image schema through `composeCommunityDomainPorts` and installs CopyWork after Search. Sourced fixtures use released property and qualifier metadata, create replies omit relation totals without current disclosure proof, and merge journeys read the bounded operation before independently following one redirect.

## Authorization

Semantic writes use the route action and authority below. When the authority and target are in different partitions, the route binds a server-owned anchor, validates it, and evaluates Access before checking out the target command partition. Same-partition checks stay on `authorizeCommand`. Community Context anchors are looked up by `(route, context_id)` at command time; the Global Context anchor verifies the seeded global row. Context creation uses the parent creation authorization path.

| Semantic write                     | Action                 | Authority anchor                           |
| ---------------------------------- | ---------------------- | ------------------------------------------ |
| Subject creation                   | `subject:create`       | Global Context                             |
| Subject merge                      | `subject:merge`        | Global Context                             |
| Subject moderation: hide           | `moderation:hide`      | Global Context                             |
| Subject moderation: take down      | `moderation:takedown`  | Global Context                             |
| Subject moderation: restore        | `moderation:takedown`  | Global Context                             |
| Statement disclosure               | `statement:propose`    | Global Context and target account consent  |
| Statement proposal                 | `statement:propose`    | Global Context                             |
| Candidate acceptance and rejection | `context:accept`       | Selected Global or community Context       |
| Candidate adoption                 | `context:adopt`        | Selected Global or community Context       |
| Statement moderation: hide         | `moderation:hide`      | Global Context                             |
| Statement moderation: take down    | `moderation:takedown`  | Global Context                             |
| Statement moderation: restore      | `moderation:takedown`  | Global Context                             |
| Bulk write request                 | `subject:batch_write`  | Global Context                             |
| Each bulk create command           | `subject:create`       | Global Context                             |
| Each bulk proposal command         | `statement:propose`    | Global Context                             |
| Definition publication             | `definitions:publish`  | Global Context                             |
| Definition activation              | `definitions:activate` | Global Context                             |
| Extension publication              | `definitions:publish`  | Selected Global or community Context       |
| Extension activation               | `definitions:activate` | Selected Global or community Context       |
| Community Context deletion         | `context:delete`       | Current community Context owner and Access |
| Community Context restoration      | `context:restore`      | Current community Context owner and Access |
| Community Context creation         | `context:create`       | Global Context parent, with creation proof |

`POST /v1/subjects` keeps that Global Context command anchor and advertises the same parent to `viewerActions` through `x-authority-resource-types: semantic.context` and `x-authority-resource-id` of the seeded Global Context. Created subject and revision resource types remain the command products. A type label or subject read does not grant creation.
