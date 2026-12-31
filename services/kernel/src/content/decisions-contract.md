# Review a moderation decision and appeal

Read [the moderation decision](moderation-decisions.ts) by its exact key. Resolve current target context and
[appeal status](own-appeal-status.ts) separately before offering an action.

## Publication moderation decision history

`GET /v1/publication-places/{placeId}/moderation-history?kind=discussion|review` returns `{ entries, nextCursor, viewer }`, newest first, with `limit` 1–100
(default 20) and optional `targetKind=all|board|thread|post`. The existing [`moderation-routes.ts`](moderation-routes.ts) mount owns the closed history projection and final original-request admission; the consumer hooks its existing queue read, scope, page and view. The closed viewer has `kind: "board-moderator"`.
Each entry retains its existing decision fields and adds a closed `history` projection: `reasonState` is
`retained|retired`, `decider` is `withheld|retired`, `receipt` is `permitted|unavailable`, and `target` is
`unavailable`. A permitted receipt opens with `GET /v1/moderation-decisions/{decisionId}`. That exact reader alone
owns current target context; a history moderation grant does not admit ordinary target navigation. No actor label
is fetched or reconstructed. A null original command transaction makes receipt advice unavailable. The signed cursor binds the board, target-kind selection,
limit, current account/client authority and board partition epoch.

Board decisions are inspectable only with current explicit moderation authority; boards have no
specified affected-party author. Their exact response has `targetKind: "board"`, `appealDeadline: null` and
`appeal: null`. No board notice, appeal, ownership or enforcement permission is inferred from a role label.
The exact reader serves retained decision provenance. Current actions target threads and posts; appeal
reversal lifts a qualifying Thread or Post takedown.

The `content.moderation_decision` effect projects `content.moderation_decision_board` from committed takedown events.
The board index stores only decision and target references plus decision time; it contains no statement, report
evidence, reporter identity or decider identity. Projection upserts converge on replay. A page admits at most
`limit + 1` board-index candidates through separate all-kind and exact-kind B-tree seeks and hydrates at most `limit`; it rechecks board `moderation:takedown`, target
`moderation:takedown`, current target ancestry and the existing exact decision disclosure for every returned entry.
Denied, erased, stale or out-of-board targets are omitted while the cursor advances past examined candidates.
Exact reads preserve the existing affected-author branch independently of target erasure; moderators require
a current available target, and history always checks current target/parent availability.
No descendant, partition, report, grant or account scan discovers a page.

Board history, exact decision and appeal-review source reads share a deadline-bound read-only snapshot that covers checkout, BEGIN, partition/source reads, COMMIT and cleanup; unresolved native I/O discards its connection, while successful snapshots retain their existing partition anchors.

At a fixed page limit L, a page uses at most `3 + 4L` anchored snapshots: board authority before and after, one
board-index seek, and up to four bounded target/source/authority/retention snapshots per selected candidate. The index seek
reads at most L + 1 rows; each target check and exact decision read is a point access with existing finite Access
evidence. A duplicate event keeps one candidate. Erased decider identity is never indexed or returned; existing
account-erasure processing retains the statement under its 183-day rule and blanks it at the existing expiry.
The exact reader also withholds an erased decider's expired statement even if the purge worker is delayed; the
decision metadata remains readable with an empty statement. This guard does not expire other retained reasons.
Responses are private/no-store and the history is not a public feed or search source.

### Cost thread and post actions and command replay

- `moderationRoutes` sends a thread or post takedown through `takedown` and `mutateContentPoint`.
  `prepareAuthorizedPoint` and `mutateAuthorizedPoint` check current authority before receipt lookup.
  A fresh action locks the discovery fence, updates the target, records one decision with the command
  transaction ID and emits one takedown event. The registered relay projects the decision asynchronously.
- A replay checks current authority and the receipt without another mutation, decision or event. A supplied
  revision adds an exact head check. Discovery preparation, source witnesses, fences and command completion
  retain their own bounds. No request enumerates the discussions in a Realm.
- [`test/content/growth-moderation-native-point.test.ts`](../../test/content/growth-moderation-native-point.test.ts) covers thread and post commands at 32, 256 and 2,048
  history entries with 64 same-route distractors per scale unit. [`test/content/moderation-board-decision.test.ts`](../../test/content/moderation-board-decision.test.ts)
  covers a post action, authorized replay, projection and inspection with 256, 1,024 and 4,096 newer thread
  decisions withheld from the reviewer. Retained board decisions have separate disclosure coverage.

### Cost history projection

- Touches: the registered effect validates the takedown schema and original partition/epoch/position, reads the
  source decision by its unique `(route,target_kind,target_id,security_revision)`, resolves its recorded board
  scope, releases the source snapshot and upserts one board-local reference. A board has no author recipient.
- Bound: board projection uses exactly two transactions, each BEGIN + partition PK + body SQL + COMMIT:
  eight statements, four transaction controls, two partition rows, at most three source relation rows
  (decision/post/thread; board and thread branches use fewer), and one inserted or conflicting index row.
  The source SQL's scalar input and equality-join intermediates are each bounded by one; no history range is read.
  Thread/post decisions additionally use the existing single-recipient preference/notice path after releasing both
  source and board checkouts. Duplicate delivery repeats the same finite upsert; there is one candidate per decision.
- Growth check: the native journey completes the registered durable command effect, re-enqueues the same envelope,
  and directly repeats that registered projector. Its three-scale operation repeats the real point/write path.

### Cost exact decision read

- Touches: `readModerationDecision` selects one exact retained decision, its optional appeal and native target
  placement through [`decision-page-source.sql`](decision-page-source.sql). It releases that source checkout before moderator Access preparation,
  then observes the same exact source and partition epoch and evaluates current authority in a second snapshot.
  Authors retain their independent thread/post access. No target text, identity presentation or media is fetched.
  The source witness stays private; the internal reader returns the existing decision DTO. The HTTP page composes
  the additional viewer and optional header context described below. The author-only Inbox wrapper
  adds two source observations and checks every retained response field against its final observation.
- Bound: the exact reader uses at most two snapshots, each BEGIN + partition PK + exact source + COMMIT: eight Content
  statements including four transaction controls. Missing source or anonymous/invalid selection stops earlier;
  failed snapshots additionally attempt ROLLBACK and discard a connection if rollback fails. The source query binds
  both `(route, decision_id)` columns, the appeal's unique `(route, decision_id)` prefix, and each target's full
  `(route, id)` key; a post includes its exact containing thread. Including empty probes for inactive kind branches, there are at most fourteen relation keys across
  the two observations, including partition keys. This is a key bound, not proof of physical scans through retained
  versions; strict plans and independent retained-history growth remain required. The author-only wrapper has at
  most four snapshots, sixteen Content statements, eight controls and twenty-eight relation keys. Moderator Access
  adds one preparation and one final formula, including its nested identity, assignment, inverse-membership,
  candidate and organization/Realm work described below. It is prepared outside checkout and has no cached positive
  result. Author reads add none of that moderator work. Raw decision/appeal statements are capped by SQL at
  1,024/2,000/2,000 Unicode characters: at most 20,096 UTF-8 bytes total. The fixed UUID, enum, timestamp and integer
  witness fields fit within a further 4,096 bytes. JSON escaping is bounded by six times source UTF-8 bytes, so each
  private witness is at most `6 × (20,096 + 4,096)` bytes; PostgreSQL constructs one JSON value and its text per
  observation, the driver decodes it once, and JavaScript compares the two strings without JSON recopying. Only the
  explicit DTO fields enter HTTP serialization; neither the witness nor internal author/decider/resolver IDs do.
  Transport/authentication/session and response validation/serialization remain caller work, not zero-cost terms.
- Growth check: focused native outcomes change an appeal and current moderator authority during initial selection,
  reopen pending/resolved outcomes through the same exact GET, and withhold a failed final source observation.
  They also assert the reader does not advance its source partition. Measure independent populations
  and selected history at 256/1024/4096. Include strict physical plans and nested Access across all pools.

### Cost scoped history page

- Touches: `listModerationHistory` prepares board Access once, checks it before/after, reads one board-bound index
  range, and hydrates each admitted raw key through current target Access, [`moderation-history-target.sql`](moderation-history-target.sql), the exact reader and one final [`moderation-history-retention.sql`](moderation-history-retention.sql) point. The mounted reader reauthenticates the original request before its final Board observation; a replaced Authorization header retires the response.
- Bound: let L be the requested limit (1–100), B=L+1 (at most 101 raw keys), and H≤L the selected raw candidates.
  There are at most `3+3H` anchored snapshots, `12+12H` Content statements including `6+6H` controls, and
  `5+B+17H` relation keys: partition rows `3+3H`, B index rows, at most `2H` current placement rows,
  and at most `12H` decision/appeal/target/parent keys across exact-reader selection and final observation. Board existence adds two PK statements/rows across initial/final checks;
  each selected target uses one placement statement with at most two PK relation rows for posts. Plan intermediates add only bounded scalar inputs and singleton equality joins;
  physical plan/tuple evidence, including withholding, is retained by the native growth harness.
  Access adds `1+2H` preparations and `2+2H` final formulas. Preparation calls the actual [`access/permission.ts`](../access/permission.ts) callees:
  one permission-time scalar, at most one assignment/account join, at most two membership-inverse ranges (each
  capped by `MEMBERSHIP_LIMIT=1000` plus one coverage row), at most two selected-target/Global candidate formulas,
  and at most D=2000 matched organization/Realm role readers. Each final formula is one SQL statement. For I≤2
  identities, R≤2I×1000 role records and K configured grant roles for the action, the owner declaration in
  [`access/work.ts:accessNativeDeclaration`](../access/work.ts) expands candidate/formula native probes as
  `P=T×(R+2I)×J`, `N=P×(K+4)`, and rows as
  `N+assignment+1+T+(R+2I)+J+P+T×J+6T`, with T≤2 and J=1 here. Organization role dependencies are one
  statement/five native rows each; Realm dependencies use the registered owner's finite current-role producer.
  Missing owner producers are unavailable seams, not zero-cost successful callbacks. These are actual callee terms,
  not measured caps: `Q_fixed + B×(Q_decision+Q_current_authority+Q_retention) + D_total×Q_dependency`, with
  `D_total≤(1+2H)×2000`. HTTP authentication, session recording, admission and native command controls are shared
  caller work, additional to these engine terms. Memory is O(B+D_total), with at most four concurrent role reads.
  Both all-kind and exact-kind seeks include their complete board/selection/order prefix; no filter can scan
  unrelated kinds, no request refills a sparse page, and cursor progress follows raw keys rather than returned rows.
- Bound (retention projection addition): each hydrated row adds one BEGIN, partition PK, exact decision PK, current target Access evaluation and COMMIT. It materializes one reason of at most 1,024 Unicode characters and three booleans, never an account label or target body. The mounted final authenticator adds its actual nested Auth/Access/Accounts/assignment work on their configured pools; it is not a zero-cost identity comparison. Count both source observations, retention bytes, copies and response serialization in addition to the existing exact reader and Access terms.
- Growth check: dataset construction renews credentials through native Auth between batches, outside measurement;
  the same native journey records and projects 256/1024/4096 thread decisions through native commands
  and original events, growing receipts and discovery ledgers with retained history rather than isolating synthetic
  decision rows. Under fixed L=1 it measures
  action/replay/projection/exact/all-kind/exact-kind/sparse continuation together, and retains strict indexed physical
  access-path assertions. It checks that changing selection refuses a signed cursor and denied candidates do not refill.
  This source declaration is distinct from successful native execution and main promotion.

## Appeals

For original Books, [manuscript protection](manuscript-protection.md) covers exact reports, Global review,
restoration, title disposal and account erasure.

Each thread or post takedown stores a decision with its target, action, moderator's statement (the takedown
`reason`), internal decider identity and time. The takedown response exposes only `securityRevision`; the author's
inbox supplies the decision link. Its author can read the decision even though the target is taken down, including
the statement and appeal deadline, but not the decider identity. An unrelated account receives 404. A takedown
marks the target's open reports `actioned`; a moderator can instead mark an open report `dismissed`. A report
receives at most one outcome and one outcome notice. A later takedown does not replace an already dismissed outcome.

### Report settlement and delivery

Each decision takes one [open report page](page-open-report-outcomes.sql) of at most 100 candidates.
An [exact version](page-revision-report-outcomes.sql) uses a separate revision-leading range under the same
target. Both seek only submissions through decision time. The report home rechecks target, version, time
and outcome before writing. The permanent target directory retains closed reports for moderator history.
Its pending entries retire at the page checkpoint and on resolution or withdrawal. A projection arriving
after a terminal event rechecks its exact source and retires itself.

A full page [commits its cursor](checkpoint-report-outcome.sql) and one opaque continuation event together.
The next effect accepts only that [outstanding continuation](read-report-outcome-continuation.sql).
Replaying an earlier page cannot claim a later one. An interrupted page can repeat up to 100 source checks.
The ordinary relay retry budget applies to each event. The continuation recovers the original decision,
including the exact time for a Subject visibility reduction, even if another decision has since committed.

The report transaction commits an independent resolution event. The worker attempts immediate delivery for
newly resolved signed-in reporters after checkpointing. The committed event retries that one report even
if the worker stopped before the checkpoint. Both paths use the same [recipient and report claim](claim-report-outcome-notice.sql)
in the notice transaction. Repeating a decision skips completed pages and never redelivers closed history.

### Reports about one Post revision

For a pending Post report, exact inspection offers `canRestrictRevision` only with current takedown advice
and a readable, matching revision without a live restriction. The moderator can restrict that version through
`posts/{id}:restrictRevision`. A public restriction leaves independent read grants in force. A hard restriction
also blocks those readers. The command checks authority and the exact Post and revision under the Post lock.
A whole-Post takedown still uses the separately reviewed current revision.

An exact restriction marks only matching Post reports submitted by decision time as `actioned`. It leaves reports without a
revision, reports of other versions and Thread reports open. The committed effect uses the existing bounded
target pages and per-decision checkpoint. A delayed Post projection reads one submitted reference and seeks the
newest whole-Post and matching revision decision separately through `post_report_decisions`. The report home
rechecks applicability before settlement. A reversal leaves this historical disposition intact.

The affected author's receipt, moderator history and appeal review carry the original `revisionId` and
`postRestriction` mode through reversal. The existing source queries join one retained restriction by routed
decision key. These fields describe the original decision only. The current Post and any individual version
remain subject to independent disclosure.

### Exact decision reads

A source change during an exact read retires that read; reopen the same decision ID to observe the current appeal or placement.

The exact GET retains its top-level decision fields and adds closed `viewer` advice plus `targetContext`;
current header presentation is optional and never changes the original decision identity or grants command authority.

`GET /v1/moderation-decisions/{id}` (`moderation_decision.get`) adds these fields:

- `viewer.affectedAuthor` reports native ownership independently of ordinary target disclosure.
  `viewer.observedAt` is the shared Kernel clock instant of the final source observation.
  `viewer.appeal` is `{ state: "permitted" }`, `{ state: "unsupported", reason: "board" }`, or
  `{ state: "unavailable", reason }`, where reason is `not_affected_author`, `already_appealed`, `deadline_passed`
  or `command_unavailable`. Permitted advice requires the installed `account:read` self-account formula used by
  the appeal command, a freshly authenticated identical request identity, no prior appeal and the inclusive deadline.
  The command still repeats native admission, ownership, validation, replay and idempotency checks.
- `targetContext` is `{ state: "concealed" }` for an ordinary header disclosure refusal or
  `{ state: "unavailable" }` for unavailable/changed optional context or a removed target. When available it is
  `{ state: "available", kind: "thread", threadId, postId, boardId, threadTitle, boardTitle }` or
  `{ state: "available", kind: "board", boardId, boardTitle }`. A thread target has `postId: null`.
  Titles may be null. Only the exact original target's native placement supplies the reference; no URL inference,
  body, revision, reply/edit/reaction advice, public author profile or media enters this envelope.

Web consumes the installed `KernelClient['moderation-decisions']({ id }).get({ headers: { authorization } })`;
the existing `.$appeal.post({ statement }, { headers: { authorization, 'idempotency-key': key } })` stays final.
For a restored readable post, context is populated with the current containing thread/board header. A hidden
taken-down post keeps `{ state: "concealed" }` even when its author receives permitted appeal advice. An unavailable
context dependency yields `{ state: "unavailable" }` without replacing the retained decision or consuming an appeal.
The GET remains `private, no-store`; its session header records the final exact source anchor. Session provenance
does not represent a transaction across Content, Account, Auth or authority homes. Both header passes use native
disclosure, then native request authentication and private account/principal identity/partition equality are observed
after preparation, before final source/epoch and Access evaluation.

#### Bind a decision to the current reader

An in-flight exact decision page binds its original Authorization header; replacing even a same-account, same-client bearer withholds the old response and requires a fresh read.

The client facade accepts a per-request Authorization header on the appeal command while retaining its generated body, idempotency header and result types.

The call is `KernelClient['moderation-decisions']({ id }).get({ headers: { authorization } })`;
the source response, generated OpenAPI and installed declarations contain the retained top-level decision,
`viewer` and `targetContext`. Narrow on

`targetContext.state` before accessing navigation, and on `viewer.appeal.state` before presenting an appeal action.
The existing `.$appeal.post({ statement }, { headers: { authorization, 'idempotency-key': key } })` command is
unchanged. Keep the private-reader lifetime, departure and uncertain-submission engines in Web. A board response
has `appealDeadline: null`; consumers must retain that nullable type and the `board` target kind.

These envelope fragments share the original decision fields; current titles never replace `targetId`:

```ts
// Reversed post; current native header disclosure succeeds.
const populated = {
  viewer: {
    affectedAuthor: true,
    observedAt: '2026-11-04T00:00:00.000Z',
    appeal: { state: 'unavailable', reason: 'already_appealed' },
  },
  targetContext: {
    state: 'available',
    kind: 'thread',
    threadId: originalThreadId,
    postId: originalPostId,
    boardId: currentBoardId,
    threadTitle: 'Current context after reversal',
    boardTitle: 'Current board',
  },
};
// Taken-down post; author ownership does not disclose its ordinary header.
const concealed = {
  viewer: { affectedAuthor: true, observedAt: '2026-11-04T00:00:00.000Z', appeal: { state: 'permitted' } },
  targetContext: { state: 'concealed' },
};
// Optional context dependency failed; the exact decision remains independently readable.
const unavailable = { ...concealed, targetContext: { state: 'unavailable' } };
```

The focused source HTTP suite exercises these three states through mounted native commands and reads.

### Cost exact decision page envelope

- Touches: the exact source engine above, two calls to one installed notice header context primitive, the native
  request authenticator once more, and an initial/final exact Account identity witness for the actor and optional
  principal. Each context primitive performs two current header rounds; all its nested Access and parent work is
  additive. An affected author without an appeal additionally prepares the command's native self-account Access
  check and evaluates it in the final source snapshot. Other viewers add the existing moderator formula. The
  response includes no media; therefore no media or target-text reader runs. All preparation releases source checkout.
- Bound: let I be the distinct actor/principal IDs (1–2). Identity equality uses `2I` independently anchored
  snapshots, `8I` statements including `4I` transaction controls, `2I` partition PKs and `2I` Account PKs.
  A delegated actor additionally makes two native assignment probes, including their principal/assignment
  retained joins; an undelegated actor adds no assignment SQL. Two optional context calls each contain two
  native header rounds: for a post at most 33 ancestor levels plus one
  thread, board and Realm per round; a board uses only its board/Realm header rounds. These bounds do not replace
  the primitives' nested Account, assignment, inverse-membership, authority and retained-history costs. Auth adds
  its actual verifier/key-fetch and Account/client/assignment work; no callback is charged as zero. There is no
  engine retry or cold positive cache. Failed snapshots attempt ROLLBACK and discard failed connections; withheld
  branches pay their completed prefix, and a context failure cannot renew the request deadline. Identity equality
  serializes only fixed IDs, epoch, kind/state/fence, operator ID and bigint floor; each initial/final context is
  serialized once for equality and the chosen explicit envelope once for HTTP. Statement/witness UTF-8 and JSON
  bounds from the exact engine remain additive. Title caps, driver copies, full nested physical rows, pool controls,
  cold release and total HTTP serialization still require the connected accounting proof; this is not that proof.
- Growth check: the focused source HTTP suite pins native author advice, pending/resolved readback, inclusive/late
  deadline command agreement, independent reversal, current header presentation, removed-target context, empty and
  switched-account concealment, same-key appeal retry/readback through the mounted writer, restored ordinary target
  disclosure, and source/authority withholding. A mounted author Inbox test projects the takedown
  notice, opens its exact decision and retires an in-flight Inbox read when native account erasure revokes the author.
  [`decision-page-lifetime-http.test.ts`](../../test/content/decision-page-lifetime-http.test.ts) adds same-client and changed-client credential replacement at initial and final
  selection and final transaction release, delegated principal suspension/assignment revocation, exact-author erasure
  with a pending appeal and
  sparse retained provenance with an erased decider before/after statement expiry. Delegation setup uses the native
  assignment command with the installed self-management action because assignment creation has no mounted route.
  [`test/content/decision-page-growth.test.ts`](../../test/content/decision-page-growth.test.ts) independently grows unrelated decisions, selected-target decisions,
  appeals (with a fixed 4,096-decision baseline), routed identities and exact-target expired authority at 256/1024/4096.
  It holds selected IDs and route homes, source payloads and authority depth fixed while reading author thread/post,
  nested moderator, empty, denied, revoked and withheld paths through mounted native HTTP. Captures include backend
  SQL UTF-8 request/response bytes, examined rows and blocks, transaction controls, logical HTTP UTF-8 request and
  serialized response bytes, JSON stringify/parse counts and bytes, cold-backend discards and registered runner
  phases. Physical plans require full `(route, id)` lookup conditions; source-predicate assertions retain the
  target-kind residual joins, while measured rows and sequential scans verify physical work. The read path dispatches
  no registered effect. These are harness assertions; connected results remain unverified until full-tree
  compilation and the mounted suites succeed.

Exact-decision growth selects native thread idempotency keys for the selected home before creation, so unrelated and selected histories exercise the same full route prefix without rewriting target identities.

Only the target's author may appeal, once per decision, with a statement of at most 2,000 characters. The appeal
deadline is the decision time plus 183 days, inclusive; the next instant is late. A second appeal returns 409,
including after resolution. A first appeal after the deadline returns 422. An unrelated account cannot read or
appeal the decision (404); an overlong statement returns 422 without consuming the author's appeal opportunity.

The returned appeal ID opens `GET /v1/moderation-appeals/{id}` through current self-account `account:read`.
The same ID appears on the affected author's retained decision page. The exact appeal receipt reads the one
routed appeal row for its submitting account and returns `id`, `decisionId` and `status`
(`pending`, `upheld` or `reversed`) with a private, no-store response and its native causal anchor.
The appeal receipt remains independent of target readability and excludes statements, evidence and actor
identities. A missing appeal and an authenticated non-owner both receive 404.

An account with `moderation:takedown` on the target, other than the original decider, resolves a pending appeal
with a statement. The original decider and accounts lacking that authorization receive 403. `uphold` keeps the
takedown. For a whole Thread or Post, `reverse` requires the same target and current takedown decision.
The takedown records the previous visibility atomically. A consecutive takedown can inherit it only from the
decision still holding the target. A Post keeps that decision's security revision in `takedown_revision` until
reversal or replacement. A separate revision appeal or a temporary author deletion and recovery may advance
the ordinary security revision without replacing the whole-Post decision. Reversal restores that exact state
under ordinary disclosure rules, increments the security revision and emits a restore event.
Protected work remains protected. A draft stays a draft, even
if replies were locked meanwhile. A superseded decision or a conflicting live review returns 409 without
resolving the appeal. A restriction on a single Post revision remains independent of whole-target visibility.

Only a previously published Post can leave a public placeholder. Exact revision restrictions still apply
to that placeholder. A whole-Post restriction cannot reveal that a protected reply or unpublished draft
exists. The author's private decision and appeal remain available through their own authority checks.

The author's private draft index keeps its locator through a reversible takedown. Delivery during the restriction
uses the matching Post decision to recognize an unpublished head. Listing and resuming still require the current
Thread and Post to be readable. The resolution notifies the appellant with a mandatory moderation outcome.
Pending appeals appear alongside reports in the moderator queue and leave it on resolution. The queue's current
`moderation:read_reports` grant admits its pending rows; each row keeps `canResolve` false unless the current
`moderation:takedown` check succeeds on that exact target and the viewer is not the original decider. Revoking
target authority therefore keeps the queue item readable while disabling resolution. Each row includes only the
appellant's current public identity allowlist, a `targetContext` with an allowed board or thread destination, and the
exact `moderation_appeal.resolve` command path. Identity and destination context report `concealed` separately from
`unavailable`; no decider identity, private account field or target body is returned. Resolving always repeats
authorization at command time.

Account erasure removes each [appeal party](account-erasure-moderation.ts) and their own statement together.
Creation and resolution deliver separate [locators](party-locator.ts) through the registered effects frontier.
Each event carries the appeal ID and the party's numeric home route. The home fence directs late work to an
exact open obligation, recoverable by route and locator even after the source commit removes the party ID.
The participant checks both roles before acknowledgement. Appeal text has no decision-statement retention period.

Erasing the appellant ends pending review. The board projection stays closed on redelivery. Exact inspection
of a minimized appellant is unavailable. If a public identity becomes deleted or unavailable while an exact
outcome is being read, its account ID and submission text are empty strings. Removing the resolver preserves
the outcome and timestamp for the surviving appellant. The decision returns a null resolution statement and
exact moderator inspection returns an empty string. Notice delivery holds the recipient's erasure fence and exposes only the outcome and its decision link.
[Erasure tests](../../test/content/account-erasure-appeals.test.ts) interrupt both ordinary and late cleanup.

An optional `inspect=<appealId>` query adds `selectedAppeal` independently of the pending page and cursor. It admits
one exact appeal only when the current queue scope, native decision link and target link still match. It can return
the retained upheld/reversed outcome and resolution statement after the item leaves the queue; it never scans
terminal history or infers an outcome from the missing queue row. Unknown and out-of-scope keys both return the
native uniform 404. The response `provenance` binds the current actor, client session epoch and queue source
position; each listed/selected appeal also carries its own source anchor. The existing session header remains opaque
and no session or authorization token is copied into the response body. This scope covers content targets only, not
other owners' takedowns.

Exact review uses `inspect=<appealId>` and returns `selectedAppeal` beside unchanged queue paging; optional
identity and destination context use explicit `concealed` and `unavailable` states.

Board appeal projections locate each case on its native appeal route; exact board membership comes from the retained case link, not equality with the board route.

Growth evidence varies pending cases, retained decisions, unrelated routed identities and expired queue grants independently, keeping the two-row budget and exact selected key fixed.

Queue rows and the exact selection share bounded target preparation, then repeat ordinary native disclosure for those same keys after final identity, case and action observations; only the final context and identity results are serialized, including reductions or unavailability.

The executable API contract is [`specs/content-notification-outcomes.test.ts`](../../../../specs/content-notification-outcomes.test.ts), with the test-only interface in
[`specs/content-notification-driver.ts`](../../../../specs/content-notification-driver.ts). `CONTENT_NOTIFICATION_DRIVER` selects a real product binding exporting
`createContentNotificationDriver()`; without it every scenario fails with
`Content notification outcome driver is required`. The suite remains red until that binding and the product
implementation exist. The specification verifier checks this intentional red state without substituting a driver.

## Cost of pending appeal review

- Touches: The queue prepares Access `moderation:read_reports` once and evaluates it in initial/final Content snapshots. Its routed index seeks L + 1 raw candidates without refill. Each of at most L candidates gets an exact appeal/decision/target read; admitted rows get a second exact read and a fresh Access `moderation:takedown` preparation/evaluation on the actual target. Two Accounts public-identity batches and two Content target-location/disclosure rounds share the queue and optional selected keys. The final target round follows final identity, case and action observations. Ordinary board/thread disclosure includes Content source, Access account/grant/session/eligibility and Realm authority dependencies; every participating pool remains charged, including Auth for request admission. No foreign checkout spans these rounds. Reads dispatch no effect runner; registered appeal creation, resolution/notification and exact workflow replay have separate captures.
- Bound: L <= 100; I <= 1 exact selection; N <= L + I original keys, deduplicated per round. Excluding nested Access/ordinary reads, successful Content snapshots number at most `3 + 2L + 2I + P + 2Hidentity + 2Htarget + I`, where the three are initial scope, raw page and final scope, and P <= L + I is the number of pending action checks. The last I allows one resolver account snapshot for a resolved exact selection. Each snapshot adds BEGIN, partition point, work and COMMIT (ROLLBACK on failure); Hidentity counts participating identity partitions and Htarget target routes. The raw query materializes at most L + 1 keys. Identity/target batches return at most N keys each per round, using exact routed keys, never a retained-history scan. Physical appeal/decision/target/parent join rows, missing probes and filtered candidates count in strict plans. Ordinary readers can materialize a 2 MiB opening body, 32 media references, 1,024-character title and 64 KiB rules per destination per round; dropped bodies and profile fields still count as raw/materialized bytes. Retained maps and serialized allowlisted identity, 2,000-character statements, commands, anchors and cursor remain O(N); escaping and overlapping reader copies are charged separately. No output cap proves the physical-work or byte bound. Nested authority preparation/evaluation, transaction controls, every pool and actual runner phases remain part of the owner Cost, with logarithmic indexed-history blocks rather than fitted ceilings.
- Growth check: [`test/content/growth-appeal-boundaries.test.ts`](../../test/content/growth-appeal-boundaries.test.ts) independently grows pending/retained target and decision rows, routed identities and expired same-principal queue grants at 256/1024/4096 with fixed two-row budget, selected keys/homes and byte caps. All-pool request and registered creation/resolution/replay phase capture and strict physical-prefix plans require separate checks. [`test/content/appeal-review-page-currentness.test.ts`](../../test/content/appeal-review-page-currentness.test.ts) changes native disclosure after preparation and pins concealed/unavailable context without losing operational review or restoring earlier identity labels.

## Cost of exact selected appeal inspection

- Touches: The selected key adds two exact native appeal/decision/target reads and source anchors to the same queue operation. Its identity and target join the shared two-round batches above. Pending selections prepare/evaluate actual-target `moderation:takedown`; terminal selections retain the real resolution and perform no action check or terminal scan. Final ordinary target disclosure follows all final case/action preparation; owning the retained case never grants target disclosure. Queue scope is still required at initial/final evaluation.
- Bound: I = 1 in the pending-review formula, adding at most two source snapshots (BEGIN/partition/work/COMMIT each), one identity key and one target key per round, plus one pending action preparation/evaluation and its evaluation snapshot. The same selected key appearing on the page shares identity/destination reads but retains its own exact source observations. All Content/Access/Accounts/Realm/Auth pools, physical join rows and nested reader bytes are charged as above; no effect runner is added by inspection. Only one retained outcome/statement/time is serialized, independent of terminal history. Unknown and concealed cases share 404; optional failure yields explicit unavailable context while required source/queue failure withholds the response. These observations do not promise a distributed atomic snapshot across owners.
- Growth check: `test/content/growth-appeal-boundaries.test.ts`, one exact terminal key at 256, 1024 and 4096 independently growing unrelated pending and retained target/decision rows. The same fixed key is retained across independent identity and authority growth. Registered creation, resolution/notification and workflow replay are captured separately; native state-change coverage includes late queue revocation, target revocation, changed client sessions, concurrent resolution, transport retry and account deletion.
