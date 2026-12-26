# Book continuations and generation replacement

[Kernel Search](../README.md)

Keep the visitor’s original physical selection through replacement. [Reader lifetime](book-readers.md#rank-receiver-lifetime-and-replacement) governs the host and grant.

## Complete Book continuations

[Discovery](../discovery-query.md#request-ordering-and-currentness) fixes membership and score order
at the exhaustive opening. Authenticate the principal and request before dispatch. Replay the complete
[stock execution](../stock-book-rank-window.ts) or [prepared segments](../book-rank-window.ts) under the
original observation and expiry. A roster member opening page one still checks current index membership.
An authenticated continuation needs no new engine comparison against unrelated pending or settled copies.

The [stock opener](../book-rank-window-reader.ts) reads the retained execution, direct keyword
identity and Source parent in one bounded statement. If direct identity cannot settle the
scope, reopen all three under repeatable read before following the general identity lookup.
Keep the separate closing transaction in both cases. The single statement saves transaction
setup and commit on direct openings. Sharing removes repeated rank and presentation reads
for overlapping sibling visits. [Capacity limits](../../../../../docs/development/performance/search-service.md)

The reader keeps at most 128 SHA-256 digests of validated Book request shapes.
Each digest covers the release, the complete canonical capture and both proposed JSON
values for the kind domain and ranked predicate. On a miss PostgreSQL decodes the
capture with the immutable `semantic.discovery_book_view_shape` function. Both values
must equal the native JSON before the reader can reuse that decoding. A miss or
eviction costs a new decode. The retained child must still match the exact request
bytes under the 1 MiB limit. Every independent opening checks the live Source
parent, keyword identity and publication guards. No title, rank or parent row
is retained by this optimization. [Shape and refusal cases](../../../test/search/book-rank-window-reader.test.ts)

The [protocol-zero ACK reader](../../../db/semantic/migrations/20261225185304_semantic_baseline.sql)
selects up to nine ordered keys from the pending-home index before retrieving
the complete receipts in the same statement. Selecting whole rows first can make
the planner visit every settled home to prove an empty pending set. A named
opening and its FINAL still query that set separately. Single-home reads, shared
subscriptions and explicit ACKs keep their own proofs.
[Receipt ordering and limits](../../../test/search/discovery-book-withdrawal-scope.test.ts)

On the same read-only snapshot as FINAL, check the original index UUID, allocation, restore lineage,
identity writers and four repair lanes. Each original lane tip must still lie between the current history
floor and tip. Probe one Discovery copy primary key per raw candidate, including previously consumed and
filtered candidates. Require the original source position, settlement, a live copy and a rank stamp at
or below that lane's opening tip. A same-version repair receives a new stamp. Missing evidence, a changed
original, custody loss or an unknown writer prevents disclosure. Keep current Source parent, identity,
privacy, Access, membership, presentation and capability checks. A pending owner can still refuse a page.

When a Book home moves between its opening and FINAL, the [anchor reader](../../semantic/search-candidate-page.ts)
can prove unchanged Book inputs across a complete same-epoch command suffix. In particular, a single
subjectless Subject page work notice can describe bootstrap, subject, fanout, dependency, owner or
delivery progress for that home. These steps maintain the separate page publication and its reverse
dependencies. They cannot certify ranking, disclosures, erasure receipts or canonical generation.
Require a current header for every requested Book and validate every envelope within the existing
64-event bound. A different home, unknown role, extra event or incomplete suffix prevents this
proof. [Projection and withdrawal controls](../../../test/semantic/public-filter-projection.test.ts)

An open locator schedule does not prove continuity. If the complete bounded suffix contains only
standalone locator schedules for sources at or before opening, the ordinary Book reader can take
one fresh native predicate observation after hydration. Read all original candidates in the affected
homes together, including rejected rows. Require the exact closing position and unchanged epoch,
and compare every value with the opening. Keep the current header, keyword, Access and withdrawal
checks. Mounted FINAL performs its full native content comparison on the closing snapshot before
accepting the advance. [Book search and withdrawal](../../../test/search/book-word-filter-http.test.ts)

The [HTTP case](../../../test/search/book-word-filter-http.test.ts) opens a cursor, publishes a matching
Book, then compares the new first search and old continuation. The [grant case](../../../test/search/book-rank-grant-custody.test.ts)
covers pending and settled copies beyond the old change budget, an original under repair and lost history.
Native execution and capacity under publication remain open.

## Physical allocation and privacy locks

An opt-in allocation after settled erasure records its attempt and restore lineage before the physical
create. The index metadata echoes that attempt so the worker can recover an exact lost create reply.
The allocated-to-populating transition can retain an untouched single-primary observation only for its
own attempt and a current erasure cut. The witness retains the native history, node, primary term and
checkpoint digest. Population can continue when the optional birth proof is unavailable. A recorded
birth still requires the full mixed population, relay, ownership and scoring-reader qualification before
any post-erasure grant can be issued.

Native privacy heads and live pending entries advance a persistent per-home revision in the owner transaction.
Account and Claim enqueues enter through the same pending table. Coverage admission takes the Terms lock and
then a short Privacy snapshot lock. Alias dispatch compares the retained revision while Privacy writers can
continue independently. If Privacy changes during the request or after a lost reply, native activation waits for
a fresh Home cut under the same locks and the same physical attempt. The old alias or the candidate alias can
then be reconciled exactly.

Replacement also reopens the exact named original bootstrap and its physical settlement. A receipt digest
binds the observation, execution, acknowledgement and terminal Source root. Before native settlement, Search
tries the registration’s receiver lock after Terms and Privacy. Dirty-home updates, baseline changes, receiver
acknowledgements, preparation/bootstrap changes and observation or registration retirement participate in that
registration's lock. The original Home baseline must also match the active owner epoch for each of the 4096
homes. The receipt binds the current Core topology generation, native Source configuration and the target’s
retained-copy revision. After the receiver lock, publication takes the target’s native copy-admission lock
and short row-share locks on the topology, definition, Source and target records. A changed receipt must qualify
the same physical attempt again.

A managed replacement uses the candidate’s native physical-generation writer lock during alias transport
and settlement. Native copy intents and identity receiving reservations must settle first. The retained
receipt binds the target’s writer revisions, so a later write must qualify the same attempt again. Native
settlement takes predecessor custody before candidate custody. The first install still uses its original
activation path.

Native Discovery repair also retains the exact shard-checkpoint digest it verified with its final refresh.
`KERNEL_SEARCH_DISCOVERY_SHARD_CHECKPOINT=1` enables the staged check for Coverage-bound replacements.
The publisher reads current shard history under physical custody before switching the alias and again before
native settlement. It observes the Engine before taking the short Privacy and receiver locks. A stale or
older unstamped cut can resume only the same original bootstrap through the existing repair scheduler after
publisher locks release. An unavailable shard observation keeps the attempt pending.

The installed mixed Home preparation uses the original per-home acknowledgements. Subject's compact
receiver manifest is a separate authority. Discovery checks all 4096 receiver rows against their original
baseline, Semantic enrollment, creation checkpoint and current owner. Each acknowledgement names the
same observation, execution and settlement. The retained repair evidence revision also contributes to the
receipt. In the staged check, a replaced page or effect requires the original repair to verify again, even
if the shard checkpoint is unchanged. First install and the optional Coverage gate keep their current
rollout behavior.

## Reconciliation before activation

A live Account privacy interval blocks all mixed attachments. Ordinary readers preserve their settled
original until Source completes fanout. The receiver can then distinguish an enrollment that already
included the Account change from one needing a new baseline. Background reconciliation still advances
a stale original through its own native proof.

The installed Semantic Source binding and Source key-page adapters supply the default worker's population,
completion and current-definition reads. Composition does not certify native readiness or receiving acceptance;
those outcomes still require the real worker journeys below.

Installed preparation retains the same admitted native locator when Semantic reports `metadata_missing`;
the frontier cannot advance until Semantic supplies its projection or reduction proof. Search
does not infer readiness from a completed scheduling attempt, engine contents or hydrated rows.

The all-home epoch/position digest binds reconciliation evidence to its Source revision. It complements
the actual default-worker convergence, generation-switch and current public-rating receiving assertions; by itself
it certifies none of those outcomes and is not a readiness or switch criterion. The receiving oracle compares the
4096 native key-page homes with the current partition-head vector before reporting coverage. Recovery consumes the
existing native publication job and released analyzer/calendar metadata; native Source observations, original
drain and completion remain Source-owned prerequisites, including retirement after readers drain. Activation
preserves the entire released mapping metadata on write and exact readback after an ambiguous response. No readiness
flag or equal-count comparison replaces the complete native identity/body/version and engine-extra reconciliation.
The default-worker receiving suite uses the native job and final home pass instead of legacy coverage certificates.
Recovery and growth measurements must name the same Source revision.

The existing real outcome driver now binds the actual trusted public runtime through the completed Kernel Access
hook and enqueues its admitted repair locators through the real WorkClient. Its default worker rebuild selects
native publication. The focused `default-public-runtime.test.ts` retains the finite preparation, sparse privacy-lag,
full/exhausted pages and generation-recovery case and adds a prefix/current-summary/privacy-repair journey.
Exercise this path with native readers before claiming the installation is ready.
