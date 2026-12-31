# Subject page native acceptance

[Kernel Semantic](../README.md) · [Subject page publication](../subject-pages-slices.md)

## Budget observability and acceptance scope

Every repair source phase materializes a key-only ordered window before current
filtering, in a CTE named `subject_page_source_window_<phase>`. This is an EXPLAIN
observability convention, not a query planner pin. The repair test counts actual
producer rows/loops across all phase statements. For bootstrap it also recognizes
the existing candidate primitive's key-only top-level LIMIT plan, which has no
owner join and needs no SQL change. There are at most the requested limit
(hard maximum 32) examined source/edge keys plus one total key-only sentinel.
`processed` includes filtered keys. Owner point probes are separate and fixed
per key; they cannot hide another source scan. Phase changes never renew budget.
The durable opaque `next` advances on unfinished work; lease waits are not
completion. Idle is exactly `{ processed: 0, next: null, done: true }`.

Focused repair acceptance uses >32 legal descriptive components, filtered keys,
bootstrap without truth prefills, checkpoint reconstruction, enqueue coalescing,
receipt replay, a live public change after high-water capture, and twelve
independent foreign semantic relation targets exceeding D=8. A bounded repair
must find a survivor beyond invalidated cached identities, then settle all-hidden
state and remain idle. Content's tuple-fence removal-time convergence remains
required in final integration; native target fixtures do not claim to prove it.

Growth retains the original legal scales `[1, 8, 64]`, 32 rows per unit, one
warmup, three repetitions, shared default slack and catalog/background accounting.
Other-partition subjects, same-partition noindex, proposal history and relation
degree grow independently. Actual native hide/restore commands, store/current
reads and nonidle repair enqueue/steps are measured, with constant rows/statements
and logarithmic blocks. No planner settings, cost subtraction, truth prefills or
tiny-degree replacement weaken the original full feed/growth acceptance.

The candidate constants stay default 20 / maximum 1000. HTTP continuation remains
signed, bound to one source partition per step, including filtered candidates
and empty partitions. No cross-partition SQL join is introduced by any slice.

## Transport, Relay and default composition

Verify actual HTTP, local publication, growth and repair together. Preserve the Eden and OpenAPI
representation, optional UTC time and strict limit. A direct store case cannot prove mounting.

| Owning surface            | Actual port and dependencies                                                                                                                                                                                                                                                                                                                                    | Independent evidence                                                                                                                                                                                                                                                                                                                                                                    |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP                      | Real `createKernel({ pool, access, writeRate, routeKey, tokens, clock })`; `access` is the native configured factory resolved by the kernel. `pageSubjectPageCandidates(pool, tokens, { partition, size, cursor, clock })` is the sole raw traversal source. The HTTP adapter binds the native publication store internally.                                    | `subject-page-http.test.ts` uses migrated data, real grants and receipted native writes with controlled routes in the first partition. It counts actual source-window rows, follows the unconsumed sentinel, includes hidden keys in progress and crosses exactly one empty partition per request. It requires neither a runtime accessor nor foreign Relay nor a complete repair pass. |
| Relay                     | `createSubjectPagePublicationRelay({ pool, clock, destinations })` returns the dependency Relay. In the default process it shares the relation destinations with link projection and the worker pool and clock with publication. Current publication decisions remain with the publication worker.                                                              | `subject-page-publication-relay.test.ts` starts with real native relations and outbox envelopes. A single-connection transport delegates all work and faults only the checkpoint update after a destination commit. A new adapter replays it. The same test follows owner change, bounded native fanout, durable repair-request outbox and separate subject-home delivery.              |
| Store ports used by Relay | `applySubjectPageDependencyDelta`, `applySubjectPageOwnerChange`, `enqueueSubjectPageRepair`; owner fanout is run by `createSubjectPagePublication`. All publication SQL remains exclusively in `subject-page-publication-store.ts`.                                                                                                                            | Point inspection of actual reverse membership and retained removal rows, real version replay, no publication/dependency/coverage/progress prefills. Late membership is delivered only after native owner fanout completes and must consume retained original evidence.                                                                                                                  |
| Content original period   | Existing native `POST /v1/sourceFences:takedown`, `source-fence-events.ts` v1 event, and `readFences(client, tuples)` from `content/source-fences.ts`. The optional pair is `takenDownAt` / `takedownId`, read from the original row. Field group remains part of the identity.                                                                                 | Native imported proposal/selection precedes the real takeDown. Repeated receipts and new commands in the same period preserve that pair; later Relay clocks never substitute for it. Missing/standing and legacy missing-pair evidence remain unknown. No restore API, new fence store or assumption of one period forever is required.                                                 |
| Mounted kernel runtime    | `createKernel` mounts deferred publication construction. The first feed or `subjectPagePublicationFor(app)` use constructs the actual runtime with the real factory, pool, resolved native Access, route key and clock; later calls and the omission scheduler share that instance.                                                                             | `subject-page-default-composition.test.ts` wraps the actual factory while delegating construction, observes no construction before first use and one native construction at first use, checks every constructor argument, object identity, durable omission enqueue and real bounded step/restart convergence on historical source rows with absent time.                               |
| Default worker            | `startWorker(config)` registers one Semantic module in the live list and owns the DBOS lifecycle. Subject pages and Book Cards share the native Access root of this worker. The dependency Relay receives its pool and clock.                                                                                                                                   | `subject-page-default-composition.test.ts` decorates the real default module list and delegates registration, factories, services and the DBOS lifecycle. It checks publication and Book Card Access against the worker root, waits for a historical subject to converge and observes shutdown of the started Semantic services.                                                        |

The default worker fixture also checks both trusted definition notices, the committed original and exact
SDK input for a one-home canonical generation continuation, and the absence of SDK runs for the four
[native maintenance tasks](runtime.md#worker-lifecycle).

Twelve independent native targets and ten imported fence homes exceeding the
witness budget stay in the original native/full API coverage. The direct Relay
file proves durable event binding and late delivery; it does not certify the
entire sitemap, foreign catch-up surface or mounting. Current original-subject,
target and tuple gates remain authoritative during lag. Finite eventual
convergence does not promise exact immediate foreign completeness.
