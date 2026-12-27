# My ratings

[Kernel Rating](../README.md)

Use [the account page reader](../own-votes-page.ts) for current answers. Use the [selected-key reader](../vote-readback.md) for shelf enrichment. [Classification assessments](my-assessments.md) have their own inventory.

Own-votes imports the shared native question/vote response schemas from the pure
`vote-response-schemas.ts` leaf; `schemas.ts` re-exports the same objects. This keeps Web page/action validation
independent of Content runtime initialization; Content validation and Accounts scope composition retain their owners.

`GET /v1/me/rating-votes` (`rating.own_votes_page`) mounts the account-home native inventory under
`rating:vote`, authenticated bearer access and the existing `personal_library` exposure gate. It accepts optional
`cursor` and `audience` query fields. Omit the audience to select both public and private answers. A selected
audience uses `vote_audience_current_page_idx` to seek the same ordered window within that audience. Unknown
fields, including voter, selection, search, sort and limit, are rejected.
Responses use `Cache-Control: no-store`. `register.ts` exports `createOwnVotesReader`, `OWN_VOTES_PAGE_SIZE`,
`OwnVoteActions`, `OwnVoteEntry`, `OwnVotesPage` and their mounted schemas. The factory takes the existing
`{pool, access, tokens, routeKey, clock?}` dependencies; `page(actor, {cursor?, audience?}, deadline)` returns the same DTO.
The default Kernel passes its existing trusted route key; the inventory needs no separate writer, projection or worker. Existing vote effects and session-token transport remain the mutation authority.

List current votes on shared questions in question/target key order; retain merged source identities and withhold
their mutation links because the existing command resolves to the terminal and cannot withdraw the old source safely.

A reclassified, still-current Subject can leave an answer whose grain no longer fits. Its owner receives
`clear_only` with reason `target_changed`, including after the count is withdrawn. It is absent from
the profile. An exact revision can clear that answer without displacing another original. Read
[personal questions](personal-questions.md#find-an-original-answer) through the independent owner directory
and comparison. All, Public and Private here select only shared questions. A private audience on a shared
vote can still contribute to a population. Personal scores never do.

The fixed raw window consumes twenty non-cleared `(question_id, target_id)` keys and at most one lookahead on
the authenticated account's route. `vote_own_current_page_idx` physically excludes cleared rows. It does not
sort by change time or invent chronology. Changing a value keeps its key; clearing removes it; reapplying before
the consumed key is observed on a fresh traversal. Inserts after that key may appear later. This live cursor
promises neither a historical snapshot nor continued readability of previously consumed rows.

The public profile projection `GET /v1/accounts/:accountId/rating-votes` takes only a cursor. It always seeks
the public audience, including for the voter. The observed and final Account snapshots must admit the active,
unfenced account with an exact public handle claim and `publicViews.collections` enabled. Otherwise the route
returns 404. The public DTO includes the account ID and handle, current Subject summary, question and units.
Only active questions passing Global definitions or Realm Access and current readable, identity-admitted,
self-counting Subjects qualify. The final vote read suppresses withdrawals and visibility changes. The public
window shares the twenty-key bound and sparse continuation. It exposes no owner advice or vote history.

Continuation is sealed to operation, audience, viewer, account, client, delegator, normalized complete scopes, authentication epoch, current-native
selection and ordering version, using the observed native account-home epoch. The injected clock and shared signed
cursor service retain their fifteen-minute expiry. Current
account kind/state/fence/epoch is checked before cursor decoding and before vote payloads. The twenty selected
source keys alone enter native identity, Subject summary and question observations. Question reads group exact
IDs by home, join only their label/lifecycle heads, release the home, and check each represented Realm through
native Access. Global questions retain the existing vote command's disclosure rule. No mounted point GET is used
for hydration. Final question, original/terminal disclosure, identity and account observations qualify rows and actions. Labels
come from `readSubjectSummaryObservation`; its final `current()` witness rechecks actual source-home epochs and
positions and freshly prepared native disclosure. Changed summary sources fail with retryable unavailability,
never old labels. A final exact-key account read suppresses concurrently cleared votes; a changed selected slot or
question observation fails for retry at the same frontier, rather than combining observations from different operations.

Each entry includes the original `targetId`/`questionId`, current permitted `subject` summary and `subjectHref`
(the native Subject GET), current `question` label/scale/lifecycle, and `own: {audience, units, revision, at}`. Units equal
zero remain present. For a Realm question the owner row also carries the current `realmTitle` for
`question.realmId`. The two existing checks per represented Realm supply this title. A changed title
requires retry at the same frontier. A denied Realm still withholds the row. Global questions and the
public profile omit this field. It identifies the question source, independent of membership or counting.

A merge can show multiple original votes with the same terminal summary; their source keys
never collapse into an invented canonical vote. A pending identity suppresses a row. Unavailable identity,
release or authority work fails the complete request with a retryable problem, retaining the caller's unconsumed
frontier. An empty or short eligible page keeps `next` when raw continuation exists; it never refills to twenty.

`actions` is a closed union: `editable` supplies `put`, `clear`, `readback`; `retired` supplies clear/readback and
`reason: question_retired`; `unavailable` supplies `merged_source` or `identity_pending` without mutation URLs.
All links target the exact existing `/v1/subjects/{id}/ratings/{questionId}/vote`. For a supported row, PUT integer
units using one idempotency key, keep the returned `rezics-session-token`, and retry an uncertain response with
that original method/path/body/key. GET readback uses that exact source. For DELETE, freeze the displayed
`own.revision` as [the expectedRevision query](votes.md#http) with a new stable key, including
on a retired question. Keep that query and key together on retry. A stale clear requires a new read and decision.
A successful clear normally reads back as 404. A new answer can already occupy the same pair by then.
Own units imply no public mean, private rank, provider figure or Realm contribution. Aggregate freshness remains
the existing aggregate read's explicit `freshness` contract; the page does not claim aggregate completion.

`prepareVoteTarget` in `votes.ts` is shared by the writer's initial preparation, every native attempt before
receipt replay, and two request-local observations for each selected unmerged slot. It observes the actual question
and original-to-terminal resolution through native Access. The account snapshot repeats the writer's current account
requirements, native identity-effect admission and existing Library command gate. Retired definitions offer only
clear/readback when those conditions hold. Advice grants no authority: PUT/DELETE repeat their own authorization,
preparation and locked native admission on every attempt. No new writer, authority copy or lifecycle is installed.

A fenced native account home or closed existing Library command gate returns closed `unavailable/read_only`
action advice without mutation links; changed retained summary, question or slot observations require same-input retry.

Examples for Web's existing account reader and Subject assessment owners:

```ts
// Populated: exact identities and existing native transport, including a valid zero.
{ viewer: { accountId }, votes: [{ targetId, questionId, subject, subjectHref,
  question, own: { units: 0, revision: 1, at },
  actions: { state: 'editable', put: votePath, clear: votePath, readback: votePath } }], next: null }
// Retired questions preserve withdrawal, with no PUT link.
{ state: 'retired', reason: 'question_retired', clear: votePath, readback: votePath }
// A merged source keeps its exact original key and withholds all command links.
{ targetId: sourceId, actions: { state: 'unavailable', reason: 'merged_source' } }
// Empty; deliberately withheld raw windows can instead retain a continuation.
{ viewer: { accountId }, votes: [], next: null }
{ viewer: { accountId }, votes: [], next: opaqueCursor }
// After clear, exact-source GET returns the same 404 used for an unknown or concealed slot.
{ status: 404, code: 'not_found' }
// Failed load is HTTP 503 with a retryable problem, never the empty DTO.
// Revoked/suspended or missing rating:vote is HTTP 403; signed out is HTTP 401.
// A fenced home/closed native command gate preserves the readable row without action links.
{ state: 'unavailable', reason: 'read_only' }
{ state: 'unavailable', reason: 'identity_pending' }
// A retryable 503 keeps the original cursor. Reload that exact cursor after recovery.
// Uncertain PUT/DELETE retains the original method/path/query/body/key and uses exact-source GET readback.
```

Verify [Web account inventory](../../../../../apps/web/src/stories/library/reading-activity/own-votes.stories.tsx)
on phone and desktop, including change, clear and failure recovery.

## Raw current-vote selection Cost

- Touches: `readOwnVotesRawPage` checks one current account primary key, then seeks the partial Rating index by
  route, voter and complete question/target continuation. The mounted caller independently binds the account home.
- Bound: one account row and at most 21 indexed current votes; at most 20 selected payloads enter hydration.
  Stored fields have fixed UUID/integer/timestamp widths. B-tree positioning grows logarithmically with current
  keys; cleared rows are absent from the selection index. No count, residual tombstone filter or refill scan.
- Growth check: focused outcome coverage exercises twenty selected keys, sparse eligible output and continuation.
  Independent native 256/1024/4096 growth and strict partial-prefix plans require separate evidence.

## Current own-vote page Cost

- Touches: three account-home repeatable-read snapshots (pre-cursor, raw selection, final supplied-key read),
  each with partition binding, a second native partition-state read and current account admission; the raw helper
  repeats account admission. Final selection probes at most 20 exact vote keys and the native Library command gate.
  Two question passes group Q <=20 definitions by home, reading exact definition/label/lifecycle heads and preparing
  and evaluating native `readRealm` for R <=Q represented Realms per pass. Four batch identity observations remain:
  initial mappings, initial readable originals, final readable originals and final mappings. Each batch collects
  twice, with source-home owner/source batches and control-home owner/pending-group/current-closure batches.
  Each readable-original pass prepares original AND terminal Access and reads both references, even for ordinary
  sources. For P <=20 selected visible unmerged slots, two `prepareVoteTarget` passes additionally read a native
  question, its Realm when applicable, one identity mapping and original AND terminal prepared Access/reference
  observations. The final account snapshot performs at most S <=20 exact native `admitIdentityRatingEffect` probes,
  each with direct redirect and identity-home owner/cutover/control reads, matching the writer's native location.
  Two independently anchored Global release reads bracket the shared summary. `readSubjectSummaryObservation`
  projects at most S terminals; its final witness prepares native Access for disclosed initial/representative
  batches, reads all participating partition bindings and epoch/positions and evaluates each check afresh. All
  preparation releases its checkout before another home is acquired; every snapshot has BEGIN/isolation/COMMIT or
  rollback, pool acquisition and deadline work. The reader has no command runner; actual PUT/DELETE retain their
  existing preparation, authorization-before-receipt, locked vote/count/admission, event/receipt/commit and replay
  phases from the [Rating cost table](../README.md#cost), including the shared Library gate and registered effect runner phases.
- Bound: at most 21 raw votes, 20 exact final vote points, four account points, six account-home partition points,
  one Library gate point, 2Q question/label/lifecycle points plus 2P native command question/label/lifecycle points,
  2R grouped Realm observations plus up to 2P command-preparation Realm observations. Identity work comprises four
  batches plus 2P individual mapping observations, 4S readable-source reference checks plus 4P preparation reference
  checks, and S effect-admission probes. These are supplied-key bounds, not a numeric ceiling on nested authority.
  The summary owner includes current labels, original-language/image slots, up to twelve representative-edition
  keys and one chosen edition per terminal, up to three planning attempts, native disclosure for all addressed
  Subjects, selected Content media/custody and independently anchored source fences. Its final witness retains
  actual source-home epoch/position components and selected/disclosed batches and repeats native authority work.
  Cold release reads include the complete released bundle. Charge physical rows and raw/materialized/retained/
  serialized bytes for every nested pool, Access proof, statement/expanded-slot candidate, label, cover/credit,
  retained observation and final DTO, not only twenty vote scalars. Existing Performance corrections still apply;
  neither output limits nor fixed keys prove a whole-operation physical or byte ceiling. Empty raw pages stop
  before foreign work; denied scopes/security episodes stop before private payload selection. Operational failure
  returns no page/frontier; callers retain the exact input for retry.
- Growth check: `test/rating/own-votes-page.test.ts` uses production Kernel, native Access, signed-account fixtures
  and registered Rating effects for native mutation/replay/readback, sparse pages, two devices and dependency
  recovery. All-pool controls/rows/bytes and strict by-ID physical-prefix plans at independent 256/1024/4096
  growth, including question/Subject revisions, require independent evidence. Review physical costs
  before setting the nested numerical ceilings.
