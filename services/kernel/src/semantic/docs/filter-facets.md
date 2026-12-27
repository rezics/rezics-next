# Complete native facet population extension

[Kernel Semantic](../README.md) · [Filter source](../public-filter-source-contract.md)

The separate extension adopts the closed types in [facet-population-contract.ts](../facet-population-contract.ts),
also exported as types from `semantic/index.ts`. The selected module/export is
`semantic/facet-population.ts:createFacetPopulationSource(config: Parameters<PublicFilterSourceFactory>[0])`,
returning `{readFacetPopulationPage(request): Promise<FacetPopulationPage>}`. This declaration does not change
the three existing Source readers or establish callable availability.

`FacetPopulationRequest` carries `population`, opaque nullable `frontier`, `inputLimit` and
`capture: Extract<PrivacyReductionObservationRequest, {kind: 'population'}>`. The canonical capture retains its
exact queried/start/execution/context union. Resolve the registered complete native catalogue definition and
its actual Source/incarnation/meaning and immutable PIT/prepared consumer linkage internally. Neither caller
strings nor diagnostic consumer status establish that linkage. Registered-definition lookup and native
key-page inventory use the original Source binding and retained traversal described above. Missing original
coverage remains unavailable; no caller proof fields or duplicate registry can replace it.

A successful page enumerates anchored subject identities, including excluded and order/privacy-relevant inputs,
with a retained observation and frontier. It supplies no public values or permission verdicts. Preparation visits
native homes with authoritative empty results, releases each home before visiting another, and drains finite
captured ordinary creation/change and dependency windows before a native seal/CAS can return `complete`.
An insertion behind the key frontier must enter that bridge. Missing/moved/pending ownership, uncertain identity
or metadata never means empty; lost observations or log gaps invalidate the build. Later changes feed replacement
work rather than indefinitely extending the captured window. Search separately exhausts each subject's complete
projection; sampled Source statements and named membership probes cannot discover unseen values.

### Statement contributors

For a registered statement property, [seek one original](../facet-contributors.sql) in
`(property,route,subject_id)` order. The strict next pair skips every slot on that original.
The final empty seek proves exhaustion only for the same selection generation. Hidden,
redirected and undisclosed originals still enter the ordinary projection and disclosure checks.

Subject creation installs the selection state. A deferred foreign key requires it at commit
and allows erasure of both rows together. One indexed pending-state probe blocks the whole
seek while a selection is rebuilding. The same statement reads 64 revision counters and a
store reset counter. Each insert, update or deletion touching an active selection advances
the affected property and 64-home range in the same transaction, including both old and new
keys for a move. Their sum advances only for committed changes. A changed generation before
completion invalidates the traversal, including a new original behind its cursor. A seek costs
at most 67 keyed inputs. This bounds one step, while a complete traversal visits each distinct
contributor and the terminal position.

## Cost

- Touches: native Source/definition/consumer/capture metadata, bounded native keys and captured change windows, retained frontier/seal records, including failed/replayed work.
- Bound: `inputLimit` is 1..1000 examined keys including rejects, rereads and lookahead; all lower native Source/capture/step, SQL, byte and deadline limits still apply. No served-request catalogue scan or per-key home/dependency vector is admitted.
- Growth check: reuse the existing measured Source/population controls; this declaration supplies no runtime or growth evidence.

The native repair producer retains its creation bridge in the original immutable
`public_filter_repair_step` input/successor chain. Enrollment installs the ordinary
`core.consumer_checkpoint` named by `publicFilterCreationConsumer(bootstrap)` before
admitting the original home receipt. `readPublicFilterCreationWindow(pool, input,
context, retained?)` captures a finite native home interval; replay validates the
same retained interval rather than extending its through-position.
`readPublicFilterCreationEvent(pool, {bootstrap, window}, context)` reads one exact
outbox event and preserves its event-count/sequence boundary. Ordinary Subject publication
uses `readPublicFilterCreationEvents` to retain a bounded ordered range within that pin.
A range can include successive changes to the same original Subject and intervening unrelated
events. The first different repair identity stays at the exact successor and its lookahead
is charged. The original position, sequence, event count, epoch, ID, type and subject of each
retained envelope are independently replayed. A Subject's native advancement and projection
must cover the highest retained position. The verified advancement carries that position
as a native writer obligation, including for Subjects with no statement locator. Existing
single-event and count/digest steps keep their original replay. Missing positions, changed
ownership, missing pins and partial event groups remain unavailable. Account events keep their
separate native repair phase. These readers feed the independently verified terminal
chain and native settlement/ACK described below.
They do not independently establish receiver settlement or eligibility of an old served observation.

## Complete bounded selected facets

`readPublicFilterProjectionPage` receives an actual original subject, immutable `meaning.digest/release`, input limit and
nullable retained frontier. Verify the digest and accepted meaning against stored releases; active release changes
must not substitute another meaning. Facet declarations come from that accepted release. Preserve the selected
statement's own release and datatype/unit meaning independently of the request pin. Include selected descriptive
facets and outgoing declared relation facets, never inbound edges or undeclared relation properties.

`PublicFilterProjectionObservation` fields have one spelling: `partition/epoch/position` from `readPartition`, `subject` from the
original native anchor, `terminal` from current direct redirect resolution, `revision` from latest subject revision,
`securityRevision` from `semantic.subject.security_revision::text`, `currentRelease` from stored subject release.
Read these coherently in the source snapshot. No missing subject/release/owner becomes a zero-version complete
empty result. Genuine existing label-only subjects can complete an empty facet stream. A hidden subject yields no
public facets only after a complete current native observation; its safety dependency still matters to queries.

`PublicFilterProjectionRecord` preserves `subject`, `terminal`, actual `slot`, `candidate`, selected `rank` and `ordinal`, native
revision/release, original revision `source`, typed native `statement` and nullable matcher `indexed` representation.
`statement.id` equals candidate; `statement.rezics` preserves its pin/revision. Qualifiers remain attached to this
statement. Typed native values preserve exact quantity amount/unit and unknown values even where existing indexed
scalar matching has a narrower representation. `indexed: null` is REQUIRED for somevalue/novalue or any qualifier whose datatype/value cannot be
represented without loss by `IndexedStatement`. This includes a concrete item with a quantity qualifier; do not
copy only its item qualifiers and claim completeness. It also includes a concrete item with a somevalue/novalue
qualifier: retain that qualifier alongside every concrete qualifier and its foreign dependency. Unknown qualifier
coverage cannot be dropped merely because the main value is concrete. The native record remains present with exact identity,
release pin, rank, ordinal, units, references and source. Null is unresolved matcher coverage, never absence.
A complete native stream and a complete scalar-matcher representation are different properties. Search must
preserve unresolved coverage through its existing Boolean planner (`not_proven`), including NOT, until its admitted
native plan can evaluate that evidence. It cannot call the scalar matcher on a filtered empty list and negate false.
Unknown coverage never becomes false under NOT. No arbitrary group
representative may replace hidden original support.

Dependencies include original AND terminal subject keys, selection slot/candidate (including disclosure,
acceptance/retraction/moderation), exact imported tuple, every foreign value and qualifier subject, consent account
and source subject/candidate, and Collection population dependencies when applicable. These are native identities,
not permission verdicts. No dependency is optional merely because a value was excluded or failed Access. Public
reads use current installed Access, native T and current fences; caller editor rights do not change the view.
Release an owner before checking another owner. Never hold a transaction/checkout across foreign I/O or a sink call.

Page `repairLocators` are INTERNAL maintainer-only metadata, separate from public `records`. They retain the
original subject/slot/candidate/property and complete dependency locators for selected but currently INELIGIBLE
inputs as well as eligible ones. Neither withheld values nor those dependency IDs enter the public index. Public
record dependencies are also internal provenance, not public fields. Retain locators through suppression and
restoration as required by native selection history; a visible-output-only reverse map cannot establish coverage.

### Frontier and version stability

A build retains a durable generation, keyset frontier and staged selected records/dependency registrations on
existing owner durable infrastructure. The opaque continuation points to bounded retained state, not a giant JSON
snapshot, request-time history fold, leaf verdict cache or long-lived database snapshot. Traverse native keys in
stable indexed order: property/slot identity, selected ordinal/candidate and dependency phase; history maintenance
must provide current indexed selection before native implementation can claim bounded steps. No OFFSET or repeated
whole compact-slot/adoption-array folding per step. Compact/expanded conformance is mandatory.

Capture actual source evidence at generation start. Verify the local subject revision/security/currentRelease,
owner epoch and complete dependency heads before publishing complete. Partition position is real source fencing
for the observation and downstream sink, not an assertion that all unrelated partition writes changed this subject.
An unchanged subject can retain its frontier across unrelated commands; the producer must account for any changed
required dependency. Local selection/source changes abandon partial generation publication with `changed` and a
retained replacement frontier; do not mix its rows into complete. Foreign head changes likewise prevent complete. `requiredHeads` on the final page contains only that bounded
step's heads; earlier dependency observations stay in the retained build, never an unbounded last-step sweep.
Retain pending work rather than erase the active frontier on every poll. Under quiescence finite current input
finishes; a replay rereads at most one step. Native implementation must supply indexed current-selection access
where current helpers still fold history; no schema/runtime implementation is claimed here.

Ordinary projection reclaims a large prior generation in bounded steps before starting selection again.
The signed continuation binds the replacement build, retired generation, input allowance and step. Each step
checks the original Source observation and retained privacy heads under the build lock. Replaying a committed
step returns the same successor. Readers can start selection on the replacement after the old heads are gone.

Every raw key, reject, duplicate, lookahead, reread, Access point and dependency phase is charged. A 16-key step
cannot return 16 records after reading an unbounded hidden prefix. It returns `progress`, possibly no records, with
a strictly advanced retained frontier. `complete` closes all pages of that exact generation, including all-hidden
and absent cases. Consumers stage progress; they cannot disclose negatives from intermediate pages. No 128-value
sample or 32-witness ceiling can truncate completeness. No repeated start-at-zero strategy is admitted.

## Native read clock, deadline and Access

The factory requires `clock: KernelClock` from `clock.ts`, the SAME validated domain clock installed by
`http/kernel.ts:createKernel` and `createKernelAccessResolver` into Access. Every read request carries
`PublicFilterReadContext` (`Pick<AccessContext, 'deadline'>`); a public page shares the existing absolute request
wall-time deadline from `request/deadline.ts`, including waits, start, execution and final observation. Worker
steps establish their own bounded step deadline through that same seam before starting work. No retry or frontier
resume extends a page deadline; a subsequent page is a new operation, never reuse of expired evidence.

Use actual `access.prepare/preparePage` before resource checkout, AFTER all freshness/owner waits, immediately
before applying the read transaction; prepare afresh on every retry. Use `mintReadTime(client, clock)` on that
native read transaction and pass that opaque `AuthoritativeTime` to `Access.authorize/authorizePage`; never cast a
Date/string into T. Applying commands instead use `runCommand`'s fresh attempt T and
`accessCommandAuthorization` preparation. Evidence is bound to that attempt, deadline and resource/page; foreign
reads release their own checkouts before the next owner or sink. `requireAccessDeadline`, existing statement
timeouts and actual wall time bound execution; domain clock injection does not extend authentication or TTLs.

Public projection uses the ONE existing sticky `withPublicStatementReader(fn)` exported by
`semantic/statement-disclosure.ts`. It stays public through nested `readStatementAs`, `withStatementReader`,
`statementAudience` and `privateLinks`, including inside a publisher's private scope. Keep the SAME bearer,
current Auth/Access and resource eligibility; do not mint an anonymous actor, replace request headers, blacklist
fields or mirror private facts. Normal standalone private hydration remains private. The default public audience
alone is insufficient inside an editor AsyncLocal scope. Native public resource eligibility still uses the
existing owning-module Access seams; the public statement audience is not a permission certificate.
`mintReadTime` itself executes `command/read-time.sql`; its work is charged, never free clock metadata. Public
projection/Access transactions use that existing seam. Internal privacy-head observations disclose no public
facts and do not mint another permission T or reuse a projection's allow. Their own native cut is separate from
T. If an observation implementation needs extra clock/Access/owner statements, those count within the SAME
two-statement page ceiling; the current helpers alone are not a proof that such a plan exists.
