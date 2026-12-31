# Realm question authoring and selection

[Kernel Rating](../README.md)

[Author a question](../question-authoring.ts), manage its [caption](#question-caption-maintenance)
or [retire and restore it](question-lifecycle.md).

## Define a question for a club

For the [book example](../../../../../docs/capabilities/catalogue/scores.md#which-book-rating-changes), use the
standard question to compare overall enjoyment among club members. To ask about characterization,
first check the club's active definitions. Reuse the exact question if it fits. Otherwise a manager
can send the following body to `POST /v1/realms/{realmId}/rating-questions` with an `Idempotency-Key`.

```json
{
  "meaning": "How convincingly does this work portray its characters? 1 means poorly and 10 means exceptionally well.",
  "label": "Characterization",
  "grain": "work",
  "scale": { "min": 1, "max": 10, "displayStep": 1 }
}
```

Keep the returned question ID. The [writer](../question-authoring.ts) records the creating account
in `owner_id` and the club in `realm_id`. The former identifies who acted. The latter determines
the definition's directory and read authority. Neither establishes that the creator is a counted
member. [Population selection](votes.md#audience-and-population) is a separate operation.

To keep a criterion for one reader across books, create a [personal question](personal-questions.md).
Only its owner can read it and its scores never enter an aggregate. A private answer to a shared
question still counts in eligible populations. Matching captions cannot combine answers.

## Create and read a definition

The creation body is strict JSON. `meaning` fixes what is being judged (1–2,000 Unicode code points).
`label` supplies the initial caption (1–200 code points). Both must contain nonblank text and exclude
NUL. The writer preserves intentional whitespace. Grain is `work`, `release`, `episode` or `character`.
A changed meaning, grain or scale requires a new ID. Correct the caption separately to preserve
the question and its existing answers.

The creator must be a current authenticated account with ordinary native `realm:manage` authority on that
selected active Realm. Membership and role names are not substitute authorizations. `resourceAuthorization`
prepares and verifies current Access for each command attempt before receipt lookup; revoking manage denies
an exact replay before it discloses the earlier result. The command writes one question, receipt and registered
`com.rezics.rating.question.created.v1` event in the Realm's single native partition. Its generated ID encodes
that Realm's route. The receipt digest binds the principal, operation and complete definition.
Changed inputs with the same key conflict.

Success, including an authorized exact replay, returns HTTP `201` with
`{ id, realmId, meaning, revision: 1, lifecycle: { state: "active", revision: 1 }, label, canonicalLabel: label, labelRevision: 1, grain, scale }` and ordinary session progress. Meaning, provenance,
revision and scale persist together. A database trigger rejects changes to authored definitions. Existing
legacy definitions retain their previous representation and the seeded standard question remains unchanged.

Supported authoring scales remain integer stored units with `0 <= min < max <= 20`, positive integer `displayStep`,
and `(max-min) % displayStep === 0`. Binary `0..1` and integer `0..10` questions are supported by the installed
vote path. Votes must lie on the exact selected scale. Display mapping is consumer-owned: custom `0..10` does not
inherit the standard question's half-point display mapping. [Storage and event delivery](figures.md#bounded-scale-delivery) support 0..4096.
Authoring and [protected ranking](realm-order.md) admit only 0..20. A definition alone gives no
evidence of population readiness.

`GET /v1/rating-questions/{id}` refreshes the exact selected definition. Realm definitions add
`realmId`, `meaning`, `canonicalLabel`, `labelRevision` and lifecycle state to the [Global shape](votes.md#http).
`label` is the current caption.

## Find a Work question across Realms

Use `GET /v1/rating-questions/work?prefix=char&limit=20` or
`client['rating-questions'].work.get({ query: { prefix: 'char', limit: 20 } })`.
Omit the prefix to browse. A literal prefix can have up to 64 Unicode code points before and
after NFKC normalization. The [reader](../work-question-directory.ts) seeks the first 64 code
points of each lowercased NFKC current caption in C order, breaking ties by question ID.
The page size is 1–20, default 20.

Each row in `{ rows, next }` pairs the complete active Work definition in `question` with its
[current community label](../../community/docs/discovery.md#resolve-known-realms) in `community`.
Keep `question.id` and `question.realmId` together. The latter equals `community.id`. Two
communities can use the same caption or title. Access uses the current reader's `realm:read`
decision, including protected grants and bans. Guests can browse. The standard Global question,
personal questions, other grains and retired definitions are outside this index. No existing vote,
membership, follow or Subject placement is required to find an eligible public question.

Pass a non-null `next` as `cursor` even when `rows` is empty. One page consumes one window of
candidate keys. The encrypted 15-minute cursor binds the literal prefix, size, reader authority
and placement generation. Restart after `invalid_cursor`. Missing co-located coverage gives
`partition_unavailable`. Each page reads current state. Corrections can move a caption past a
saved position in either direction. Deduplicate by ID, restart to see earlier insertions and
refresh the exact selected question before acting. For the request bound see
[Work question discovery Cost](question-lifecycle.md#work-question-discovery-cost).

## Find a question in one Realm

Use `GET /v1/rating-questions?realm={realmId}&grain=work&prefix=char&limit=20` to find the club's
active Work questions beginning with “char”. Keep the selected ID even when two questions have
the same caption. Their meanings and scales can differ.

- Omit `prefix` to browse one grain. Supply only `prefix` with the Realm to search across all four
  grains. Either filter selects [current caption order](../question-directory-names.sql).
- A literal prefix accepts 0–64 Unicode code points before and after NFKC normalization and excludes
  NUL. Whitespace, `%` and `_` are literal. The database compares the first 64 lowercased NFKC code
  points in C order, breaking ties by question ID. An empty prefix starts at the first name.
- Omit both filters for the existing UUID order. Omit the Realm for the [Global directory](votes.md#http),
  which rejects both filters. Unknown, duplicate or invalid fields return `400`.

Each response contains `{ ratingQuestions, next }`. Follow a non-null `next` with the same selection,
viewer and limit (1–20, default 20). The opaque cursor binds every verified credential field, sorted
distinct scopes, the Realm and its lifecycle generation. Name order also binds the grain, literal prefix,
last consumed name and ID, and the Realm's active caption generation. Correcting an active caption can
move it across the cursor, so those pages require a restart after a correction. UUID pages keep their
positions. Each page observes current data, so a new question inserted before the position is visible
on a fresh search. Cursors expire after 15 minutes and fit 4,096 characters.

The [reader](../question-directory.ts) checks native Realm readability before and after its bounded
question-home snapshot, then rechecks the relevant generations before release. Global pages also
recheck caller readability. A point read performs one exact question-home metadata seek, one home
binding and one current authority observation after releasing the metadata snapshot.
[Directory costs](question-lifecycle.md#selectable-directory-cost) include the lookahead and both checks.

Unknown or unreadable questions/Realm selections return `404`; missing manage returns `403`. Invalid definitions
return `400`; changed idempotent inputs return `422`. Native authority, moved-home, admission or database failure
retains ordinary `503` unavailable states, never empty metadata or allowed admission. Protected labels cannot
enter the default Global directory. Vote writes recheck question readability during every native command
preparation before receipt disclosure; private own-vote reads also recheck it. Standard vote admission retains
its existing scope contract. Aggregate and population HTTP handlers select current readable metadata before
reading numeric results. Low-level aggregate functions remain trusted computation ports, not disclosure ports.

[`readVisibleRatingQuestion`](../index.ts) checks current authority on initial and continuation reads.
[`ratingQuestionView`](../question-view.ts) projects the admitted question’s provenance, meaning,
revision, grain, scale and Realm lifecycle for consumers including ranking. Content hides a citation to an
unreadable custom question while keeping the readable post on point and board pages. Authority failures
propagate. Standard citations keep their existing behavior. For a newly attached citation, Content verifies
the author’s current vote and [Rating checks the shared question scale](../review-citation.ts) in the same command.
Search owns query and partition coordination. See [Realm publication and ranking](realm-order.md),
[membership repair](membership.md) and the [mounted route inventory](../../../test/kernel.test.ts).

The installed client uses `createKernelClient(origin, options?)`, then
`client['rating-questions'].get({ query: { realm?, grain?, prefix?, limit?, cursor? } })` or
`client['rating-questions']({ questionId }).get()`. Public `RatingQuestionDirectoryQuery`,
`RatingQuestionDirectory` and `RatingQuestion` types derive from the complete mounted route declarations.
Populated and empty successes share `{ ratingQuestions, next }`; an empty page with `next` still requires explicit
continuation. Concealed selections return the ordinary `not_found` problem. Dependency failures return their
ordinary retryable problem and no page. Retry the identical query. A `400 invalid_cursor` requires an explicit
first-page restart. Vote admission retains its independent conditional guard.

Focused outcomes live in `test/rating/realm-question-authoring.test.ts`: native manage grants, creation and exact
replay, changed-input conflict, persisted author/provenance, point/selection refresh, binary and `0..10` scales,
protected/ban denial, current vote admission and manage loss before replay. Physical growth requires separate measurement.

## Realm question management page source

`GET /v1/realms/{realmId}/rating-questions/management` composes the existing Realm directory and optional
`selectedQuestionId` for an authenticated current reader. It returns closed `viewer`, `realmId`, `directory`,
`actions` and `selected` fields, with `Cache-Control: private, no-store`. Unknown and concealed Realms or exact
selections share `404`. It does not initialize a question or change any existing writer. The mounted schema is
the source for generated types. Each rating schema file keeps `closed`, `id`, `grain` and
`revision` as same-file values so load-time schema objects never read another Kernel file. The official
client publishes that closed management page and caption history as runtime schemas (`CLIENT_RUNTIME_ENTRIES`)
and derives `QuestionManagementPage`, `QuestionLabelHistory`, `QuestionCreateResult`, `QuestionLabelResult`
and `QuestionLifecycleResult` from the installed callables. Web validates those schemas and
acknowledges commands only from the matching success bodies; a current question readback cannot acknowledge
an uncertain command. Create acknowledgement reads the installed POST data union and compares the mounted
201 body; treaty optional-field and literal widening is not a second public type.

Management reuses the native active-question directory; a retired definition remains inspectable by
exact selection, with Restore advice only when current native `realm:manage` permits it.

The directory consumes 20 raw keys plus one unconsumed lookahead. Empty sparse pages preserve continuation;
there are no totals or automatic refills. Its distinct cursor binds Realm, selected id, sorted credential authority,
page size and the existing lifecycle generation/epoch-2 frontier. Invalidated lifecycle continuation requires an
explicit restart. Caption changes preserve management and unfiltered selection cursors. Global questions and
questions belonging to another Realm return `404` on exact management selection.

Selected `question` keeps definition `revision`, `labelRevision` and `lifecycle.revision` distinct. `readback` and
`history` point to the existing exact question and caption methods; history is never a substitute definition.
`actions.create` is either the existing POST method/href or null. Selected `actions.caption` carries only the
existing PUT href and `expectedLabelRevision`. Selected `actions.lifecycle` carries the public `:retire` or
`:restore` POST href and `expectedLifecycleRevision`. Exhausted heads offer no corresponding action. Advice comes from
current native Access for `realm:manage`; ordinary membership, readability and creator identity grant none of
these commands. Unavailable advice fails the entire page rather than looking like denial or an empty directory.

After advice preparation the source requalifies Realm disclosure and checks the generation and exact selected
metadata again. Changed selected metadata requires fresh inspection (`409`); lifecycle generation changes use
the native invalid-cursor response. Commands retain authorize-before-receipt and original same-key replay rules.
Readback is a separate current observation and cannot acknowledge an uncertain command. A future browser consumer
must retire forms and original intents on private-visit replacement, and retain the original cursor on failed
continuation. This source alone does not establish that browser behavior or recorded presentation.

Each mounted management read and command keeps a retiring lease over its original browser session
observation, exact route address and source object; acknowledged mutations keep forms read-only until the next exact
readback, and only an uninterrupted explicit selection or acknowledged action may hand focus to the connected heading.

The exhaustive mounted-route assertion in `test/kernel.test.ts` must include this additive GET; updating that
entry changes no shared writer or authorization contract.

### Management page Cost

- **Touches:** the paired directory observations and bounded Realm-home snapshot; optionally one exact selected question
  observation and its Realm disclosure; native Access preparation/evaluation for current `realm:manage`; a final
  Realm observation and Realm-home snapshot that recheck lifecycle generation plus exact selected metadata and heads.
  Authentication, Accounts, grants/roles, host and Realm eligibility inside these calls remain chargeable, and no
  connection stays open during foreign authority preparation. Caption history is a separate native operation.
- **Bound:** fixed 20 consumed directory keys plus one unconsumed lookahead and at most one independently selected
  question, read again by key after advice. Joins seek only those keys' caption/lifecycle heads. Meaning stays at most
  2,000 code points, each caption 200, native scale integer 0..20, cursor 4,096 characters and response 1 MiB.
  The 21st directory key is a native unconsumed lookahead. Byte validation limits retained bodies and serialization;
  it does not establish physical index or nested Access bounds, so nested authorities and examined prefixes remain
  chargeable growth inputs.
- **Growth check:** `test/rating/question-management-journey.test.ts` pins empty and 20-row continuation, the exact
  retired selection, independent caption/lifecycle heads, and loss of current authority. Its measured native
  management read grows unrelated questions, caption revisions, votes and authority independently at 256/1024/4096;
  rows, statements, blocks, backend reuse, Access work and physical access paths are accounted together.

## Question caption maintenance

Label revision 1 resolves immutable creation wording; separate caption heads start at 1, corrections
append from 2, and point/directory views expose `canonicalLabel` alongside current `label` without changing
measurement metadata.

`updateQuestionLabel(deps, actor, { questionId, expectedLabelRevision, label }, context)` is mounted at
`PUT /v1/rating-questions/{questionId}/label` with `Idempotency-Key`. A signed-in currently authorized Realm
curator supplies an exact integer presentation revision and a nonblank caption of at most 200 Unicode code
points, with no NUL. Original bytes, including whitespace, are retained. The result is
`{ questionId, labelRevision, label }` plus ordinary session progress. There is no operator shortcut, inferred
ownership, Global/standard authoring or permission formula. The native Realm `realm:manage` decision and current
question/Realm readability run before receipt lookup on every attempt, including retry after revocation. Missing
and concealed questions both return `404`; a readable question without manage returns `403`. The existing
producer's released preparation proof and evidence deadline govern command races; no metadata checkout spans
native Access preparation. The question and active Realm are validated in that native preparation. A lost or
erased question cannot be recreated by receipt replay.

The question-home command locks one presentation head, compares the expected label revision, inserts one
immutable revision, advances its separate head and records its ordinary receipt and registered
`com.rezics.rating.question.label-changed.v1` event atomically. A conflicting head returns `409` with no state
change. Reusing a key for changed input returns `422`; an ambiguous response retries the exact same body/key.
Even an identical caption appends a revision when explicitly submitted at the correct head. The event contains
only question/Realm IDs and presentation revision, never caption text or copied profiles.

`readQuestionLabel` (`GET /v1/rating-questions/{id}/labels/{labelRevision}`) resolves exact retained bytes.
`readQuestionLabelHistory` (`GET /v1/rating-questions/{id}/labels?limit=1..20&cursor=...`) returns
`{ labels, next }`, with each label `{ questionId, labelRevision, label, at, author }`. Revision 1 reads the
canonical creation label and creator directly from the immutable question; its timestamp is null because the
producer did not retain one. Corrections retain exact author ID and authoritative command time. Authors use
Access's current `readPublicIdentities` allowlist, including deleted identity tombstones and absent/pending
identity omission (`author: null`), with no profile copies. Exact caption references identify the question and
presentation revision, independently of author/account history.

History is ascending, with a signed initial revision ceiling, strict consumed-revision keyset and at most 20
consumed rows plus one unconsumed lookahead. Tokens bind viewer credential/session authority, question, Realm,
native home partition and epoch, limit and ceiling through the existing 15-minute seal; another viewer, question,
limit or home cannot reuse them. A home epoch change retires a continuation as `stale_cursor`; same-epoch caption
appends stay outside its signed ceiling. Every request checks current question/Realm disclosure before source reads,
retains the native question and raw page observations while current author identities hydrate, then rechecks both
before output. Each author uses Access's public identity allowlist twice, so a name change is reflected after later
identities hydrate. A deleted identity may show the allowed tombstone until [account erasure](membership.md#account-erasure)
removes the author reference. That revision then returns a null author. Absent and pending identities stay omitted.
Every anchored observation releases before another home is checked out. Ban, concealment, question loss and
account/session fences remain current native decisions; old tokens and exact references grant no disclosure
authority. Failures propagate as unavailable, never as empty history. Retention follows the native question:
revisions persist independently of author profile lifecycle, remain concealed with that question/Realm, and cascade
only if the native question is physically removed. This command introduces no deletion, retirement, author-history
restoration or lifecycle jobs.

Exact caption reads retain their original question, revision rows and author observations through the same
released hydration and final source checks. If their home epoch changes, they return unavailable; history
returns `stale_cursor` so its caller can explicitly restart. Neither path falls back to an older caption.

The mounted consumer uses `createKernelClient(origin, options).ratingQuestions({ questionId })`: `label.put`
takes `{ expectedLabelRevision, label }` and `Idempotency-Key`; `labels.get({ query: { limit, cursor? } })`
returns the closed `{ labels, next }` DTO; `labels({ labelRevision }).get()` resolves an exact caption.
`@rezics/client` exports `QuestionLabelInput`, `QuestionLabelResult`, `QuestionLabel`, `QuestionLabelHistory`
and `QuestionLabelHistoryQuery` from those mounted declarations. Each label contains
`{ questionId, labelRevision, label, at, author }`; author is the active identity allowlist, a deleted tombstone
or null. A populated result may have a continuation; `{ labels: [], next: null }` is an admitted empty result,
never a concealed question (`404`) or failed dependency (`503`). Retry a failed read with the exact query;
only `409 stale_cursor` requires an explicit first-page restart. After correction, refresh current display and
history independently of measurement revision; replace retained rows and cursors when viewer authority changes.

`question-read.sql` keeps canonical `label` and measurement `revision` unchanged and adds separate
`presentationLabel`/`labelRevision`. Existing actual callers (`votes.ts`, `aggregate-read.ts`,
`public-figure-http.ts`, and `question-directory.ts`) retain canonical measurement fields. Only
`ratingQuestionView` selects the latest caption for HTTP point/directory presentation and also emits
`canonicalLabel`; immutable meaning, scale, grain, population and vote units never change. Frozen rank/prior
references must continue using canonical measurement metadata. Corrections maintain the active caption index
and [invalidate name order](#find-a-question-in-one-realm) in the same transaction.
Aggregate and population records stay unchanged.

### Operation Cost

- **Touches:** A command uses bounded native question/Realm authorization, one head lock, one revision insert,
  one head update, one active caption index change and generation upsert for a selectable question, and the
  ordinary receipt and event. Point and UUID directory reads use one head primary-key join per question.
  Exact caption reads observe the creation or retained revision twice. History uses two question-home indexed
  `(question_id, revision)` keysets and question points, current question/Realm disclosure at both ends, and a
  final home epoch point. Exact reads also finish their question and home observations. Up to 20 author IDs each use two released account-home identity reads. The read has no
  runner phase; the existing writer retains its single registered event path.
- **Bound:** Each raw page returns at most 21 label rows and only 20 consumed authors are hydrated, twice; source
  materialization is at most 42 label rows and 40 identity results, with one partition row per anchored read.
  Each read-only home transaction uses `BEGIN`, a local statement timeout and `COMMIT`; all pools are released
  before the next home. Captions occupy at most 800 UTF-8 bytes each before JSON encoding; the response contains at
  most 20 labels and 20 current public identity DTOs. SQL pushes the correction limit before union ordering. No
  per-request census, refill, all-partition scan or invisible MVCC estimate is included. Index descent grows
  logarithmically with retained captions; full traversal grows by page count. Directory costs retain their
  existing 20-row budget with one additional local head seek per row.
- **Growth check:** `test/rating/question-label.test.ts` covers the connected native journey, exact-caption
  author privacy, current author disclosure, same-query identity/source retry and epoch retirement during final
  source disclosure. Physical native proof remains required for independent unrelated and selected
  identity/source/authority histories at 256/1024/4096 with fixed keys, homes, admitted byte caps and page limits.
  This includes actual Access preparations/evaluations, SQL and transaction controls, physical plans and rows,
  foreign pools, materialized/retained/serialized UTF-8 bytes, registered command/effect phases and cold retries;
  local row bounds alone establish neither all-pool costs nor custom rank costs.

A native question-home epoch change returns `409 stale_cursor`, while same-epoch caption appends preserve
the captured ceiling.
