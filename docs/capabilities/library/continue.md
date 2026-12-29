# Continue

The shared [Library visit contract](visits.md#destinations-and-actions) owns cross-destination
admission, stale display retirement and command custody. This document owns Continue's address, page and Progress
handoff.

This is the owner contract for the private Library Continue row. It adopts the bounded native read required by
[Tracked entries](visits.md#tracked-entries-and-continue) and the
[Library module](../../../services/kernel/src/library/builtins.md#required-built-ins-and-personal-space).
[Profile consumers](profile-consumers.md) own accepted meaning and independent facts;
[filtered lists](../search/filtered-lists.md) own canonical identity, disclosure, admission, readiness and useful pages.
This specification and its native red cases precede runtime implementation. They do not establish a working route,
complete Library, measured cost, a new Collection kind or a new owner-query leaf.

See the [Library agent guide](../../../apps/web/public/agents/skills/rezics-library/SKILL.md#find-where-to-resume)
for reading one private page and handling preparation.

## Membership and independence

Continue is the canonical unique union of the viewer's own subjects supported by either:

1. A live explicit state whose **stored accepted profile** declares that exact state ID with `role: active`.
2. A retained active progress session accepted by that session's actual stored profile and exact mode/unit pair.

One support suffices. An accepted active state without a session qualifies. A session without any entry qualifies
and returns `state: null`. A non-active state does not veto an independently active session. Never test the literal
state string `in_progress`, look up an old fact in today's release, infer historic meaning from current subject type,
or require entry membership before discovering sessions. Missing accepted meaning or incomplete writer/migration
coverage requires readiness, not guessed membership or an empty result.

State, sessions/history, labels, holdings, follows, payments and entitlements remain independent. Starting or
recording progress does not set state. Completing a session does not complete the entry; clearing state does not
complete, abandon or delete sessions or history. Completed-only history supports Everything but contributes no
active Continue support by itself. Label-only, holding-only, follow-only and payment-only subjects do not qualify.
Neither payment nor a holding proves an entitlement. GET performs no inference, entry/session/copy creation,
entitlement grant, receipt, source-index repair, header/grant materialization or work enqueue.

## Canonical meaning, activity and sessions

Preserve every original subject reference, fact ID and accepted pin. New writes target the current terminal;
canonical browsing emits one subject. Use maintained canonical-ID indexes and shared source-scoped identity
currentness. Relevant pending identity work returns readiness; changed relevant basis requires cursor restart.
Disjoint jobs cannot stall a finite unchanged owner source. Never rewrite originals or canonicalize a stored-ID
page after paging.

For `state`, use the current canonical own effective explicit state selected by the shared native
`owner_write_seq` rule, or null when absent. Evaluate that chosen state's active role using its accepted pin;
an older conflicting active state cannot override the chosen non-active state. Canonical session support unions
the retained eligible sessions across disclosed originals, keeping their native IDs and subject references.
Current authorization must cover each contributing original, its native source and the terminal. A readable
terminal cannot launder a withheld original or its private activity. Incomplete original/source disclosure coverage
cannot become a negative membership decision. Continue adds no conflict or private-pin fields to its closed DTO.

Several active sessions are legal. Choose the displayed BASIC session using the existing native rule:
`last_changed_at DESC, session_id ASC`, over the eligible own active sessions for that canonical subject. This is
separate from subject ordering and session start date. Recording an older session can make it the displayed one;
completing that session reveals the next active session. No terminal session is embedded as active.

`lastActivityAt` is the native maintained maximum of accepted state changes and retained subject progress activity,
including accepted session start, record, complete and abandon. A terminal change can rank a subject that retains
another active support. State clear preserves retained progress activity; state-only eligibility uses its native
entry activity. Receipt replay, rejection and rollback do not advance activity. Reuse actual maintained activity
source keys, including the retained progress head after entry removal; never use migration time, release activation,
user-supplied start/completion dates or a browser sort over the whole owner. Historic missing activity remains
unknown and requires explicit migration/readiness, never a fabricated timestamp.

## HTTP contract

`GET /v1/libraryContinue?limit&cursor&view&realmId` has operation ID `library_continue.list` and a closed query.
Only `limit`, `cursor`, optional `view=BASIC|FULL` and optional UUID `realmId` are accepted. The shared paging
default is 20 and maximum 100, with integer minimum 1. Unknown `accountId`, state/status/type selectors, `filter`,
`orderBy`, direction, search, unknown view values and every other parameter return `400 invalid_request`. Continue does not reuse
the fixed status-tab shelf query or require status tabs as product navigation.

Success is closed `200` JSON:

```ts
{
  subjects: {
    subjectId: string;
    state: string | null;
    lastActivityAt: string;
    activeProgressSession: BASIC_SESSION | null;
    subject?: SubjectSummary | null; // FULL only
  }
  [];
  next: string | null;
}
```

Omitted `view` and `view=BASIC` preserve the original closed rows exactly, with no `subject` property. `FULL`
adds the optional nullable native
[`SubjectSummarySchema`](../../../services/kernel/src/semantic/contract/summaries.ts): `id`, `type`, `types`, nullable
`label: { value, language }`, `creativeWork` and nullable native `cover`. A cover retains only that schema's media,
dimensions, placeholder, variants, focal point and credit fields. A missing or withheld summary is null; it neither
removes a qualifying canonical ID nor grants access to its header. Summary failure retains the actual failure.
Use the current authenticated native `readSubjectSummaries` batch over bounded shown canonical IDs, with current
Access, language, deadline and route key, before the final Source/disclosure/version checks. Membership, BASIC
sessions, absence, ordering and readiness remain the same for both views. No per-row hydration or header endpoint
is required. View does not change the native cursor binding; BASIC and FULL may continue the same query.

A `realmId` further restricts the results. The existing
[`openRealmSubjectPopulation`](../../../services/kernel/src/content/feed-subject-scope.ts) intersects the owner's eligible
subjects with the selected current readable Realm's native publication population and rechecks that population
before delivery. It grants no subject disclosure or owner readiness. Malformed or repeated `realmId` is rejected;
selected Realm failures remain failures. The existing Realm read protects each selected population.

The Web adapter's generated `KernelClient.libraryContinue.get` uses one `{ limit: 6, view: 'FULL', cursor? }`
request. Missing, null, withheld, mismatched or malformed supplied summaries remain unavailable presentation,
never successful empty results. The fake's retained entry/session summaries are illustrative DTO inputs, not
native Continue responses or evidence of Source readiness. The fake uses only exact supplied summary IDs and
fields; unrecorded headers stay null, and unrecorded Realm population or signed pagination stays unavailable rather
than simulated. Web owns the existing Progress route captures; exact native recordings
remain unavailable until supplied by that owner. PatternStory plus AppShell Continue presentations at `/library/continue` map supplied recorded sessions and constructed empty, no-progress, unavailable, preparing, unknown and denied states for shared-shell review; they are not the actual route or native proof.

`state` is an exact data ID, not a kernel enum. `subjectId` is canonical. BASIC_SESSION reuses the existing HTTP
field set in [progress-routes.ts](../../../services/kernel/src/library/progress-routes.ts): `id`, `subjectId`,
`versionSubjectId`, `mode`, `unit`, `total`, `amount`, `locator`, `position`, `completedUnitCount`, `state`,
`revision`, `startedAt`, `completedAt`. Preserve decimal strings and nulls. Its stored subject reference remains
native even when the outer subject is canonical. Do not add account/route/transaction IDs, pins, release/profile
metadata, sparse-unit sets, progress changes or private history. Use private, no-store caching.

Order is fixed: activity descending, canonical subject ID ascending. The server keeps the exact SQL timestamp text
in the opaque keyset position, preserving submillisecond distinctions; JavaScript `Date` is not a seek-key codec.
Use the existing shared authenticated opaque list cursor and key ring, not Library-local signing or encryption.
Bind method/path, viewer, effective limit, source/query identity, partition epoch and canonical identity
currentness scoped to the actual source and complete query dependencies, including excluded and order originals.
A cursor grants nothing: authenticate and authorize every continuation and recheck current native sources
and subject disclosure. Malformed, tampered, foreign-viewer, foreign-query and changed-limit cursors return
`400 invalid_cursor`; changed relevant identity bases return `409 stale_cursor`, requiring a fresh first page. Shared
cursor expiration/key retirement retain their native invalid/stale outcomes. Pagination is live across requests;
moving activity can require refresh, and no historical account snapshot is promised.

An empty success means genuinely exhausted eligible input. A successful nonfinal page is filled. Relevant pending
identity work, missing meaning, unready candidates or incomplete disclosure return explicit readiness errors.
When a bounded scan advances through withheld candidates but still needs a row or lookahead, return
`202 { "preparing": true }`, `Retry-After` and a private `x-rezics-continue-cursor`. Retry the same query
with that value as `cursor`. The shared opaque list cursor binds the exact scan position and at most one
page of subject addresses to the viewer, query, owner version and source basis. Recheck membership, facts
and disclosure for those addresses before showing a page. Only a successful page supplies `next`.
GET never starts durable work. Unavailable dependencies retain their real errors.

## Native authorization boundary

Preserve exact native `platform_closed` and recognized `PlatformClosedError` as a closed region, distinct from
permission denial and dependency unavailability. Closure clears retained Continue rows and does not retry. It cannot
be rendered as an empty or admitted list.

Require bearer authentication, `library_entry:list`, `progress_session:list`, and the existing `personal_library`
and `reading_progress` gates, matching native shelf activity/BASIC-session disclosure admission. The actual
progress point/history operations used by acceptance additionally require `progress_session:read`; that existing
point scope is not an invented list scope. No new `library_continue` scope or fabricated readonly persona is introduced.
Require current list capabilities before private candidate or cursor reads. An active Bob/outsider can list only
their own Continue subjects; neither can select Alice through a query or reuse her cursor. Anonymous never gets
own rows. An empty-scope bearer receives `403` with `insufficient_scope` bearer challenge.

The shared fixture's `suspended` persona has a **pre-suspension revoked bearer**. Its native outcome is HTTP `401`,
JSON `invalid_credentials`, and `WWW-Authenticate: Bearer error="invalid_token"`. Do not mint a purported valid
suspended bearer to obtain 403. Password sign-in's `403 ACCOUNT_SUSPENDED` belongs to Auth and is not a Continue
response. Older Library prose about valid suspended tokens does not change this native credential outcome.

## Frozen native scenarios and delivered gaps

[continue-user-cases.test.ts](../../../services/kernel/test/library/continue-user-cases.test.ts) uses exactly one
`createReleasedDiscoveryFixture({version: 1})` world per bundled journey, production HTTP, real registered personas
and returned subject/profile choices. The
[released fixture ABI](../../../packages/definitions/src/released-discovery-fixtures.md) owns setup and cleanup.
Its `personal`, `profiles` and `privacy` prerequisite descriptors are not callable producers. At adoption there is
no integrated released Library population family export; the independent setup uses actual `createSubject` and
`request`, without duplicating a producer, custom Definitions release, SQL fact/permission writes or test handler.
Missing bundled choices, gates and routes remain meaningful native reds, not skips, missing-driver passes or
permanent throw placeholders. Existing profile and outcome assertions remain unchanged except the superseded
`view=FULL` rejection, replaced with unknown-view rejection. The existing
[`continue-http.test.ts`](../../../services/kernel/test/library/continue-http.test.ts) owns positive native FULL projection,
BASIC equivalence and view-independent continuation acceptance; this reconciliation does not duplicate it or
establish that it ran.

The executable cases require:

- Released Book's actual declared active-role state, without a session; session-only Book and
  Recipe with null state; exact union excluding completed-only, label-only, holding-only, follow-only and Bob-only.
- Native start/record/complete/state-clear transitions preserving independent state, sessions and history;
  a non-active explicit state plus an active session still qualifies.
- Two active sessions, recording the older one to choose it, and completing the displayed one to reveal the next.
- Raw first and final signed/opaque pages, fixed activity order, unique subjects, limit and viewer binding,
  tampering rejection, closed selectors, empty exhaustion and native revoked/unscoped/anonymous outcomes.
- Replayed GETs preserving exposed native entries, sessions, history, copies, follows, labels and Collections.
  This observable read-only case is not SQL cost or complete hidden-storage mutation instrumentation.

See the [released tracking profiles](../../../packages/definitions/src/library-profile-design.md#launch-data-and-release-cost)
for each Type’s primary unit. Video works use `video.work` with progress in minutes.
Book uses `book.reading`; Recipe uses `recipe.cooking`. Both declare
`legacy-five` with `in_progress` as the active state ID. Profile IDs are not state literals. Select by the accepted
state's role and retain its actual ID; neither profile name licenses invented `reading`, `playing` or `cooked` values.
This release data establishes no native session/support implementation or word/form/diet fixtures.

A separate **generic plumbing** case reuses
[`createProfileEntryFixture`](../../../services/kernel/test/library/support/profile-entry-fixture.ts), whose actual compiler
output declares `playing` active for its custom game type. It uses that fixture's native owner HTTP, existing scopes
and gate administration. It supplies independent coverage against hard-coded active state IDs; it is not a bundled
discovery world, bundled-data evidence or a substitute for the released Book/Recipe journeys. Its custom releases
do not close the historical bundled-release gap below.

Two immutable historical bundled-release variants remain a **delivered fixture gap**. The producer must supply real
published release bytes and ordinary activation/rollback that (a) rename/change an active state ID/role and (b)
remove a formerly accepted state or progress choice. Runtime acceptance must preserve old facts' exact pins,
membership, session admission and activity from their accepting release while rejecting unsupported fresh writes;
it must cover old active meaning versus new non-active meaning and the reverse. Do not fabricate v2 bytes, mutate
the single world's release or claim these history cases passed. The missing historical producer remains an explicit
gap, not a reason to weaken these requirements or reject the delivered bundle's actual active state.

Runtime also requires native canonical merge/unmerge, withheld-original/readable-terminal, current source
revocation on continuation, pending/published epoch restart, missing-pin readiness, exact SQL submillisecond/tie
keys and finite preparation/crash/replay cases through the shared owners' real producers. This two-file adoption
does not fabricate their missing fixture controls or claim their execution. A separate approved shared owner leaf
owns not-cooked queries; no new not-cooked endpoint or predicate is specified here.

The older [shelf contract](../../../services/kernel/src/library/shelf-contract.md) Continue=`in_progress` query is
superseded **for Continue** by this document. Its fixed status vocabulary and mandatory tab navigation do not apply.
Followup reconciliation must link this owner contract from the shared Library/shelf writer's files and remove
their obsolete Continue guidance at that writer's cutover; those files are intentionally unchanged in this adoption.

## Cost

The Web destination admits absent or nonempty opaque cursors of at most 4096 UTF-16 code units; malformed and native invalid/stale positions require explicit newest-page navigation that preserves other URL fields. Loading and retry retain the requested position; neither denial nor unavailability is an empty resume list.

### Window navigation

Keep the cursor trail in one memory-only QueryClient record for the Router history visit. Only an exact successful
native page read commits a staged move; reader identity replacement or newest-page recovery retires that trail.

Next stages the supplied native `next` cursor. Previous returns to the latest accepted predecessor, and First deliberately reads the native first window. A fresh direct visit to a later cursor has no invented Previous, but can choose First. A staged target becomes current only when that exact address returns a loaded native result; preparing, denied, signed-out, unavailable, malformed and stale results do not advance history. Retry repeats the same staged address. Stale recovery removes only `cursor`, preserves other query fields and the fragment, and starts without the retired trail.

The Continue and historical Progress handoffs keep the exact admitted saved address. Malformed or stale addresses do
not trigger an automatic read or silently replace authority. Recovery is an explicit first-page GET that removes
only the invalid cursor, preserves other valid query fields and the fragment, and retires the previous cursor trail.

The route visit retains at most eight accepted predecessor cursors, the current cursor and one staged target. Each cursor stays within the existing 4096 UTF-16 code-unit address bound. Store coordinates only: keep at most the current six FULL native rows in the existing reader, with no copied page bodies, sessions or historical Subject cache. One deliberate movement makes one existing native read; there is no prefetch, refill, second reader or durable storage. Keyboard heading focus returns only while the initiating intent remains eligible and still owns focus.

- Touches: owner-local indexed active-role/session candidates, accepted meaning/current disclosure, canonical
  epoch and bounded BASIC session projection. Indexes remain derived discovery, never personal truth or permission.
- Bound: [filtered-list](../search/filtered-list-cost.md#cost) direct/ready/preparation and useful-page budgets, including actual
  candidates/rejects/lookahead, original/source/terminal Access, rows, buffers, statements, connections and bytes.
  No growing owner/session-history sort/count, per-page original-home sweep or private public mirror. Use indexed
  top-active probes for emitted subjects, not sparse-unit/history enumeration.
- Growth check: runtime requires native 64/512/4096 owner population, session/history and alias axes, first/deep/empty
  pages, actual counted units, readiness, retained preparation and useful-page completion. This specification reports
  no measured progress/cost or whole Library completion.
