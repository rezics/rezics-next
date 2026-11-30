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

Migration `20261030090000_public_filter_custody.sql` creates `search.public_filter_target` keyed by
`(partition_no,physical_target)`, `public_filter_registration` by `(partition_no,id)`,
`public_filter_observation` by `(partition_no,observation)`, `public_filter_execution` by
`(partition_no,observation,id)` and `public_filter_reference` by `(partition_no,observation,token)`.
Registration IDs digest the consumer identity and native Source ID; the retained definition also has a
canonical digest. Tagged canonical encoding preserves undefined, arbitrary JSON objects and bigint losslessly.
Consumer, Source configuration, release identity, expanded input and compiler dependency keys cannot be overwritten.
An exact replay reads the active registration, current target incarnation and retained definition in one snapshot.
A missing or different binding enters the publication-fenced registration transaction.

Definitions admit releases through `RELEASE_LIMITS`: at most 1024 types, 4096 properties, 64 properties and 16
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

`openPit` retains a distinct logical observation for every capture. Pinned Subject and Discovery generations
can share one OpenSearch reader across queries, registrations and Kernel instances. Before creating a reusable
reader Search verifies the concrete index UUID, every shard copy's history and node, and agreement between
the maximum sequence number, local checkpoint and global checkpoint. It refreshes all copies, opens the
native PIT and verifies the same witness again. A write, relocation or replacement prevents joining that cut.
If a writer advances the same index while Search looks up a reusable reader, a fresh capture opens its own
PIT and verifies the generation. An incomplete replication witness also uses a dedicated reader. A shared reader's extra 30 seconds of native
keep-alive allow a later capture its full original lifetime. The physical locator stays internal.

Each attachment commits with its observation and covered cut. The physical row serializes attachment and
final release. Closing or erasing one observation detaches only its reference while another inventoried
observation owns the same reader. The last owner bars attachments and confirms native deletion of every
retained locator, including successors, before relinquishing its record. A crash during the final close leaves
the barrier and unconfirmed locators for replay. A crash between engine creation and durable retention leaves
a reader bounded by native expiry and the original opener's existing uncertain-claim recovery. Existing
observations continue to use their dedicated locators. Source disclosure, use leases, execution chains and
cursor authentication are independently checked for each logical observation.
`retainPrepared` commits an immutable prepared row set, build and bigint generation owned by a new observation;
it does not assert population completeness. Each observation stores its own covered cut. Executions append only
under a durable active use lease and retain the original start plus original/terminal rows. Exact retries are
idempotent; different values under the same execution ID reject. Observation-only reads return execution:null.

When a Subject continuation has spent its entire root allowance, its signed frontier can start a new prepared
observation with its own allowance and Source cut. The keyset and rating phase must match the cursor. If the
keyset changes the immutable read-definition ID, Source must resolve the original ID and prove the same source
partition, epoch, configuration, meaning, dependencies, predicate and ordering. The physical target, incarnation
and consumer generation must still match. A successor cannot change the original observation or its cut.

New public-filter generations use `public_filter_preparation_segment` under the exact
`(partition_no,registration,build,generation)` key. Each `appendPreparationSegment` transaction checks the expected
raw/output counts and Source cursor, inserts at most 100 raw candidates with their already-checked owner witnesses,
and advances the parent counts, cursor and exhaustion bit under one row lock. Exact retries compare the bounded raw
ordinal range; a changed retry or stale frontier is refused. New `consumer_work` rows contain only the build locator
and bounded control state. A foreground capture retains its prepared observation in the terminal append transaction
under the same copy admission and build lock. An exact retry recovers that observation with its original covered cut.
After the consumer's native Source disclosure succeeds, `completePreparationBuild` verifies contiguous raw and output ordinals before opening
the build for reads. `readPreparedWindow` locks the exact live observation and its use token and reads the indexed
output window in one statement. Expired or mismatched observations and references cannot return hit payloads.
Existing legacy rows keep their original reader. Observation and registration erasure delete segment rows in bounded batches under the existing custody barriers before clearing their parent cursor and counts.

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
The native Source binding can adopt that logical receipt in the same transaction. The opener checks the
serving target before checkout and resolves the original Source cut and publication against the retained
observation on the checked-out connection. An external PIT creation requires its committed opening grant.
For an admitted first page, Search can sample the native reader and inventory before it acquires its Source cut.
When this caller is elected to open a physical reader, Source consumes a one-use original identity and commits
the actual child and its opening grant together. A borrower samples the Source snapshot and position read-only against the certified parent, generation and registration.
After rechecking the replicated physical witness, it installs its own child with that original cut, revalidates
the parent and fences, and acquires its opening grant in the transaction that takes the logical reference.
Borrowers hold compatible shared locks on the physical reader while recording their independent references and
successor locators. Last-owner release takes the exclusive lock before counting surviving references.
If the final owner closes during attachment, the borrower's transaction rolls back. Independently scheduled
borrowers can make one funded physical open for that same Source cut within the original deadline.
Page reservation records the charged attempt and child even when the observation's work comparison fails.
The same transaction arms the native dispatch only after that comparison succeeds. A lost result retains the
original charge and dispatch state. Unchanged native PIT locators already belong to the current lease.
The first completed window returns an exact receipt from the rows it updates. It compares the
persisted execution payload, page tail, queried observation and covered Source cut before handing
candidates to a native population page. A subsequent independently scheduled window can commit the
same receipt and its observation-work comparison with that child. Losing the work comparison preserves
the paid result and withholds the new frontier. Replaying the completed child makes no change.
FINAL verifies all retained children at its own snapshot.

The retained engine window stores each JSON-only subtree under one value tag. Big integers and
explicit undefined values keep their typed tags. Continuation compares the bytes read from the
previous execution, so an open page can continue across either window encoding.

An exhausted public PIT page can fence its observation, release its final reader and schedule the exact
durable close job in the same transaction as its successful population FINAL. Cleanup starts after commit.
The worker recovers the close revision if the serving process exits. An exhausted page can hold one
already inventoried physical reader per target for the existing 30-second sharing window. Its logical
observation stays closed to readers. A new query captures its own Source cut, verifies the native replicated
witness and pays for its own logical reference and execution. A changed physical cut opens normally.
The elected original remains discoverable by erasure and publication fences until its usual confirmed close.

A native PIT page can commit its reference, plan, original population START and first execution reservation
together. A reference acquired at this boundary verifies the exact transferred work under the observation
lock. When the caller has already admitted that first window, the native opener can include those
operations in the transaction that retains and adopts the physical PIT. The reference reuses only the
publication lock held on that connection for that exact target. Standalone captures still return their
durable observation before a future query spends any of its allowance. The engine receives a search
only after commit. On the final window one page revision can consume
the exact prefix and seal its completed execution. The database checks the prefix against the tail's retained
raw count. Population FINAL shares the transaction after response and cursor construction. The population
statement gets a fresh READ COMMITTED snapshot and verifies every owner, publication and lease fence. Earlier
refills commit their prefix before any following dispatch. A rollback or uncertain commit withholds the page.
A continued result may release its own reference with its successful FINAL. It wakes a pending closer only after
that transaction commits and the original last-lease check succeeds. Exhausted observations retain their close
barrier. Composed catalogue reads keep their grouped native population transactions.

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
