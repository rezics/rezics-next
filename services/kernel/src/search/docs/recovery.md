# Page recovery, suggestions and retained queries

[Kernel Search](../README.md)

Preserve the executed observation and the consumed prefix. A short or filtered engine response alone cannot prove a useful last page.

## Useful-page iteration and native recovery handoff

`collectRetainedUsefulPage` consumes the native consumer's required retained raw window. Its
`positions` align with filtered hits; `examined` charges every raw duplicate, reject and unused
lookahead. A filled page consumes through the last used position plus one. An unfilled page
consumes all examined positions. Only `consumed === examined && exhausted` proves native EOF;
returned length, totals and repair settlement cannot establish it. An empty filtered window can
still retain raw progress. Refill sends only `{execution, consumed, size}` to the native producer,
which derives keys from retained execution state and preserves unconsumed suffixes.
The first window of a new page also supplies the signed parent spend for
[indexed Book character bands](cost-filters.md#book-character-bands),
[scored literals](cost-filters.md#scored-book-literals), [name-ordered Type lists](#catalogue-continuation)
and [retained scoped prefixes](#prefix-suggestions).
The native plan must match the continuation kind and the last finished page.

Only the current mixed execution may advance a signed cursor. A stale or competing continuation
releases its own reference and cannot close the accepted reader. Restore the exact work under
the observation lock before planning the page. Generic restore charges one keyed lock read
(one point and two keys) and the transaction boundaries when it needs a separate transaction.
The transactional Book path already holds the lock. Keep every paid reservation and uncertain
dispatch charged. [Concurrent and delayed requests](../../../test/search/mixed-discovery.test.ts)
exercise both sides of the page claim.

Direct reads share three rounds and `min(600, 6s+3)` candidates, prepared reads two and `2s+2`.
With `d` slots left request `2d+1`, or `6d+1` on a fresh ID PIT's third read. Cap at the remaining
budget and `min(200, 2s+1)` for public `pageSize` s. Charge rejects, unused suffixes and both
rating phases across requests. Native operation, SQL, point and byte ceilings still apply.

For an anonymous, unscoped Book preview with explicit name order, descriptions, one language
and at most 20 slots, the first direct PIT window on each page can resolve the first `s+1`
identity mappings, including the lookahead. All hits must pass disclosure in order with distinct IDs.
Both current observations must prove the same prefix of self mappings. A redirect or missing source
widens the lookup to the original window on that snapshot, so a later terminal remains reachable.
Sparse disclosure, duplicates, subsequent refills and prepared observations use the full mapping path.
All raw positions still count. Unused rows stay behind the signed frontier and the native final
still covers the execution. Only a cursor-free opening may request optional topic facts.

A Search listener starts one optional identity observation with a 500 ms budget while it boots.
Only the Semantic reader's birth vector and its snapshot can carry forward on that pool.
Startup never waits for the result. Every request still observes the current identity twice.

Segmented Discovery preparation preserves every rejected raw ordinal and removes readable output
ordinals only for candidates the current public catalogue predicate proves false. Thus the prepared tagged-work serving
ceiling still counts output candidates and is not raised; sparse qualifier decoys consume finite build
progress without consuming the later page's 600-row serving allowance. This candidate subset never
authorizes disclosure: current Access, concept membership, identity, source, release, generation and
whole-query gates run through their existing serving paths.

`public-runtime.ts` orchestrates actual capture/query/repair/status methods. Default composition
binds prepared capture through the native factory, so a sparse page retry observes actual
preparation rather than reserving another direct allowance. The standalone orchestration also
defaults to prepared capture; a trusted direct planner can select PIT. Admission and finite
preparation belong to the actual producer.
A preparing capture delivers its actual repair locator through the host's existing durable
preparation store, or advances one bounded native step when used without that delivery port.
Sparse allowance exhaustion requests actual prepared capture and delivers its native job, discarding partial
page values. Neither settlement nor the existence of that job produces ready output. Only a
subsequent captured observation and successful query can do so. Native retention owns quota,
24-hour idle expiry, replay and progress; there is no service-local result/job store.

The service seals actual observation, execution/consumed locator, native repair locator and
last public tuple inside the existing confidential request/principal/language-bound cursor.
Rating continuation also retains and compares its Global question/population/prior context.
The public envelope remains count-free. Expired tokens, changed generations and lost retained
observations require restart; temporary dependency loss preserves the token for retry.

Summary completion runs inside `search` before exact-execution `readStatus` calls. Every batch,
including zero-hit executions, must pass final native status after all response source work.
Native end evidence never authorizes disclosure. Exhausted observations close only after final
status; filled observations remain with the native owner for continuation and expiry.

Default server construction uses the existing registered runtime composition. Retained
continuations resume the current Subject factory without recapturing the observation or resetting its
allowance. Request close releases only the request handle; filled observations remain with that
factory until exhaustion, replacement or shutdown. The current producer module is explicitly provisional and returns unavailable until
native mechanics land. Historical isolated services omitting the runtime retain their existing
query fixtures and collector. Those fixtures and the pure orchestration cases supply no
native/default-worker preparation or privacy evidence. No Source mirror, matcher or storage
writer is introduced by this orchestration.

## Catalogue continuation

An ordinary public Book, Series or Edition Type list with the installed physical name order uses
one PIT across pages. The [catalogue continuation](../subject-catalogue-resume.sql) verifies the
last finished charge, rounds, ceiling and consumption under the observation lock. Recheck each
unused suffix under the next page's own bound of three windows and `min(600, 6s + 3)` raw
candidates for `s` slots. Every 20-slot page of a dense list reads up to 41 candidates.
For [1,061 tied and distinct Books](../../../test/search/subject-literal-pages.test.ts), page four
should start at 61 and page 54 should return only the last Book. A replay cannot supersede the latest execution.

## Grouped title continuation

A mixed literal may nominate one Work per Edition. Charge one bounded
[indexed probe](../public-filter-literal-titles.sql) per distinct missing Work, up to the current
window size, with three admission points for the observation, reference and seal. Recheck the returned
nominations and their current links separately. Each turn spends at most two ranked seeks and
`2s + 2` ranked candidates including at most `s − 1` reloaded survivors. For 20 slots and 23
suppressed Editions among the first 41, the first turn checks 42 and retains 19 locators.
The next turn reloads those 19 and seeks from position 43. A full run of suppressed Editions
can advance 42 positions per turn without keeping their payloads. Work stays linear in traversed
candidates for a fixed page size, plus indexed probes. The [checkpoint](../subject-page-progress.ts)
costs one indexed request lookup, one comparison and update on FINAL and up to three bounded home
reads per turn. Each checks at most one epoch and position per contributing home, capped at 4,096.
A moving home may use one [complete event suffix](../../events/log.ts) per comparison, with
64 envelopes shared across all homes. Only independent Subject page publication progress qualifies.
Store at most 256 KiB on the same expiring observation. No public cursor advances until the useful
page fills or the sealed order proves exhaustion.

## Prefix suggestions

`PublicSuggestionCaptureInput` adds the canonical `{purpose:'suggest', prefix, size, generation?, catalogueTypes?, pageSize?,
filterDocument:undefined, text:undefined}` variant to `PublicCanonicalCaptureInput`, retained by custody and
resolved by `PublicFilterNativeSource.resolvePublicFilterDefinition`. Prefix is a distinct semantic input;
it is never coerced to a term/phrase or accepted as caller DSL. Source derives the full prefix, excluded,
order and name dependencies from that variant. Bounds retain the existing 1–64 Unicode scalars/128 UTF-16
units and 1–50 native candidates. The public route retains at most ten results. Scoped requests use
up to 21 candidates per window. The [mandatory Type input](../public-suggestion-input.ts)
applies before ranking in both scoped readers and remains subject to current disclosure.
An admitted [residual predicate](../scoped-suggestion.md) uses the retained reader. Its private
page size funds at most three engine searches per request including any keyed reload.
[Expiry](../discovery-window-due.sql) drains adopted Subject and mixed Discovery windows through
the same indexed deadline and exact registration, Source binding and original PIT ownership checks.
`createPublicSuggestionOperations` uses the same capture factory, native custody registry and Source binding.
An unscoped first window may instead bind the canonical prefix to the sealed native Subject population.
The request brackets the unchanged bool-prefix ranking with primary shard history, checkpoints and
refresh observations, and binds every returned candidate to its own Source START. After current text,
Access and summary hydration, FINAL verifies original and canonical identities, current publication
and reduction coverage, including an empty window. This one-shot ranking has no cursor. A missing
publication or an unstable primary reader uses retained capture.
Both prefix checks use the current cross-home term reader when its contract covers the projection.
They preserve the distinction between an omitted language preference, which returns every label, and
an explicit preference list. Context hydration and its final currentness check remain independently owned.
Its PIT-only versioned `subjects-suggest-v2` template keeps the released v1 bool-prefix behavior and fields.
The template embeds its scalar `pit` parameter at `pit.id`. Supply that parameter as a JSON string literal
because the native Mustache serializer emits scalar values verbatim.
Actual engine completion, incarnation, retained plan, execution start and original/terminal own rows are checked.
The complete bounded native window is retained against that exact execution, observation and live lease before
final Source observation. Global v2 windows carry no refill permission because the template supplies no sort tuples;
the shared iterator rejects them as continuation boundaries. Own rows never substitute for missing window evidence.
Current disclosure and summary hydration precede the final execution-joined status. Neither totals nor an
arbitrary continuation are exposed. Missing native binding prepares or fails unavailable before engine execution.

## Public discovery handle

The default discovery factory also exports `open(principal, request, context)`, returning a
`RetainedDiscoveryRead`. Its one `search()` returns the projected page before the native terminal
observation. One positional `currentPrimaryCandidates(keys)` batch can check at most 160 original
mixed keys, retaining duplicates and rejecting foreign route/kind identities before owner I/O.
The initial owner snapshots supply their own revisions and are reused by the ordinary disclosure
checker. Unknown owners and failed reads reject the operation; they do not prove an empty page.
`finish()` waits for that batch and then completes the original native final. `close()` abandons
an unfinished operation and disposes its original observation. Final refusal, projection failure,
owner failure and deadline expiry retain the same cleanup path. Calls after finish/close are invalid.
The retained operation snapshots the admitted request, actor and absolute deadline. Caller mutation
cannot extend its lifetime. Expiry removes publication authority immediately but waits for an already
dispatched owner batch to settle before disposal. Finish checks the same deadline after that batch
and after the native final and cleanup, so a late callback cannot restore publication authority.
The existing public `search(principal, request, context)` composes open/search/finish/finally-close.
Native Home retains the same search through Content composition. Its one positional owner batch
rechecks only selected public keys from that page before the original final. The native final still
covers all examined rows. Content closes the retained read on failure and withholds the Discovery
lane when its final observation refuses.
During cold startup, the mixed-generation worker admits the default unfiltered Home root through
the same native enrollment and durable repair path. A page still requires active allocation, release,
and current owner evidence.

The worker also enrolls the dependencies of ranked Book text, direct tag membership and dimensionless
word count. Enrollment has one stable definition per target and release. Its fixed text, routed value
and range identify the dependency set. A visitor's request executes its own text, tag and bounds
against its own ranking view. Only a settled population with the matching dependency keys, allocation,
release and current source checkpoints can serve as its parent. An unresolved native statement on an
unrelated property can proceed to the keyed writer. Unresolved tag, count or lexical inputs retain
their repair requirement.

For eligible Book pages the Subject reader fetches the nominated keys' text, language and word count
in one database snapshot. The relation owner independently checks every requested tag. After that
lookup, one fresh key batch rechecks the home positions and subject identities. Hydration has its own
subsequent check. For a single Book kind spanning H homes this replaces up to two complete Source
reads per home with two page batches. The source limits, current release and filter shape determine
when the full reader is required. Cold publication, relevance scoring and browser refinement time
remain separate costs.

Factory shutdown drains those public calls and closes outstanding retained operations before its
runtime and work client.

Both private default-discovery read-only snapshots use `withBoundedReadOnlyTransaction` on the retained
request deadline; expiry maps to Search unavailable, and bounded cleanup retires late or uncertain clients.

Default Search returns its real runner before initial Subject inventory completes; the owned refresh and
relays carry a cancellable native-request lifetime, and stop aborts and drains that work. Worker service startup is
not Search readiness: the installed default producers and current native catalogue output remain the read gate.

Mixed Discovery generations sharing a Pool use one relay supervisor. Subject and Discovery supervisors each overlap up to 16 refresh-visible homes by default, bounded below the physical pool size when it exceeds one. A smaller configured demand caps Discovery further. A complete
replacement receiver/relay set is installed only after preparation, and pause, retirement and stop drain that owner.

Cost: retaining the operation adds no capture or root, and at most one owner snapshot per Subject
home or per 100-key Account chunk. The checker reuses these snapshots instead of repeating those
native reads. Hydration and resource witnesses remain additional work. These cardinality bounds
are not a complete eight-axis ordinary preparation declaration and do not establish the three-round
mixed Home bound. This internal request-bound lifecycle does not supply `SpaceScopeReads`, a
following-only root or the missing original/native capture provenance and funding operands.
The lifecycle unit regressions are authored; native population, factory, receiving and Home proof
remain separate acceptance obligations. The dedicated retained-lifetime regressions cover expiry
during successful and refused owner reads, delayed timer delivery, caller deadline mutation and
late native final completion.
