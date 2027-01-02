# Choose recipients and deliver notifications

From the [source event](post-notice-source.ts), identify eligible recipients, suppress duplicates and confirm
preferences when [committing a notice](notices.ts). The [Inbox](inbox-contract.md) separately checks each read.

## Notifications

Content owns minimal in-app notices for `reply`, `mention`, `thread_watch`, `publication_activity`,
`answer_change`, `status_change`, `discussion_view`, `geo_subscription` and `moderation_decision`, using the names in Accounts' notification catalogue ([`src/access/notification-kinds.ts`](../access/notification-kinds.ts)). Accounts owns the preferences and
`notificationAllowed`. There is no email delivery in this scope.

Geographic subscription notices use the existing optional send finalization and Inbox. Geo supplies a routed
transition identity for deduplication and checks current subscription enrollment in the recipient transaction.
The notice retains only subscription, revision, transition, target and version identifiers. Its current disclosure
port must admit the target for the actual Inbox viewer. A denied or withdrawn target is absent from the list,
unread count and exact read. A disclosed item links to its current catalogue Subject or discussion and carries
a generic transition summary. The notice follows the existing retention and erasure lifecycle.

An authenticated reader uses `GET` and `PUT /v1/threads/{threadId}/watch` to read their own state and watch a thread;
`DELETE` clears only their own watch and remains available after thread access is lost. Watching requires current
thread read access. Watch state never grants access and no endpoint exposes watcher identities or counts. Watching covers later
published replies and independently enabled changes. The opening and replies never create subscriptions. Watch replies
use their own optional, default-on `thread_watch` preference, separate from reply and mention settings.

## Notify a participant about a decision

[The change effect](discussion-notices.ts) consumes `com.rezics.content.thread.accepted-answer.changed.v1`
and `com.rezics.content.thread.status.changed.v1`. The subject is the Thread and the data holds
`actorId` and the fresh Thread-home `selectionId`. Each actual change has its own identity, including a
clear. Repeating the same command or changing unrelated assignments produces no decision event.

- `answer_change` and `status_change` default off. A watch must predate the decision and still have the
  same identity at finalization. Skip self-delivery. An opted-in selected reply author independently
  qualifies for that acceptance once, even with an overlapping watch. Replacements and clears reach
  watchers without identifying the former author.
- [Current disclosure](discussion-notice-source.ts) requires the opening, current place policy and
  exact live decision. For an answer require both the reply head and the selected revision. Only an acceptance includes
  the selected `revisionId` in the `thread_post` action. Both disclosure rounds must agree.
  A clear points at the opening. Status additionally requires classification admission, the designated
  field, the [same uninterrupted designation](realm-discussions-contract.md#which-changes-are-valid)
  and the exact current assignment or absence. No prior label, answer or text travels in the notice.
- `discussion_view` defaults on behind an explicit saved-view subscription. The matching owner supplies
  one recipient and a final active-enrollment guard. Check that guard even if the account has
  disabled delivery. When the last matching enrollment has changed, reconsider the recipient
  without recording a decision. Use the opening Post as source. Serialize with
  [publication watches](watches-contract.md#deliver-one-opening-notice) and other notices for that
  publication. The first permitted send wins. A refused view cannot suppress a permitted place watch.
  [Later matches](discussion-views.md#new-publication-alerts) use the same opening key. The
  saved-view item identifies the opening author and Thread even when an approval, reply or
  answer completes the selection. It discloses no approver or private filter.

## Select the original publication

For a protected Realm use the native policy ID and ordinary Thread and Post grants. Global reach does
not include those reads. Compose Content’s native reading ports before worker Access and effects.
Preserve the pool, receipt keys, clock, WorkClient and single executor. Close started resources on failure
or shutdown.

A published post with a parent notifies that parent's author with `reply`. A published post without a parent
notifies the thread's opening-post author. Creating the opening post never notifies its own author. A `mention`
inline node with `attrs.accountId` in a post's first published revision notifies each distinct named account, in
document order, up to the first ten. Duplicate nodes do not consume additional slots. A draft sends nothing;
its first publication uses that published revision's mentions. Later revisions send no mentions. Web adds the
mention node to `packages/document`. The explicit `com.rezics.content.post.published.v1` event is the
first-publication authority for openings and replies, pinning the exact published revision. Creation and revision
events retain their existing consumers but are not notice authority. Draft creation is not a publication transition.
Publication uses the existing revision API; notice delivery never changes authoring visibility.

For these post notices a recipient gets at most one notice per post, with `reply` winning over `mention`.
The actor never receives their own notice. A nested reply does not independently notify the opening-post author;
that author can still receive a mention. Moderation outcomes are separate sources: a takedown notifies the target's
author with its decision, a report resolution notifies the reporter with `actioned` or `dismissed`, and an appeal
resolution notifies the appellant.

Content effects on committed events write notices on the recipient's route. Each notice is unique on
`(recipient, kind, source)`; replay adds nothing. A post notice uses the post as its source. A takedown, report
outcome and appeal outcome each use their own source identity, so an appeal resolution can notify the author
after the original decision did. A notice stores its identity, kind, time, actor id (`null` for moderation),
applicable target ids and the first explicit acknowledgement time. A delivery replay preserves that receipt.
It stores no text. The inbox links to the
author-readable decision or reporter-readable report for statements, deadlines and outcomes.

## Commit a recipient decision

When the effect runs, reply precedence excludes the reply recipient before preferences. Each optional candidate
passes the current Access post read, including the thread, ancestors, independently anchored board and Realm.
Every source and Access checkout is released before recipient finalization. Mention source selection reads the
thread and event revision on the thread route, then reads the board on its own route.

Optional-send finalization is the recipient transaction's actual COMMIT. The transaction takes the existing
shared `core.partition` writer fence and then reads `notificationAllowed` under READ COMMITTED. Native account
and preference commands must update that same partition row to commit; a change committed before the fence is
acquired is visible, and a concurrent writer cannot commit between the authority read and notice commit. No
lock spans partitions and no resource Access check runs while the recipient lock is held. Unavailable or moved
partitions fail retryably instead of recording a successful denial.

The recipient/source/kind delivery decision in `notice_finalization` commits with either the notice insert or
suppression. It is derived delivery state, never preference or resource authority. Unique-key claims also settle
concurrent redrives; a crash before the effect records completion cannot reopen a committed refusal. Accounts'
existing account point-read port fences terminal erasure before storing any recipient decision. Missing or deleted
accounts receive no new delivery records. Pending recipients may record a refusal, so later activation cannot
resurrect that send. The current inbox disclosure checks still apply after delivery.

Required moderation, report and appeal outcomes continue to use the mandatory catalogue check, independently of
optional toggles and without requiring access to the taken-down target. Optional finalization does not wrap them.
Delivery decisions share the existing 180-day retention and recipient-erasure page budget with notices (at most
1000 total records per page). Events older than that horizon cannot reopen an expired decision. Notice cleanup
remains separate from account lifecycle authority; a late redrive cannot recreate erased recipient state.

## Delivery limits

- Reply delivery considers at most two candidates and writes at most two notices per post (the single-parent
  rule above currently selects at most one). Mention delivery considers and writes at most ten. Each candidate
  has bounded current Access checks followed by one `notificationAllowed` check at finalization; recipient overlap is deduplicated.
- Thread-watch delivery seeks at most 100 watchers by `(created_at, route, watch_id)`, releases that page before current
  post disclosure and recipient writes, and persists its cursor after each completed page. Replay resumes the page;
  each recipient's finalization preserves a sent or refused outcome. Account erasure removes watch edges in bounded
  pages, and inbox reads recheck current post disclosure.
- Decisions reuse that 100-edge cursor keyed by selection ID. An answer adds at most one independent
  author. Each candidate checks at most three bounded Post chains (opening, selected head and exact
  revision), one final Thread point and one place policy. A status adds classification admission and
  inspects at most eight fields and 64 options. A publication overlap check probes at most four
  recipient/kind/source keys under the recipient lock. A sent decision or saved-view item adds one
  ordered kind-index entry. Retention and account erasure share the existing page limits.
- Report outcomes write at most one notice per report. A decision takes [one pending page](decisions-contract.md#report-settlement-and-delivery)
  per effect. Its committed resolution event retries delivery for that exact report.
- List and current-visible summary use native partition-batched target disclosure, current Accounts identities and
  separate one-item and bulk seen state. See [Inbox costs](inbox-contract.md#cost-current-inbox-disclosure). After retention
  no Inbox scan is needed.
- Each delivered row adds two partial [Unread index](inbox-contract.md#cost-current-visible-unread-summary) entries.
  A watch page delivering to 100 recipients adds 200 such entries. A suppressed or replayed delivery adds none.
- Retention deletes bounded batches on recipient routes. The Content erasure participant removes notices, watch
  edges, [seen command bindings](inbox-contract.md#cost-exact-one-notice-acknowledgement) and the one seen marker
  in bounded batches.

Hourly notice retention and collection read the next eight indexed (time, route) witnesses per original source.
The notice cutoff covers notices, seen command bindings, finalizations, both watch work tables and cleared
conversation mutes, for a total of at most 48 witnesses. Collection elects expired unfinished
posts, eligible unclaimed media and already pending media. A pending media route uses the existing pending index.
Each durable directory step stores its exact database time and route frontier for each source. Rows with equal
time and route elect the same owner, which drains its existing bounded pages with its normal ownership and state
checks. Only selected owners receive child workflows. Every new sweep starts at the beginning with a fresh clock
cutoff, including after an empty run or a missed tick. An idle sweep reads one directory page and starts no
partition workflows. Preserve the durable step sequence, application version and executor identity for recovery.

## Mention notices

Reply and mention delivery check both the current post and the exact revision that triggered the notice.
An edit cannot make a withheld first publication eligible again. For each otherwise readable recipient,
probe that revision once using the routed post and thread. A public-only restriction requires an independent
post grant and a second revision probe after the permission read. Hard restrictions and erased revisions
suppress delivery. No extra revision body is fetched. These checks do not modify earlier deliveries.

- **Touches:** One thread-route first-revision body read (at most 2 MiB), one independent board point read, and, for up to ten recipients, one preference check, one current Access read check and one notice row.
- **Bound:** Constant source rows and statements plus a bounded board point and bounded thread/board/Realm read checks per recipient; logarithmic blocks in their indexed histories.
- **Growth check:** [`test/content/growth-mention-notices.test.ts`](../../test/content/growth-mention-notices.test.ts); mention nodes per post at scales [16, 64, 256], with at most ten notices and constant database rows beyond ten. [`test/content/mention-notices.test.ts`](../../test/content/mention-notices.test.ts) proves native first-publication delivery when board and thread routes differ.

## Cost notification inbox projection

- Touches: One recipient range of C = 4 × limit <= 200 raw notice rows and the recipient's seen frontier. All reads the acknowledgement flag on each notice. Unread seeks the [partial range](inbox-contract.md#cost-current-visible-unread-summary) above the bulk tuple. Both resume below the exact `(created_at, notice_id)` cursor. Disclosure is dispatched for every fetched candidate before the output loop stops, including candidates beyond its cursor frontier. D distinct post/thread refs are grouped by native partition and chunks of 100; G is the board-ref count. Each chunk runs two fresh current-witness rounds. A round issues P post-depth reads (P <= 33), one thread-header read, Hb board-home reads, Hr Realm-home reads, one initial partition batch, E optional extra partition batches (E is 0 or 1), and two transaction controls. Author decisions run three snapshots per notice; reporter outcomes run two report-reference snapshots, two reporter account:read proofs and at most one post-to-thread locator per post report. Current actor labels use two Accounts identity passes grouped by H routes and up to two profile point reads per listed actor. The viewer's active account/session check runs before and after hydration.
- Bound: With D post/thread refs, G board refs, M author decisions, R reporter outcomes and B = Σ ceil(D_partition / 100) + Σ ceil(G_partition / 100), the two rounds issue `2 × Σ_chunks(P + 1 + Hb + Hr + 1 + E + 2)` local source/header/partition statements. The +2 is the round's controls; with P <= 33 and up to 100 board and Realm homes, a coarse round has 236 data statements plus two controls. The `72D + 4G` target-header rows are a logical projection, not a physical-table bound: post-header reads join the head revision and optional current moderation decision, and plans must include joined rows, misses and rejected candidates. Stable author proofs cost 15 local SQL statements each before nested authority, plus up to two resolver account snapshots for a resolved appeal; a race can dispatch another moderator snapshot and Access preparation. Stable reporter proofs cost 16–20 local SQL statements each before two nested Access preparations. Duplicate notices still dispatch duplicate proofs. Each round freshly prepares board, Realm, ban, thread and post Access decisions, including eligibility callees; board-only context evaluates `board:read` twice. Actor work is at most `2H + 2U` queries and `4U` logical rows for U <= 50; that is up to 200 queries/rows at 50 actors, and profile source bytes include biography, links, avatar metadata and public views later dropped by the wrapper. Include both viewer points, failure branches, cursor/token work, serialization and retained copies, and every participating pool and runner. No full post-body read occurs; revision metadata is not zero. Inspect current and resumed tuple plans independently.
- Growth check: [`test/content/growth-notice-inbox.test.ts`](../../test/content/growth-notice-inbox.test.ts) covers 256/1024/4096 unrelated Inbox rows, an independently routed post and summary truncation. [`test/content/notice-inbox-unread-prefix.test.ts`](../../test/content/notice-inbox-unread-prefix.test.ts) grows same-recipient acknowledged and seen prefixes at a fixed visible result. [`test/content/notice-inbox-http.test.ts`](../../test/content/notice-inbox-http.test.ts) covers target withholding, retry continuity and current actor/context output. Check initial and resumed physical prefixes and capture all three scales.

## Reply notices

- Touches: per post, at most two parent or thread primary-key reads and, per recipient, one `notificationAllowed`,
  one complete post read check (including board, Realm and bounded ancestors), the same
  [first-publication checks](#mention-notices) as a mention, and one notice row.
- Bound: constant rows and statements per post at fixed reply depth; logarithmic blocks in thread history.
- Growth check: [`test/content/growth-reply-notices.test.ts`](../../test/content/growth-reply-notices.test.ts), posts per thread at scales [64, 256, 1024], with
  constant rows per post.
