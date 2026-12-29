# Library profile consumers

## Scope and authority

This contract specifies how personal library facts consume the agreed library profile ABI. It is not a second
definitions schema, compiler, catalogue, or profile service. The definitions producer owns source validation,
inheritance resolution, canonical release bytes, and the immutable `Release.libraryProfiles` registry. Consumers use
the agreed closed `TypeDefinition.library: { profileId }` reference and one lookup in the release registry selected by
the operation. The nearest complete declaration is already resolved in the compiled type. A consumer never walks
`bases`, unions profile fields, or consults a per-account catalogue.

[Definitions](../../../packages/definitions/src/library-profile-design.md) owns the profile schema, bounds,
labels, and pin format. [Library and Collections](README.md) owns the product behavior.

Scalar progress measures consume that same released descriptor and pin contract. Every additional unit is validated
against the active profile at creation and remains under the original session pin; its complete request, response,
clear and retry semantics are in [Independent progress measures](progress-measures.md).

Personal facts remain separate facts owned by one account and subject: zero or one exclusive entry state, independent
labels, any number of progress sessions, any number of copies/holdings, and ratings. A state does not create a label,
session, holding, rating, entitlement, or import. A session does not create an entry or a copy. Repeated sessions and
multiple holdings of one subject keep distinct identities. Labels may coexist with every exclusive state. Ratings
remain on the rating capability.

## Current-owner filter meaning

The common Filter AST accepts the closed `owner.session` leaf with an exact accepted `profileId` and lifecycle.
For viewer-self recipe discovery, completed-session absence is
`NOT { owner: { session: { profileId, lifecycle: "completed" } } }` over the admitted eligible population. The
current actor supplies the owner; filters cannot name another account. Entry state remains a separate fact, so
clearing the cooked recipe's entry leaves its completed session intact. A supported label or holding can make a
no-entry recipe eligible, while Bob's session cannot exclude Alice's recipe. Boolean `NOT` preserves the shared
three-valued evidence rule: unknown or undisclosed session evidence is not absence.

Private personalization belongs to the current request and an admitted owner Collection Source. It is never
written into a public Collection rule, mounted Zone, or TypeList definition. Those public definitions continue to
return their released public set for every viewer.

## Pinned fact semantics

Kernel resolves the Subject’s exact compiled type and the active immutable release at acceptance. It stores
`{ provenance: "profile", releaseDigest, acceptingType, profileId }` in `library_profile_pin`. The four fields are
required. Callers cannot choose a pin. The Definitions release contains the shared vocabulary, so a fact needs
only the profile reference and its own values.

| Stored fact      | Identity and accepted meaning                                                                                                                                                                                                    |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entry            | One state per account and Subject. A new accepted state records its own pin. State history preserves both sides of each change, with an absent before-pin only on creation. A clear records a separate sequence without a state. |
| Retained entry   | Deletion preserves the original state, pin, incarnation, values and timestamps. Undo restores that same observation if its slot is free and the deletion remains eligible.                                                       |
| Progress session | Each session keeps its accepted mode, unit and pin. Changes and sparse unit IDs belong to that session. Updates check both original meaning and current admission.                                                               |
| Copy             | Each holding has its own ID, explicit kind, status and original profile reference. Separate pins track kind and status. Deleted rows retain all three through Undo.                                                              |

For historical meaning, load exactly `releaseDigest`, verify that
`types[acceptingType].library.profileId` matches the stored ID, and look up the descriptor in
`libraryProfiles[profileId]` in that same release. A missing release or mismatch is unavailable. An unknown
historic value remains readable as its raw ID. Never infer meaning from the current Subject, a shelf type
observation, a label or another release. Missing evidence in an uploaded archive cannot authorize a write.

Ordinary fact responses, public events, Collection membership and published logs omit these private references.
The owner’s state history, export and profile-grouped insights use their own explicit disclosure contracts.
Independent labels, curated occurrences, ratings and published snapshots retain their existing identities.

### Owner Copy detail and current status advice

`GET /v1/copies/{copyId}?presentation=FULL` adds only
`copy.presentation = {meaning, kindLabel?, kindLabelLanguage?, statusLabel?, statusLabelLanguage?,
statusEditing: {state, statuses?: readonly {id, label, labelLanguage}[]}}`. The exported readonly native DTO is
`CopyPresentation` in `copy-model.ts`. This is a bounded, opt-in detail of one actual owner holding, independent of
`view=FULL` current subject summaries. Default BASIC/FULL, Copy lists, Continue, events and published logs retain
their existing fields. Responses are private, no-store. No accepting identity, release digest, profile ID or pin
is serialized. Lists retain their raw fallback and historical notice; editing or inspecting opens this one detail
instead of issuing a release read for every row. Generic visual fixtures without actual accepted metadata remain
unknown; no subject Type, location or source implies a physical/digital holding.

Meaning is `known` only when the exact private `kind_profile_pin` resolves the stored kind in its immutable
release and `status_profile_pin` independently resolves the stored status for that raw kind in its accepting release. Unknown IDs retain their raw provenance with `unknown`
meaning and no fabricated labels. A missing required release or mismatched reference is `unavailable`; no current
head supplies historical meaning. `Accept-Language` uses the existing request language-range
and label-selection helpers. Every displayed label reports its genuine selected or fallback language.

`statusEditing` is qualified advice from the current native explicit-status validator, never permission or an
allow token. A readable current profile offers statuses for the exact stored kind; it does not infer or change
the historic kind. The current status choices may differ from the accepted status and use current labels. A
readable retired profile or absent kind proves `unsupported`. Hidden, missing or failed source/dependency evidence
is `unavailable`, without an inferred retirement. A changed source identity cannot advertise a status write that
the native validator would reject. Missing original meaning cannot establish support. Unsupported
or unavailable advice has no fabricated empty choices. Explicit status writes independently authorize and validate
the submitted value at native command time. Metadata-only edits, delete, receipts and the exact 720-hour Undo
remain under their native contracts; the detail read creates no write, activation or preparation.

The reader captures one actual copy and its private pins under current owner scope, principal, account and denial checks,
releases the owner snapshot, resolves the exact release and current source, then rechecks source identity/version,
account authorization, owner partition epoch and exact copy/pin after optional summary rendering. Each foreign
home is released before another is visited. Current subject disclosure is independent of historical labels and
of the current profile's availability. Changes at the final fence fail closed. Every Copy-owned checkout and callback
uses the original request deadline; late checkouts dispatch no SQL, and in-flight read clients are discarded on expiry.
The existing Copy read action declares its actual own-account authority through the mounted action catalogue;
this supplies native owner permission while retaining principal and denial checks. Missing credential scope is
refused by that admission with `403`, and another owner's copy remains indistinguishable from a missing copy.

Copy creation captures both pins from the actual current native acceptance. Kind is immutable. An explicit status
update validates the submitted pair against the current native profile and updates **only** `status_profile_pin`,
even when the submitted status equals the stored value. Neither `kind_profile_pin` nor the original
`library_profile_pin` changes. Metadata-only edits change neither meaning and retain their existing native current
pair validation, CAS, source, denial and receipt rules. This split preserves the successful `licensed` to current-only
`archived` transition without relabelling the original kind. Status display uses its own accepted release; current
status advice remains independently selected from the current profile rather than the kind's original status list.

Delete retains the row and its three pins. Undo verifies the accepted kind and status independently and preserves
the identity, values and original 720-hour deadline. Due purge and terminal account erasure remove the entire row.

### Owner session display and current recording

`GET /v1/progressSessions/{sessionId}?presentation=FULL` adds only
`progressSession.presentation = {meaning, unitLabel?, unitLabelLanguage?, unitCountForms?, dimension?,
structure: 'unverified', recording: {state, inputRules?}}`. This is independent of `view=FULL`, which continues to
control current subject/version summaries under their own disclosure. All responses use private, no-store.
BASIC, ordinary session FULL without the opt-in, events and published snapshots retain their existing DTOs.
FULL Continue and the embedded Continue row may describe their primary session value in
`activeProgressSession.presentation`. Use the already validated mode and unit from the winning session's
accepted release. No extra read or measure array is needed. This list has no recording advice.
No accepting type, profile ID, release digest or stored pin is exposed.

Meaning is `known` only when the exact private accepted pin resolves in its original immutable release and declares
the stored mode/unit pair. Select its label with the request's `Accept-Language` ranges and the shared
`chooseLabel` rule, defaulting to that descriptor's English. Return the selected tag in
`unitLabelLanguage` and only its count forms, if present. Neither the active head nor a fixed dictionary
can supply a historical label. A missing required release or
unresolvable pin is `unavailable`. An unknown original pair is `unknown`, with raw values retained
and no invented label. `unitCountForms` uses the existing Library count-form shape, including required `other`.
The accepted profile is vocabulary/validation, not a verified content structure; an explicit `versionSubjectId` is
only a readable subject reference, not an immutable edition digest or an equivalence claim.

`recording.state` is advisory descriptor compatibility, never permission or a write token. A fresh readable native
source/profile proves `unsupported` only when its profile/pair is absent or its dimension/identity/structure is
incompatible with the accepted pair. Changed numeric bounds alone do not convert historic values: a compatible
pair is `supported` with current descriptor `inputRules = {min?, max?, step, total}`. These map directly to the
existing minimum, maximum, precision and totalPolicy fields (`step: 'any'` when precision is absent). Hidden,
missing or failed current evidence is `unavailable`, without an inferred retirement or deletion. A missing original
release cannot establish recording support. The writer independently reauthorizes at its command observation,
requires compatible accepted/current meaning and validates incoming values against both native descriptors.
Completion and abandonment retain their own lifecycle authority and require no new profile value.

Independent measures share that exact accepted pin and these observations, while each unit keeps its own raw
amount/total and presentation. The [composed measure journey](progress-measures.md#composed-occurrence-correction-and-recovery)
uses native ID/start and shared revision rather than the mutable last-write transaction as occurrence identity.
Reviewed import dispatch binds the current profile pin/type/identity epoch inside the native writer for new effects;
an authorized original native receipt remains replayable under its old accepting meaning before current readback.
Retirement continues to conceal ordinary reads; it adds no alternative historical reader or profile authority.

The read captures one owner-authorized session and its private pin in one account snapshot, releases it, reads one
exact accepted release and one current profile, and checks current original/terminal source identities, epochs and
source components before returning. Subject and explicit version summaries cannot rescue a hidden source. After
foreign reads it rechecks current account/principal/scopes/denials, owner partition epoch and exact session/pin.
A changed final source fails closed; it never returns a stale allow or a reassociated summary. Work shares one
fixed request deadline and releases each home before visiting another. The read creates no preparation,
receipt, reserve, activation or other write.

Decision: Progress editors retain raw text, trim only numeric operands, and validate exact native bounds and step-derived precision before a new command or review; opaque locators retain their native 1–256-character bound without trimming.

Scalar captured totals remain frozen. Cursor text stays opaque, with no CFI interpretation. Sparse IDs remain exact
session-local keys: `{1,3,7}` has cardinality three, and completion never fills a range. New reading/version choices
create a distinct session with empty values; they never repoint, rescale, clamp, copy or repin earlier history.
Multiple active sessions remain possible, and abandonment plus a new start are independent commands.

The focused presentation and native session cases cover this seam. Local typechecking establishes the DTO and
implementation's compiler validity only; native/full privacy, growth and promoted-main proof remain deferred.

### Profile-aware write validation

For a NEW profiled value (not clearing/deleting an own fact), resolve the subject's authoritative current accepting type and the active immutable release at
the command's authorization/acceptance observation `T`. Validate the operation against the entire selected profile:

- Entry states must be an exact declared state ID. `role` is descriptive semantic mapping; it never renames an ID or
  maps `in_progress` to a new ID.
- Decision: Subject state choices remain unsent until a compact inline review; only explicit Save delegates a changed state to the existing writer, and keeping the received state emits no command.
- Progress must use one of `scalar_amount`, `cursor_position`, or `completed_units`, and an allowed exact mode/unit
  pair. Pair metadata is read as data. The algorithms remain those three kernel algorithms.
- Subject Library controls use the released profile for the accepted Subject type. Progress reads and session links
  use their own admission and can stay available when Copy listing is closed.
- Numeric minimum/maximum comparison is exact decimal-text comparison. Optional precision is 0–6. If precision is
  absent, preserve the existing parser's 12 integer digit and 6 fractional digit behavior. Dimension is inert and
  causes no conversion. Each unit, including `percent`, uses the bounds and `totalPolicy` declared for its mode.
- Completed-unit identity is `none` for scalar/cursor and `session_local` for sparse completed sets. Preserve the
  exact opaque IDs and existing bounds. `structure` is `none` only. No ordinal expansion, provider identity,
  achievement, structure revision, or invented date is introduced.
- A copy requires a declared kind/status pair. The old four status IDs remain data; the new kind is not inferred from
  `source`, `location`, or subject type.
- Import-source declarations are inert mappings. They do not install a provider adapter or grant access. Credentials,
  endpoints, executable mappings, and adapter-enable flags do not enter profile data.

Absence of `TypeDefinition.library`, or a new state, mode/unit pair, copy kind, or status absent from the selected
profile, denies NEW profiled state/progress/holding values with HTTP `422`, code `unsupported_library_profile`, and `effect_status: not_applied`.
Malformed request shapes, including caller-supplied pin metadata or a missing fresh-copy kind, return HTTP `400` with
`invalid_request`. Unsupported IDs are profile data membership failures, not rejections by a copied closed kernel enum.
An absent reference supplies no profile through ancestry at runtime and grants no
capabilities to People/Concepts. The bundled book and anime type declarations remain ordinary catalogue data and are
exercised alongside data-only fixture verticals; generated files do not activate themselves.

**DECIDED:** readable unprofiled subjects accept generic label assignment/unassignment and curated occurrence add/remove.
Missing or retired profiles never prevent reading historic own facts or clearing/deleting them. Only a current profile
enables new values. Access, scopes, CAS, deletion fences and authorization-before-receipt still apply.
Everything contains distinct subjects with any live state, label assignment, progress session or holding; follows and
curated occurrences alone do not count. Clearing state removes only state-view membership, and another live fact keeps
the subject in Everything. Removing the last live personal fact removes it. Label-only subjects have no default state.
Soft-deleted facts are hidden immediately and are not live inputs to Everything while their payload remains restorable.

[Deletion](../accounts/deletion.md) governs ordinary fact hiding and undo: delete hides immediately everywhere, preserves only
permitted tombstone references, and permits owner restore within 30 days. Restore rechecks current
`deleted_at`/`purge_after`/CAS and restores the same historic fact and pin, never current-profile reinterpretation or a
new fact. Automatic minimal purge follows the window; early purge needs separate platform
permission. Business transitions (completion, abandonment, refund or revocation) do not establish undo authority or an
earlier purge deadline. Takedown withholds only the least affected field/record and never auto-purges solely for the notice;
a legal-order purge requires separate platform authority.

Account deletion is terminal at fresh authentication plus typed confirmation time `T`. Only
`account-tombstoned.v1` exists; there is no account restore, scheduled/cancelled event, account-generation counter, or
`accountDeletionState` port. Bounded durable private-payload purge starts at `T`; private, unlisted and already-deleted
payloads are hidden immediately and erased as that work settles. Legal-hold integration is deferred from first scope;
no new hold/custody engine is required here. Whole private facts, including personal skeletons, are erased; only safe
nonpersonal public skeletons survive. The durable handoff does not
wait for projection consumers, and the delete response may precede physical purge completion.
**DECIDED retention:** retained Collection identities and their classification are fixed at `T`. Only Collections active
and PUBLIC at `T` survive. A public dynamic Collection retains its last completely published generation, read-only and
de-identified with current viewer-native subject access. Private, UNLISTED and already-deleted Collections, including
formerly-public ones, are erased by bounded work. No fresh query at `T` or pending generation is adopted; if no dynamic
generation completed, no subject set is manufactured.

## Authorization, receipts, and replay

Profile selection is not authorization. An API command uses the real Access decision and signed request identity for
the current actor. The order is part of the privacy contract:

1. Authenticate and authorize the current actor/action/resource at `T`, before any receipt lookup. A missing,
   suspended, stale, or revoked actor has no receipt oracle.
2. Canonicalize the user-supplied command body and evaluate its existing receipt key/digest. Pin metadata is not
   caller input and does not create a second idempotency namespace.
3. If an authorized exact receipt exists, return its stored status/body unchanged. A different body under the same
   key returns the existing idempotency conflict. Do not revalidate current subject membership or current profile
   capability before an exact authorized receipt: a later release change must not turn a valid own receipt into a
   new write or alter its response.
4. Only when no receipt exists, perform the operation's current subject/resource admission. For NEW profiled values,
   resolve the active Global head and current accepting type at `T`, look up one profile, and validate capability/value membership. A miss or
   unsupported pair fails before any fact row, receipt, event, activity, or counter is written.
   Clearing/deleting an own historic fact uses its exact identity/CAS and stored pin without requiring a current
   profile. Generic label and curated occurrence commands likewise do not perform profile-capability admission.
5. Commit the fact row, pin, ordinary receipt and normal effects as one owner command. A successful pin records the
   exact immutable release digest/type/profile observed at `T`; later activation does not rewrite it.

This means a release change alone leaves an authorized exact replay valid and pinned to its original receipt. A real
authorization revocation still denies that replay because step 1 remains first. Tests must also prove that a changed
body conflicts without being reinterpreted against a replacement profile, and that profile preparation
never changes the public request digest, prior receipt digest, HTTP status, or response body.

Reads, changes, delete, replay, unit-page reads, and log operations must remain owner-scoped under the existing Access
contract. `other`, anonymous, and suspended personas cannot infer a private fact, value, profile pin, or accepting type. Public Collection membership discloses only the selected subjects. A published log remains its
existing explicit snapshot and never starts disclosing private amount, cursor, sparse set, copy, or state. Ratings stay
separate. Subject visibility does not make personal facts public.

## Definition lifecycle and release change

Use the existing Global definitions commands, with their existing real grants and idempotency headers:

```text
POST /v1/definitions/releases
POST /v1/definitions/releases/{digest}:activate
GET  /v1/definitions/releases/{digest}
GET  /v1/definitions/active
```

Publication validates and stores immutable bytes once. It does not move the active head. Activation supplies
`expected_head` for the Global head compare-and-set. A stale head conflicts. Rollback is a new explicit activation of
an older published digest against the then-current expected head. Neither publish, activate, rollback, nor editing a
generated bundle migrates rows or changes fact pins. There is no file-autoactivation path and no private per-account
profile catalogue.

The API acceptance publishes at least two different profile releases, reads both exact digests, activates one, changes
the Global head, and rolls back. It checks that old facts still resolve from their own stored digests through both
head changes. A changed or removed ID is not silently renamed: historical values remain readable using the source
pin, while new writes using the removed ID are refused by the active profile. Values are not converted between
units, status roles, states, copy kinds, or copy statuses. A future fact-to-fact conversion needs a separate explicit
versioned mapping contract and user-intent policy; this consumer does not invent one.

The fixture matrix exercises the agreed data-only game, recipe, and record profiles through the same API and store,
plus valid default book and anime profiles. A fourth vertical adds definitions data only. Inheritance tests prove a
complete nearest declaration, conflict rejection for incompatible declarations with the same ID, and absence when a
type has no reference. All vertical fixtures share the same generic commands and tables.

## Privacy and scale acceptance

The native [driver](../../../specs/library-profiles-driver.ts) and [outcomes](../../../specs/library-profiles-outcomes.test.ts)
use Kernel HTTP, signed fixture tokens and production Access. Fixtures compile real source declarations,
publish and activate releases, then mutate facts through production commands. Inspection reads actual rows,
receipts and events.

For profile writes, keep the target account/fact fixed and measure actual SQL at three unrelated-fact scales `64`,
`512`, and `4096` (legal geometric scales for shared `checkGrowth`, with its actual grow/operation/warmup API); also vary unrelated compiled definition manifests `10` and `100`. Each generated manifest uses
the existing definitions expansion fixture pattern, adding three types and twelve properties, with a profile attached
only through data. Include real canonical bytes and verify the existing 4 MiB, 1,024-type, and 4,096-property caps.
Record rows and bytes as well as statement counts. The profile operation's fact-row/CAS/receipt count stays fixed;
profile resolution is one bounded immutable lookup and does not copy manifests into owner rows. Do not use a wall-clock
threshold as a cost proxy.

The driver compiles data fixtures with the production definitions compiler. `profile-v2-changed-ids` replaces the
`in_progress` state ID with `reading` while retaining `planned`; `profile-v3-removed-ids` removes `planned`. The suite reads old
facts through their stored releases, rejects fresh writes using those old IDs after each release change, and checks
that the pin's accepting type and profile ID match the actual semantic subject type and compiled nearest declaration.
The inheritance fixture gives the child distinct complete profiles at two ancestors. The conflict fixture repeats an
incompatible profile ID and must fail compilation; the absence fixture removes library references from fixture verticals,
including People and Concepts. The fixtures are source data sent through the real compiler, never prebuilt release objects.

## Web manga series and volume visit

Web mounts configured Library controls on an exact `schema:ComicSeries` or `schema:PublicationVolume` subject.
Each identity reads its own current `TypeDefinition.library.profileId` from the selected release. A volume never
inherits series state, progress or copy kind. Physical and digital copy kinds, admitted state IDs and the first
scalar manual unit come from that descriptor; structured media or sleeve condition is not a free-text extension.
Simultaneous chapter/volume measures stay with Commerce209/Web320, canonical episodes with Web319, and rich
diary/history with Web318. Music and live-action presentation stay with Imports Reader38.

A manga type or source label is not permission. Absence of a current profile, an empty capability set, a failed
release read, a refused owner read, a known empty value and a stored ID from an earlier profile are distinct.
New writes use the current release; accepted meaning is not rewritten. The bundled ComicSeries and
PublicationVolume types currently omit `library.profileId`, so a live visit reports unsupported until Semantic
attaches independent series and volume profiles. Fixture releases used by focused tests attach `manga.series`
(chapter scalar, physical/digital) and `manga.volume` (page scalar, physical/digital).

The visit loader is `loadConfiguredLibraryVisit`. Component set **C** is one local profile/capability resolve plus
three native reads covering the addressed entry, one active-session discovery page for this Subject and one copies page (`CONFIGURED_VISIT_COMPONENTS`,
`CONFIGURED_VISIT_NATIVE_CALLS` = 3). **F** is `admittedFieldCount` of the descriptor. **L** is
`LIBRARY_PAGE_LIMIT` (100). **B** is the copies cursor cap 2048 (`CONFIGURED_PAGE_CURSOR_BYTE_CAP`); copy notes
remain 1,000 characters and locators 256. Work is O(F + L + B) and independent of the owner's other entries,
copies or history N. A page of 20 active sessions can match the configured unit on a primary or independent
measure. If no measure matches and a cursor remains, the reader explicitly checks the next page. Only a terminal
miss offers Start. A stale discovery cursor requires a fresh check from the beginning. A matching session keeps
its exact ID and revision even when recording is unavailable. Discovery reports the reader's permission to open
or edit the session separately from support for the unit. A read-only match shows the recorded amount without
offering write controls or reporting a unit error. Recording can invalidate the discovery cursor.
Read back the selected session by ID. A missing or retired point read must restart discovery before offering Start.
An edit touches one addressed native entity with one command and one readback. History
disclosure loads one bounded change page for the selected session. If a producer has no bounded page, the control
stays unavailable. Focused growth in `apps/web/tests/configured-library-controls.test.tsx` runs owner populations
32, 256 and 2,048 through this loader and asserts fixed native call counts and page-bounded retained bytes.

Decision: manga series and volume each resolve their own current profile; a volume never copies a parent series
state, and live bundled types without a profile stay unsupported rather than forking a Web-owned native profile.

## Occurrence lifecycle consumers

[Occurrence correction](occurrence-correction.md) owns the mounted `:reopen` and `:retire` operations and
exact recovery/clear semantics for the existing progress/diary editor. The original profile pin and independent
measures survive reopening; retirement hides the whole session from ordinary reads and native private source pages.
Export, diary and analytics consumers must use live native session facts and invalidate on the existing session-updated
event; retained audit rows and public snapshots are not current repeat/completion facts. Journal fields use the same
row and lifecycle through shared-source receiving. No duplicate journal store or publication worker is introduced.

## Canonical episode checklist consumer

[Canonical episode progress](episode-progress.md) owns the installed producer/consumer interface. The
reserved Web checklist uses `GET /v1/progressSessions/{sessionId}/episodes` with up to 20 canonical IDs from a
Semantic catalogue page, then `POST /v1/progressSessions/{sessionId}:recordEpisodes` with revision and add/remove
or exclusive clear. The generated client retains these methods. Preserve exact retry keys/bodies; refresh after
409, show redacted/unavailable rows explicitly, and keep generic scalar/manual progress independent.

The current generated seam is `subjects({id}).get()`,
`subjects({id}).links.get({query:{property:"schema:isPartOf",context,language,limit:20,cursor}})`,
`progressSessions({sessionId}).episodes.get({query:{ids}})` and
`progressSessions({sessionId}).$recordEpisodes.post(body,{headers:{"idempotency-key":JSON.stringify(key)}})`. The
inverse page's `links[].subject` is the exact candidate identity; inspection preserves supplied order and returns
`episodeSubjectId`, `completed`, `membership` and `ordinal`. Redacted or concealed candidates explicitly use
`completed:null`; a temporary dependency failure is HTTP 503 `semantic_not_ready`.
Retirement is read through the existing session GET's `progressSession.state:"retired"`; episode GETs and new writes
return HTTP 404 `not_found`, while an admitted exact retry can return its original revision. Current profile support
remains in `presentation.recording.state`, separate from historical `presentation.meaning` and session lifecycle;
`recording.state:"supported"` does not override a retired session state when deciding whether to dispatch a command.
These methods are already generated and installed; no new client declaration or producer publication is needed.

Adds require the session's compatible original/current profile mode/unit with `unit: episode`, plus current
Semantic Episode type and direct parent authority. This does not change any descriptor's generic identity or
structure algorithm or activate a release. Removal and clear use historical owner fact identity after definition
rollback or concealment. There is no conversion of legacy session-local tokens, no inferred prefix, no receiver-only
API and no competing Web surface. Semantic's requested bounded producer interface is currently consumed through
the selected/disclosed `readSubject` adapter; catalogue enumeration remains Semantic-owned.
