# Generation publication and scheduled writes

[Kernel Search](../README.md)

Verify the original allocation, all writers and the complete published population before changing the read alias.

## Bounded generation publication

Search owns the typed Semantic source port; composition binds Semantic's public producers, and Search publication, writer admission and discovery share one original-job completion reader through that application boundary.
`composition/search-native.ts` binds the Semantic public-filter source and binding factory, source key pages, identity
mapping read, release reads and `subjectSource`; `runtime-defaults.ts` installs the port before server and worker
consumers are constructed.

Publication pins the original job, bootstrap, queried observation and execution on the generation row
and encodes that proof with tagged scalar, bigint and undefined meaning. Resume and activation reuse that tuple.

`createSearchSourcePublicationApplication` in `source-publication-application.ts` is the normal worker/CLI
composition. `public-runtime.ts` creates one Semantic binding and shares it with generation and discovery operations;
the application binds the original-job completion reader from that same binding to the extended **same native
ordinary writer**, and constructs `createSearchGenerationPublication` with that reader and the public source key
pages. The low-level generation operation remains in `generation-publication.ts`; its configuration is
`{pool, search, source, sourceKeys, binding, readPublicationCompletion, clock, meaning, writerGuard, registry?}`.
`writerGuard` is the `SearchWriterPublicationGuard` used by ordinary writes and generation admission.
The optional registry pins the actual mixed Accounts/Subject producers and registered kinds. The four methods
are `prepare(consumer, context)`, `step(job, context)`, `activate(job, context)` and draining `close()`; close
never closes supplied resources. A job contains only `{consumer, job}` and resolves retained native work.
It carries no permission, completion assertion, key list or caller frontier.

An imported Subject can predate all retained creation events. During an unfenced inventory pass, wait for
the generation's relay to reach the exact owner epoch and position before recovering a missing copy.
[The inventory probe](../writer-guard-inventory.sql) checks only the originals on this page. A dispatched
writer keeps its normal receipt recovery. An absent, cancelled or still enrolled writer goes through
ordinary relay enrollment, including the replacement age and token checks. A successful write advances
the owner. Reopen the home and recheck the actual Source and engine copies before advancing its cursor.
Neither the checkpoint nor a successful dispatch supplies publication evidence on its own.

Preparation adopts existing physical generation metadata and immutable native custody. Every adoption checks
physical name/UUID, the discovery incarnation and registry, consumer/projection generation, meaning and native
Source definition/configuration. Native Source key pages provide explicit completeness, epoch and position;
Account pages preserve handleless rows. Each step advances one retained key frontier or a bounded set of validation
homes. Mixed Discovery compares at most 50 homes per step. Subject normally compares up to 256 homes before fencing.
When the first cold pass observes the exact original Source enrollment seal, a single locked turn may compare up to four
contiguous slices of at most 256 homes each on the same input and byte allowance. It reserves the trailing target checks
and checkpoint, stops admitting slices as the deadline approaches, and checks the native target before saving the
verified frontier. A lost checkpoint can repeat work. The seal is a scheduling hint for that turn. Activation still
owns Source adoption and the publication pin. The held pass can use the remaining preparation input allowance for
exact home comparisons after rechecking the held fence and original Source completion. Ordinary keys use the existing
writer; mixed keys use `createDiscoveryProjection`, its permanent keyed
deletion high water and native copy inventory. `nativeGenerationActions` supplies native keyed expectations.
A refreshed physical PIT/composite traversal also examines engine-only keys. Ordinary Subject buckets use
`(partition, id)` order so one native read can verify nearby keys. The first request covers the full PIT.
With a native cursor, the next request may seek the eight homes starting at its partition. An empty range or
a range without a continuation requires repeating the same cursor over the full PIT. This keeps sparse suffixes
and misplaced documents visible. Only the unbounded traversal can prove exhaustion by omitting `after_key`.
Mixed keys keep their existing `(id, owner, kind)` order. Keyed search-visible identities and exact external versions
must match native observations. Ordinary expectations use the actual writer's supplied native Source/listing,
including foreign fences, ratings and counts, and the native retained copy's settled external version.
Both ordinary and mixed comparisons check the complete projected body. Source census and query totals cannot
certify reconciliation. A native repair invalidates the affected home's witness before replay. An ordinary
Subject engine page interrupted by a changed home re-enumerates that home's native keys from the beginning
and resumes the retained engine page. An unfenced turn can finish that replay inline when a complete current
Source home page matches the engine group exactly and the settled writer versions and bodies are visible.
That check uses one lookahead key and charges the existing page meter. The shared first pass records the
complete Source page's own position. A later same-epoch command still owes validation at its new position.
If a subsequent home needs replay, Search can retain the verified prefix by reopening the same PIT and
matching its ordered keys and multiplicities through an engine-issued composite cursor. An owner move or
pending identity invalidates the affected home, and physical recreation invalidates the entire old job. An
unfenced Subject reconciliation turn can advance that candidate's retained Source enrollment with the
remaining input budget. It records only native home receipts.
Physical observation, materialization, and original repair still begin after reconciliation in activation.

For the unfiltered Subject generation, materialize one native window of at most 100 candidates at a time.
Reconciliation already checked the projected bodies. The retained segment needs the original and terminal
keys. Before retaining a direct pair, require current anonymous visibility, a complete owner observation
for every requested original, and matching partition, security revision and release. Charge the identity
read against the same input allowance. A redirect or incomplete owner observation takes the normal
projection path. Resume an existing signed projection at its exact raw ordinal. Never use this shortcut
for a filtered query, mixed result, candidate admission or the independent repair and activation passes.
[Empty Book projections](../../semantic/public-filter-coverage-baseline.md#empty-book-projections)
describes the separate evidence required to advance the original repair.

Activation first obtains the ordinary producer's durable publication fence and advances its native all-enrolled
writer/uncertain-first-apply/retained-copy drain. A second finite pass compares under that continuously held
barrier. For a cold shared Subject job with a committed receiver manifest, the drained writer may fund a
bounded physical comparison under the same fence. A sparse cut charges 44 authority inputs, including
the 16 physical writer revisions and four global vectors of four rows each. Reserve two inputs
for each raw Subject key and its owner, including one lookahead. A larger comparison can reserve
its closing cut on the subsequent intent turn. Source must return complete pages for their homes.
The ordinary writer supplies current actions, bodies and external versions. Search refreshes
the physical UUID and verifies every visible action and the exact document count. The shard
checkpoints, occupied home heads, placement, receiver and writer clocks must match across that work. A larger
population or a physical mismatch continues on the paged pass. An inconclusive read or changed cut retains the
fence for one more bounded comparison. Activation rechecks the original Source completion and drain on that
turn. A second inconclusive comparison resumes the paged pass. Activation rechecks the retained digest against
the live fence before alias intent, switch and confirmation. If the alias is still absent and that digest has moved,
a funded activation can refresh it by repeating the complete sparse comparison on the original drained fence.
A separate offer verifies Source and the new digest before switching. Another crossing resumes the paged proof on
the same fence. When a command advances an occupied home during a paged engine comparison, Search replays that
home and resumes the same PIT if the fenced owner epoch still matches. Source evidence comes from
`readNativePublicFilterPublicationCompletion` for the original persisted job/bootstrap/observation/execution. The existing native preparation and repair owner retains that tuple before
dispatch or adoption, and resumes the same repair after restart. Changed-since-start remains a disclosure fact;
verified original repair, current ACK, independent settlement and no pending or unresolved homes still gate
maintenance completion. Missing custody, routing, Source or native
barrier evidence returns typed unready; no observation readiness is minted here. Old PIT/prepared observations
remain bound to their own exact physical target and definition.

Publication persists fencing intent before requesting the gate and alias intent with the prior target and UUID
before switching. Alias intent resumes on a fresh turn. The held Subject intent sets calendar readiness for the
exact physical UUID. Cold alias absence comes from the native generation inventory. Existing aliases and switches
or rollbacks require exact alias readback. Each fence check revalidates the original Source proof. Separate current
checks bracket the switch. A lost fence response resumes the same producer/job, and only exact readback settles
a lost alias response. A Source change during adoption recovers outstanding intent. Active metadata commits
before fence release. Release clears the live fence token and retains the completed pass on the active job.
Restart invalidates that pass. Abort restores only the exact retained intent under that fence.
Existing generation allocation, live-three-generation quota and activation expiry remain owned
by the native generation implementations; this port neither allocates a parallel registry nor launches a worker.
Discovery allocation obtains the historical high water with the primary key's descending full-key LIMIT 1 and the live set through `discovery_generation_live` with LIMIT 4; a fourth live row or unsafe integer exhaustion is unavailable before inserts.

Mixed discovery generations use a 100 ms refresh interval. On relay installation, Search reads the physical
index setting and upgrades the former 1 s allocation default. Readback confirms the setting after a lost
acknowledgement. Other configured intervals are retained. Ordinary, nonempty projection batches prove every native key belongs to
one home. They take that physical generation/home's exclusive session lock before taking the generation lock
in shared mode. Distinct homes can wait for the same refresh concurrently. Same-home writes serialize from
copy intent through visible bulk, copy settlement and the final UUID/incarnation readback. The exact global
lock remains exclusive for erasure, retirement, publication, repair and receiving. A queued global operation
drains existing shared writers before subsequently admitted homes can send. A failed lock response retires
the session, releasing any locks the native server acquired.

The writer checks the copy high water and retains the exact pending intent in one native statement under
that custody. A refused statement returns the existing position, revision and deletion or settlement state
for the normal replay decision. A settled replay still needs the identical visible winner.

### Creation in a shared log

The [scheduled indexer](../indexer.ts) can split a validated batch of
distinct creations from the same home. Each original must have its own
created event first. Only its Link and Page dependency changes may share
that envelope. Known single-event writer, projected Link and Page work
receipts are inert here. An edit, repeated original, foreign home, erasure,
unrecognized payload or mixed work keeps the full ordinary path.

Subject commits a leading receipt interval first. It must observe the exact
birth immediately after its own checkpoint. Trailing receipts stay with
that birth through the next boundary, including on interrupted enrollment.
Admission binds a one-use observation to the writer, home, original and
last required position. The database rechecks the pending birth slots.
Source must cover the **end** of the interval even when the reservation
belongs to its first envelope. Discovery can include leading receipts with
the first creation. Neither consumer advances through another original
on that grant. The [native tests](../../../test/search/subject-guard-drain.test.ts)
check two originals behind a marker and independent recovery after dispatch.

### Scheduled Book dispatch

The scheduled relay can nominate one original Book per home for a common physical dispatch.
A maintenance position in the same captured batch does not require another Book. A second
changed Subject, credit fanout, another owner, repair or a separate generation uses its own
ordinary work. Each projection checks the scheduled pool, the dispatch owner and the nominated
home. The single indexed Book must match the original ID. Only finished Source, listing, sort
and analysis work can enter the dispatch. A skipped nominee never holds a place.

The first ready Book on an idle relay starts the dispatch on the next immediate turn. Under
continuous load, collect until 50 ms after the previous group sealed. Close early at eight
distinct homes or 256 KiB of serialized bulk records, including alias metadata and newlines.
A repeated home or a record that would overflow starts another group. A single record above
64 KiB keeps ordinary admission. Even a lone eligible Book can use the first-intent statement.
During a timed gather the leader and its peers return their active grants and keep their ordinary
home admissions. The leader must resume before acquiring any PostgreSQL session or writer
custody. Peers also resume before acting on their results. Only the subsequent visibility wait
can borrow the existing additional home budget. A sealed group survives delayed readmission.

The writer tries the exact home locks before taking shared generation custody. An unavailable
home retains independent admission and contributes no intent or write to the group. A failed
generation try-lock releases all acquired homes. One serving copy, a matching alias and an
unchanged UUID and incarnation are required. A competing prior copy still needs its own
high-water and replay proof. Each member retains its own attempt. A valid partial reply
settles only confirmed winners after refresh and readback. An ambiguous reply leaves the
original attempts and checkpoints pending. [Interruption and recovery](../../../test/search/discovery-bulk-interruption.test.ts)
exercise replacement replay with both Books live and with a withdrawal between apply and recovery.

The [scheduled dispatch case](../../../test/search/discovery-book-birth-dispatch.test.ts) holds
one of three home locks. The other two dispatch together, including a home whose birth is
followed by a writer notice. The held home gets an independent send after release. All three
must prove their exact checkpoints and visible versions.

The same case then drains 32 durable Books on distinct homes through the real scheduled relay
with eight transport and eight parked visibility admissions. The Books include a shared
keyword, a word count of 100,000 and distinct English titles. B run `mxnye8q9-db37367a`
sent groups of 8, 4, 4, 4, 3, 5, 3 and 1, or 0.25 bulk requests per Book. Six explicit
refreshes and 439 metered SQL submissions included 16 intent statements counting individual
fallbacks and six settlement statements. Each physical version, sequence and primary term
matched the retained allocation and receipt. The test also checked the analyzed term evidence
and original checkpoint in the same epoch. The fixed backlog starts from committed originals.
A live mixed offer must separately count eligibility, dispatch widths, time to both checkpoints,
and pending work after the offer stops.

## Writer custody and verification

The ordinary writer owns native admission, dispatch, uncertainty and settlement. Generation publication and
erasure share one target fence. A registration replay may confirm the exact stored definition and incarnation while
the fence is held. Creating registrations, observations, prepared rows, segments, reader references or new writer
custody requires open admission. Writer commands lock the target revision row in addition to the advisory lock so a
Serializable snapshot taken before a committed fence transition retries before it can admit a writer.

The drain seeks the next occupied home through target-leading writer and registration-target indexes. A held fence
prevents new occupied homes, and the retained fence revision guards every advance. Within an occupied home each
step examines a bounded writer page and its retained-copy custody. A direct drain admits 32 writers. A funded
publication can inspect up to 256 in one home, deducting the target seeks, earlier pages and a lookahead from
the same input allowance. A split resumes in the same home. It cancels undispatched enrollment and waits
for dispatched uncertainty and remaining readers. Publication still requires its original Semantic completion.
Erasure resolves its own retained physical-home job and independent all-home terminal proof. An elapsed deadline
cannot satisfy either requirement.

Search accepts generation-publication completion only from Semantic's delivered original native
Source completion for the persisted job and cut. Consumer checkpoints, counts, Account-erasure barriers and
elapsed time do not satisfy the fence. The ordinary writer resolves that actual reader before reporting drained
or held. Its original prepared proof payload is emptied only after original readers release, while immutable
proof metadata remains available for replay. Every other retained copy and dispatched writer still blocks the
drain. Preparation retires its temporary materialization observation through the existing finite custody
cleanup, retaining its locator until removal so a restart resumes child-before-parent retirement.
When recovery pins an observation, require its own build and generation at the requested coverage.
A missing coverage can still be pending. A conflicting build at that coverage is a binding failure.
An unpinned recovery must find a unique match. Direct rows can bind only to the identical active
direct materialization. A segmented build's empty header never proves the contents of its segments.

The publication's prepared observation remains until explicit custody retirement, independently of serving
lease expiry. Draining removes legacy prepared payloads or deletes new segment rows in batches of at most 100,
then clears their parent counters and cursor; new consumer control rows retain no candidate or owner arrays.
The existing prepared `erasing` state prevents a new reader from enrolling on that drained proof even after
the publication gate releases; original admitted readers drain before that transition.
Reconciliation retries preserve the original Source tuple and the retained alias intent.
Current Source changes during drain release the fence for ordinary repair. An interrupted alias intent
first recovers that exact native admission fence before rollback; Source completion is still required for
publication, while a pending Source cannot strand the safe abort behind its own completion check.

Cost: pages admit 50 native inputs, preserve the lower owner 100/256-key limits and meter public-filter costs;
native generation preparation/repair shares one maintenance meter whose point and row multipliers apply to
examined input keys, as in Source's maintenance-step bound, rather than serving candidates. Serving retains
its candidate-based bound. Both retain the 1000-input and 4 MiB ceilings without resetting between owners.
Bound Subject publication admits up to 128 homes per native Source scan or creation-window page. The original
projection limit and retained page sizes still govern projection and replay. A publication turn can receive up
to four pages with the same meter and deadline, saving each verified successor before asking for another.
The next turn verifies the closed Search settlement before Source can acknowledge coverage.
Steps retain a scalar frontier. Subject reconciliation validates up to 256 saved native home heads in one
statement snapshot per step. After engine traversal, Search can refresh that pass's position witness for an
empty home with the same active epoch and no retained writer row for this physical target. The unfenced pass
can also recheck a bounded writer-bearing home after a generic position advance. It requires the same epoch,
writer settlements already covered by the saved position, a complete current Source page and exact physical
home equality down to each document and external version. The physical check includes a lookahead for extras.
The saved position advances only while the new home position still matches. Changed epochs, moving writers and
homes without this complete proof replay their native key work.

The publisher's own fence commands advance home zero even when no Subject changes. A drained
protocol-zero Subject publication can retain its verified engine cut when the gate records every
position from the saved home to its current head. The gate must still belong to the same job,
consumer, physical target, incarnation, owner epoch and fence. This costs one gate read within
the validation budget. Any intervening command, including retained-copy cleanup, breaks the run
and requires the ordinary home check. Source, the physical cut and the held fence remain subject
to their final checks before publication.

An ID-ordered engine page can split one occupied home. The first unfenced protocol-zero
pass can retain its PIT cursor across a same-epoch advance when the entire current home
fits the remaining preparation budget. All page members must occur in the complete
Source roster. A split requires the full settled writer and physical home checks,
including the extra-document lookahead. The Source position must equal both live
home observations. The later all-home validation and activation fences remain mandatory.
Mixed discovery still checks its Account-owner witnesses. Durable progress dispatches
the next preparation step immediately. A step waiting for a dependency or in-flight writer backs off. Source
enumeration runs only in generation maintenance. Publication adopts an unfiltered full-population definition; a narrowed
query observation cannot provide generation-wide Source coverage. Expired enumeration PITs restart their finite
engine pass without reusing an old frontier. After a complete occupied Subject page, the job seeks the next
visible home and records the intervening active owners in one statement snapshot. A missing owner or a
regression in that fenced pass prevents the cursor from advancing. New native outcomes cover incomplete population/barrier refusal, physical
recreation and lost alias response recovery; existing generation growth bounds remain applicable.
