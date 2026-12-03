# Rolling observation of first publications for human review

CI-RESEARCH-05 · 2026-12-03 · Open research for Content and Moderation.
[Moderation automation contract](../../services/kernel/src/content/moderation-automation.md#remaining-moderation-coverage) ·
[REZICS source inspected](https://github.com/rezics/rezics-next/commit/3cc423b4f13d746e894421c79cf45cf544da8969).

The existing Board signal misses both a short burst split across two UTC minutes and a burst split across Boards.
A bounded window on original publication time recovers the first case within a Board. Detecting the second requires
an explicitly authorized platform scope. Measure both in a shadow comparison before changing any review surface or
admission rule. Frequency describes behavior that may deserve review. A normal live event can produce the same count.

## Current detector and its limits

- **Source.** A native first publication emits `com.rezics.content.post.published.v1`. The worker verifies its routed
  partition, epoch and position against the committed outbox row and write-basis principal. It checks the exact
  Post, Thread, publication revision, account and source transaction. The SQL reads the authoritative
  `recorded_at`; delivery time is separate. Drafts and edits add no observation. Missing erased sources and
  unavailable exact targets are skipped. [First-publication event](../../services/kernel/src/content/commands.ts#L735) ·
  [source SQL](../../services/kernel/src/content/read-opening-publication-event.sql#L1) ·
  [detector admission](../../services/kernel/src/content/publication-frequency.ts#L66).
- **Count.** The worker derives the Board from the admitted Thread and HMACs Board plus account. Each aligned
  UTC minute stores up to six distinct Post IDs. The same Post replayed into that Board/minute cell cannot
  increment it. A sixth distinct delivery creates one signal carrying the triggering source event, atomically
  with the cell update. An exact replay can retry the same assessment handoff after commit. The per-cell
  uniqueness key gives no platform-wide Post deduplication guarantee. Three publications before a minute
  boundary and three after it give two cells of three. Three in Board A and three in Board B also give two
  independent cells. [Cell and signal transaction](../../services/kernel/src/content/publication-frequency.ts#L128).
- **Delay and repeat.** Arrival order determines which admitted Post is sixth. A delayed eligible delivery can
  complete its original minute until the minute ends plus 24 hours. The signal's `detectedAt` is that delivery's
  **native publication time**, which can be earlier than the other five Posts and than queue arrival.
  Consecutive qualifying minutes can form two rows from a single continuing episode. The Board read has a
  seven-day horizon and orders by detection time. The retained signal references one exact Post; its read
  does not revalidate other counted Posts. A prior counted Post can have become unavailable before the sixth
  delivery, so the signal gives no current proof about all six. [Signal timing](../../services/kernel/src/content/publication-frequency.ts#L131) ·
  [Board list and final checks](../../services/kernel/src/content/publication-frequency-list.ts#L73) ·
  [exact target recheck](../../services/kernel/src/content/publication-frequency-disclosure.ts#L49).
- **Authority.** Current Board visibility, exact revision disclosure, placement and Board
  `moderation:read_reports` gate the row. Disposition additionally requires `moderation:takedown` and writes
  one reviewed receipt, with no content or account disposition. Slow mode and request budgets govern
  posting separately. Classifier advice belongs to its own queue and revision, after a committed signal.
  [Board signal contract](../../services/kernel/src/content/publication-frequency.md) ·
  [classifier boundary](../../services/kernel/src/content/moderation-automation.md#classification-and-routing).

The single-cell replay guarantee follows from the key and capped set. The ordinary source checks bind a replay to
the original first publication. This review found no evidence that routine redelivery creates multiple rows for
that same accepted Post in its ordinary Board/minute. A future combined observer must deduplicate the canonical Post
across its input routes even when a transport or outbox handoff is retried.

## Two operating precedents

### Discourse · capped rolling log for admission

BrowserOS verified the operator paths for first-day posting limits and topic slow mode. Staff open the topic
wrench and set a waiting period for that topic. Flags and queued review use the staff Review Queue.
[User statuses and first-day limits](https://meta.discourse.org/t/understanding-user-statuses-roles-and-permissions/35171) ·
[Moderator content guide](https://meta.discourse.org/t/discourse-moderation-guide-part-3-managing-content/406266).

In v3.5.0, the Post model registers creation limiters. The default create limiter uses an account-and-action
key and a one-event gap. A separate first-day reply limit uses the same RateLimiter with a daily capacity.
The Redis Lua path checks length and oldest age, then inserts and trims the timestamps to the configured
capacity and expires the key, atomically. Its aggressive mode can also record a refused attempt. The count
has operating meaning at admission. Separately, the optional `review_every_post` path adds eligible stored
posts to review and skips a target with a pending review. [Post model hooks](https://github.com/discourse/discourse/blob/05a304006600f36c3e45d19c9c5919f43f5541c9/app/models/post.rb#L28-L34) ·
[first-day reply budget](https://github.com/discourse/discourse/blob/05a304006600f36c3e45d19c9c5919f43f5541c9/app/models/post.rb#L210-L218) ·
[creation limiter](https://github.com/discourse/discourse/blob/05a304006600f36c3e45d19c9c5919f43f5541c9/lib/rate_limiter/on_create_record.rb#L7-L60) ·
[Redis timestamps and refusal](https://github.com/discourse/discourse/blob/05a304006600f36c3e45d19c9c5919f43f5541c9/lib/rate_limiter.rb#L80-L133) ·
[post creation sequence](https://github.com/discourse/discourse/blob/05a304006600f36c3e45d19c9c5919f43f5541c9/lib/post_creator.rb#L209-L229) ·
[review admission](https://github.com/discourse/discourse/blob/05a304006600f36c3e45d19c9c5919f43f5541c9/app/models/reviewable_post.rb#L10-L32).

The transferable idea is an exact timestamp cutoff with an explicit storage cap and atomic update. A list of
request timestamps cannot establish unique committed publications, bound revisions or current source authority.
Reviewing all new posts would also make ordinary traffic the review workload. Keep both mechanisms as evidence of
the separation between admission and review.

### Lemmy · refillable request budget and scoped human reports

BrowserOS verified Lemmy's API guidance on client-IP rate limiting and the reverse-proxy case where multiple
users can share one observed address. Its moderation guide sends user reports to moderators and admins and places
community moderators within their own community. [API and rate limiting](https://join-lemmy.org/docs/contributors/04-api.html#rate-limiting) ·
[moderation roles](https://join-lemmy.org/docs/users/04-moderation.html).

In Lemmy 0.19.20, create-post and create-comment routes use distinct limiter action buckets before the handler.
Buckets refill toward capacity with monotonic elapsed time. Admission spends one token and refuses the request
when empty. Keys use IPv4 addresses or IPv6 prefix groups. Post reports take an
independent route. The report query uses current instance admin status or a join to the viewer's community
moderator membership. [HTTP routes](https://github.com/LemmyNet/lemmy/blob/e9d49b7b49f4751b924263fdebfc1af2a387eda9/src/api_routes_http.rs#L199-L232) ·
[refill](https://github.com/LemmyNet/lemmy/blob/e9d49b7b49f4751b924263fdebfc1af2a387eda9/crates/utils/src/rate_limit/rate_limiter.rs#L30-L66) ·
[consumption and IP keys](https://github.com/LemmyNet/lemmy/blob/e9d49b7b49f4751b924263fdebfc1af2a387eda9/crates/utils/src/rate_limit/rate_limiter.rs#L221-L250) ·
[middleware rejection](https://github.com/LemmyNet/lemmy/blob/e9d49b7b49f4751b924263fdebfc1af2a387eda9/crates/utils/src/rate_limit/mod.rs#L180-L209) ·
[report read gate](https://github.com/LemmyNet/lemmy/blob/e9d49b7b49f4751b924263fdebfc1af2a387eda9/crates/api/src/post_report/list.rs#L16-L34) ·
[report query scope](https://github.com/LemmyNet/lemmy/blob/e9d49b7b49f4751b924263fdebfc1af2a387eda9/crates/db_views/src/post_report_view.rs#L181-L209).

A refill budget is compact for requests. It answers whether capacity remains and cannot reconstruct which six
committed Posts made a particular minute. Shared egress can combine unrelated users. REZICS can transfer the
separation of community and instance review authority. Keep demand control and IP data outside this review study.

## Bounded shadow comparison

Compare the existing aligned Board detector against an exact 60-second observation on **native event time**.
Retain six as the comparison threshold. Compare Board-local and platform multi-Board findings independently.
Keep Board-local observations in their existing Board scope, including its ordinary grant and disclosure checks.
A cross-Board finding requires at least six distinct eligible Posts from one account and at least two Boards
in the same interval. For this trial, the
cross-Board input consists of anonymously readable published occurrences and exact revisions. Treat protected
sources as ineligible before counting. Do not reuse a Board window or expose other Boards via a Board result.
The existing public Post publication reader can help prove a committed opening or reply and its anonymous
disclosure. It returns neither claimed Board placement nor complete review evidence, so verify both separately.
[Public publication source and final proof](../../services/kernel/src/content/public-opening-publication.ts#L153).

- **Event time and deduplication.** Observe only already committed first-publication locators. Normalize to
  the authoritative Post ID after validating event identity and source placement. Keep the first-publication
  time stable across routes and replays. Serialize each Board key at the Board home and each private platform
  key at the account home. Classify a trailing
  interval `(t - 60s, t]`, with equal timestamps grouped and ties ordered by canonical Post ID for witness
  selection. A proposed grace period is 120 seconds from native publication to successful observation.
  Use a monotonic database-time frontier at `now - 120s`; finalize times at or before it, and accept
  previously unseen events strictly ahead of it, up to `now`. Count inconsistent source clocks separately.
  Set a durable due wake for an idle actor's final events.
  Deduplicate pending and active Post IDs within the same transaction. Finalized timestamps cannot be reopened
  by a delivery or a restarted worker. Delays outside this budget produce an aggregate coverage count and
  no backdated signal. A repeat after a failed delivery within budget remains eligible once.
- **Bound and evidence.** The pilot example caps combined pending and active locators at 128 per counting key.
  These are trial constants. Store minimal exact references and no document bytes. Summarize each
  independently qualifying Board or cross-Board episode once and apply a 60-second event-time minimum between
  emissions for the same key. Rearm when the relevant rolling predicate has fallen below threshold. Store
  an idempotent episode key with the signal and enqueue it only after commit. A Board-only threshold cannot
  consume the separate cross-Board episode. Overflow marks that actor's coverage incomplete for affected
  windows. Preserve a gap marker through the most recent omitted timestamp plus one window, and suspend
  episode decisions for affected intervals. Process at most one key's capped state per settlement transaction.
  Expire locators as soon as they cease to affect a future window. Bound recovery with an indexed due page and
  a per-run work and time budget, and count overflow and deferred or failed work. Report a saturated cohort as
  incomplete.
- **Read scope and evidence lifetime.** Select at most six deterministic exact witnesses per prospective
  episode. In a mixed window include witnesses from at least two Boards. Check source placement and ordinary
  exact disclosure at evidence creation and every authorized read. Missing proof, a withdrawn witness or changed
  placement yields a withheld or incomplete result for the trial. Six valid witnesses could still exist
  among the other members, so record that loss as incomplete. A separately granted current platform reviewer
  is required before any cross-Board case is exposed. A Board grant, even grants on both contributing Boards,
  confers no platform capability. Recheck viewer, grant, scope and source near every list, point and audit
  response. Return only the authorized evidence, without account keys, protected-source counts or omitted Board
  names. Do not ship a platform queue without an owner for this contract and a measured bound on the six exact reads.
- **Erasure.** The platform HMAC is pseudonymous. Derive it at an account-local erasure boundary and fence
  insertion, settlement and stale replays through the existing Content account-erasure fence. A durable
  Board-local variant also needs a bounded erasure locator under the same protocol. Limit that locator to
  erasure work, and preserve Board-local read authority. On closure,
  cut off reads immediately, delete active state, episode receipts and evidence in bounded indexed work, and
  remove any queue or audit copy that links to the actor unless an existing owner contract explicitly retains
  a named legal record. Include any active key generation in the deletion path. Expiry is a backstop.
  Verify the original outbox event can neither enqueue a signal after erasure nor resurrect one by retry.
  [Content account fence](../../services/kernel/src/content/erasure-fence.ts#L12) ·
  [bounded pseudonymous erasure precedent](../../services/kernel/src/content/board-slow.ts#L1119).

The wait adds up to two minutes plus dispatch time for on-time evidence. A smaller grace reduces that
latency and misses more late events. Report both costs before selecting it. Summing adjacent whole-minute buckets
is cheaper but would treat events at 0, 1, 2, 117, 118 and 119 seconds as one burst. Their span is 119 seconds.
An ordinary live event with six distinct Posts in the trailing minute will still produce a signal, so separate
frequency coverage from abuse precision. The trial contains neither auto-enforcement nor changes to the current
Board decision and classifier.

## Reproducible counterexamples

Copy this Python 3.10+ block into `python3`. Its output is the first signal's source-time offset for the
current Board bucket, the exact Board window and the exact mixed-Board window, respectively. `None` means
no result. The model uses one synthetic account per row and batch-finalizes the admitted events. It isolates the
counting rule, native time and replay behavior. Runtime watermark scheduling, overflow, authorization and erasure
have independent acceptance cases below.

```python
from collections import defaultdict
from dataclasses import dataclass, replace

WINDOW = 60
LATENESS = 120
THRESHOLD = 6

@dataclass(frozen=True)
class Publication:
    post: int
    board: str
    time: int
    delivered: int
    public: bool = True

def fixture(times, boards="AAAAAA"):
    return [
        Publication(post, board, time, time, board != "P")
        for post, (board, time) in enumerate(zip(boards, times, strict=True))
    ]

def aligned(deliveries):
    buckets = defaultdict(set)
    for event in sorted(deliveries, key=lambda row: row.delivered):
        start = event.time // WINDOW * WINDOW
        if event.delivered >= start + WINDOW + 86_400:
            continue
        posts = buckets[event.board, start]
        if len(posts) == THRESHOLD:
            continue
        posts.add(event.post)
        if len(posts) == THRESHOLD:
            return event.time
    return None

def rolling(deliveries, cross_board=False):
    posts = {}
    for event in sorted(deliveries, key=lambda row: row.delivered):
        if not 0 <= event.delivered - event.time < LATENESS:
            continue
        if cross_board and not event.public:
            continue
        posts.setdefault(event.post, event)
    events = sorted(posts.values(), key=lambda row: (row.time, row.post))
    for event in events:
        window = [
            member for member in events
            if event.time - WINDOW < member.time <= event.time
            and (cross_board or member.board == event.board)
        ]
        mixed = len({member.board for member in window}) >= 2
        if len(window) >= THRESHOLD and (not cross_board or mixed):
            return event.time
    return None

same = fixture(range(8, 14))
mixed = fixture(range(20, 26), "AAABBB")
five = mixed[:-1]
replayed = [*five, replace(five[0], delivered=25)]

cases = {
    "same minute": (same, (13, 13, None)),
    "adjacent minutes": (fixture(range(57, 63)), (None, 62, None)),
    "two Boards": (mixed, (None, None, 25)),
    "both boundaries": (fixture(range(57, 63), "AAABBB"), (None, None, 62)),
    "exactly 60 seconds": (fixture([0, 10, 20, 30, 40, 60]), (None, None, None)),
    "adjacent bucket false merge": (fixture([0, 1, 2, 117, 118, 119]), (None, None, None)),
    "repeat five unique Posts": (replayed, (None, None, None)),
    "late inside allowance": ([*same[1:], replace(same[0], delivered=50)], (8, 13, None)),
    "old at cutoff": ([*same[1:], replace(same[0], delivered=128)], (8, None, None)),
    "old at Board bucket expiry": ([*same[1:], replace(same[0], delivered=86_460)], (None, None, None)),
    "benign live event": (fixture(range(35, 41)), (40, 40, None)),
    "benign sustained activity": (fixture(range(0, 180, 12), "A" * 15), (None, None, None)),
    "protected Board": (fixture(range(20, 26), "AAAPPP"), (None, None, None)),
}

for name, (deliveries, expected) in cases.items():
    actual = aligned(deliveries), rolling(deliveries), rolling(deliveries, cross_board=True)
    assert actual == expected, (name, expected, actual)
    print(f"{name:28} {actual}")
```

The aligned detector misses all three short straddling or mixed-scope fixtures. The exact Board window recovers
the same-Board minute split. The platform window recovers both mixed-Board controls. The simulated late sixth
delivery produces `detectedAt=8` in the Board baseline while the exact event-time window completes at 13.
At the grace cutoff the proposed comparison deliberately leaves that cohort uncovered. The benign live event
qualifies under both Board rules. More frequent observations do not on their own imply more accurate moderation.

## Acceptance and owner handoff

1. Replay the same frozen publication set against both variants. Include openings and replies,
   bursts that straddle minute boundaries, mixed and protected Boards, localized ordinary live events, high
   sustained activity, drafts, edits, independent accounts, and distinct and duplicate source locators. Feed all valid within-grace
   permutations, including after interruption between commit and handoff. Require the same exact episode ID and
   witnesses, one candidate per continuing episode, a new candidate after a real lull, and no double increment.
   Verify boundary equality, idle due wake, late-limit handling, overflow and a hot actor under the agreed
   resource bound. Keep the current production detector authoritative during the study.
2. Treat all seeded episodes as the denominator for frequency coverage. For a sampled real-like comparison,
   pre-label a paired set with independent human review and include both flagged and unflagged episodes. Report
   detector recall as signalled adjudicated actionable episodes over all adjudicated actionable episodes. Report
   benign escalation as signalled adjudicated benign episodes over all adjudicated benign episodes, and separately
   benign signals over all adjudicated signals. Show unresolved labels and exclusions separately. Break out
   ordinary organized bursts, language and same-Board versus mixed-Board cases, and publish late/overflow counts.
   Record source-window end, first durable candidate time, reviewer start and disposition separately.
   A withheld or unreviewed case remains in its declared coverage denominator. [Existing review measurement](moderation-review-measurement-codex.md).
3. Verify same-Board read, unrelated Board, simultaneous grants on A and B, explicit platform grant, and revoked
   platform grant mid-read. Withdraw one contributing exact revision while a read is in flight. Protected or
   withheld evidence must leave no cross-Board hints. Race the account-erasure fence against enqueue and against a
   replay of an already settled event. Check bounded purge of all corresponding state and negative reads through
   cached cursors, receipts and audit surfaces. Counts must remain separate from human decisions, including the
   existing Board disposition path.

Content and Moderation can use the synthetic controls to vet the Board-local boundary first. Platform work needs an
explicit review authority, a purge owner and evidence that mixed-Board cases warrant the added data and review cost.
The next decision is whether sampled episode coverage rises at an acceptable ordinary-burst escalation rate after
delayed, incomplete and unreviewed episodes are included. This report ran only the synthetic witness.
