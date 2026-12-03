# Closing the Board publication-frequency minute boundary

CI-RESEARCH-10 · 2026-12-03 · Open research for Content and Accounts.
[REZICS source inspected](https://github.com/rezics/rezics-next/commit/39d974cb2e577a68c9e05f5afc522b78d6212ac1) ·
[CI-RESEARCH-05 observation contract](./publication-frequency-rolling-window-codex.md#bounded-shadow-comparison).

The durable event-time observer is the candidate for complete same-Board observation within a declared
delay and capacity envelope. A capped adjacent-minute input provides a cheaper shadow lower bound.
Both catch six distinct same-account Posts at offsets 57 through 62. The capped input misses a later
qualifying window when earlier Posts fill its slots. Keep the existing Board signal until the owner
has compared coverage and exercised the erasure race in the real routed worker. This research uses local synthetic data.

## What the current worker establishes

- A native committed first publication of an opening or reply is the unit. The worker verifies the outbox
  position, payload, write-basis principal, exact Post, Thread and first-publication revision, and the
  revision's original write transaction. It derives the Board from the current Thread row. The
  source time comes from outbox `recorded_at`. A draft, ordinary edit, erased payload or
  unavailable exact source supplies no new input. A generic scan by Post `created_at` would lose this
  proof and could put a previously drafted Post at the wrong time. The existing Post indexes are
  scoped to a Thread or another narrow workflow. The frequency worker has no covering index over
  exact first publications by Board, actor and native event time.
  [Outbox and principal query](../../services/kernel/src/content/read-opening-publication-event.sql#L1) ·
  [Worker source admission](../../services/kernel/src/content/publication-frequency.ts#L66) ·
  [Post columns and Thread indexes](../../services/kernel/db/content/schema.sql#L4880) ·
  [Thread author index](../../services/kernel/db/content/schema.sql#L8415).
- The worker floors that time to a UTC minute and writes at most six distinct Post IDs under one
  Board/account HMAC. The sixth successful arrival inserts the signal with that arrival's exact event
  and native time in the same Board transaction. The ordinary exact replay can retry classifier
  handoff. An aligned cell accepts deliveries until its minute ends plus 24 hours. Signals expire
  after seven days. Bounded, indexed due work prunes the cells and signals. The live Board list uses
  current moderator authority and checks disclosure and placement of the one retained anchor.
  [Counting and handoff](../../services/kernel/src/content/publication-frequency.ts#L126) ·
  [Expiry worker](../../services/kernel/src/content/publication-frequency-retention.ts#L12) ·
  [Anchor disclosure](../../services/kernel/src/content/publication-frequency-disclosure.ts#L49).
- The Content erasure participant closes the account-local fence on entry, then performs separate
  bounded cleanup phases. Board slow mode has a dedicated pseudonymous erasure path. The current
  frequency worker reads the source before entering a separate Board write, where it stores a
  Board-specific HMAC and Post IDs. The inspected path has no frequency-specific account fence,
  reverse erasure locator or participant cleanup for its cells and signal rows. Erasing an authored
  Post or its outbox payload can stop a later source read, and withdrawn anchors can disappear from
  disclosure. Neither proves that a Board write already admitted from a source snapshot is fenced,
  or that a frequency cell has been scrubbed. The Board-write lock protects the Board route.
  [Content erasure start and phases](../../services/kernel/src/content/account-erasure.ts#L80) ·
  [Account-local fence](../../services/kernel/src/content/erasure-fence.ts#L12) ·
  [Board slow-mode cleanup](../../services/kernel/src/content/board-slow.ts#L1119) ·
  [Board write helper](../../services/kernel/src/content/notices.ts#L66) ·
  [Frequency tables](../../services/kernel/db/content/schema.sql#L4999).

## External precedents

BrowserOS was used to inspect the official Kafka and PostgreSQL docs and pinned Kafka and Discourse source.

- **Apache Kafka Streams 4.3.0.** Sliding windows align to record times. The pinned processor advances
  observed stream time, derives the grace cutoff, skips expired records and reads a keyed window store
  in reverse or forward order. Its expiry test checks the skipped-record log and metric. Transfer
  ordered state, explicit lateness and visible coverage loss. Kafka's documented endpoints are both
  inclusive, and stream-time progress depends on observed records. REZICS can use a half-open
  interval and a durable database-time due wake so an idle Board still finalizes. Source erasure and
  canonical Post deduplication stay with Content.
  [Fixed window specification](https://github.com/apache/kafka/blob/a9ce3221537b8653448750697915607dc7936cf3/docs/streams/developer-guide/dsl-api.md#L4575-L4612) ·
  [Pinned processor](https://github.com/apache/kafka/blob/a9ce3221537b8653448750697915607dc7936cf3/streams/src/main/java/org/apache/kafka/streams/kstream/internals/KStreamSlidingWindowAggregate.java#L125-L160) ·
  [Pinned expiry test](https://github.com/apache/kafka/blob/a9ce3221537b8653448750697915607dc7936cf3/streams/src/test/java/org/apache/kafka/streams/kstream/internals/KStreamSlidingWindowAggregateTest.java#L1494-L1554).
- **Discourse 3.5.0.** Its Lua limiter checks the current count and oldest timestamp, then atomically
  trims and expires a Redis list at a fixed capacity. It uses admission time. One branch also
  records requests it refused. Transfer explicit cardinality and atomic expiry, keeping the count
  tied to successfully published, deduplicated, native Posts. A fixed-size list can discard precisely the
  tail a later window needs. [Pinned Lua admission policies](https://github.com/discourse/discourse/blob/05a304006600f36c3e45d19c9c5919f43f5541c9/lib/rate_limiter.rb#L80-L123) ·
  [Prior REZICS analysis](./publication-frequency-rolling-window-codex.md#discourse--capped-rolling-log-for-admission).
- **PostgreSQL 18.** A matching B-tree can return the first ordered rows from a narrow leading
  equality prefix and time range. A result limit applied after a broad scan or after live predicates
  outside the index does not give a work bound. Use narrow seeks and an explicit probe budget.
  Report budget exhaustion as incomplete coverage, even when fewer than six eligible proofs are found.
  [Ordered index scans](https://www.postgresql.org/docs/18/indexes-ordering.html) ·
  [Multicolumn index bounds](https://www.postgresql.org/docs/18/indexes-multicolumn.html).

## One rule for both candidates

Partition by Board and pseudonymous account, retaining the existing Board scope. At terminal time
`t`, require six distinct admitted Posts in `(t - 60s, t]`. A span of exactly 60 seconds is excluded.
Use the recorded source timestamp through ordering and comparison, with no reduction to whole
seconds. Break timestamp ties by canonical Post ID. Give each terminal UTC minute at most one
signal for that Board/account. An immutable signal points to the chosen qualifying anchor's exact
event, Thread, Post and first-publication revision. A new signal must be distinct from any native
baseline row while running in shadow. The input matching key is the canonical Post, and the
transport identity must still pass native validation. A different transport receipt does not turn
the same committed Post into a second publication. Recheck admitted Board placement. If placement
can change, invalidate the old observation and preserve first-publication attribution on replay
before enabling either design.

Use 120 seconds of candidate admission age for the comparison. Accept only when
`0 <= database_now - recorded_at < 120s`, at the authorized write. Report late and future times
separately. This grace is a proposed envelope with a coverage cost. The current aligned worker can
admit much older deliveries. Shadow comparisons must record the difference even when the new observer
recovers more cross-minute bursts. Both candidates preserve the native manual path and supply advisory
frequency evidence. Normal live discussion can meet the rule.

Check supporting observations against current exact source eligibility just before counting a
qualifying set. If a known witness is withdrawn or replaced by an unavailable revision before
qualification, it cannot bring the count to six. Use the already established source admission and
retained disclosure paths and verify current Board placement. An anchor that becomes withdrawn,
erased or inaccessible after qualification makes the signal unavailable under its ordinary read
gate. This report treats a surviving signal as a historical observation and retains the one exact
anchor in the signal. It makes no claim that all six are still live. Requiring visibility of all
six after emission would add a private witness list, reverse source locators and a read gate for
each witness. Those are outside the proposed minimum.

## Two implementations

| Responsibility   | A · Durable event-time observation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | B · Capped adjacent-minute input                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Board write      | Upsert one eligible source locator per canonical Post. Serialize each Board/account group. Save the next due time and a settled cursor at the Board route. Finalize complete timestamp ties in order through database time minus 120 seconds. At the first verified qualifying endpoint in a terminal minute, insert its immutable signal and durable assessment handoff together.                                                                                                                                                                        | Keep a durable row for each Board/account/source minute, with up to the first six distinct arrivals and their exact event time and locators. Read the previous, current and next aligned cells at each successful insert, with at most 18 retained locators. Compare true distances for all possible endpoints that could include the new Post, from its time inclusive to 60 seconds after it exclusive. Commit the first proven anchor per terminal minute and the handoff together. |
| Index and cost   | Unique `(route, board, actor_key, post)`, range index on `(route, board, actor_key, recorded_at, post)`, and due and expiry indexes. Read in time order with a keyset cursor and cap observations checked per run. A qualifying witness needs six successful proofs. If a configured hot-key, tie-group or age bound prevents an exact result, mark that interval incomplete and continue bounded work. There is a write per admitted Post until the safety cap and a finalizer read/write pass. A result can wait up to 120 seconds plus scheduler time. | Point seek by `(route, board, actor_key, minute)` and hold the group or a fixed lock order over the candidate rows. Storage has at most six locators per cell, and unique evidence may be lost when a seventh arrives. Record saturation once for each cell, including when it can affect a later minute. It needs no idle wake to decide and fewer observation writes on hot cells. Route proof, bounded source rechecks, erasure fencing and the handoff still cost work.            |
| Cleanup          | After all relevant endpoints are settled, source rows can expire at `recorded_at + 60s + 120s`. On excess backlog, fail coverage explicitly before bounded pruning. Keep the terminal-minute uniqueness record through the period in which the signal or an admissible retry can resolve.                                                                                                                                                                                                                                                                 | Expire a capped cell only when its final possible witness cannot affect an admissible endpoint or retry. A safe short bound uses source-minute end plus 60 seconds and grace. Expired input cannot be recreated by delayed requests. A slot held by a withdrawn Post can reduce recall further. Treat a saturated interval as a lower bound.                                                                                                                                           |
| Restart and race | A durable due index and handoff resume after restart during an idle burst, after observation commit, or after signal commit. Advance the settled cursor only with the same transaction as its result.                                                                                                                                                                                                                                                                                                                                                     | No process-private cache. Restart reads the same slots and uniqueness record. A delayed early Post can qualify an already retained later anchor. Arrival order can change which valid anchor is first committed. Replays preserve that choice.                                                                                                                                                                                                                                         |

Use a single idempotent result key for both candidates, e.g. a private uniqueness constraint on
`(route, board, actor_key, rule_version, terminal_minute)` plus the existing exact event reference.
The classifier handoff should seek that committed result by a durable internal receipt. A witness that
arrives late can trigger an earlier decision, and A's idle finalizer has no incoming event to retry.
The current callback looks up the incoming event ID. Leaving it unchanged could strand a committed
signal. No payload, text, raw account ID or actor key appears in the Board response. Preserve current
case disclosure and review authority and the current signal retention unless the owner changes it.
[Existing callback lookup](../../services/kernel/src/content/publication-frequency.ts#L169) ·
[Board review and separate assessment contract](../../services/kernel/src/content/publication-frequency.md).

### Minimum erasure and retention path for both

1. Before a Board write or finalization, use the account-local Content fence to reserve a short,
   bounded write authorization. Create or update a private erasure locator for
   `(account_route, account_id, board_route, board_id, key_generation)` in that same account
   transaction. Record the latest permitted expiry. Bind the authorization to the exact scope and
   source or due job, its immutable deadline and Board key. Resolve the account for a due job
   from one still-admissible exact source. With no such source, the job cannot finalize a signal.
   Final handoff and read resolve it through the exact anchor. No raw account ID is needed in the
   Board observation rows. The Board writes after validating the permit, local route lease,
   deadline and an unblocked generation. A reservation cannot outlive the applicable input or
   finalization budget. Keep the domain and key generations separate from any slow-mode tracking key.
2. On Content fence closure, stop issuing authorizations. Guard the final signal read and assessment
   handoff with the authoritative account fence, using the internal exact source and current
   disclosure. Cover closure after source read and before the protected response or handoff in native
   acceptance. A one-time fence lookup early in the job leaves a gap. A protected operation whose
   final authority checks begin after closure must fail closed even if cleanup lags.
3. The Content participant enumerates its private locator by account and bounded keyset. At each
   Board route, atomically block the generation under the same lock as observation and signal writes,
   then remove or durably page out observations, due jobs, signal and handoff references, and
   derived assessments by the Board/actor prefix. A Board commit that beat the block is included in
   cleanup. A later commit is refused. Use durable cursors through fences or temporary route
   unavailability. Acknowledge the locator only after Board cleanup, cancel or neutralize pending
   queue work, and retain the block through every previously issued authorization's expiry.
   Only then can the locator/block disappear. No stale delivery can mint a new authorization for
   the closed account. The existing native event, exact target and Board retention rules still apply.
   This is an erasure-only locator with no query path for combining a person's Boards for moderation.
   [Account participant start](../../services/kernel/src/content/account-erasure.ts#L80) ·
   [Bounded account-page and point owner writes](../../services/kernel/src/content/account-erasure-moderation.ts#L149).
4. Register due and expiry work with the Content worker and include any new table, queue, derived
   audit data and key generation in the account erasure completion proof. Use route/expiry and
   due/route seeks, deadlines and bounded pages with resumable work. Garbage collection is a
   backstop for expired data. A denied or closed route must never become visible while waiting for the job.
   Keep coarse coverage counters free of account and Post identifiers.

## Reproducible replay

Run the following block with Python 3. It has no services or real Posts. The input `Post` is the
already validated canonical publication. Replays reuse the same object and restart opens a new
worker on the same mock durable store. The due pass settles complete timestamp groups against one
synthetic clock. Stored handoffs are idempotent by signal key. Times are integer seconds. The aligned comparison reproduces bucket counting and its 24-hour replay
admission. The authorization, erasure and disclosure fixtures apply to A and B. These assertions
exercise the decision and interleavings. They do not model native route transactions or keyset
query performance.

```python
from dataclasses import dataclass, field

WIDTH, GRACE, LIMIT = 60, 120, 6
LEGACY_RETENTION = 24 * 60 * 60

@dataclass(frozen=True, order=True)
class Post:
    time: int
    id: int
    board: str = "board-a"
    account: str = "reader"

    @property
    def scope(self):
        return self.board, self.account

    @property
    def minute(self):
        return self.time // WIDTH

@dataclass
class Store:
    cells: dict = field(default_factory=dict)
    withdrawn: set = field(default_factory=set)
    closed: set = field(default_factory=set)
    fenced: set = field(default_factory=set)
    grants: dict = field(default_factory=dict)
    signals: dict = field(default_factory=dict)
    outbox: set = field(default_factory=set)
    handed_off: set = field(default_factory=set)
    overflow: set = field(default_factory=set)
    settled_through: int = -GRACE - 1

class Worker:
    def __init__(self, mode, store=None):
        self.mode = mode
        self.db = Store() if store is None else store

    def reserve(self, post, now):
        if post.account in self.db.closed or post in self.db.withdrawn:
            return None
        if self.mode == "aligned":
            admitted_until = (post.minute + 1) * WIDTH + LEGACY_RETENTION
        else:
            admitted_until = post.time + GRACE
        if not post.time <= now < admitted_until:
            return None
        expiry = min(now + 15, admitted_until)
        self.db.grants[post.scope] = max(expiry, self.db.grants.get(post.scope, 0))
        return post, expiry

    def admit(self, post, now):
        return self.commit(self.reserve(post, now), now)

    def emit(self, anchor):
        signal = (*anchor.scope, anchor.minute)
        if signal not in self.db.signals:
            self.db.signals[signal] = anchor
            self.db.outbox.add(signal)

    def commit(self, reservation, now):
        if reservation is None:
            return False
        post, expiry = reservation
        if now >= expiry or post.scope in self.db.fenced or post in self.db.withdrawn:
            return False
        key = (*post.scope, post.minute)
        cell = self.db.cells.setdefault(key, set())
        if post in cell:
            return False
        if self.mode != "durable" and len(cell) == LIMIT:
            self.db.overflow.add(key)
            return False
        cell.add(post)
        if self.mode == "aligned":
            if len(cell) == LIMIT:
                self.emit(post)
        elif self.mode == "capped":
            nearby = set().union(*(
                self.db.cells.get((*post.scope, minute), set())
                for minute in range(post.minute - 1, post.minute + 2)
            )) - self.db.withdrawn
            for anchor in sorted(nearby):
                if post.time <= anchor.time < post.time + WIDTH:
                    self.check(anchor, nearby)
        return True

    def check(self, anchor, available):
        count = sum(
            anchor.time - WIDTH < post.time <= anchor.time
            for post in available
        )
        if count >= LIMIT:
            self.emit(anchor)

    def tick(self, now):
        if self.mode == "durable":
            cutoff = max(self.db.settled_through, now - GRACE)
            for scope in sorted({key[:2] for key in self.db.cells}):
                if scope[1] in self.db.closed:
                    continue
                eligible = set().union(*(
                    cell for key, cell in self.db.cells.items() if key[:2] == scope
                )) - self.db.withdrawn
                # Sorting gives the immutable first qualifying terminal time.
                due = [p for p in eligible if self.db.settled_through < p.time <= cutoff]
                for anchor in sorted(due):
                    self.check(anchor, eligible)
            self.db.settled_through = cutoff
        if self.mode == "aligned":
            return
        for key, cell in list(self.db.cells.items()):
            retained = {p for p in cell if p.time + WIDTH + GRACE > now}
            if retained:
                self.db.cells[key] = retained
            else:
                del self.db.cells[key]

    def visible(self):
        return tuple(sorted(
            post for post in self.db.signals.values()
            if post.account not in self.db.closed and post not in self.db.withdrawn
        ))

    def dispatch(self):
        visible = set(self.visible())
        for key in self.db.outbox:
            if self.db.signals[key] in visible:
                self.db.handed_off.add(key)

    def scrub(self, account):
        for scope in self.db.grants:
            if scope[1] == account:
                self.db.fenced.add(scope)
        for table in (self.db.cells, self.db.signals):
            for key in list(table):
                if key[1] == account:
                    del table[key]
        for other in (self.db.outbox, self.db.overflow, self.db.handed_off):
            other.difference_update({key for key in other if key[1] == account})

def scenario(mode, times, restart=False, late=None, withdraw=None, split=False,
             split_account=False):
    worker = Worker(mode)
    posts = [
        Post(t, i, "board-b" if split and i >= 3 else "board-a",
             "other-reader" if split_account and i >= 3 else "reader")
        for i, t in enumerate(times)
    ]
    arrivals = sorted((late[1] if late and i == late[0] else p.time, p)
                      for i, p in enumerate(posts))
    for offset, (arrival, post) in enumerate(arrivals):
        worker.tick(arrival)
        if withdraw and offset == withdraw[1]:
            worker.db.withdrawn.add(posts[withdraw[0]])
        worker.admit(post, arrival)
        worker.admit(post, arrival)  # exact replay
        if restart and offset == 2:
            worker = Worker(mode, worker.db)
    worker.tick(max(arrival for arrival, _ in arrivals) + GRACE)
    if restart:  # crash after signal commit, before assessment handoff
        worker = Worker(mode, worker.db)
    worker.dispatch()
    worker.dispatch()
    assert len(worker.db.handed_off) == len(worker.visible())
    return [anchor.time for anchor in worker.visible()]

crossing = [57, 58, 59, 60, 61, 62]
modes = ("aligned", "durable", "capped")
checks = [
    ("normal live coverage / restart", crossing, {"restart": True}, [[], [62], [62]]),
    ("late early Post / restart", crossing, {"late": (0, 90), "restart": True}, [[], [62], [62]]),
    ("exact grace excluded", crossing, {"late": (0, 177)}, [[], [], []]),
    ("current aligned accepts older delivery", [5, 6, 7, 8, 9, 10],
     {"late": (0, 145)}, [[5], [], []]),
    ("exact 60s span excluded", [5, 6, 7, 62, 63, 65], {}, [[], [], []]),
    ("119s adjacent buckets", [0, 1, 2, 117, 118, 119], {}, [[], [], []]),
    ("two Boards", crossing, {"split": True}, [[], [], []]),
    ("two authors", crossing, {"split_account": True}, [[], [], []]),
    ("withdraw earlier member", crossing, {"withdraw": (1, 5)}, [[], [], []]),
    ("aligned bucket keeps counted withdrawn member", [5, 6, 7, 8, 9, 10],
     {"withdraw": (0, 5)}, [[10], [], []]),
    ("six distinct Posts at equal timestamps", [62] * 6, {}, [[62], [62], [62]]),
    ("six early slots hide late tail", [0, 1, 2, 3, 4, 5, 57, 58, 59, 70, 71, 72],
     {}, [[5], [5, 72], [5]]),
]
for name, times, arguments, expected in checks:
    outcomes = [scenario(mode, times, **arguments) for mode in modes]
    assert outcomes == expected, (name, outcomes, expected)
    print(name, outcomes)

for mode in ("durable", "capped"):
    for scrub_first in (False, True):
        worker = Worker(mode)
        posts = [Post(t, i) for i, t in enumerate(crossing)]
        for post in posts:
            worker.admit(post, post.time)
        worker.tick(182)
        assert len(worker.visible()) == 1
        anchor = worker.visible()[0]
        worker.db.withdrawn.add(anchor)
        assert not worker.visible()  # preserve historical row, hide withdrawn anchor
        worker.db.withdrawn.remove(anchor)
        assert worker.visible() == (anchor,)
        inflight = worker.reserve(Post(183, 99), 183)
        assert inflight is not None
        worker.db.closed.add("reader")
        assert not worker.visible()
        worker = Worker(mode, worker.db)
        worker.dispatch()
        assert not worker.db.handed_off
        if scrub_first:
            worker.scrub("reader")
        assert worker.commit(inflight, 184) == (not scrub_first)
        worker.scrub("reader")
        assert not worker.db.cells and not worker.db.signals and not worker.db.outbox
        assert not worker.admit(Post(185, 100), 185)
        # Even after the Board fence expires, the original grant is dead.
        worker.db.fenced.clear()
        assert not worker.commit(inflight, 198)
        assert not worker.admit(posts[0], 199)
    print(mode, "anchor withdrawal, erasure interleavings and stale replay passed")
```

The native aligned rule returns no signal for the ordinary live burst. A and B both return anchor
62 after a restart and after Post 57 arrives late at 90. A completes an idle burst when due. A
delivery of Post 57 at 177 misses candidate admission. The aligned rule still admits same-minute
Post 5 at time 145, a case both candidates lose. Exact 60-second spacing, Posts straddling 119
seconds, and split Board or account inputs yield no signal. Withdrawal of an earlier witness
before qualification keeps the cross-minute count below six. In an aligned minute, the existing
count model can still signal at 10 after the earlier, already counted Post 5 is withdrawn.
Six distinct Posts at one timestamp qualify in both candidates.

With Posts 0 through 5, then 57 through 59, then 70 through 72, the aligned and capped paths
emit only time 5. A also emits time 72, witnessed by Posts 57 through 59 and 70 through 72.
B already filled minute zero's six slots before receiving the three needed tail Posts. A
retained anchor becomes unavailable when withdrawn. Both candidates hide an erased account's
signal immediately in the model. A fenced Board write is refused, an earlier in-flight commit
is scrubbed, and expired authorization cannot restore the observation after the block is removed.

## What would justify adoption

- Keep A as the only candidate for a complete Board-local window within measured limits. In
  paired shadow evidence count exact baseline-only, shared and rolling-only signals over the
  same Board/account-attribution and observation period. Track grace misses, noisy routine live
  discussion, saturation, pending age and per-event/maintenance work. Make whole-minute coverage
  loss and over-budget intervals visible in the comparison. The 120-second choice and any cap
  need owner approval backed by that evidence. B can serve as a bounded pilot or comparison
  if missing extra opportunities in saturated minutes is accepted. Its lower storage limit
  cannot support a completeness claim.
- Before using A for live reviewer routing, native acceptance should pass concurrent identical
  deliveries, cold restart after partition writes and before assessment handoff, an idle due wake,
  equal native timestamps, exact 60-second boundary and a microsecond either side, delay exactly
  at grace, and bounded hot-key overflow. Add normal live coverage and an admitted early Post
  arriving after later endpoints. Verify neither path changes publication, grant, report state
  or account standing. Use index seeks under growth in unrelated rows and verify worst-case
  work with configured caps. Preserve the Board's ordinary exact anchor and moderator gates.
- Run erasure natively with distinct Account, Thread and Board routes. Test a withdrawal before
  qualification and an anchor withdrawal after it. Close the account fence while a previously
  admitted worker is paused, covering both Board commit orders and a crash before acknowledgement.
  Require no accessible signal, no new classifier work after final authority checking, removal
  of all erasable copies before completion proof, and stale replay rejection after the Board block
  is released. Include a fenced or moved Board route and resumption after downtime.
- The next decision is whether saving cross-minute reviewer opportunities justifies the durable
  write and erasure cost and the measured grace loss. The existing native baseline work supplies
  the aligned side of that comparison. The synthetic replay can be run independently of it.
