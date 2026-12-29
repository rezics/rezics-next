# Retained public-filter custody

`createPublicFilterCustody(pool)` is the sole Search-owned durable definition, observation, execution and reference
registry. `readPublicFilterConsumerCustody(pool, {queried, execution?}, context)` joins the canonical observation
and only the requested execution. Source binding must resolve and independently revalidate native Source
configuration, meaning and definition before using this trusted producer boundary. A stored fixture definition
is never Source identity, current permission, population coverage, an ACK or public query admission.

The adjacent contract contains the actual callable declarations. Registration reads the physical index's native
settings, stores that UUID and rejects immutable definition rebindings. Observation locators encode their home
as `home:uuid`; every primary/foreign key starts with that home. Reads join only that home. A target row selects
the current physical UUID; replacing the native name then registering invalidates earlier registrations without
mutating their definitions, observations or executions. Lifecycle producers must register physical replacements.

The Search baseline creates `search.public_filter_target` keyed by
`(partition_no,physical_target)`, `public_filter_registration` by `(partition_no,id)`,
`public_filter_observation` by `(partition_no,observation)`, `public_filter_execution` by
`(partition_no,observation,id)` and `public_filter_reference` by `(partition_no,observation,token)`.
Registration IDs digest the consumer identity and native Source ID; the retained definition also has a
canonical digest. Tagged canonical encoding preserves undefined, arbitrary JSON objects and bigint losslessly.
Consumer, Source configuration, release identity, expanded input and compiler dependency keys cannot be overwritten.
An exact replay reads the active registration, current target incarnation and retained definition in one snapshot.
A missing or different binding enters the publication-fenced registration transaction.

Definitions use `RELEASE_LIMITS` to admit at most 1024 types, 4096 properties, 104 properties and 96
facets per type, and **4 MiB of JSON**. That is the release body alone, before capture, dependency keys or custody's
tagged encoding. Existing inline registrations remain readable within the **1 MiB** text ceiling. For an installed
release, custody retains the complete capture, configuration, meaning type, release digest and dependency keys, replacing only the
copied release body with `{authority:'semantic.readRelease',digest}`. The same semantic immutable release authority
retains every definition, including unused grammar, qualifiers, inherited types, saved filters and other meaning.
Every registration probes the published-release or registered-composite authority. An exact replay reads the active
registration and its current work by home and ID, matching the native target UUID, consumer and complete retained
definition. Publication fences permit that read. Cold enrollment, replacement and legacy inline conversion take
the target's publication admission lock. An unpublished definition may only use the bounded inline encoding.
Composites retain their original immutable parent and extension closure in the semantic authority.

**Selected owner proposal for the custody read contract:** `CustodyFound.definition` is
`CustodyRetainedDefinition`; its `meaning.release` is either the original inline `Release` or
`CustodyReleaseReference`. Registration still takes the original complete `CustodyDefinition`, validates its digest
and admits the full expanded filter against that release before native I/O. A reference is complete retained meaning
by immutable identity, never an abbreviated release to pass to `admitFilter` or Source as a `Release`. Consumers needing
the body use the existing semantic `readRelease` authority in their own bounded meaning-loading work. The shared
`PublicFilterProjectionMeaning` contract is unchanged; this custody return-shape proposal does not claim a new Source
export or grant. No current production read/write caller outside this module consumes the custody definition, and
custody is outside the generated HTTP client declaration closure.

A cold custody join returns the same bounded immutable reference and independently point-probes its authoritative
identity, without loading or expanding four MiB during a page. This includes lookup SQL, parameters and returned
metadata in custody cost. It returns `found`, never permanent preparation. The complete release is recoverable through
the existing immutable owner, not through a process cache. Native scenarios publish a near-four-MiB catalogue through
the ordinary authorized command, preserve the bundled grammar and use native additional released facets and
qualifiers. They charge registration, keyed joining and cold custody recovery, and separately inspect the original
authoritative body to prove complete meaning. Reading that full body is not hidden inside the page or claimed free.
Neither the one-MiB retained row ceiling nor the four-MiB whole-operation/page ceiling increases. No schema migration
is needed: old inline rows and the new tagged reference rows share the original bounded storage column.

`openPit` opens an actual engine PIT and verifies the native physical identity before and after opening.
The stock ranked opener in the Kernel CLI carries the exact Discovery name and UUID into the OpenSearch
Book PIT action. The native guard checks the actual shard index before creating each reader. It requires
all local shards and verifies the resulting PIT's encoded shard identity before returning a locator.
This replaces the first settings read. Custody still performs the independent post-open UUID read,
and the consumer still checks the canonical mapping before ranking. An uncertain open stays with
its original funded claim. The CLI uses the OpenSearch image built with the native Book plugin.
`retainPrepared` commits an immutable prepared row set, build and bigint generation owned by a new observation;
it does not assert population completeness. Each observation stores its own covered cut. Executions append only
under a durable active use lease and retain the original start plus original/terminal rows. Exact retries are
idempotent; different values under the same execution ID reject. Observation-only reads return execution:null.

`retainFacetPopulation` binds one unscoped statement property to the exact registered, prepared
Source cut. It only accepts the original active registration with its own bootstrap still attached.
The `facet` state has no raw or output ordinals, no cursor, no raw exhaustion claim and no publication job.
It cannot enter a hit window, append hit segments, publish a generation or open a PIT. The authoritative
[facet reader](docs/facets.md) enumerates active statement contributors separately. A text predicate uses
a separate PIT under the same predicate and dependency closure.

An unscoped Type facet carries `typeFacet: true` on its ordinary prepared Subject capture. The marker
is part of the canonical definition and registration. It keeps the ordinary hit window. The separate
text PIT, scoped facets and old unmarked registrations do not carry this purpose. Facet storage
matches the purpose and read definition before consuming the prepared observation.

Prepared Subject hits with a statement predicate, statement facets and Type facets can independently
repair the same Subject. Each keeps its own verified Source steps, writer receipt and covered cut.
A different settled repair can establish the current physical winner only for an identical indexed
document on the same consumer, incarnation, alias and home epoch.
The later Source version must reach the original completion, with a later enrollment and completion.
Custody checks both writes and their recorded winners, locks the current writer and reads back the
current indexed version and complete body. Absence cannot prove equivalence for a delete. Other
hit windows and catalogue publication keep their existing repair obligations.

The descriptor has a fixed 24-hour expiry. A retry returns the existing observation and deadline.
Reopening across requests keeps the bootstrap delivery key until retirement. Each page execution stores
the property, original population START and all contributor and target pairs including lookahead.
Semantic FINAL checks them against the same consumer, even when the pair list is empty. An authenticated
change retires only the affected observation. Missing coverage cannot prove a change.

Prepared hit generations use `public_filter_preparation_segment` under the exact
`(partition_no,registration,build,generation)` key. Each `appendPreparationSegment` transaction checks the expected
raw/output counts and Source cursor, inserts at most 100 raw candidates with their already-checked owner witnesses,
and advances the parent counts, cursor and exhaustion bit under one row lock. Exact retries compare the bounded raw
ordinal range; a changed retry or stale frontier is refused. New `consumer_work` rows contain only the build locator
and bounded control state, never accumulated hit or owner arrays. Book relevance capture retains its prepared
observation in the terminal append transaction under the same copy admission and build lock. A retry can recover
the observation through `retainPreparedSegments` using the original covered cut. After the consumer's native
Source disclosure succeeds, `completePreparationBuild` verifies contiguous raw and output ordinals before opening
the build for reads. `readPreparedWindow` then uses the output ordinal index for one bounded window and returns only hit
payloads. Existing legacy rows keep their original reader. Observation and registration erasure delete segment rows
in bounded batches under the existing custody barriers before clearing their parent cursor and counts.

Acquire precedes external engine work; release belongs in the producer's finally block. Leases expire at the
request deadline (at most five minutes) so process loss cannot permanently pin a PIT. Callers must enforce that
same deadline on external work. Close installs a durable admission barrier, drains existing leases and releases
only that observation's engine reference. After a committed release, one indexed active-maximum probe may signal
waiting factories in this process when the last active reference is gone. Signals only advance scheduling; close
always reads durable active references again, including when delivery of an actual old maximum was held across
the real last release. A signal never permits native deletion. Close performs at most three indexed maximum probes
and two timer waits per invocation. Timers fall back halfway through the remaining caller time and near the deadline
(with at most 100ms reserved for native close), or at the observed lease expiry if earlier. This also permits bounded
revalidation without a local signal, including another process's release. Exhausted work with a still-live lease
returns unavailable/deadline and leaves the barrier and PIT owned for retry. There is no background SQL polling,
listener connection or checkout retained during waits. All probes and rejected/expired work are charged. For one
owned PIT, even all three probes use at most nine SQL submissions; release uses two. Existing native PIT cleanup
batching, deadline enforcement and recovery remain in place. Renewal probes the existing PIT and CASes its revision and tuple;
confirmed native PIT loss closes admission only for that exact tuple and revision.
A finished, exhausted page may release its own lease in the same committed statement that closes admission.
The next native statement checks the last lease and reads at most 32 owned locators when the barrier has drained.
Physical deletion still requires the engine response before custody records each release. On an ordinary serving
PIT, the physical opener retains the exact claim, observation and locator together under publication admission.
Page reservation records the charged attempt and child even when the observation's work comparison fails.
Only a successful comparison permits the separate engine dispatch.

For an independent native page in the same database, the plan and population START share one
bounded READ COMMITTED transaction. The closing seal and population FINAL share another.
Each population role sees its own statement snapshot. Owner callbacks and physical engine
checks finish outside these transactions. An engine window reserves its charge and compares
its original work before fencing its child for dispatch. A failed comparison leaves the paid
child unarmed. The engine call follows the committed fence.

Discovery persists each consumed prefix before dispatching a refill. For the last window a single
revision can seal the original completed child and record its consumed prefix. The page must be
open with the same tail and deadline, a missing prior prefix and no pending child. The transition
guard independently checks the child's retained raw count. Population FINAL observes the sealed
page after the response and cursor have been constructed.

Retirement and physical replacement never inherit retained coverage. No transaction spans engine I/O.
Factory disposal drains local calls; committed state survives recovery and supplied resources remain open.

The keyed joined read uses one SQL statement. Returned costs include SQL submissions, returned/affected rows,
encoded SQL/parameter/result bytes and engine requests, including failures and repeated drain work. Native plan
capture measures examined rows and blocks separately; counters do not claim returned rows equal examined rows.
This metadata must fit inside the consumer's existing whole-read budget; custody introduces no extra allowance.
Unknown custody remains pending for erasure/inventory. Complete coverage, all-role erasure, late-writer control,
Source permission, full consumer/default wiring and public disclosure remain their respective owners' work.

Native PIT locators are additionally retained in `public_filter_pit` keyed by `(partition_no,observation,id)`
(the ID digests the full engine locator). Both CAS winners and losers remain owned until the observation drains;
close releases exactly these locators in bounded batches. `public_filter_prepared`, keyed by
`(partition_no,registration,build,generation)`, rejects different row sets for the same immutable generation.
