# Owner predicates in shared filters

This document owns the approved owner-predicate wire, private fact semantics and native physical/complete-observation plan. It adopts a specification,
not runtime support. [Library and Collections](README.md), [Dynamic Collections](dynamic-collections.md),
[profile consumers](profile-consumers.md) and [independent labels](labels.md) own their underlying
facts. [Filtered lists](../search/filtered-lists.md) remains the sole authority for indexed execution, disclosure, freshness,
preparation and numeric budgets; [Collection source](collection-source.md) owns source integration.

Semantic owns the shared grammar producer and Collection/dynamic source contract integration. Commerce owns private
fact semantics and native owner plans. There is one shared filter protocol, with no separate Boolean interpreter,
compatibility ABI, personal query parameter, AND-only recipe query or private mirror in the public index.

For an actual search, follow the [private scope](owner-search.md) from the header to its
predicate, then check [how to establish a complete observation](owner-observations.md) before
interpreting a missing entry.

## Closed additive wire

The following are the exact additive leaves beneath the existing shared `and`, `or` and `not` nodes:

```json
{ "owner": { "presence": true } }
{ "owner": { "state": { "profileId": "PROFILE", "stateSetId": "SET", "in": ["STATE"] } } }
{ "owner": { "label": { "id": "LABEL" } } }
{ "owner": { "session": { "profileId": "PROFILE", "lifecycle": "completed" } } }
{ "owner": { "holding": { "profileId": "PROFILE" } } }
```

These are independent leaf examples, not one JSON request. Uppercase identifiers are logical placeholders, not
valid instantiated wire values. Every object is closed. `owner` contains exactly one family. `presence` accepts
only `true`. State requires exactly `profileId`, `stateSetId` and `in`; `in` contains one or more distinct state IDs
within the accepted descriptor's bounds. Label requires exactly `id`. Session requires exactly `profileId` and
`lifecycle`, whose values are `active`, `completed` or `abandoned`. Holding requires `profileId` and permits only
optional `kind` and `status` released identifiers and a `platformId` Subject UUID. Omitting all three selects any
retained holding accepted by that profile. Item IDs and account nicknames are private metadata and cannot be queried.

Profile, state-set, state, kind and status IDs use native released-data identifier validation. Label IDs use native
opaque identifier/UUID validation. The existing shared AST bounds apply, including expansion and Boolean nesting;
this document introduces no separate budget. JSON validation stays strict, with no coercion. Unknown fields,
unsupported predicates and operators remain explicit admission errors, never silently ignored successful filters.

There is no account, route, principal, client or pin selector. Release digest and accepting type are not query
fields. Session lifecycle is the fixed native session lifecycle, not a profile entry state. Profile/state/kind/status
vocabularies remain definitions data rather than new kernel enums or vertical-specific flags.

The [shared Filter entry point](../../../packages/filter/src/index.ts) currently re-exports
[the actual grammar implementation](../../../packages/filter/src/filter.ts). Its existing type leaf is
`{type:{in:[...]}}`; statement leaves use `property` with `in` or `range`, and optional same-statement qualifiers.
Those spellings, released datatype/unit rules, saved-filter expansion and catalogue unknown semantics remain intact.
The delivered `FilterDocument`/`OwnerLeaf`, `parseFilter`, `admitFilter` and `walkFilter` structurally support
owner leaves. Consumers opt into structural admission with `owner: true`; that option supplies no authentication,
authorization, private SQL or execution plan. Expand saved filters before collecting execution dependencies.

## Viewer-self binding and admission

For a caller-supplied HTTP filter, `owner` implicitly means the current authenticated request principal's own account.
Native subject/delegation rules determine that principal. It never means the Collection curator or an inferred human
behind a delegated client. Another account's facts cannot enter the lookup namespace, even if identifiers coincide.

Admission checks current authentication, the existing scopes and gates for **every** referenced private family,
and source/read/disclosure authority before private SQL. A public source may be personally filtered only by an
authenticated viewer where native owner-plan admission explicitly supports that source. An anonymous owner filter
is denied, never ignored or folded into public results. A readable public source does not itself admit owner plans.
Do not infer a new scope or denial policy from these leaves.

Native suspension fences pre-existing bearers: such a request returns HTTP `401`, a JSON Problem with code
`invalid_credentials`, and `WWW-Authenticate: Bearer error="invalid_token"`; its outcome maps to denied. Auth cannot
mint a valid suspended bearer. Do not fabricate one through SQL account or token edits. Correct-password suspended
sign-in returns `403 ACCOUNT_SUSPENDED` without creating a session; that behavior belongs to Auth. Missing, invalid
or revoked required credentials retain the existing `401` behavior, insufficient scope retains
`403 insufficient_scope`, and active-account admission remains unchanged. This reachable native contract supersedes
the hypothetical valid-suspended-bearer `403 account_suspended` wording in the linked older list documents.

Trusted built-in/publication membership production is a separate owner-authorized source context, not a caller's
account selector. Public saved output uses only its completed published membership, with current subject disclosure;
it never evaluates fresh curator-private facts for a public reader. Anonymous output and public output viewed by an
editor cannot borrow the curator's private query, pins, labels, progress or holdings.

## Exact private meanings

Predicates select unique canonical subjects within the admitted source/population. They do not automatically make
all owner predicates range over Everything. Explicit presence is how a broader source is restricted to that union.
Stored originals and accepted pins remain unchanged and editable; canonical browsing never collapses distinct
sessions, copies or curated occurrences into one fact. Current original support and terminal eligibility both matter.

### Presence

`owner.presence` follows [Everything membership](collections.md#built-in-membership). Test the effective
union of state, nonempty note or priority, reviewed provider observation, live label assignment, retained
progress session and holding. Completed and abandoned sessions still qualify until retired. Clearing one
fact leaves the others intact. Require no independent presence flag, fabricated entry or default state.

### Current state

`owner.state` tests the current canonical effective state. Compare live states and original-keyed clear
registers by greatest `owner_write_seq`. A winning clear has no current state. Otherwise match the winner’s
accepted `(profileId, stateSetId, stateId)` against the requested profile, set and `in` values. Preserve
conflicting originals and their pins. Archived states never compete.

[Owner state-write order](records.md#owner-state-write-order) owns allocation, clear, Undo, replay,
migration and bigint semantics. Digest order, timestamps and unrelated revisions cannot substitute for that order.
State clear does not invent a live tombstone and does not erase retained completed-session history.

No live entry means state is false when native evidence is complete. `NOT state X` therefore includes no-entry
subjects in the admitted source/population. It is not a test for absence of completed consumption: a cleared entry
can have a retained completed session, and a label-only subject can have no entry at all. Missing profile capability
for a new write does not reinterpret historical pins or remove historic read/clear rights.

### Label

`owner.label` requires an effective current own assignment and its current live same-owner label parent, including
the native reservation rules in [independent labels](labels.md). A deleted parent immediately defeats a stale
positive even while child cleanup is paused. No profile lookup or binding is required; name, current subject type
and public classification cannot stand in for the opaque label ID. A foreign label ID conveys no lookup authority.

### Session history

`owner.session` is `EXISTS` a retained, nondeleted own progress session whose native lifecycle equals the requested
value and whose stored accepting pin has the requested `profileId`. Soft-deleted snapshots do not match. Check the
session's actual stored accepting profile, not current type, current release/head, guessed historical type, entry
state, elapsed amount or a published log. Release activation/retirement does not rewrite accepted session meaning.

Any qualifying session suffices even when other sessions have different lifecycles. Alice's completed session
counts for Alice; Bob's completion never does. Clearing Alice's state leaves her completed history effective until
that native session ceases to qualify. No recipe-specific `notCooked` flag or state-to-history inference exists.

### Holding

`owner.holding` is `EXISTS` a retained, nondeleted own copy accepted by the requested profile, matching each supplied
kind, status and platform against that copy's stored data. A Steam order and a GOG-owned copy cannot together
satisfy a request for a Steam-owned copy.
Copies remain independent identities, including multiple copies of one subject. A holding does not imply an entry,
session, payment, entitlement or platform; kind/status are profile data, not inferred from a purchase or current type.

## Absence, readiness and disclosure

Complete native evidence with no qualifying own fact establishes known absence. Negation of that owner predicate
can therefore match within the admitted population. Unresolved pins, partial producer coverage, missing canonical
mapping, incomplete indexes, failed dependencies or unavailable native observations are readiness, never
manufactured false or a ready empty answer. A failed stale positive does not by itself prove canonical absence.

Existing catalogue unknown stays unknown/not-proven under NOT. For example, unknown diet is not vegetarian and
does not become a proven nonvegetarian fact through negation. The extension changes no catalogue matcher semantics,
same-statement qualifier association, scalar unit meaning or compact/expanded representation conformance.

Private plan output, including preparation and continuation, is private and `no-store`. Private facts do not enter
public indexes, full text, facets, counts or public subject-membership projections. Current source authority,
Access, original and terminal eligibility, consent, foreign dependencies and tuple fences cover membership,
exclusion, order, fields, source metadata and cursor-visible information. Candidate-only checks cannot protect NOT
exclusions or ordering. Complete generations, index revisions, published identity epochs and prepared rows are not grants.

Use the shared native privacy-reduction observation and repair/acknowledgement contract before execution and again
before disclosure, including relevant excluded subjects and foreign dependencies. Missing, changed or unsafe evidence
and pending identity work relevant to the complete source/query dependencies return readiness. Owner writes appear
on the owner's next read; private preparation
cannot hide a committed change behind catalogue lag. Public fields and cursor bases do not change when curator-private
facts change without changing completed published output. Reauthorize every continuation and retain existing opaque
cursor binding/restart behavior; cursor content must not reveal private query facts or cached permission.

The native owner binding retains the current account fact fence alongside the complete Source and scoped
identity observation. Direct continuations bind that fence too. Every original used by a match or rejection is
reauthorized with its terminal before disclosure; prepared reads additionally retain the complete bounded native
Source population, including excluded and order originals. A full population window is unavailable, never complete.
Search's ordered reader can lend its existing native queried execution: Library joins its stored definition,
requires every catalogue leaf (including NOT), and observes the original execution's complete filter/order privacy
cut before execution and disclosure. Local repair alone, changed evidence, incomplete foreign routing or pending
acknowledgement cannot pass. No observation or acknowledgement is created by an owner read.
Private catalogue composition requires an existing native queried execution; direct owner reads without one remain unavailable.
Owner-only saved rules continue to use current native personal facts without waiting for catalogue indexing.

Admit filter, source and order together as a direct owner index or prepared owner result, composed with catalogue
plans where supported. Success fills the requested page or proves genuine final exhaustion. Otherwise return preparing
with retained bounded progress, or the existing unavailable outcome when no progress is possible. Finite ready input,
including sparse matches, must reach useful full/final output after finite preparation. Endless preparing or short/empty
success chains over raw candidate windows do not satisfy this contract. All direct, prepared, composed-page and
maintenance work is charged under [Filtered lists cost](../search/filtered-list-cost.md#cost); no numeric allowances are added here.

## Required Recipe query and controlled outcome

The query uses the [common Collection members filter transport](dynamic-collections.md#one-collection-page),
with `sort=id` and `limit=2`. The target is Alice's Everything through the existing
`GET /v1/collections/{collectionId}/members` surface. Presence is redundant there but deliberately explicit.
The same filter restricts a broader catalogue, curated, TypeList or Zone source only where that authenticated
personalized plan is admitted; it does not make public personalization universally available.

```json
{
  "and": [
    { "type": { "in": ["schema:Recipe"] } },
    { "statement": { "property": "schema:suitableForDiet", "in": ["VEGETARIAN_CONCEPT_ID"] } },
    {
      "statement": {
        "property": "schema:cookTime",
        "range": { "lte": 30, "unit": "http://www.wikidata.org/entity/Q7727" }
      }
    },
    { "owner": { "presence": true } },
    { "not": { "owner": { "session": { "profileId": "RECIPE_PROFILE_ID", "lifecycle": "completed" } } } }
  ]
}
```

This is a logical template, not valid instantiated HTTP input: replace `VEGETARIAN_CONCEPT_ID` with the actual
released VegetarianDiet Concept ID and `RECIPE_PROFILE_ID` with the actual released Recipe accepting profile ID.
Use the fixture's genuine released property/type declarations and accepted pins. The expanded minute IRI is
`http://www.wikidata.org/entity/Q7727`, not a scalar `minute`/`MINUTE` alias. The type leaf above matches the current
source grammar; owner admission and any missing released diet/profile data remain explicit gaps. No placeholder
or rejected query can count as a successful required native case.

The [shared discovery fixture specification](../../../packages/definitions/src/released-discovery-fixtures.md)
defines quick/25, edge/30, slow/31, meat/nonvegetarian, unknown-diet, cooked/20 and other-cooked/20 controls.
All four diet/time-eligible recipes have actual Alice presence. The complete result across pages is exactly
`{R-quick, R-edge, R-other-cooked}`. Alice's actual completed session excludes `R-cooked`, including after she clears
its entry state. Bob-only completion leaves `R-other-cooked` included. Slow, nonvegetarian and unknown-diet controls
fail catalogue predicates; absent cookTime also fails. No-entry support remains included without default state.
A separate NOT-state control includes complete no-entry cases and must not replace the completed-history test.

## Delivery boundary and required native evidence

Decision: a saved rule stays on the owner's private population unless its stored Source explicitly selects the
catalogue; private working reads follow current membership, while public readers consume only the last complete
explicit publication until it is replaced or removed. An admitted preparation definition always carries its resolved
source; a boundary input that omits it is owner-compatible execution.

Decision: whole-query publication takes its population from the stored Source, never from the predicate's leaves. A
catalogue Source stages Search's public catalogue population, and every leaf must be catalogue. An owner Source stages
its private capture and evaluates every leaf through Search's owner scope; catalogue leaves additionally pin Search's
public catalogue observation for seal and activation. The native proofs are
[collection-publication-catalogue.test.ts](../../../services/kernel/test/library/collection-publication-catalogue.test.ts).

Decision: an owner Source whole-query publication evaluates the complete predicate through Search's owner scope, and
its catalogue leaves pin the public observation for seal and activation; a catalogue Source requires catalogue leaves
only. The rule-results owner review keeps one instance across page observations and resets through its binding, so
an in-flight owner read settles on the handler that started it. Saved-results rule and publish links belong in the
first HTML when the authenticated page already names that curator; rule edit also requires `collection_rule.update` in
the page's viewerActions. `useOperation` stays on command controls that have no page action list.

Decision: Catalogue receives Imports cold-route compilation, lazy Access and the native collection fixture, and
Performance's Semantic domain composition, inside this same publication outcome. Native proofs stay
`collection-publication-catalogue.test.ts` plus `collection-kind-http` and `kernel-lazy-access`; no extra stories.

Decision: Catalogue consumes Search's live `KernelWorkModuleDecorator` and Copies' Library repair-latch. Publication
keeps `startWorker`'s default composition so Content ambient and the Semantic domain reach registrations; the latch
decorates those live modules instead of substituting `KERNEL_WORK_MODULES`. Fewest tests stay the three catalogue
publication cases already named; no extra stories.

Decision: Web diary and import consumers take Diary, Bangumi and MAL tag types from the generated `@rezics/client`
public entry, not Kernel source. Saved-results rule and publish links stay in the first HTML from page viewerActions.
Fewest tests remain the existing catalogue publication cases plus `saved-query-results.test.ts`.

Decision: Catalogue receives origin/dev producer and consumer typecheck repairs through a merge. Diary pages import
the generated `@rezics/client` Diary types; Bangumi and MAL tag types stay on that same public entry. Probe routes
keep the trusted module mount. Fewest tests stay the three catalogue publication cases plus `saved-query-results.test.ts`.

Decision: Following return keeps the existing `following-return-frontier` assertions and the page window kind, not the
row label. Leaf packages that the root typecheck selects also define a `check` script. No extra stories.

Decision: after merging current main, publication keeps stored-Source population with Search owner-scope evaluation
and public catalogue pins at seal/activation; History fixtures bind the public execution port; Score keeps Published
Log journey composition. Fewest tests stay the three catalogue publication cases plus `saved-query-results.test.ts`.

Decision: changed-workspace typing repairs add contribution attribution to story CurrentPost fixtures, allow Seed
optionals to be undefined, read gotoPage's url field, and drop the duplicate kernel receipt-keys import. No extra tests.

This adoption records the native plan and preserves required native-case freezing. It adds no production code, exported
runtime symbol, schema migration, API tests or gate. File presence and document format/link validation establish
**prose delivery only**, not product acceptance.

Current source receipts are narrower than runtime readiness:

- Shared Filter structural grammar and walking are delivered; owner execution is not.
- Common member HTTP filter admission now uses that grammar and release expansion. It validates all owner-family
  list scopes and gates, including OR/NOT branches, against the authenticated viewer before any private-fact SQL.
  Explicit `filter`/`sort` requests reach the same boundary for BASIC and FULL and return dependency unavailability
  until native plans can execute. This is input/admission support, not a successful filtered-members implementation.
  The actual shared `search/current-filter-plan.ts` now exports `compileCurrentOwnerFilter` with tagged owner and
  catalogue leaves. Admission consumes that compiler; the public catalogue compiler continues rejecting owner
  nodes. Native leaf adapters share the Source ledger, preflight variable-width projections, and preserve unknown
  negative evidence. Presence remains independent of profile/pin readiness. All deduplicated observations are
  required before shared Boolean evaluation. Integration still requires complete selective Collection Source
  observations and the native owner candidate/support directory. `prepareCollectionMemberFilter` uses the exact
  existing Source preparation ABI with the caller's context and allowance. No local
  Boolean interpreter, guessed callback, successful empty adapter or duplicate directory substitutes for them.
- [`allocateOwnerWriteSeq`](../../../services/kernel/src/library/owner-write-sequence.md), nullable positive live/archive
  columns and [`readOwnerFactVersion`](../../../services/kernel/src/library/owner-fact-version.md) with full changed-row
  hooks are delivered primitives. Actual `entries.ts` allocates and persists sequence order for set, retained clear
  and exact Undo. Complete profiled writer/source coverage and authoritative NULL cutover remain pending.
- `entry-store.ts` now accepts private pins for entry writes and pin/kind for copy writes, and exports
  `readEntryFact`/`readCopyFact`; `progress-store.ts` accepts session pins and exports `readSessionFact`.
  These preserve native accepted data, without proving profile acceptance in every production command or a ready
  directory. Older reports' blanket adapter-absence claims are superseded.
- `collection-source-native.ts` supplies stored-header/raw-original ranges and probes. `createCollectionSource`
  and canonical-source factories still throw unavailable; built-in identity covers Everything/state, while its
  entry-witness reference binder does not establish all sibling/session/copy support or Liked.
- Core's `command/operational.ts` and frozen README now supply the additive operational producer in source, using
  `work/client.ts` atomic DBOS enqueue. This corrects the reports' earlier mechanism gap, not Library integration.
  No callable signature is invented here and no native producer or consumer check is certified by this adoption.
- Content reaction commands are actual native truth. No `readLiked`/`readLikedVersion` implementation is present
  in inspected worktree/dev source; require actual raw reader plus version/DDL receipts before consumption.
  Even delivered raw stored-ID paging would not establish canonical support, completeness or disclosure.
- Semantic identity STORE/mapping/participants/coordinator and Source2a remain native runtime prerequisites;
  their contracts/types, point disclosure and existing `subjectSource` do not implement them.

Owner indexed/prepared plans, Collection/dynamic source integration, full native driver bindings and composed-budget
proof remain required.

The Library-owned native caller now lives in `owner-filter-plan.ts`. It consumes the shared compiler, native fact
points, Source allowance/receipts, selective scope observation, confidential list cursor and existing durable
MembersPreparation reservation. It evaluates all deduplicated leaves before Boolean composition and requires a
full page or actual exhaustion. Complete authorized original/fact closure and the common native read's actual
T/reservation/capture remain explicit unavailable bindings. The Semantic scope and public capture adapters retain
their exact producer declarations and unavailable outcomes. This source stage does not establish native useful
pages, complete privacy coverage, worker convergence or full acceptance.
The shared released-fixture specification exists, but required released data may remain red. Commerce's native
population specification is a real producer requirement, not evidence that its runtime population exists.

After adoption, freeze required raw HTTP cases against existing profile, label, dynamic and source suites, using
actual native commands and released IDs rather than a new fake driver. Cover exact closed shapes and Boolean
composition, viewer/delegation scope and denial, complete absence versus readiness, current label parents, old pins,
state-clear history, independent holdings, canonical uniqueness, public publication isolation, current exclusion/order
privacy, full/final/preparing progress and cursor reauthorization. Bind real SQL/index/preparation counters and the
shared composed growth harness before claiming native acceptance. Specified, native-bound, implemented/exposed,
passed at a revision and promoted remain separate evidence stages. No second protocol engine closes a missing producer.

### Staged native owner implementation

`owner_member_index` and `owner_member_support` now retain one original directory and structural family/pin scopes;
entry/session/copy/assignment SQL triggers maintain first/last scopes in the native writer transaction. Parent
liveness changes advance the existing source head immediately and retain one indexed raw100 child repair frontier.
Native predicate truth always checks the current same-owner live parent. Bounded default maintenance bootstraps
native rows and resolves actual immutable released pin meanings, expanding all supported state siblings through
the existing opaque reference authority. These records are not canonical keys, query results or disclosure evidence.
Native state-reference race binding uses that installed pending-pin metadata page; ready-pin recapture has no installed producer and fails explicitly rather than resetting accepted metadata through fixture writes.

The common Collection reader/routes now recognize logical owner Everything, discriminate dynamic DTOs and reject
occurrence mutations. Empty Everything uses complete independent native absence checks, never an unbuilt directory
or fabricated identity basis. Any possibly nonempty member query remains explicitly unavailable until the delivered
mapping, fixed ALL-Library participant, final coordinator and whole-query privacy observation compose. No successful
empty result or permanent preparation substitutes for those bindings. State discovery/detail and materialized header
presentation still require that integration. Full filters, text/ranking, selective dependency registration/repair,
canonical keyset/prepared useful pages, Liked, Continue, native cost and complete erasure acceptance remain outstanding.
