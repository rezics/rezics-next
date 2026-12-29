# Classify and find Realm discussions

For a missing discussion, first identify the list. The [Realm list](../../../../apps/web/src/community/realm-community/discussion-reader.ts)
selects a publication place. [Subject threads](discussions-contract.md#subject-threads) additionally
require a direct opening reference. The [mixed Subject feed](discussions-contract.md#subject-community-feed)
can include a dedicated Realm's other discussions. Each list has its own query and continuation.

For a missing opening link, trace [the candidate and its disclosure](realm-subject-index.md).
For a missing managed choice, inspect [the board policy and assignment](#file-and-change-a-discussion).
A repair to one index cannot grant the other relationship.

## File and change a discussion

A public or protected Realm has one discussion Board. The [policy](classification-policy.sql) on its
publication place owns one classification revision and one set of definitions. The Thread
owns a revision, selected option IDs and the opening revision supporting any approvals.
The [three sources](../../../../docs/capabilities/community/realm-classification.md#choose-the-source) have different
lifetimes. A catalogue and a Concept alias for each target are unnecessary.

Under `/v1/realms/{realmId}` use the smallest operation that answers the question.
[Routes](routes.ts) · [Schemas](classification-schemas.ts) · [Field editor](../../../../apps/web/src/community/realm-management/discussion-fields/README.md)

| Operation | What it authorizes |
| --- | --- |
| GET `discussionForm` | A signed-in writer with `thread:create`, `realm:participate` and current access to this Realm gets policy and visible choices. No Thread records or private directory grant required. |
| GET `discussionClassifications?fieldsOnly=yes` | Inspect the policy under the explicit `realm_discussion_classification` platform grant and `realm:read`. Unavailable Subject slots omit the Subject ID and name. |
| PUT `discussionFields` | An authorized manager submits `policyRevision` and the full set of fields. Read back the new definition to obtain the assigned IDs. |
| GET `discussionClassifications?threadId=…` | Inspect one current Thread, its opening revision, selection revision, visible choices, eligible approvals and current filing capacity. This read bypasses the directory projection. |
| PUT `discussionClassifications/{threadId}` | Submit `policyRevision`, `revision`, `openingRevisionId`, the observed `filingAs` and the entire proposed `choices`. |
| GET `discussionClassifications` with list predicates | Traverse current disclosures for this Realm. Use the [public operations](#read-a-shared-discussion-link) for visitors admitted to public browsing. |

Private queries and watches of individual choices require `realm:read_discussion_classifications`.
Changing a Thread's choices requires `thread:classify`. These client scopes are separate from
`realm:read`, the account's platform grant and the authority to act in this Realm. Management
requires an owned Realm. The posting form needs neither the private scopes nor the platform grant. The [command](classification-commands.ts)
binds the actual account and capacity into the receipt, uses current grants before replay, and
rejects a new stale change with 409. Use the same idempotency key and body after a lost response.
A later refusal cannot prove the first request failed. Reconcile the observed publication or
decision before issuing a replacement.

### Protected Realms

A book club can require a Section, file a discussion and find it again without opening the club
to guests. [Check the visitor](classification-evidence.ts) with the Realm's ordinary `realm:read`
eligibility, including current protected grants and bans. The private reader repeats this check
when closing the list, linked directory, single Thread or form. A lost grant also prevents replay
and [filtered watch delivery](watches-contract.md). A classification grant alone provides no Realm
access. A classification change never changes who can read, start or reply.

Only the public directory requires an anonymous Realm read as well. Even a manager cannot use
a public route for a protected Realm. The [private reader](classification-reader.ts) still
requires a published discussion and opening under normal disclosure. Original Subjects must
remain public and readable by the visitor. Neither a manager label nor membership can publish
a restricted revision. A visibility change invalidates a continuation without rebuilding the
index. Each observation costs one visitor check and an exact head read, plus one anonymous
check for a signed-in public visit. The page and candidate bounds below are unchanged.

### Delegate ordinary filing

An owner with grant authority can give a participant **Classify discussions** in
[Resource access](../../../../apps/web/src/accounts/resource-access/README.md). Use a direct
`thread:classify` grant on the exact Realm. The permission uses the existing expiry and revocation
flow. It does not give access to the Realm, the classification product or the field editor.

The private single-Thread read returns `filingAs` only for a complete selection. A manager
receives `manager`. Otherwise a current participant receives `author` for their opening or
`delegate` for another opening with the local permission. A null value leaves the Thread read-only.
These results require the client scope. The command checks participation and authorship or
delegation again at the time of the write, including on retries. The manager path checks
`realm:manage`. Delegation and management require an owned Realm.

An author or delegate can change ordinary assignments while preserving every protected choice,
approval and protected combination. Only a manager can change those restrictions or their
protected values. Revoking a grant leaves previous assignments in place.

Each private single-Thread observation adds at most one exact permission check on the existing
Realm anchor. The final observation must agree. Each delegated command attempt adds the same check
before receipt lookup. Directory pages, posting forms and field edits perform no delegate lookup.
No query enumerates participants to decide who can file.
[Native examples](../../test/content/discussion-classification-http.test.ts)

### Which changes are valid?

[Validation](discussion-classification.ts) admits up to eight fields, 64 options total,
one to eight direct choices per field as its configured maximum, and at most 32 choices
per Thread. Names are trimmed, single-line NFC text up to 80 code points. An option names
one local label or one original public Subject. A Subject can occur in several fields.
Each option may carry a description for readers under the same text rules up to 64 code
points. Editing it retains that option's identity, assignments and watches.
Every new key is rebound on the server, including references in rules. Keep an existing
field's source and each retained option's Subject fixed. Changing meaning requires a new key.
Retirement makes the old key ineligible immediately, without scanning the Realm's Threads.

A Realm can designate at most one optional assignment field as the discussion status
with `status: true`. Its maximum must be one and every option must have a local label and
require manager control. Designation and retirement change the policy without changing any
Thread. Only a change to the direct choice or its removal records a fresh status decision
and emits a [notification event](notifications-contract.md#notify-a-participant-about-a-decision).
Each uninterrupted designation starts at the policy revision that enabled it. Store that revision
on each status decision, including a clear. Unrelated filing and renaming preserve the decision.
Removing or switching the designation ends its lifetime without visiting the Realm's Threads.
Restoring even the same field can never reactivate earlier notices or pending deliveries.

Parents stay in one field. Reject missing parents and cycles. A selected child implies its
ancestors for inherited restrictions and optional descendant discovery. Count only explicit
choices against the maximum. A `restrictedWith` rule names up to four options in other fields.
Reject impossible combinations. Check the **transition** into or out of the intersection of
the rule's own option and every listed option. Checking just the changed checkbox would allow
an author to enter a protected combination by changing its other operand.

An approval requires a manager and a direct Subject reference on the exact published opening.
Opening edits retire approvals. Independent assignments survive. Check the Subjects on both
the old and proposed paths under public and caller access. A partially disclosed set cannot
replace a complete one. A manager can remove an obsolete option in the definition. Reducing a
limit keeps existing selections until the next classification change, when the new limits apply.
A required field must have an unrestricted direct path. An approval field cannot be required.

### First publication

`POST /v1/threads` and publishing the opening of an existing account draft take the same
`classification: { policyRevision, choices }`. Check the current Realm and Board in the
[publication transaction](classification-publication.ts). Fresh publication enforces required
fields even when the caller omitted the selection. Empty forms also carry the observed revision.
Changing Realm visibility preserves the definition, requirements and eligible decisions. A reply or subsequent text edit cannot
file a selection. Use the classification command to move an existing report.

A successful change records the operator, policy revision, Thread, opening and before/after
choices in Content's event stream. A no-op produces no second event. The [source](classification-source.sql)
and [conditional update](classification-update.sql) share the live head. A withdrawal also
removes the option from the original publication evidence for [watches](../../../../apps/web/src/threads/board-watch.md#choose-the-scope).
Re-adding it cannot manufacture a new publication.

### Combine filters

`filters` carries up to 32 distinct option IDs. Require all by default or `match=any` for a
union. `descendants=yes` includes children recursively. `subjectId` always requires the
original Subject on the current opening. `emptyFieldId` requires a fully disclosed field and
no current choice there. Apply those predicates independently of the union. `questionsOnly=yes`
requires an explicit question. `answerStatus=accepted` or `no-accepted-answer` also requires
`supportsAnswerStatus` on this place. An enabled [answer policy](reviews-contract.md#accepted-answers)
works with an empty field directory. Both lists mark `hasAcceptedAnswer: true` only
after [checking the selected revision](board-question-status.ts) for this visitor under that policy. Without a filter, the opening query skips that check when there is no selection.
At most one selected answer per candidate needs verification. A missing mark gives no evidence
of silence or of a product fix.

For the distinction between no visible replies and suggestions without a visible answer,
use [`replyStatus`](discussions-contract.md#visible-discussion-activity) instead of
`answerStatus`. Either can narrow the question selection. The two **no accepted answer**
cases qualify together under `answerStatus=no-accepted-answer`. Only the former matches
`replyStatus=no-replies`. An unfinished reply read cannot establish a negative result.
When acceptance is off, `replyStatus=unaccepted` selects any discussion with visible
replies. Only places with `supportsAnswerStatus` admit `replyStatus=answered`.
Order by `newest` or `oldest` for first publication or `active` for the latest contribution
visible to this visitor.
The [literal opening search](managed-search.md) adds one `query` against a visible title or
current opening. This predicate also applies across a union of choices.

Do not combine `fieldsOnly` or `threadId` with list predicates. The [reader](classification-reader.ts)
binds the cursor to route, visitor, selection, order, policy, home and listing observation.
A short page can still have a continuation. Reopen the selection when the cursor expires.
A manager, a guest and an author each need a fresh observation.

## Repair managed discussion classifications

When a filtered list misses a discussion, compare its direct classification with the
[managed list](classification-reader.ts) as the same authorized reader. The current Thread
owns the assignment. Only the current disclosed opening can support a reference or approval.
The [directory](classification-page.sql) supplies ordered candidates. Its unfiltered key also
covers published Realm discussions without a choice, including first publication of a draft.

1. Check [readiness](classification-ready.sql) with the discussion policy's route and board ID.
   Coverage requires active co-located native homes and no pending source or projection ticket
   for this board. Other Realms' deliveries do not affect the answer. A changed placement or
   continuation generation requires a restart. A short or empty incomplete page cannot prove
   absence. Restart from page one after repair.
2. The Content supervisor runs `content.discussion-classification.repair` every minute. For one
   affected board, call [`repairDiscussionClassificationPage(pool, deadline, boardId, continuation)`](classification-maintenance.ts)
   from trusted Kernel maintenance with an absolute deadline in milliseconds. Start with a null
   continuation. Pass the returned continuation to the next turn and stop when it is null.
   `examined` counts distinct keys selected. `failures` counts exceptions, including deadlines.
   An unavailable or split home can retain work without an exception. Recheck readiness after
   each turn. Restore affected homes or fix failing keys before starting another pass.
3. Verify the direct assignment and the selected list again. A move must disappear from the old
   selection even after an old event arrives. Check activity and pin order independently.

The [Content baseline](../../db/content/migrations/20261225185305_content_baseline.sql) records
a Thread-home ticket with publication, withdrawal or assignment changes. Mutating either
directory table marks a board-home ticket dirty, even for deletion at the same assignment
revision. The [live receiver](board-projection.ts) and worker lock that ticket and reread the
exact routed Thread under a shared lock. They repair the listing and choices together, retire
the board ticket and advance the generation for dirty work in one transaction. Only then can
the original Thread ticket be acknowledged by identity under the same placement generation.
A new assignment or an intervening home move leaves a ticket for replay. Repair writes no
activity, pin, watch, publication event or public grant.

### Continue reading a busy board

A complete first read captures the board's greatest completed first publication key. Use
`content.thread.published_at` at UTC microsecond precision and the Thread ID to break ties.
A draft has no publication key until its opening is first released. Every [ordered seek](classification-page.sql)
uses that inclusive ceiling before taking thirteen keys in either direction. A sealed continuation retains the
same ceiling even when the next page uses a different group. A fresh visit includes newer
publications. The captured range confers no access. Recheck each live opening and the current
reader, selection, question flag and answer status on every visit.

[Completion](classification-complete.sql) serializes changes on one board row. Every dirty
completion advances the coverage generation. Only a fresh source-backed locator, with no
prior damage or obsolete choices and a publication key strictly above the previous maximum,
keeps the continuation generation. A long-held draft released today can extend the order.
Late delivery of a publication inside the previous range, a changed assignment, withdrawal
or same-revision repair restarts the traversal. The maximum never recedes after withdrawal.
Retrying a completed acknowledgement changes neither generation.

The [live check](classification-source.sql) compares the candidate's time with the exact
first publication on the Thread. A published Thread without that time keeps its repair
ticket. Board activity and [opening notices](watches-contract.md#deliver-one-opening-notice)
retain their own ordering and original publication evidence.

The [shared reader](classification-reader.ts) accepts a different coverage generation at
close only if both observations are complete, the ceiling advanced and the continuation
generation and placement still agree. A concurrent append can therefore finish during page
one without changing its results. Incomplete traversals bind the full generation and readiness
state. Authority, policy and epoch changes retain their existing checks. The [mounted
case](../../test/content/classification-continuation.test.ts) exercises these boundaries.

### Cost for managed classification repair

One lost choice used to survive indefinitely behind an equal projection revision. An empty
global event queue could then certify a false negative. Each readiness observation now seeks
one placement control, one board generation and the first pending key for that board.
When the generation is absent, check the first locator before accepting an empty board.

Each [database pass](classification-pending.sql) or [board pass](classification-pending-board.sql)
uses its own database-local scheduling cursor. Reserve by immutable Thread and board IDs.
The initial Thread upper bound stops newer keys extending the pass. Seek the last Thread and
at most 33 ordered ticket rows per turn. A discussion has at most two tickets, so this covers
16 distinct keys and one lookahead. Commit the position before attempting any repair. A crash
can defer work to the next pass. The cursor carries no authority to retire a ticket. A fenced
or split pair keeps its tickets untouched while unrelated keys advance. A stale continuation
stops at a pass boundary. Keys behind the cursor wait for the next pass.

The scheduler allows 30 seconds per turn, up to 3 seconds for reservation and 1.5 seconds per
key. Each key takes a board transaction and at most one Thread acknowledgement. It seeks one
policy, two home records, the placement control, two tickets, one Thread and one listing key.
It upserts at most 32 choices. Seeking 33 obsolete choices can pass at most 32 retained keys.
A full removal keeps the ticket for another pass. Each failed key leaves later keys their own
budget. Work costs O(log N) indexed blocks at fixed limits and O(n log N) for n ordinary repairs.

The scheduled invocation stops at the pass boundary or after 16 pages. The next minute resumes
any unfinished pass. Sustained fallback arrivals must stay below completed repairs, at most
256 distinct keys per invocation before contention or partial repairs. The [growth case](../../test/content/classification-maintenance.test.ts)
varies pending discussions in unrelated Realms. Production throughput remains unmeasured.

## Read a shared discussion link

The `realm_discussion_directory` exposure group starts closed. The directory GETs and the read-only search POST under
`/v1/realms/{realmId}` check its current public opening before reading and again before returning.
A personal grant alone cannot open the directory. The [Web exposure observation](../../../../apps/web/src/kernel/exposure.ts)
uses the anonymous opening and, for signed-in readers, their own admission. Choose one directory
read for that visitor. The [Web transport](../../../../apps/web/src/community/realm-community/public-discussion-transport.ts)
preserves the actual credential, refuses account changes or expiry and never retries a refusal as a guest.
Responses carry `private, no-store`.

- `publicDiscussionClassifications` lists visible fields and discussions. A hidden Subject removes
  the option and its descendants. A field with no remaining options disappears, and a partial
  field cannot answer `emptyFieldId`. Only complete fields have `canFilterEmpty`. The optional
  `questionsOnly` filter combines with the selected [reply or answer filter](#combine-filters).
  `fieldsOnly=yes` returns the same visible paths and their Subjects, without reading the
  Thread index, fetching starters or supporting list filters. This says nothing about how
  many discussions use a choice.
- `publicDiscussionSearch` [searches the selected discussions](managed-search.md#search-replies-privately)
  one window at a time. The reply phrase stays in the request body.
- `publicDiscussionLabels/{threadId}?openingRevisionId=…` returns the direct labels for that exact
  current opening. An approval also requires the same opening revision and its direct reference.
  A changed revision requires a new Thread read.
- [`publicDiscussionLinks/{threadId}`](discussion-links.md#native-contract) reads duplicate
  and related discussions from the observed opening. Each end must still be readable.
- `publicDiscussionSubjects` uses the [linked directory](#linked-discussion-subjects) and its two
  continuation streams. A cursor binds the route and visitor. A switch between public and
  grant-only browsing or an account change requires restarting from the selected filters.

The [reader](classification-reader.ts) checks the public Realm and the actual reader's
authority, Board, published opening and Subject visibility. It returns only visible labels.
The read-only contracts omit Board IDs, repair slots, restriction rules, manager decisions
and watch state. A description requires a visible option and every ancestor. During
`fieldsOnly` repair a manager can retain a visible child's own instructions under a hidden
parent. The concealed Subject's key and description remain absent.
`realm_discussion_classification` still gates the private directory, management operations
and classification watches. Authoring retains its separate `discussionForm` checks.

Both classification lists take the starter Account and any delegate attribution from the
disclosed opening. The [same source read](classification-source.sql) supplies the Thread's
question flag and first publication time. An old draft can be published today. Require
this publication time for every ordered row. Neither list measures reply counts or recent activity.
Web requests
[public identities](../../../../apps/web/src/community/realm-community/discussion-starters.ts)
once for up to twelve distinct starters with the same visitor credentials. A missing profile
leaves the discussion readable. Direct classification and label reads skip this lookup.

For a managed page, at most eight fields and 64 options require at most 65 distinct Subject
observations including an explicit Subject filter. A guest reuses one observation. A signed-in
reader requires both personal and guest observations. The [ordered seeks](classification-page.sql)
take up to thirteen keys per selected option or one thirteen-key Board window, retain twelve
candidates for disclosure and advance over rejected rows. A label read touches one opening
and skips the page query. See the [mounted cases](../../test/content/public-discussions-http.test.ts)
and [Web session cases](../../../../apps/web/tests/public-discussion-transport.test.ts).

## Linked discussion Subjects

`GET /v1/realms/{realmId}/discussionSubjects` requires a signed-in reader with the
`gate:realm_discussion_classification` grant, client scopes and [current Realm access](#protected-realms).
The response is private. [Classification](../../../../apps/web/src/community/realm-catalogue-navigation.md#linked-discussion-subjects)
starts with the distinct types of the Subjects linked by current, published discussion openings.
An exact `subjectType` lists those Subjects. Adding `subjectId` lists discussions for that exact
pair even when the Subject is off the current directory page. A Book, Person, Concept, AI model
or model release retains its original identity and type. The link carries no manager confirmation.

Only explicit opening references qualify. An edit or withdrawal changes the result. A reply,
prose mention, catalogue adoption, review, redirected original or individually protected opening cannot
supply a row. A published opening inside a protected Realm can qualify for a private reader. The live writer, census and identity repair project the original type on the existing
Realm Subject candidate. The [reader](realm-discussion-subjects.ts) checks current direct Subject
identity, type and label, published Board and Realm placement, exact opening and head revision,
current references and reader access. It verifies the retained observations and grant before
returning a type, label, minimum count or discussion. No cursor or projection grants access.

`directoryCursor` advances types or Subjects and can resume **within** a group awaiting a first
witness. `threadCursor` advances discussions independently. Each sealed position binds the
reader, Realm, type, order, population observation and home epoch. Discussion positions also bind
the Subject. Expiry or a changed observation requires a restart. An empty window can carry a next
cursor. Before a first current witness the selection is null, even on a direct request. A resumed
page may retain its name by rechecking a previously disclosed opening. A null cursor ends the
observed candidate list only. Missing generation, unresolved identities, unfinished census,
pending lifecycle deliveries or identity repairs give `coverage: incomplete`. Keep verified rows
available and offer another read. Never present that state as a complete negative result.

### Cost for linked discussion Subjects

- **Failure boundary.** Two stale locators among the first eight of nine Subjects or one among
  the first thirteen of fourteen discussions used to consume the visible lookahead. Seven stale
  openings could hide a Subject with an eighth current opening. Each seek now saves its first
  unexamined key. A qualifying witness skips the remaining run in the directory only.
- **Touches.** Seek the partial index by Realm, type, Subject and Thread. A recursive keyset
  skips repeated groups. Verify at most six groups of seven associations, twelve selected
  discussions and one previously disclosed anchor. At most 55 distinct Subjects under both disclosure checks and
  Board/opening checks are needed. No document bodies or histories are fetched. The candidate
  and ancestor generations, census and indexed pending-work probes are checked around disclosure.
- **Bound.** Read up to seven group keys, six ranges of eight rows, thirteen selection rows
  and one anchor. The extra rows are positions only. Return at most six types or Subjects and
  twelve discussions. A count is a minimum from that group's current witnesses. A hot value
  requires no full run to list it. A wholly rejected prefix advances seven associations inside
  a group or twelve selected openings at a time under a stable observation.
- **Growth check.** The [mounted fixture](../../test/content/realm-discussion-subjects-http.test.ts)
  covers sparse traversal and withdrawal. First and late plan costs with independent growth in
  other Realms, values and stale openings remain unmeasured.

## Cost of intersecting managed choices and opening links

With one report about NLLB and 1,200 newer reports in Bugs, reading twelve Bugs at a time
can put the first match on request 101. The [managed reader](classification-reader.ts) can
start at the single original Subject link instead. With current coverage, this example reads
thirteen Bugs keys and one NLLB key, then checks one opening on the first request.

- **Order.** The live Subject writer, census and identity refresh retain Thread creation
  and copy its exact first publication time separately. Structural drafts can be present in
  the census. Their null publication times exclude them from the ordered index. A partial
  index orders active discussions by Realm, board, original Subject, first publication time
  and Thread ID. The first release fills a draft's time once. Revisions, replies, reference
  changes and replay cannot move it.
- **Coverage.** A Subject supplies ordered keys only with current board coverage, matching
  placement, complete census and [population observation](realm-subject-lifecycle.ts), and
  no unsettled native opening in the selected range. Check the [selected original](classification-linked.sql)
  and opening changes again at close. Each observation uses up to four bounded reads for
  the ordered proof, Realm, scope and maintenance state. A traversal begun without authority
  continues on the managed choices or board. Verify the exact live reference on every row.
- **Fallback.** Even an empty census needs a continuation fence. Hash the placement,
  settled Realm opening edit generation and the exact pending edit tickets inside the
  captured range. A partial index seeks up to 33 edits independently of publication volume.
  At most 32 can be bound. An overflow yields incomplete coverage without a resumable
  position. Retry after [recovery](realm-subject-index.md#recover-an-undelivered-opening). Ordinary publications
  consume none of this edit budget. A settled edit in the same Realm can conservatively
  restart a selection even when it affected a different original.
- **Linked changes.** Each active discussion link maintains one generation and greatest key
  per Realm, board and original on that home. An indexed seek also captures the last linked
  key within the sealed board ceiling. A new link above the previous linked maximum can
  still fall inside this range. Either an insertion inside the range or a change to an
  existing selected link requires a restart. This includes a changed opening revision
  even if the reference survives. Strict appends beyond both maxima leave the selected
  observation intact. A newly pending publication beyond the ceiling or an unrelated open
  receipt can suspend the optional seek. Continue on managed keys while the original
  observation, native range and census cut still agree. A changed proof requires restart.
  The standalone directory continues to use its Realm-wide revision.
- **Selection.** [Group the choices](discussion-classification.ts) into required sets.
  A required child already implies an included parent. An any-of selection forms a single
  union. Each [seek](classification-page.sql) reads up to thirteen keys in either direction.
  At most 64 distinct choices and one linked Subject supply 845 raw keys in one statement.
  Merge and deduplicate within each group before reserving lookahead. Prefer the shortest
  exhausted group, otherwise the one whose thirteenth key reaches farthest in this order.
  Every match must occur in the chosen group. Verify all conditions on the live source.
- **Progress.** Return at most thirteen keys from SQL and check at most twelve openings.
  Resume strictly past key twelve. Key thirteen is still eligible on the next page, even
  when the selected group changes. If the chosen source itself has 1,200 rejected keys
  before one live match, the first match can still require 101 requests. An empty page
  with a continuation cannot establish absence.
- **Evidence.** The [native query fixture](../../test/content/classification-page.test.ts)
  covers the rare link, overlapping descendants, a tied boundary and both orders. The
  [HTTP fixture](../../test/content/discussion-classification-http.test.ts) exercises direct
  references without a completed census. The [combined case](../../test/content/classification-linked-coverage.test.ts)
  uses committed publications, the maintenance receiver, a completed sweep, a stale
  acknowledgement, both audience routes and an append between pages. Production latency
  and throughput remain unmeasured.
