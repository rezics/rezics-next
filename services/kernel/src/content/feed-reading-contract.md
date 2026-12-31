# Compose Home and Subject feeds

Start with [feed delivery](feed-delivery.md). Use [current context](feed-context.ts) to enrich only selected
items. If activity is stale, trace the original publication through [repair](conversation-activity-repair.ts).

## Mixed Home summaries

Content owns mixed Home composition through the existing Home port. The [feed contract](../../../../docs/capabilities/community/feeds.md)
owns selection, source limits and sparse cursors. Search owns its public discovery source, result and
continuation, adapters and worker composition. Keep Library data private to the authorized reader.

Following and Realm snapshots carry one request deadline through checkout, repeatable-read transaction and
cleanup; late checkouts send no SQL, and expiry or unresolved database work discards the connection so the next
authorized read observes current sources.

Mixed Home runs independent owner admissions under the same deadline and reports denials in their
original order. Discovery carries the authenticated actor and retained execution through current selection and
final disclosure. Following reopens only the selected inbox keys under the original time boundary. Viewer preparation
overlaps card enrichment, and viewer actions use only rows that survive final admission.

Mixed Home construction and read orchestration run through the Content feed application over
consumer-owned continuation, public-summary and presentation ports. Library owns Continue page vocabulary and
the native Continue adapter; Semantic owns disclosed Subject summary vocabulary and the native public-summary
adapter. `composeContentFeed` installs one factory at the existing process root; each native reader retains one
Continue and public-summary reader, and lazily acquires one Collection and one Follow reader. Access admission and Account
summaries, Community publication and Library Semantic observations are supplied there. Content's native adapter
only adapts these required ports; it selects no foreign executable producer. The default feed caller captures the
installed factory. Continue/session schemas are pure Library contracts; Semantic's transport schema reuses its
contract schema. Content's inward vocabulary references those producer contracts, with no adapter dependency. HTTP operation and problem mapping stay
on [`feed-routes.ts`](feed-routes.ts). Missing continuation, summary or discovery authority is unavailable, not an empty page or
an all-candidate fallback. Focused application/composition tests pin missing authority, exact kind conjunction,
sparse Continue resume, the 20/160/6 bounds, retained real binding/forwarding, native producer refusals before I/O
and the mounted Continue schema's identity with Library's schema; runtime proof stays with the existing Content walk. No extra
stories. Destination kinds stay distinct union members; public summary and Continue schemas stay TypeBox objects.
Search and enrichment operate on provisional `FeedItem` rows. The mounted Feed schemas and `FeedPage`
publish `PublishedFeedItem` rows. A discovery Subject requires `summary.about.revision` in both the generated
client and the closed response schema. The last application boundary refuses a provisional row.
[`feed-discovery.ts`](feed-discovery.ts) maps Search's delivered Subject/Account and public Collection, review and Realm summaries with
exhaustive dispatch and exact route, kind and primary identity checks. It translates only the public
`library/collection` key to `commerce/collection`. Realm and review retain `community/realm` and `content/review`. Unsupported or inconsistent variants fail the discovery lane without
advancing its retry position. The mapper performs no owner reads or refill. Search's Collection summary supplies its
closed `card` (curator, cover, presentation and preview completeness), which the feed passes through unchanged. Its
Review summary supplies no rating; the feed leaves rating absent instead of filling it locally.
Thread and post summaries add optional `author` (Accounts display name, handle and avatar) and `excerpt`.
Projection consumes only the opening/post revision that passed native disclosure; one deduplicated page-level
Accounts summary batch supplies at most 20 current identities with its own final checks. A missing summary
omits `author`; withheld or empty text omits `excerpt`. No author IDs, ratings or per-row enrichment are added.
The [Feed delivery contract](feed-delivery.md#selection-and-native-summaries) defines each opening,
its exact revision and its photos. [Subject introductions](feed-delivery.md#subject-introductions) require
a current selected Global About Post and apply to every Subject type.

The [feed contract](feed-publication.md#content-reaction-summaries) defines native reaction targets, viewer slots,
source freshness and the bounded cost for disclosed thread/post cards.

Mounted `feed_item.list` adds optional `summary.reactionAdvice` to Content thread/review/post rows as `{target, state: 'current', allowed: ['upvote', 'downvote']}` or `{target, state: 'sign_in' | 'unavailable'}`; current `allowed: []` is denial, and advice is independent of counts and viewer slots.
The producer constants derive at most 91 mixed candidates plus 21 author keys (seven identities, each with
at most one avatar and one verified-agent Subject), 123 anonymous candidates, or 20 Following candidates plus
60 author keys; the composed maxima 112, 123 and 80 remain below the 160 ceiling.

Keep Search's bounded public owner summaries authoritative; translate only validated owner keys and reuse
its closed Collection response schema so supplied curator, cover and preview facts survive mounted Home transport.
Review rating remains absent until its current public summary supplies it. Producer
readiness remains authoritative; installation, an empty page or a preparing census never certifies it.

### Cost native mixed Discovery feed projection

- Touches: One already bounded Search page, its supplied summaries, and the feed's projected item array; no owner SQL, pool checkout, or extra disclosure call.
- Bound: O(B) key/route validation and projection with B at most the existing 160 raw-candidate ceiling; no refill, and each output remains inside the closed Feed schema.
- Growth check: [`test/content/feed-discovery.test.ts`](../../test/content/feed-discovery.test.ts) covers owner variants and mismatched identities at fixed size. Measure native pools independently at 1×, 4× and 16×.

### Cost selected Home review and reply context

`prepareFeedContentContext(dependencies, enrichment, references, context, languages?, options?)` returns a one-use composition with
`finish(): Promise<{contexts: ReadonlyMap<string, FeedContentContextValue>, anchors: readonly AnchoredPosition[]}>`.
Each selected reference carries an exact thread key and may carry one post key and already disclosed initial values.
The public context preserves current permitted review-target and question summaries, the exact recorded vote units and
revision, and only the immediate reply parent. Target, citation and parent distinguish available, absent or withheld
states; removed parents have a native tombstone shape. Current Accounts identity supplies permitted author fields.
The Subject-thread page uses this same projector with its exact Subject/place final observer. The projector does not
provide viewer action advice; mounted resource readers and the current-thread card owner retain that authority.

- Touches: With R <= 20 selected references, T <= R distinct threads, P <= R distinct posts, M <= P distinct immediate parents, S <= 20 Subjects, Q <= 20 cited questions and A <= 60 author identities, preparation and finish each observe selected Content, then read current Subject summaries, Accounts summaries and each distinct rating question. Content uses `discloseThreads` for thread keys and exact `readPost` calls for post and parent keys; Subject pages use at most T exact `readSubjectThread` final observations. Each post read retains native source, revision/body, ancestry, Board/place and nested Access/disclosure work. Account summaries may additionally read one avatar and one verified-agent Subject per identity. The 640-byte UTF-8 excerpt cap applies to serialized parent previews; native documents are still read and inspected in full.
- Bound: R <= 20; P + M <= 40 distinct exact post keys in an observation and at most 2(P + M) <= 80 `readPost` calls for a composition without reusable initial posts. Each `readPost` is bounded by its native 33-entry ancestry check, so charge up to 2,640 ancestry entries in addition to the two thread-observation rounds (at most 2 * 20 * 33 entries); supplied initial ThreadViews/Posts reduce those calls. A body can reach the existing 2 MiB native admission limit. These are input/ancestry ceilings, not a physical SQL, Access, history or total-byte ceiling: every nested native reader, partition, transaction, full-body copy, serialization copy and retry remains charged. No ancestor chain is returned in the preview.
- Growth check: [`test/content/feed-context.test.ts`](../../test/content/feed-context.test.ts) creates a native standard-question review and a two-level reply chain, then verifies exact zero citation units, the current question revision, opening-versus-reply shape, immediate-parent-only preview and Subject-thread parity. Independent 256/1024/4096 growth of unrelated feed, Subject, author, ancestry and authority rows; strict route/identity and cursor-prefix plans; every participating pool/runner phase; and empty, withheld, stale and retry measurements remain in the continuation.

## Conversation contribution source

`createConversationActivityEffect(pool)` is installed by `registerContent` in the existing supervisor alongside
board ranking. It reuses [`read-source-activity.sql`](read-source-activity.sql) and native publication/lifecycle events. The source keeps
one episode per post in its thread's home, including the opening. An edit changes source progress but never
the contribution time. Erasure, takedown and restoration replace native eligibility from current post/head
state; delayed or duplicate events cannot restore an erased post. A purged post retires its retained episode.
Publication provenance is checked against the exact native outbox envelope before writing.

Retain the earliest native public-publication time for each post, including across removal and
restoration; keep this internal source explicitly unproven until current cohort disclosure and repair are installed.

`readConversationActivitySources(pool, threadIds, deadline)` exports `ConversationActivitySource` and
`ConversationContributionSource`. It accepts at most 100 raw keys, deduplicates them and groups them by
represented home. Each home releases its read-only snapshot before the next starts. Each selected thread has
one ordered prefix of at most 32 native-eligible publication episodes. The partial index excludes removed
episodes, so finding the next retained contribution does not traverse removed posts or revision history.
The source preserves microsecond timestamps and returns its partition anchor. `more` is conservative.

These remain trusted internal candidates, not a count or a disclosed timestamp. `coverage: 'unproven'` is
mandatory, including for an empty prefix. No caller may treat the prefix length as a reply count or return its
timestamps without the installed current batch and the consumer's current disclosure checks. Existing
hot/active/new ranking is unchanged.

## Installed conversation activity batch

`createConversationActivityBatch(pool)` exports a bounded producer capability:

```ts
select(threadIds: readonly string[], deadline: number): Promise<readonly ConversationActivitySelection[]>;
confirm(selected: readonly ConversationActivitySelection[], deadline: number): Promise<readonly ConversationActivitySelection[]>;
```

Both methods accept at most 100 raw keys and deduplicate them. Each phase runs one fresh read-only
repeatable-read snapshot on the database that currently holds all Content partitions. Each thread retains its
own partition anchor. A second routed batch reads each distinct publication policy and its generation at its
own home. Every represented thread and policy home must still be available. Board invalidation pages seek the
board's thread IDs across thread homes. Each repaired opening retains its own partition's source position.
The `ConversationActivitySelection` union is either
`{threadId,status:'current',cohort:'public',replyCount,lastContributionAt,witness}` or a typed withholding
with reason `missing`, `coverage`, `unsupported-cohort` or `stale`. `ConversationActivityReplyCount` distinguishes
`{kind:'exact',value}` from `{kind:'lower-bound',value}`. Exact zero is a real zero and retains the opening's
publication time; unavailable authority has no count or time.

The installed cohort includes only current, available, public posts in an available, public thread on a public
board. An active restriction on the current post revision excludes that post from the public cohort.
The opening supplies the starting contribution time and is excluded from `replyCount`. Each contribution
keeps its original publication time even if an edit changes which revision is eligible.
The `public` cohort is producer coverage, not a viewer entitlement. A board's `realmId` is part of the witness,
but this producer does not decide Realm membership, account state or current page disclosure. Protected and
viewer-specific cohorts are withheld. Consumers must not render a producer result directly.

## Count public replies

The optional `includePublicReplies=1` [discussion page](./board-public-replies.ts) accepts at most
20 ordinary threads plus five initial pins. A positive observation requires a currently disclosed reply.
One indexed lookup per selected thread in one query takes up to two recent candidates. The existing
position reader checks up to 50 targets and their ancestor chains in two anonymous disclosure rounds.
The page confirms activity, anonymous and reader opening disclosure, source epochs and publication policy.
A hidden candidate, missing coverage or contradictory observation leaves the status unavailable unless
another candidate supplies the required proof. Only confirmed exact zero qualifies for `none`.
No reply IDs, dates, names, bodies or counts accompany the status.

`ConversationActivityWitness` carries the selected thread and board ids, their native security revisions, the
Realm id, board and coverage generations, the source invalidation head `{epoch,position,eventSeq}`, and the
partition `AnchoredPosition`. `eventSeq: 1000` is the repair cut after every event at that partition position;
real envelope events have lower values. The consumer protocol is: bind `select` to the already bounded native page keys;
hydrate labels/actions through the existing owner; call `confirm` after hydration; then reobserve that owner's
thread, place, Realm, account and disclosure witnesses before returning any card. Compare the captured native
thread/board/Realm witnesses and current consumer observations. A changed, denied, failed or viewer-specific
observation withholds the figure and follows that page owner's existing retry/error behavior. `confirm` proves
only that native activity coverage and its native witnesses stayed current; it cannot certify Access or disclosure.

The registered effect validates the exact outbox envelope. For each Post, [lock the opening](conversation-activity-adjust-summary.sql)
before reading [current eligibility](conversation-activity-adjust-source.sql). Count the previous contribution only
when its `included_generation` matches the opening’s retained `repair_generation`. A deleted reply skipped by a
recount can retain an older marker. Its delayed removal updates the episode without debiting the new total.
A restore uses the original publication time. Admission writes the episode and summary together. A directly
replayed workflow can maintain native eligibility and publication time but cannot assign counted membership.

`repairConversationActivityPage(pool, partition, deadline)` advances one committed page of the source census,
a board invalidation or one dirty discussion. The [first discussion page](conversation-activity-repair-context.sql)
fixes the source cut and last public `(created_at, post_id)`. Every [page](conversation-activity-repair-posts.sql)
retains the earliest publication time or recovers it from the indexed publication envelope. A changed Thread
or policy revision or generation restarts the recount.

During a recount, ordinary admissions for keys through the saved cursor or beyond the fixed end adjust
the partial total immediately. The remaining interval belongs to subsequent pages, which reread the current
Post and head. A body edit preserves the cursor and time.

The [final summary update](conversation-activity-repair-summary.sql) reads one entry from the generation
index, even when the last page is empty. Missing times sort first. A surviving member with no publication
time or an empty generation withholds the result. Otherwise the first entry supplies the latest contribution.
Removing a reply or recovering its timestamp before completion can resolve a gap from an earlier page.
After completion, removing the latest contribution checks one dated candidate in the same generation.
A contradictory candidate retires coverage for repair. The opening keeps the membership generation.
The separate `coverage_generation` advances on later summary changes, preserving reader confirmation.

`repair_pending_since` starts when an opening first needs repair, including an opening created by direct
workflow replay. It survives restarts and clears on completion or unrecoverable coverage. The oldest pending
opening has the earliest such timestamp. `repair_restarts` counts interrupted passes on the opening.
The [maintenance sample](../../scripts/placement/README.md#feed-maintenance) seeks the first
pending opening by age. Inspect its cursor and end separately when diagnosing delayed coverage.
`createContentWork` schedules one page per due partition per minute. For a discussion with N public posts
and no changes to its remaining interval, expect `ceil(N/100)` discussion turns after enumeration.
Ordinary edits to existing posts and new appends beyond the end add no turns. Other due openings share that
partition’s turns. Enumeration alone establishes no visible result.

Expose exact public reply counts through 10,000 and return a lower bound of 10,000 above that while retaining the exact maintained source count.

## Assemble a selected conversation

Thread, Board, Subject, Home and Search bind `createConversationActivityBatch(pool)` at the selected
native page boundary. Each consumer must still run the final disclosure check. The following results
distinguish a complete count, a lower bound and unavailable activity.

```ts
{ threadId, status: 'current', cohort: 'public', replyCount: { kind: 'exact', value: 0 }, lastContributionAt: openingAt, witness }
{ threadId, status: 'current', cohort: 'public', replyCount: { kind: 'lower-bound', value: 10_000 }, lastContributionAt, witness }
{ threadId, status: 'withheld', reason: 'coverage' }
{ threadId, status: 'withheld', reason: 'stale' }
```

A failed source or home read rejects the bounded operation. Follow the page's retry path without
returning an empty page or exact zero.

### Cost source-effect admission

- Touches: one source Content partition, its exact outbox position, up to 100 event-named post/episode keys,
  and their distinct opening summaries; a board-target event touches one board-frontier key. No Access, foreign
  checkout, document body or user receipt is added. The invoking command and supervisor retain their own work.
- Bound: admission first proves one exact outbox envelope, which examines at most 1,000 event slots. A post
  event has at most 100 targets. Each target locks the opening with Post and episode point probes, reads
  the current source and publication and upserts one episode. Each distinct Thread can read the board
  generation, probe the latest contribution in the selected generation and update its opening or reset
  and seed it. The local body-query ceiling is `1 + 3p + 4q`, with `p <= 100`
  targets and `q <= p` affected threads, before the original command's partition, Access/control, receipt,
  transaction, outbox and runner work. A board event is one proof plus one board PK upsert; a thread event is
  one proof plus the bounded opening reset/seed. The same-home episode writes preserve source tuple order.
- Growth check: the focused native lifecycle outcome verifies publication deltas, removal of the latest reply,
  restoration, edit time retention, exact replay and the next remaining contribution. Check three-scale native
  physical plans and runner growth across all pools.

### Cost asynchronous episode projection

- Touches: one Content home, the exact source outbox envelope, and at most 100 event-named post/episode keys.
  It uses the existing native command path and same-home post/thread/head lookups. It adds no foreign checkout,
  document body, Access preparation or receipt.
- Bound: one source proof plus at most three body statements per target (post PK, current source join, episode
  upsert); a purged post uses an episode PK retirement instead of the source join/upsert. Event payloads cap
  targets at 100 UUIDs, and proof examines no more than the envelope's 1,000 slots. The existing projector
  command's partition, source, transaction, outbox and worker/runner work remains additional.
- Growth check: repeat late, duplicate and reverse delivery. Check three-scale native physical
  plans and runner work across all pools.

### Cost selected batch and native confirmation

- Touches: only represented thread and publication policy homes. Each phase reads their partition anchors,
  thread and opening metadata, publication policies and board frontiers. The caller owns Access, Realm,
  account, label, media and page disclosure work.
- Bound: empty selections run no SQL. A nonempty selection uses begin, a partition probe, a thread and opening
  batch, and commit. If threads reference policies, add one policy and frontier batch and at most one more
  partition probe for additional homes. That is at most six statements for the whole snapshot. Rollback replaces
  commit on a settled failure. The policy lookup can add two statements to a single-home selection. Confirmation
  starts a new snapshot over only the current subset and rechecks the witnesses. Each phase admits up to 100 raw
  keys, 100 thread and opening rows, 100 policy and frontier rows and 200 partition anchors. Full routed keys
  probe the thread and policy primary keys, the opening partial unique index and the frontier primary key.
- Growth check: [native activity batches](../../test/content/conversation-activity-batch.test.ts) check exact zero,
  one reply, duplicate and missing keys, distinct anchors, a moved policy home and changed native disclosure.
  The native plans check 256, 1,024 and 4,096 removed episodes and unrelated policy frontiers. Full consumer
  growth, retained authority history, all pools and background repair remain separate checks.

### Cost resumable coverage repair page

- Touches: one configured partition and at most one raw source page, board-invalidation page, or thread post page.
  A page uses at most 101 source keys to decide whether 100 are left; thread repair resolves one thread's current
  post/head/thread/board data and the indexed earliest publication envelope. It writes at most 100 episode rows
  and one opening summary/frontier. A board page locks at most 100 distinct target partitions before
  invalidating their openings. No page reads a revision body.
- Bound: every page has four common body statements: active partition lock, repair-frontier insert/lock, and pending-board
  lookup. The source branch adds one 101-thread query, an opening insert and initialization update (at most 100
  rows each), and one cursor update: at most eight body statements. The board branch adds one 101-thread query,
  one target partition lock query, one at-most-100 opening reset and one board cursor update: at most eight.
  The thread branch adds one repair-cursor read, one or two dirty-opening reads, one cursor update, one 101-post
  query, a batch upsert of at most 100 episodes, one Thread and board context query and one opening update.
  At most twelve body statements run. The context query adds one descending public-post seek for the initial
  end. The page seeks after the cursor through that end in the same partial index. Its lateral publication
  lookup uses the partial outbox index and examines at most one matching source row per returned post.
  The last opening update adds one ordered seek in `conversation_activity_public_latest_idx` using
  route, thread and membership generation. Earlier pages skip that seek.
  `BEGIN`, `COMMIT`/`ROLLBACK`, deadline control and index maintenance add transaction costs.
  Each minute the scheduler checks all configured partitions in windows of 128. For an uninitialized
  home one ordered `thread_pkey` probe checks the full route range for any Thread, including drafts. A home
  with no Thread, board invalidation or pending opening can skip this page and keeps no frontier. A later
  import is eligible on the next sweep. Discovery skips missing, fenced and moved homes. A page locks its
  active home before writing. If that home or a board target is unavailable, the scheduled page rolls
  back without advancing its frontier. The sweep continues with independent homes in batches of eight and
  revisits deferred work on the next sweep. Explicit pages report placement errors. Other failures, including
  a failed rollback, reach the worker retry policy. Runner, retry and checkpoint work are additional.
  Missing timestamp proof leaves the opening unrecoverable. `sourceComplete` records enumeration only.
  Each opening still needs current proof.
- Growth check: [native repair cases](../../test/content/conversation-activity-native-source.test.ts) interleave a
  recount with delayed removal, restore and replay. A three-page case tracks pending age from replay,
  changes the prefix and remainder, appends a reply and removes an undated reply. A surviving undated
  reply still withholds coverage. A moved discussion blocks its board page while a later batch completes
  another discussion. Restoring the home resumes the board at the same page.
  Check plans at three scales for Post history, unrelated threads,
  Board frontiers and runner work across all pools.

## Home and Subject conversation activity

Home uses the selected Feed references and Subject uses the selected native thread rows. Both bind the installed
conversation-activity witness before page hydration, confirm it after source, place, Realm and viewer disclosure,
and retain the native page's order and cursor. A current public cohort carries exact or lower-bound reply count and
the original last-contribution time; incomplete cohorts carry no count or time.

Home and Subject cards show conversation details only after a final public-cohort witness; stale or failed
activity retries the same page frontier, while incomplete activity stays withheld.

### Cost Home and Subject conversation activity assembly

- **Touches:** compose selected Home/Subject references, both activity snapshots, all page hydration and final
  source/place/Realm/viewer disclosure. Charge existing native batch helpers, Semantic, Accounts, Access, media,
  citation and reaction callees, every participating pool/control/runner phase, full-body reads and serialized bytes.
- **Bound:** derive from selected T <= 20 native thread keys, represented homes H <= T, fixed page budgets and the
  installed producer limits. Preserve physical-prefix bounds for initial/final observations. Include duplicate keys,
  known-zero/lower-bound/withheld, sparse, guest/private, dependency-failure and exact retry branches. Output length
  alone cannot bound authority/history work.
- **Growth check:** independently grow unrelated threads and posts, selected contribution history, account
  authority history, source repair backlog, other watches and other follows at 256/1024/4096. Keep T, H, page limits
  and admitted bytes fixed. The [consumer fixture](../../test/content/conversation-card-growth.test.ts) measures
  the first complete request to each page and records all subsequent SQL, control, plan and JSON work.
  [Feed growth](feed-delivery.md#cost-home-and-subject-conversation-activity-assembly) covers the operation and
  its selected inputs. Producer repair measurements stay with their original owner.

## Current Home personal Library composition

Content composition installs existing Semantic summary/observation readers, visible Rating questions, the standard vote ID and the required Semantic-backed Realm identity reader; Content's pure feed contract depends only on Library and Semantic contract entries, carries the exact Library card and viewer-action value types, and keeps Search's closed Collection summary as the runtime source. Client FeedPage/FeedItem aliases prefer concrete mounted fields and use Library fallbacks only for unknown fields across all Home ServerFns.

The mounted Feed viewer-actions schema imports Library's public schema adapter directly, keeping the wire schema out of Library's runtime barrel cycle.

[Current Home personal facts](feed-reactions.md#current-home-personal-facts) owns the
response and full per-page cost. [`feed-viewer.ts`](feed-viewer.ts) calls the installed native personal-actions
reader once per authenticated Home page and retains raw duplicate occurrence keys. Final
Home source loads use the original cursor operands and repeat actual content/Subject and
Realm/publication disclosure; no private overlay can admit its own source. Required
Content-owned enrichment ports keep Semantic summary observation, visible Rating questions and
the standard vote question installed once. Realm lifecycle receives the Semantic identity
mapping through its composition adapter, retaining the original pool and lifecycle deadlines.
The mounted `FeedPage` schema consumes Search's public Collection summary and Library's current
viewer-action schema. The pure Content contract represents the Search envelope with Library's
public card type, avoiding a dependency on the Search adapter; Library's viewer-action page is also
published by its contract entry. The official Client carries those concrete fields to
`readHomePage`, `readPublicHomePage` and `readPrivateHomePage`, using its Library aliases only
while a mounted declaration remains unknown. Web derives its page from the installed client
response rather than introducing another DTO.
