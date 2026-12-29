# Read a Subject page and continue a section

[Kernel Presentation](../README.md)

Use [the selected page](../selected-page.ts) for the Subject and Context. Bind a continuation to its exact node. [Aggregate execution](execution.md) charges related works, directed links and document bodies against the same plan.

## Selected subject pages and continuation

The [catalogue metadata reader](../catalogue-page-metadata/model.ts) derives definitions and
directions from the release selected by each page. For one verified immutable release object
and digest it keeps the existing Book projection and one other recently used type. A film
can replace a game in the second slot. A hit requires the exact type. Every return from a
retained projection uses a detached copy. Neither the selected Subject nor its facts, Context,
visibility, language or viewer state enters these two slots. A changed or unverified release
always computes its own projection. Repeated requests still pay to clone the returned closure.

For a Subject without a specialist projection, Details supplies only its exact released Type and
up to 96 directly admitted property definitions from the same release. Copy this bounded field list
per request. It adds no inverse directory or Type scan. Other views keep their existing projection.
The ordinary viewer check supplies proposal advice. MoreStatements selects the disclosed documents
for each populated section under the [shared body limit](../../../../../packages/composition/reads.md#dependent-document-bodies).

[Character pages](../page-application.ts) share appearance age, identity and relationship admission
by verified immutable release object. Verify the digest each time. Compute unverified definitions
directly. Keep labels, unavailable lists, credits, citations, access and rendered pages per visit.

`pages.read` accepts `target.realm` only for Subjects. Select one published Context across facts,
links and relations. Only genuine null publication permits independently authorized Global facts
and Global population metadata. Never substitute for unknown, denied or banned Realms.
[Select](../selected-page.ts) Context with its partition. Check the active unfenced custodian after
Access. Scoped Subject snapshots can read all three together. Metered reads stay separate.
Recheck Subject, Context, Realm, publication and protected ban after leaves. Conceal with 404.
Changed selection yields retryable `dependency_unavailable`.

`ThreadList` and `ReviewList` read the existing `subject_threads.list` operation with the native
`discussion` and `review` kinds. Both use limit six for Global and retain limit five for selected
Realms, using the Realm population ID as place (Global uses the Global Context ID). The literary Overview
uses its larger review preview. Subject Overview and Reviews request the bounded Content review total on
the first window. Reviews and scoped Discussion targets may pass `sort` (`newest` or `oldest`) to the Subject thread descriptor independently of review filters. The native body, original status and merged session retain current board, post and place disclosure.
No alternate review store, question default, grant, count or order is inferred. Web renders the aggregate
leaves and does not supplement them with Global reads. Scoped producers without a native adapter return
unavailable rather than Global or empty data.

A subject full view may continue one current `paged:true` node with top-level
`continuation: {node,cursor}`. Planning substitutes the opaque native cursor before dedup;
links and forward relations use separate native property streams. Thread cursors retain their
native 4096-character bound; Semantic routes retain their native cursor admission. All leaves
share the existing 16-read/128-slot budget and four dispatch workers. Authority controls are
fixed anchored native reads under the original admission and deadline, with no new retry.

For [Credits](../../../../../docs/capabilities/catalogue/credits.md#credits-directory), `streams.entries`
includes configured role addresses supported by the current Type even if the preview and
aggregate say nothing about a role. Plan against the returned `document` and selected node.
Reading a different role requires a new guarded request with its exact `stream`. Follow its
continuation even when disclosure leaves a page empty.

A subject page continuation resolves its current template and Context before planning. It dispatches the selected
node's native links/relations/subject-threads read and retains ordinary subject/control reads. Other links, relations,
Search and subject-thread descriptors return 204 with an empty body; they are unrequested, not empty lists. Clients retain independent group state or
offer a fresh-start link when opening a continued document directly. Full-document planning bounds still apply.

## Book related works

The Book's `RelatedWorks` page node uses the observed Subject and selected Context on the
same page deadline. Semantic checks the release, authorization and link coverage, probes for
populated inbound and outbound ranges, then follows each populated range with the native
authorized links or relations reader. A sparse page with a continuation is still open. Discovery
accepts public, current assertions without a spoiler or with an exact zero spoiler level.
Higher levels retain their native disclosure controls in the directed lists.

The [ordering and admission rules](../../../../../packages/composition/src/related-works.ts)
collapse targets by the authorized summary identity before slicing. Each reason retains the
property, direction, holder and statement. Overview returns one reason per title and a `more`
flag. The full directory includes additional reasons and opaque next and previous cursors.
A second page returns to the start without a cursor. No total is inferred. Each continuation
rechecks disclosure and binds the original request, release, subject epoch and ordered evidence.
A changed ordering or an expired cursor returns 409. A malformed cursor returns 400.

At most 28 native windows of 64 across all ranges and 256 admitted assertions can supply one
read. An incomplete union fails the section with 503. Every native stream remains independently
queryable through the same Relations document.

## Work franchise overview

The [showcase-work entry](../../../../../apps/web/src/features/pages/showcase-work/index.ts) exports WorkFranchiseReading, selectWorkFranchiseRegion, loadSubjectPage and subjectBody. The selector accepts a page and a node/property/direction with an optional cursor, then returns the exact page, selected window and continuation; a mismatch or continuation from another node returns undefined. Failed or withheld selection remains selected. onContinue receives only that node's continuation, and the grouped renderer performs no acquisition.

The preview contains at most twelve assertions total and three per stream, subject to tighter selected-view caps. Web owns rendering, navigation grammar and outer return; Semantic owns grouping, evidence and node continuation. Subject pages owns the visit. This uses the existing renderer and native page contract without another callable.

## Document bodies in aggregate pages

`documentRead` describes the configured document-valued properties for the selected subject and Context. The
executor reuses that page's disclosed subject observation and `pageDocumentReferences` selects at most one released
statement per property by rank and reader/original language; equal-rank, equal-language candidates use the smallest
statement UUID in code-unit order. It dispatches the selected unique body IDs through the existing in-process
`GET /v1/documents/{id}` operation. This is the only body disclosure path: locators, history and competing
candidates are not readers.

The subject and optional Context stay bound for the whole operation. After body reads, the HTTP page reader reserves
and performs a final selected-subject read; concealment remains 404, and a changed subject observation discards the
page result as retryable `dependency_unavailable`. The body route retains its own current disclosure checks. A body
404 remains absent for Web to render as unavailable; other body failures retain their failure status. Web receives
only exact id/subject/candidate/language/digest matches with an available validated body.

Each selected body costs one native read and one requested-value slot. The plan admits at most fifteen distinct
bodies (one subject read plus fifteen bodies reaches the existing sixteen-read ceiling) and shares the page's
128-slot budget. The final subject guard and other probes or reads reduce the available body allowance. Admission
rejects an oversized effective plan instead of truncating selected values. Overflow of that fifteen-body ceiling is
admitted from the disclosed observation; a Recipe page selects at most its two document-typed properties and is not
an overflow fixture. Bodies remain request-local and the aggregate page response stays `private, no-store`.

- Touches: the disclosed subject observation, then one standalone `GET /v1/documents/{id}` per selected unique body
  with that body's current Access check. Unrelated authored-field and subject rows in the selected subject's partition
  are not returned.
- Bound: constant native requests, Access checks and response bytes for a fixed selected neighbourhood; constant SQL
  rows and statements; logarithmic indexed blocks as that partition's unrelated history grows.
- Growth check: `test/presentation/public-documents.test.ts`: “fixed public bodies keep native request, SQL, Access and
  byte bounds at unrelated histories 64/512/4096”.
