# Read reactions and personal facts on Home

[Native feed delivery](feed-delivery.md)

The selected Subject, current viewer, rating question and original vote are separate inputs. Withhold a field when its witness is unavailable.

Only selected, currently disclosed Content thread/post cards receive `summary.reactionTarget` and `summary.reactions`.
The target uses the installed command spelling: `{targetKind:'thread',targetId:<thread id>}` for a thread and
`{targetKind:'post',targetId:<post id>}` for a post. The feed verifies target, key and destination identities before
projecting; an ambiguous identity makes Following unavailable rather than redirecting a reaction to a parent.
Counts come from `withReactionCounts` and use all seven native `REACTION_KINDS`. Sparse `reactions` is the native
positive-count map; `{}` is a successful empty map. `reactionsAsOf` is an optional page field with the helper's oldest
count-row watermark, not feed `asOf`. A successful read with no count rows returns `reactionsAsOf:null`; it does not
claim a converged source. The count source remains unavailable if the batch fails.

The exported feed types are `FeedReactionTarget = { targetKind: 'thread' | 'post'; targetId: string }`,
`FeedReactionCounts = Partial<Record<ViewerReactionKind, number>>`, and
`FeedContentSummary` adds optional `reactionTarget`, `reactions`, and `viewerReaction: ViewerReactionKind | null`.
`FeedPage.reactionsAsOf` is `ReactionCountFreshness | null` when present. The generated closed schema accepts only the
installed seven reaction kinds, positive sparse counts, a current native target and the native freshness fields.

`@rezics/client` exports `FeedPage` from the mounted `feedItems.get` response, `FeedItem`, and its Content-only
`FeedContentItem` union. Consumers use these exports instead of declaring another feed DTO. The native factory exports
`FeedReadQuery` and `FeedReads`; its `list` method returns the same closed `FeedPage`.
Kernel owns [client generation and OpenAPI](../../docs/client.md). Use
`bun run --cwd services/kernel derived` when the API changes. Declaration emission can
share the compiler database through `bun run --cwd services/kernel typecheck --emit-client`.

Decision: public feed types alias the mounted response so the Kernel generator remains their transport authority.
FeedItemSchema and FeedPageSchema stamp the Content contract page types, so GET /v1/feedItems stays a closed route.

Home experience acceptance requires its existing card owner to consume the installed response and review populated,
concealed-parent, signed-out, retry and account-switch states. Transport compilation and native HTTP assertions
alone do not close that acceptance gap. Home cards and the shared FeedActionBar own presentation and request retirement.

Decision: review context exposes current permitted work and question meaning with the exact recorded vote units and
vote revision; absent and concealed context stay distinct, while dependency failure rewinds the owning source for retry.
Home renders supplied native review context on following posts as well as review threads, independently of summary
kind, alongside immediate-parent context. Only review rows without native context use the discovery Subject metadata
fallback; native absent or withheld fields never fall back to that metadata.

An authenticated request also gets `summary.viewerReaction`, including explicit `null` after a successful slot read.
When both a vote and a Like exist, this field presents the vote. The Like control reads its own
audience on demand through [Content](reactions-contract.md#likes-and-votes).
Anonymous requests omit this private field. It is read in one batch for the current actor and is never cached across
requests. `GET /v1/feedItems?stream=following&limit=20&kind=thread` can return:

```json
{
  "feedItems": [
    {
      "id": "feed-event-id",
      "source": "following",
      "key": { "owner": "content", "kind": "thread", "route": 12, "id": "00000000-0000-7000-8000-000c00000000" },
      "occurredAt": null,
      "summary": {
        "id": "00000000-0000-7000-8000-000c00000000",
        "kind": "discussion",
        "title": "A disclosed thread",
        "createdAt": "2026-11-03T10:00:00.000Z",
        "reactionTarget": { "targetKind": "thread", "targetId": "00000000-0000-7000-8000-000c00000000" },
        "reactions": { "like": 3 },
        "viewerReaction": null
      },
      "destination": { "kind": "thread", "id": "00000000-0000-7000-8000-000c00000000", "title": "A disclosed thread" }
    }
  ],
  "next": null,
  "asOf": "2026-11-03T10:01:00.000Z",
  "reactionsAsOf": { "epoch": 4, "position": "812" },
  "sources": { "discovery": "not_requested", "following": "ready", "continue": "not_requested" }
}
```

When either native batch fails, the response marks Following unavailable (or retains the native `preparing` state),
omits all Following items, and does not advance its input frontier; repeating the same request retries that page. It
never returns a partial count/slot summary. Existing admission refusals remain their native problem response.
Decision: keep reaction-summary failure lane-local and retryable by withholding the whole Following page, so mixed
source positions cannot skip a content card or expose partial viewer state.

The [native discussion and vote journey](../../test/content/discussion-vote-journey.test.ts)
opens the exact edited reply, visits its off-page parent and returns with the same cursor. It records a successful
write acknowledgement separately from the first subsequent reader response that contains the acknowledged revision.
A stalled count or viewer query must let another reader finish. A refused exact post read remains retryable.
With the same failure the reading page retains its text and cursor, marks reactions unavailable and omits private
reaction state.

For two accounts, the journey sets, changes and clears votes on one reply, then on two different posts. It retries
each original key and checks the actor slot, receipt and committed event before allowing aggregate delivery.
Under `REZICS_DISCUSSION_TIMING=1`, personal visibility runs from the vote acknowledgement through the actor's
next read. Public visibility starts at the first vote acknowledgement for each target, includes deliberate relay lag
and retry checks, and ends when the guest observes the correct total. Recovery runs from relay resume through both
workflow results and source checkpoints. These elapsed times include handler dispatch, polling and process messaging.
A second comparison holds 32 accepted changes from the same two actors on one reply or on four replies.
Before release, a delayed retry of the oldest command must leave the most recent slot intact. After release, each
workflow and source checkpoint must finish. Guest reads must show exactly two downvotes on every selected reply,
even after an old event is redelivered. The measured drain includes workflow polling in groups of four.
A separate restart probe clears one actor's choice while paused. A new worker must deliver the queued clear,
retain the other actor's downvote and keep both private slots out of the guest result.
Neither backlog establishes an arrival-rate or throughput limit.

The publication handler adds the board candidate before acknowledging a new discussion. The same journey
keeps the worker running and immediately requests the Realm's newest discussions as another eligible reader.
The interval from acknowledgement through that first response includes a single board read. The check matches
the opening ID, revision and body, retries the original publication key and verifies the guest board independently.
The write acknowledgement never waits for projection or notification delivery.

### Cost: Content reaction summaries

Let `P` be emitted rows (at most 20), `T` the distinct eligible Content target IDs among those rows, `B` the existing raw candidate reservation (160), and `K=7` the installed `REACTION_KINDS` count.
The merge and existing selection keep their original `B` meaning and candidate/author/Realm reservation (123 for mixed
Home and 104 for Following at `P=20`); reaction projection adds no candidate, refill, identity, Realm or authority read.
`T≤P≤20`; the existing helper cap remains 100 and targets are deduplicated before calling it.

`withReactionCounts` runs one `reaction-count-page.sql` statement for a nonempty page. Each requested `(route,target_id)` performs an
ordered `reaction_total` primary-key seek on `(route,target_id,kind)` and reads at most `K` kind rows: at most `T×K`
physical count rows and `O(T×K)` result memory, independent of total reaction history. The SQL uses an unnested finite
target array and does not scan other partitions. A successful empty result has zero rows and null `reactionsAsOf`;
freshness is the minimum stored `(source_epoch,source_position)` among rows actually read and adds no statement.

For an account actor with `T>0`, `withViewerReactions` runs one current account-home statement, with one
`reaction` primary-key seek on `(route,actor_account_id,target_id,is_vote DESC)` per target and at most `T` physical slot rows.
Anonymous actors run no viewer statement and receive no viewer field. The projector uses one count-pool checkout for a nonempty page plus
one viewer checkout when authenticated, no transaction-control
statements, and linear map/serialization work bounded by `T×K`; no SQL, checkout or result memory grows with global
reaction rows. A dependency failure discards the page's Content summaries as described above.

The added call chain is the feed-local projector, `withReactionCounts` → one connection/query for the selected targets, then (for an account) `withViewerReactions` → one connection/query on the current actor home. It performs no
new Access preparation or final authority check; existing Following support, Content disclosure and selected Realm
revalidation still run for the entire output before return. The native reaction command, relay and source watermark
remain their existing authorities.

## Selected Subject reaction composition

`prepareFeedSubjectReactions(dependencies: ContentReadDependencies, actor: Actor, items: readonly FeedItem[],
deadline: number): Promise<FeedSubjectReactionComposition>` prepares at most 20 displayed rows. Its `finish()`
returns `Promise<readonly FeedItem[]>` after rechecking exact native Subject identity and the prepared Access/account
observations. The bounded mixed Home composer installs it after foreign hydration for selected discovery, Following
and Continue rows, repeats source and selected Realm witnesses, and rewinds every represented lane to its exact input
frontier on dependency failure. It does not replace `projectFeedReactions` or its thread/post/review fields.

Only the three feed-local Semantic summary variants admit optional `subjectReactions: FeedSubjectReactions`.
Semantic's `SubjectSummarySchema` and shared public summaries remain unchanged. `target` uses the native
`{targetKind:'subject',targetId}` operand. `counts` is `{state:'available',values,asOf}` or `{state:'unavailable'}`;
`values` admits positive vote and retained reaction counts. A covered zero is an available empty map.
`asOf` uses the native target's oldest count-row watermark and admits null without claiming source convergence.
Missing aggregate coverage carries no values or watermark. A successful authenticated `viewer` is
`{state:'available',kind:<native kind or null>}`; unavailable slots use `{state:'unavailable'}`. Anonymous reads omit
`viewer` entirely. Guests receive `sign_in`. Members need a current viewer slot and the Global Context
`reaction:set` grant to set or clear a vote. A first vote can be cast before aggregate coverage exists.
The score remains unknown until totals arrive. Subject ratings remain independent.

Decision: an exact selected Subject ID that redirects, changes type or loses readability is withheld without refill;
its reaction slot is never rebound to a survivor card.

The composition deduplicates selected IDs before count/slot reads, groups identity checks by represented home and
uses the installed native coverage and viewer readers. It copies selected Subject cards before preparation and
never mutates the source summary. A preparation is single-use and retires if its reader operands change; retries
prepare again at the same source frontier. Counts and slots are loaded inside finish after foreign hydration,
then current identity and Access are rechecked before disclosure. Initial and final identity checks include visibility, latest redirect, current
type and security revision. Native reaction aggregation and merge reconciliation retain their existing owners.
Dependency failure propagates to the page owner rather than returning a guessed count or authenticated null slot.

### Cost: selected Subject reaction preparation and confirmation

A nonempty page holds `S <= 20` distinct selected Subjects in `H <= S` logical partitions. The native batch
prepares one `subject:read` Access handle and captures visible Subject security revisions in one keyed query.
Access preparation releases its connections before the page snapshots. Include its time, grant, account, role, operator and client work under the
[native Access work contract](../access/composition-contract.md#native-work-admission).

The initial and final repeatable-read snapshots each bind the represented partitions in one read, then seek
all selected Subject identities and latest redirects in one query. Each snapshot evaluates one Subject
permission page. Accounts add partition zero and one Global Context reaction permission check per
snapshot, shared across the selected Subjects. Public eligibility requires a matching preparation revision. Each snapshot includes its own checkout, transaction control and authoritative decision
reads. Adapters that expose point authorization prepare and verify per Subject. Every identity query seeks at
most one Subject and one latest redirect per selected key, independent of merge history.

Between snapshots, one count query seeks every selected `(route,target_id)` pair, examining at most seven native
kind rows and returning the admitted votes and historical kinds. An account adds one viewer-slot query on its own partition.
Final disclosure requires the original identity and revision. Concealed or redirected rows consume their slots.
Copies of selected summaries, identities, watermarks, viewer slots and sparse seven-kind results stay bounded
by the displayed page. A same-input retry repeats the reads and confirmation.

- **Growth check:** the mounted-page acceptance must hold S, H, limits and admitted bytes fixed while
  independently growing unrelated reactions, selected identity/merge history and account/authority history at
  256/1024/4096. Capture actual plans, examined rows/blocks, SQL/control work, all native pool/runner phases and
  materialized/serialized bytes for covered zero, unavailable, stale, denied and same-input retry. The composition's
  focused native scenarios do not establish those growth bounds or mounted delivery.

## Native review question witnesses

Content's [native witness reader](reviews-contract.md#review-backed-question-witnesses)
checks exact primary/review pairs against current question authority, opening citations and disclosure.
Private vote changes preserve published citations. Opening edits and retirement affect the next witness
read. These point reads supply no population coverage. Home applies them only to candidates in its original bounded
Discovery, Following and Continue windows; it does not activate the Search request predicate.

Home's selected-question path selects one exact native rating-question
identity. A Subject qualifies when at least one live currently readable review of that
exact Subject has a currently readable opening revision whose immutable citation names
the selected question. A review thread requires its own current opening citation and a
readable reviewed Subject; a reply/post requires that qualifying review thread and its
own current disclosure. Catalogue Agents follow Subject membership. Native Accounts,
Collections and ordinary discussions have no membership in this version. A Subject's
Realm witness and question-review witness may be different threads; membership does not
claim that the cited review was posted in the selected Realm.

Private votes, aggregates, question applicability/grain, editorial Contexts and Realm
populations are not membership witnesses. The separate future request-only `ratingQuestion.id`
predicate shape remains uninstalled; it is not a stored-reference predicate, permission or rating threshold.
The Home reader resolves `definitions:read` before enumeration and binds the current question revision to its
existing signed cursor. For Subject cards, [seek the selected question](reviews-contract.md#review-backed-question-witnesses)
among live opening citations. If a bounded group yields no readable witness and more keys remain,
hold that source position and advance the review search through `next`. Reopen under current authority.
An unresolved refusal cannot prove absence. Full Search population coverage and Context membership remain separate work.

Decision: Home admits a selected-question card only through a current native question and an immutable readable
review witness for its exact primary candidate; cursors bind the current revision, complete selection and viewer authority.

## Home review and immediate-parent receiving

The mounted method is `KernelClient.feedItems.get` (`GET /v1/feedItems`). Its response is
`FeedPageSchema`; `FeedItemSchema` embeds the closed `FeedReviewContextSchema` and, for posts,
`FeedParentContextSchema`. `@rezics/client` exports `FeedPage`, `FeedItem` and `FeedContentItem`
from that mounted response. `createFeedReads(deps: FeedDependencies): FeedReads` exposes
`list(actor: Actor, query: FeedReadQuery, deadline: number, languages: readonly string[]): Promise<FeedPage>`.
Decision: that factory is the transport-facing native adapter. Construction and read orchestration live in the
Content feed application; Library Continue and Semantic public summaries bind once at ordinary composition.
Decision: Kernel composition imports feed enrichment ports, Content context preparation and viewer personal actions
through `content/adapters/index.ts`; the process root still assembles the mixed feed.
Missing producer authority is unavailable. Wire shapes, page 20, candidate 160, one renderer and sparse
frontiers are unchanged. Destination kinds remain distinct; disclosed summary and Continue page schemas stay
composable TypeBox objects. The mounted schemas stamp those Content contract page types.
`prepareFeedContentContext(dependencies: FeedContentContextDependencies, references: readonly FeedContentContextReference[],
context: ReadContext, languages: readonly string[] = [], options: { observeThreads?: FeedThreadObserver } = {})`
returns a single-use `FeedContentContextComposition.finish(): Promise<FeedContentContextFinished>`.
`FeedContentContextDependencies` adds the required trusted service `routeKey` to `ContentReadDependencies`;
both native Home and Subject-thread callers carry it into Semantic and Accounts summary reads.

The composition admits at most 20 selected references, 20 Subject keys, 20 question keys and 60 author keys.
Posts and their immediate parents use distinct `(threadId, postId)` keys; parent previews are capped at
160 characters and 640 UTF-8 bytes. It does not emit an ancestor list. These output limits do not bound
the native post reader's internal ancestry, revision or authority work.

Repeated keys are deduplicated separately in each selected-post, immediate-parent and author batch; a post selected
in both Content batches can be read twice in a pass. Conflicting
initial observations are rejected before reads; a final observer returning a different thread, post or physical
home fails the source as unavailable. Unavailable/erased post payloads supply no public author projection.
An erased immediate parent contributes only its admitted ID and removed state. A taken-down ancestor may
withhold the selected child under the ordinary native reader; context hydration does not bypass ancestry.

Without initial observations, each of the two composition passes can read 20 selected threads, 20 posts and
20 immediate parents. Supplied initial thread/post observations skip their initial Content lookup, but not
the final disclosure or either owner pass. Each `readPost` observes the selected post and at most 32 ancestors,
including the terminal root, under its own initial/final source and Access checks. These limits do not establish
bounded grant-history work or replace measurement of nested rows, statements and bytes.

Decision: Home uses the current native review target and question/vote revisions. Reply cards show only the exact
immediate parent and its disclosed author, language and spoiler fields. Absent, withheld or unavailable context does
not fall back to hidden bodies, citations or identities. Ratings keep their recorded units, and spoiler text requires
an explicit reveal that retires with the page, target or account.

The existing consumers are `apps/web/src/features/feed/home-feed-item.tsx` and
`HomeFeedActions` / `FeedActionBar` in `apps/web/src/features/feed/action-bar.tsx`, mounted by
`apps/web/src/features/pages/home-feed.tsx`. The current native review context is the sole authority for its
reviewed work and citation; absent, concealed or unavailable context never falls back to discovery metadata.

Home puts the native review context in metadata and the immediate parent in the preview. Attribution identifies
the author, account and creation time. [Image credits](../../../../docs/development/feature-design.md#image-credits) belong at the destination. Work progress
and a known personal score belong beside the title. The action row pairs commands with their own counts.
Shared `PublicReviewDetails` and
`PublicReplyParent` keep their other callers.
Native absent citation copy describes an uncited post, independently of private rating storage; concealed citations
keep their own status. Available citations retain supplied units, question/vote revisions and the recorded scale,
even when the reviewed Subject is absent or concealed. Reveal a parent spoiler once in the current reading.
Replacement resets disclosure and retires earlier callbacks.

An available parent carries both the current exact post destination and an exact revision destination. Removed and
withheld parents disclose only their respective admitted fields.

Home renders the current review target and citation, including question and question revision,
recorded units and vote revision. It renders only a disclosed immediate parent, its current author and exact post and
revision destinations; concealed and removed parent states reveal no body or identity. Spoiler-marked excerpts require
an explicit reveal tied to the current page origin. Reaction receiving uses the exact native target, totals,
viewer selection and page watermark through the existing shared action bar.

Experience acceptance remains open until the existing Home owner reviews populated review/reply, concealed
and removed parent, guest, denied/unavailable/successful advice, retry, language/spoiler and account-switch states
against native responses.
Native lifecycle and three-scale acceptance, and the Performance review of complete nested source observations
(rows, statements, body/serialization bytes, physical homes, transaction/pool/runner phases and retry),
remain required. In particular, two Content/owner passes plus the selected post/parent readers are not
a constant physical-row cost claim. The current native fixed-size regression remains in place.

OpenAPI publishes these closed native context shapes. Home receiving is wired to the mounted response without a
Web DTO, but Kernel declaration generation still stops on retained Kernel type errors. Prepared Web cards and focused
receiving tests do not establish native lifecycle, growth or full experience acceptance.

## Current Home personal facts

Authenticated Home adds optional `viewerPersonalActions` with the exact native
`ViewerPersonalActionsPage` shape. `FeedViewerPersonalActionsSchema` extends the native
facts schema with the mounted action state and is reachable through `FeedPageSchema` and
`feed_item.list` OpenAPI. The installed client carries it on `FeedPage`. Web maps that one page into the Home
work-library seam by original occurrence and Subject, keeps it only for the feed window that delivered it, and retires
it on replacement, sign-out or reader change. Missing or unavailable native facts stay unavailable; writers remain
with their existing owners.

Thread, post and review rows receive `summary.reactionAdvice`. A current `allowed` list enables exactly the
returned vote kinds (`upvote` and `downvote`),
`[]` denies every write, and `sign_in` or `unavailable` keep their native meaning. Absent advice stays unavailable and
never falls back to counts or viewer slots.

Decision: Home attaches one native page result keyed by original occurrence IDs, and
withholds changed source occurrences without refill, retaining their original retry frontier.
Only disclosed creative-work Subjects and explicit original review targets are candidates;
replies, Collections and generic Subjects supply no inferred work operand. A fresh Semantic
observation confirms exact identity, type and creative-work status. Repeated work references
retain separate row keys, original Subjects and public citations.

Each authenticated Home request calls the installed `viewerPersonalActions` reader once,
including empty pages. Its native 100 raw-row, 16384 input-byte and 65536 response-byte bounds
are independent; rows are not deduplicated before that reader. Three loaded pages prepare,
read and finalize independently. Home then repeats selected source queries with the original
cursor operands, original content contexts and selected Realm/population admission. Changed
or missing occurrences are withheld; changed Semantic observations make private facts unavailable.
Neither successful facts nor mounted advice prove continued source disclosure.

Entry present, absent and scope-unavailable, vote present (including zero), absent and
unavailable, and actions current (including `allowed: []`) or unavailable retain native meaning.
Only the standard question `00000000-0000-7000-8000-000000000001`, revision 1, scale 0..20 step 1
can supply the current counted score. Missing owner identity authority remains unavailable;
citations and historical votes do not supply scores. Entry absence does not deny creation.
The helper preserves original writers and `atomic_guard_unavailable` for conditional adoption.
Authenticated responses remain private/no-store and use the existing actor/client/credential cursor binding.

### Cost: Home personal composition

Every page charges full native facts preparation/read/currentness, mounted action initial/final
preparation and evaluation, Auth and every represented pool, even on empty, denied and failed
branches. Content adds one bounded Semantic summary observation/currentness cohort (at most
20 occurrence references), a second exact selected-lane load at the original native widths,
and a second selected content-context batch plus Realm/population final admission. These
loads include all native candidate, disclosure, account, Realm, Access, checkout and transaction
costs of their owners, not merely successful facts reads. No refill or pooled multi-page batch
is introduced. All work remains bounded by each page's existing lane widths and deadline;
no operation scales with total Library or vote history.
