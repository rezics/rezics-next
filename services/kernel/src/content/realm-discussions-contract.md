# Protect Realm discussions during lifecycle changes

For a missing discussion, first identify the list. The [Realm list](../../../../apps/web/src/community/realm-community/discussion-reader.ts)
selects a publication place. [Subject threads](discussions-contract.md#subject-threads) additionally
require a direct opening reference. The [mixed Subject feed](discussions-contract.md#subject-community-feed)
can include a dedicated Realm's other discussions. Each list has its own query and continuation.

## File and change a discussion

A public Realm has one discussion Board. The [policy](classification-policy.sql) on its
publication place owns one classification revision and one set of definitions. The Thread
owns a revision, selected option IDs and the opening revision supporting any approvals.
The [three sources](../../../../docs/realm-classification.md#choose-the-source) have different
lifetimes. A catalogue and a Concept alias for each target are unnecessary.

Under `/v1/realms/{realmId}` use the smallest operation that answers the question.
[Routes](routes.ts) · [Schemas](classification-schemas.ts) · [Field editor](../../../../apps/web/src/community/realm-management/discussion-fields/README.md)

| Operation | What it authorizes |
| --- | --- |
| GET `discussionForm` | A signed-in writer with `thread:create`, `realm:participate` and current access to a public Realm gets policy and visible choices. No Thread records or private directory grant required. |
| GET `discussionClassifications?fieldsOnly=yes` | Inspect the policy under the explicit `realm_discussion_classification` platform grant and `realm:read`. Unavailable Subject slots omit the Subject ID and name. |
| PUT `discussionFields` | An authorized manager submits `policyRevision` and the full set of fields. Read back the new definition to obtain the assigned IDs. |
| GET `discussionClassifications?threadId=…` | Inspect one current Thread, its opening revision, selection revision, visible choices, eligible approvals and editing capability. This read bypasses the directory projection. |
| PUT `discussionClassifications/{threadId}` | Submit `policyRevision`, `revision`, `openingRevisionId`, `asManager` and the entire proposed `choices`. Require current participation and opening authorship, or act explicitly with `realm:manage`. |
| GET `discussionClassifications` with list predicates | Traverse current disclosures for this Realm. Use the [public operations](#read-a-shared-discussion-link) for visitors admitted to public browsing. |

Private queries and watches of individual choices require `realm:read_discussion_classifications`.
Changing a Thread's choices requires `thread:classify`. These client scopes are separate from
`realm:read`, the account's platform grant and the authority to act in this Realm. Management
requires an owned Realm. The posting form needs neither the private scopes nor the platform grant. The [command](classification-commands.ts)
binds the actual account and capacity into the receipt, uses current grants before replay, and
rejects a new stale change with 409. Use the same idempotency key and body after a lost response.
A later refusal cannot prove the first request failed. Reconcile the observed publication or
decision before issuing a replacement.

### Which changes are valid?

[Validation](discussion-classification.ts) admits up to eight fields, 64 options total,
one to eight direct choices per field as its configured maximum, and at most 32 choices
per Thread. Names are trimmed, single-line NFC text up to 80 code points. An option names
one local label or one original public Subject. A Subject can occur in several fields.
Each option may carry a public description under the same text rules up to 64 code
points. Editing it retains that option's identity, assignments and watches.
Every new key is rebound on the server, including references in rules. Keep an existing
field's source and each retained option's Subject fixed. Changing meaning requires a new key.
Retirement makes the old key ineligible immediately, without scanning the Realm's Threads.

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
fields even when the caller omitted the selection. Empty public forms also carry the observed
revision. A protected Realm suspends the public policy and rejects supplied public choices.
The saved definition and previous decisions survive. A reply or subsequent text edit cannot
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
`supportsAnswerStatus` on this place. Both lists mark `hasAcceptedAnswer: true` only
after [checking the selected revision](board-question-status.ts) for public access and
this visitor. Without a filter, the opening query skips that check when there is no selection.
At most one selected answer per candidate needs verification. A missing mark gives no evidence
of silence or of a product fix. `sort` accepts `newest` or `oldest` by first publication.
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

The `realm_discussion_directory` exposure group starts closed. The three read-only GETs under
`/v1/realms/{realmId}` check its current public opening before reading and again before returning.
A personal grant alone cannot open the directory. The [Web exposure observation](../../../../apps/web/src/kernel/exposure.ts)
uses the anonymous opening and, for signed-in readers, their own admission. Choose one directory
read for that visitor. The [Web transport](../../../../apps/web/src/community/realm-community/public-discussion-transport.ts)
preserves the actual credential, refuses account changes or expiry and never retries a refusal as a guest.
Responses carry `private, no-store`.

- `publicDiscussionClassifications` lists visible fields and discussions. A hidden Subject removes
  the option and its descendants. A field with no remaining options disappears, and a partial
  field cannot answer `emptyFieldId`. Only complete fields have `canFilterEmpty`. The optional
  `questionsOnly` filter and the place's supported `answerStatus` filter apply independently.
  `fieldsOnly=yes` returns the same visible paths and their Subjects, without reading the
  Thread index, fetching starters or supporting list filters. This says nothing about how
  many discussions use a choice.
- `publicDiscussionLabels/{threadId}?openingRevisionId=…` returns the direct labels for that exact
  current opening. An approval also requires the same opening revision and its direct reference.
  A changed revision requires a new Thread read.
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
`gate:realm_discussion_classification` grant, current Realm read authority and a publicly readable Realm.
The response is private. [Classification](../../../../apps/web/src/community/realm-catalogue-navigation.md#linked-discussion-subjects)
starts with the distinct types of the Subjects linked by current, published discussion openings.
An exact `subjectType` lists those Subjects. Adding `subjectId` lists discussions for that exact
pair even when the Subject is off the current directory page. A Book, Person, Concept, AI model
or model release retains its original identity and type. The link carries no manager confirmation.

Only explicit opening references qualify. An edit or withdrawal changes the result. A reply,
prose mention, catalogue adoption, review, redirected original or protected opening cannot supply
a row. The live writer, census and identity repair project the original type on the existing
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
  position. Retry after [recovery](#recover-an-undelivered-opening). Ordinary publications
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

## Realm Subject exact-candidate disclosure

[`realm-subject-disclosure.ts`](realm-subject-disclosure.ts) exports `prepareRealmSubjectDisclosure(dependencies, input, context)`.
The sole [`realm-subject-source.ts`](realm-subject-source.ts) census/factory owner supplies original keys; this evaluator creates no
population, candidate storage, bootstrap, event consumer or registration. `listSubjectThreads` is not a census.

[`content/contract/index.ts`](contract/index.ts) owns the consumer capabilities and aligned evidence shapes. The native facade keeps
`RealmSubjectCandidate`, `RealmSubjectDisclosureInput`, Pool/Access dependencies, actual actor/deadline/work context,
and `finish(): Promise<readonly RealmSubjectEvidence[]>`. Evidence is positive with `before`, `final`, `expiresAt`
and lossless native anchors, or absent/withheld/unknown without echoed keys. Signatures and freshness are internal
observations, never permissions. [`reads.ts`](reads.ts) retains `prepareRealmSubjectThreadDisclosure`: positive/absent/withheld,
nullable signature, anchors and one final native source observation. It reads source/ancestry/Board metadata only.

Exact evidence pins the original Subject and requires its native reference to remain terminal;
a redirect never substitutes a different Subject. Missing native capabilities and dependency failures produce
unknown, never complete empty membership. Absent means only this exact readable opening lacks the requested
link, kind or Realm placement. Only the census owner can establish coverage across all candidates.

A batch contains 1–8 candidates, copied at entry, under one actual actor, fixed deadline and additive caller
work root. Preparation observes current authority; one `finish` repeats it against the same signatures and
rechecks the exact source. Calling finish again within its deadline returns the same promise; an expired or mutated-principal handle returns unknown without another round. Every home is
released before another is checked out. There are two disclosure rounds (three thread snapshots and four board snapshots), at most 33 native post ancestors per
source round, one current revision, one board, one Realm binding, and one original terminal Subject.
Only metadata is read: no bodies, history ranges, Realm board enumeration, refill, global generation or table
scan. Native statements, transaction/partition work and existing Access producers debit the supplied root;
a missing producer refuses the attempt. The deadline is capped at the caller root's existing deadline.
`expiresAt` caps evidence at 1,000 ms from preparation and the fixed deadline; consumers must not reuse it afterward. Public Realm
bans include the actual actor and authenticated delegating principal. Protected grants, account fences,
source/parent revisions, takedown and restoration retain native read authority at both rounds.

Install Realm community, exact disclosure and Subject search together through
`createContentRealmApplication`; preserve settled behavior and test identity, unavailable authority and final
currentness without claiming positive default-journey proof or adding stories.

The existing facade entries delegate to this bound application. HTTP `createKernel` and [`composition/content.ts`](../composition/content.ts)
bind Community's current Realm evidence, Semantic's independent exact terminal Subject evidence and Search's
native work bridge through their public adapter entries. Application code consumes Content-owned ports only.
Publication advice supplies no global ownership; Realm never becomes Zone. Current carrier disclosure and the
original/terminal association remain native owner decisions. The original request, Pool and deadline pass unchanged;
the facade retains the public wire shapes. Search settles into the existing caller root with the accepted bounds.
The unchanged source/lifecycle own native sparse cursors and final currentness: no directory, scan, registry or feed
predicate is added. Missing producers remain unavailable. [`realm-application.test.ts`](../../test/content/realm-application.test.ts) pins those use-case outcomes;
[`realm-composition.test.ts`](../../test/content/realm-composition.test.ts) checks default binding and refusal before I/O when authority is absent.

## Realm Subject structural census

Semantic owns the smallest acyclic public reader for Copy/census/relocated mapping and narrow binding/import repair.
Content retains its native census, reactions/Rating, original mapping, compiler, installed-root and growth acceptance.
The reader has no resolver, store-index redirect/module or baseline expansion. Match resolves original inputs to an
independently readable terminal through disclosure; incomplete coverage remains unavailable.

Retain unresolved originals with null terminals; never assume a self mapping.

`createRealmSubjectCandidates` is the single live writer/coverage seam. Maintenance fences a
thread with its native epoch/position, then reconciles its exact thread keyset and writes
individual current candidates or tombstones under that fence. A baseline inserts a missing
row or refreshes only the mapping and type of its exact prior insertion. Any live fence
defeats it, including removal before census. `initialize`
installs an empty Realm generation without claiming coverage. Identity repair and
erasure use the same seam. Maintenance reclaims tombstones only after its replay floor permits;
rows and pending handoffs contain structural locators, never author, text or grant data.

`createRealmSubjectCensus` captures an immutable upper thread key and native cut per source
route (all 65,536 routes, including empty routes). Durable thread/opening snapshots and original
ordinals export one reference per step and survive crashes. Both kinds use current opening
references; reviews retain their exact original target. A cut is not a historical snapshot:
later reads can supersede it, while live fences defeat delayed baseline writes. Maintenance
must cover every captured route, subsequent writes, identity dependencies and foreign repairs.
No census-completion flag or empty eligible page can establish population readiness.

Prefix/match inspect at most 32 raw candidates per call. Prefix retains the complete ordered
terminal/original/thread frontier and deduplicates terminal Subjects across continuations.
Sparse rejected rows advance that frontier; withheld/unknown disclosure refuses enumeration.
Match preserves input positions and returns unknown on raw-budget exhaustion, withheld on
incomplete disclosure, and not_published only with complete current readable coverage.
Each call uses the caller's additive ScopeWork root. Native rows and SQL are charged before
disclosure; capabilities declare per-invocation WorkDimensions maxima and charge actual work
to the same root. Prefix adds at most 32 candidate evaluations, two disclosure current checks
and two maintenance current checks; match additionally adds at most 32 Subject checks.
Structural maxima: 34 home checkouts for match, three for prefix, five statements/checkout,
32 candidate rows plus two fixed rows/checkout, 4 KiB/candidate plus 1 KiB/checkout. Census
steps use one source keyset of one thread, two opening/revision points, one board point,
one prior candidate read, two Semantic observations of one original and one candidate write. Revisions hold at most 128
originals. Each write updates one exact key under a Realm generation lock and a shared native home lock.
An active discussion change also updates its [ordered link control](#cost-of-intersecting-managed-choices-and-opening-links)
on that home. A change between scopes can touch the old and new control. Homes are
released before another home or disclosure work. Generation/revision/native home epoch, Realm/place, reader
and disclosure dependencies are rechecked after pages; changes refuse the page. Deadlines
and exact LeafOptions reach both capabilities; bigint positions and epochs remain lossless.
Production lifecycle registration belongs to live maintenance.

## Realm Subject live lifecycle and ancestor observations

[`realm-subject-lifecycle.ts`](realm-subject-lifecycle.ts) is the Content producer for the existing candidate writer and census. The default Content
effect validates each original CloudEvent against its registered schema and exact outbox slot, then releases
the source home before reading the committed opening thread, first post, head revision and board. Revision events
also require the original command receipt and prove that the revision row was recorded by that transaction.
Internal semantic and community events do not require an idempotency receipt. Event `subjectIds` and the
`subject_thread` projection are never membership evidence. Opening revisions for discussions and reviews are read
from their native rows; replies do not contribute opening links.

The effect fences the exact thread with its source partition epoch and position, writes the current opening links
through `createRealmSubjectCandidates`, and marks removed links inactive. The writer makes duplicate events
idempotent, ignores an event older than the thread fence and rejects a delayed census baseline after any live write.
Post and thread takedown, restoration and post restoration reread the exact current native target before changing
candidate state. The existing default worker owns delivery and keeps a source event open until this effect and its
durable handoff succeed.

An identity event can finish before the first insertion of a linked original. Live and census
producers capture the existing mappings in one Realm read per batch. They read the Semantic
mapping and applicable original type before and after writing. If another producer has already
installed a different mapping, the slower write fails. A changed Semantic observation leaves
the live delivery or census ordinal pending for retry.
The same rule applies before advancing an identity page. A pending identity job or unavailable
home also retains work because a home can recover without a Subject edit. Only a confirmed
absence keeps an unresolved structural original. Withdrawals use the existing Realm row
without reading the retired original's Semantic home.

Captured-cut work runs on the Content maintenance queue. The minute schedule advances at most 16 route pages per
invocation, with at most 32 census steps per route page; its singleton route cursor and each census route's cut,
generation, keyset and ordinal survive retries. Identity changes enqueue one durable keyed repair and continue in
32-candidate pages. A page that has not finished, has an unavailable mapping, or loses its native home leaves
maintenance unavailable. A scope event is only an invalidation wake and never advances census coverage.

[`realm-subject-scope.ts`](realm-subject-scope.ts) observes the current Realm head and lifecycle together with monotone invalidation generations. Board creation or board takedown
advances the owning Realm's board-set generation, invalidating observations that include either discussion or review
threads without descendant candidate fanout. Realm lifecycle or revision events advance the Realm generation. Reader bans and grants remain current disclosure checks and cause no population-wide fanout.

Ancestor scope changes advance a monotone Realm or board-set generation; they do not fan out through descendant candidate rows.

Production worker composition is live: `registerContent` mounts the effect, and Content work registers the identity
continuation workflow and bounded census schedule. `createRealmSubjectLifecycle` exposes the maintenance and scope
capabilities consumed by `createRealmSubjectSearchSource`, which supplies the exact current disclosure port to
`createRealmSubjectSource`. Missing native maintenance coverage, current Access authority or disclosure remains
unavailable; a structural census alone never claims a ready population. The factory, lifecycle and disclosure owners
remain the sole owners of their writer and reader contracts.

### Recover an undelivered opening

A committed opening can precede its first relay receipt. A sparse Subject directory
could previously report current coverage while missing the only matching discussion.
The [Content baseline](../../db/content/migrations/20261225185305_content_baseline.sql)
replaces one Thread-home ticket in the source transaction on publication, opening
revision changes and changes to native availability. Replies do not create tickets.
The [maintenance observation](realm-subject-maintenance.sql) requires full placement,
an exhausted census, no unresolved identity work, no open lifecycle receipts and no
pending opening in this Realm. The standalone directory checks both ends. Search
requires complete evidence before enumeration.

1. Compare the direct opening with the selected managed listing and Subject directory
   as the same reader. Check for an outstanding source ticket and active, co-located
   Thread, policy and Realm homes. An incomplete result cannot prove absence.
2. The existing minute census workflow calls `createRealmSubjectLifecycle(...).repairPage(deadline)`
   even after the route sweep finishes. A trusted maintenance invocation can run the
   same turn. [Reserve](realm-subject-repair.sql) up to eight Threads and one lookahead
   under a durable cursor before visiting owners. Freeze the greatest Thread for each
   pass. Failed, superseded and quarantined keys remain eligible next pass. Each turn
   reserves up to three seconds for selection and three seconds per Thread within a
   thirty-second deadline. The response counts attempted keys and exceptions. Recheck
   readiness independently.
3. Delivery and recovery use the [same native read](realm-subject-lifecycle.ts) and
   [placement check](realm-subject-owner.sql). Fence the current partition epoch and
   position, then reconcile all current references and [active remnants](realm-subject-retire.sql)
   on the Realm home. A full removal window keeps the ticket. Only after the complete
   refresh can the Realm [record an edit](realm-subject-settle.sql) and the source
   [retire the exact ticket](realm-subject-acknowledge.sql) under unchanged placement.
   A crash or a second native edit leaves work for replay. Reopen the original selection
   after repair. Delivery never rewrites first publication, board activity or grants.

### Lifecycle operation bounds

#### Live source event

- **Touches.** One indexed outbox event, an original receipt for opening revision
  events, one native opening and ticket, one policy and three home controls. One
  destination fence and an indexed seek of at most 128 retained and 129 obsolete
  originals precede up to 256 candidate writes. Each of the at most three batches
  reads prior mappings and checks up to 100 identities and their types before and after
  the writes. Close with a destination fence or edit observation
  and one conditional source acknowledgement.
- **Bound.** Each source has up to 128 current originals. Retire up to 128 old
  originals per turn, including previous event references within that budget.
  Work uses indexed point and ordered range reads independent of old tombstone count.
  The normal receiver runs on every delivery. The scheduled fallback can attempt
  eight keys per minute before contention, unavailable owners and partial removals.
  Sustained failed delivery above that rate grows the backlog.
- **Evidence.** [Default delivery](../../test/content/realm-subject-lifecycle.test.ts)
  covers revision withdrawal, stale replay and native takedown or restoration.
  [Committed-source recovery](../../test/content/classification-linked-coverage.test.ts)
  exercises more than one reservation, intervening edits and recovery without a relay.

#### Identity continuation

Only the opening producer fences a Thread. Identity work checks the current native opening
and only updates a matching active original under the Realm generation lock. The old mapping,
type, source version and opening revision must still match. A lost update keeps the cursor
pending. The original, first publication key, live status and sibling links stay intact.
Terminal and epoch identify the mapping together because epochs belong to control homes.

- **Touches:** one indexed original-ID page, two mapping and original type reads, up to 32 opening
  and board checks, up to 32 conditional candidate updates and one cursor update.
- **Bound:** fixed 32-row keyset pages. Each durable workflow completes one page and hands the
  next key to a new workflow identity. Sparse and duplicate pages are safe to replay.
- **Growth check:** [identity repair](../../test/content/realm-subject-identity.test.ts) interleaves
  repair with census and live writes, a competing mapping and a removal.

#### Captured census continuation

- **Touches:** one route cut/cursor, at most 32 exact thread-keyset steps, and at most 32 original candidate writes.
- **Bound:** the schedule commits at most 16 route pages per invocation and the next route is durable. Empty routes
  advance one route at a time; filtered pages do not imply global completion.
- **Growth check:** `test/content/realm-subject-lifecycle.test.ts` crosses a captured cut with a live thread event and
  verifies that the live row survives census completion.

#### Ancestor scope observation

- **Touches:** one Realm point and one indexed generation read; invalidation performs one exact event
  insert and one generation upsert.
- **Bound:** constant point/page work per observation or invalidation, independent of descendant thread count. Each
  generation changes only once for a repeated event key.
- **Growth check:** `test/content/realm-subject-lifecycle.test.ts` observes a board-set reduction invalidate the same
  Realm cut containing discussion and review witnesses.
