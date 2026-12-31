# Reading, progress and diary costs

[Library](README.md) · [Cost index](README.md#cost)

Price the private session independently of its hosted reader, current presentation and optional public log.

## Newly completed readings

The [private completion page](../../../../docs/capabilities/library/records.md#newly-completed-readings)
reads one owner partition, account and counter by key. A baseline or unchanged head stops there.
For `k` between 1 and 20, `completion-page.sql` seeks two partial indexes by route, owner and
`completion_seq` in the fixed range. Each arm returns at most `k + 1` rows before the merge,
at most 42 candidates together. Only `k` raw rows can enter Subject disclosure, including
unavailable originals. One closing owner snapshot repeats the bounded probe through the page's
last position. No connection is held across the current Subject summary and visibility reads,
which check at most `k` distinct originals and their one-hop terminals.

An interrupted visit retains at most three sequence values in the sealed position. Both cursor
forms use the owner's current credentials on every request. A complete visit costs indexed seeks
per page plus work for the newly reached live completions. Deleted rows leave the partial indexes.
An idle return has no entry or session history walk. The next-volume rule takes one source per
step, with a bounded series membership lookup, up to five inverse ties and an exact private queue
lookup per distinct candidate. Its explicit all-history mode still visits the selected history.

A [completion transition](owner-write-sequence.md#live-completion-order) adds a single owner
counter upsert and one partial index insertion on the live row. Leaving completion removes that
index entry. No event log or background preparation grows with visits.

## Reading feedback

A [reader's answer](../../../../docs/capabilities/library/reading-signals.md) costs one indexed owner
lookup by route, account and Subject. One change adds a conditional write, the owner
admission, receipt, account lock and native fence. The JSON answer is at most 4 KiB.
Choice lists reject duplicates and stop at 14 moods, 3 focus areas and 11 warnings.
Pace, difficulty and reason for stopping are single choices. A new or shared answer
also reads and rechecks one current Subject. One declaration checks one account's
verified public representation twice, one exact credit twice and the current book
and author, with at most one verified redirect. Cross-home checks release their reads
before owner checkout.

At most 32 counters describe one reader. The 67 possible keys cover 14 moods, 3 paces,
3 difficulties, 3 focus areas, 9 reasons, 33 category-intensity pairs, the contributor
count and explicit absence. A shared change updates one source row and folds at most
67 + 32 + 32 keys. A private-only change skips that work. A wake carries the partition
and Subject. Delivery reads the current source revision and counters in a released
snapshot. One receiving statement replaces the older partition contribution and
adjusts one of 16 shards, folding at most 201 keys. Duplicate or stale deliveries
cannot re-add a contribution. The last withdrawal keeps an empty version fence.

A public read checks one current Subject twice, scans at most 16 indexed shards
(1,072 keys) and reads one declaration pointer. A live pointer requires two indexed
source checks and the same verification as publication. A declaration wake checks
one current source revision and conditionally updates one pointer. One Subject
retains at most 4,096 source rows, 4,096 mirrors, 16 shards and one pointer,
independent of the number of readers. These are structural bounds. Independent
access, disclosure, worker and command costs still apply.

## Private Fic records

[Five owner operations](../../../../docs/capabilities/library/fic.md) share the reading progress gate. The reader pays for
the exact record or selected page. Reading does one owner admission, checks the partition and selects the
row or page in the same transaction. Selection uses the primary key `(route, account_id, id)`. A Post
filter uses `fic_post_return` to seek by `(route, account_id, post_id, id)`, then looks up at most one
parent per key. For a page of k records, 1 ≤ k ≤ 20, either path reads at most k + 1 records and returns
up to k drafts of at most 32 KiB each plus fixed metadata. Edits preserve the creation key. A complete
visit follows successive cursors, with work proportional to the selected records and their bytes.
There is no remote source access and no Post or Subject hydration.

A mutation admits one owner command with a request receipt, account lock and native source fence.
It affects one parent with at most 64 reading runs and 32 Post IDs. Replacing the draft removes up to
32 old index rows and inserts up to 32 in one transaction. Deletion cascades to the same bounded set.
The event has an empty payload. [Export](../../../../docs/capabilities/library/export.md#private-fic-records) and
[terminal cleanup](retention-inventory.md#retention-inventory) page independently.
[Acceptance](../../test/library/fic-shelf.test.ts) crosses both a cursor and an intervening edit,
moves an indexed Post reference and verifies owner isolation and replay.

## Private hosted reading and checkpoint pagination

- Operation and touches: `hosted_reading.get`, `.metadata` and `.list` admit the owner and current home in
  two transactions, around the independent Content read. Each visit takes a shared row lock on the account
  and returns only kind, state, fence and minimum authentication epoch. Each reads the active partition.
  The first transaction selects the exact address or page. The second verifies the original home epoch and
  the revisions of the displayed addresses in one statement, including a point miss. No home lock spans
  Content. A fenced account, moved home or newer checkpoint cannot authorize the earlier result.
- A delayed first save used to adopt the current revision after another device saved and cleared. Point
  reads now select the durable fence and optional address in one snapshot and recheck the fence even when
  empty. Each fresh write compares the observed revision under the fence lock. A single primary-key probe
  during advancement distinguishes insertion from update. This keeps constant rows and statements and
  `O(L(N))` blocks for the checkpoint, independent of prior clears. Content admission is separate.
- Bound: for a page of `k <= 20`, use the account prefix of `hosted_reading_activity_idx` and at most
  `k + 1` candidates per range. The initial page starts at the newest mutation. A continuation seeks
  equal sequence with greater Subject ID and strictly older sequences independently. Merge by **numeric**
  activity sequence descending and Subject ID ascending before encoding sequence as text. The home portion
  has constant statements, `O(k + 1)` rows and `O((k + 1) L(N))` shared blocks including the final point
  probes. A single checkpoint uses constant rows and `O(L(N))` blocks. Charge up to `k` separate Content
  metadata reads (at most four concurrently) or one exact resume separately, with their own current disclosure.
- Growth check: [owner admission and page selectors](../../test/library/growth-hosted-reading.test.ts)
  grow unrelated accounts and checkpoints independently. They cover empty, first, deep, tied and exhausted
  positions. [Mounted list](../../test/library/hosted-reading-list.test.ts) and
  [point currentness](../../test/library/hosted-reading-point-currentness.test.ts) cover cursor binding,
  concurrent changes, and withheld Content. The selector bounds exclude Content hydration.

## Signed Continue

- For limit `k` and `q = min(100, 2k + 1)`, each of at most three rounds reads readiness and six
  ordered ranges of at most `q` keys. This costs at most six selector statements plus owner snapshots,
  `18q` physical keys and `O(q log q)` merge work per request, including exhaustion. The three indexes
  cover supported originals and the two possible activities on mapped references. A short unmerged
  page with one active session behind 39 newer Planned entries at `k = 6` takes one round and one
  candidate, then one final disclosure. Planned entries contribute zero keys.
- Charge up to `3q` new candidate groups plus `k` reloaded addresses on retry and `k` final disclosures.
  Membership and the complete group each seek up to 100 distinct originals with one successor probe,
  skipping repeated facts by key. Charge native resolution, accepted meanings, current owner facts,
  selection and FULL presentation separately. The request ledger and deadline still apply. A group
  exceeding the original bound or an unready authority cannot prove an empty page.
- On stable input, `h` distinct withheld candidates alone with no aliases need at most
  `floor(h / (3q)) + 1` admitted requests including EOF. Duplicated keys can reduce progress to one
  distinct pair per nonempty round. A sealed retry carries one frontier and at most `16k` bytes of IDs
  before encoding. It creates no server rows. Changed source or authority requires a fresh read.
- Entry, head and session mutations use a constant number of indexed point probes per affected original,
  `O(L(N))` blocks, and retain one nullable flag per member plus up to 64 role entries per pin.
  After pin resolution the worker seeks only pending members, up to 100 per transaction. For `p` fixed
  pending members that is `ceil(p / 100)` productive turns. At `t` full turns per second capacity is
  `100t` members per second. A fresh mapped reference adds a generation probe, two original activity
  probes and up to two index keys reclaimed with the generation. Existing Everything capture, owner
  bootstrap and release loading remain separate costs. These bounds assume matching index access.

## Split Main admission

On a configured split pool, each [disclosure check](../command/main-stage.ts) adds one local actor
lock probe and one deadline-bound private call. The issuer probes one actor, at most two homes,
one Global opening and two exact grant and denial keys. The direct session and checkpoint paths
check before and after reading or writing. A fresh command adds one exclusive actor probe and a
bounded check of at most 256 prepared slots, one delivery marker, preparation, one private decision
and settlement. The decision addresses one home and attempt. These fixed costs are independent of
library size, prior revisions and prior decisions. Reconciliation uses one reverse key per delivery
sweep, one forward seek per step and the same slot limit for prepared transactions.
[Recovery](../../../platform/README.md#storage-and-recovery-prerequisites) never replays the domain body.

## Session start

An empty preview can become stale when another reader session starts before import confirmation.
For a first occurrence, send `onlyIfNoHistory: true` to `POST /v1/progressSessions`. This requires
`progress_session:list` alongside `progress_session:create`, including on replay. The flag participates
in the receipt digest. An exact authorized retry returns the original start even after completion.
Omit the flag for ordinary rereads.

Preparation observes and rechecks the Subject and any distinct version, including current disclosure,
identity and accepted profile. Release each source and Global connection before owner checkout.
After owner authorization and receipt lookup, a fresh guarded start rejects redirects and compares
each distinct incoming ID with both `subject_id` and `version_subject_id` on this account. A single
active, abandoned or completed match yields `409 conflict`. A work with a recorded edition and a
session directly on that edition therefore block each other. A relationship in the catalogue alone
does not link [different original IDs](../../../../docs/capabilities/library/records.md#personal-facts-and-profile-meaning).

For imports, send `onlyIfNoOtherHistory: true` on completion and journal PATCH. Require
`progress_session:list` and update permission even for replay. This flag also participates in each
receipt digest. Fresh writes check the locked session's stored IDs and exclude only its own ID.
Guarded journal writes additionally require a completed session. A replayed start or completion
can recover its receipt after another reading arrives, but the next fresh mutation will conflict.

All starts, completions and guarded journal writes lock the same account's `shelf_writer_owner`
row before taking session locks. Work and version may have different progress heads.
Each session insert and effective update advances the same account's `fact_source_head` in
the serializable transaction. A stale snapshot after waiting for a concurrent writer therefore
cannot commit a new effect against the previous generation.

The body locks the head, inserts one pinned session and its accepted meanings, refreshes current progress,
touches the head and raises activity on an existing Entry. These six statements take `O(1)` rows and
`O(L(N))` blocks. Each guard adds one [history statement](progress-store-session-history.sql) per
distinct ID, at most two. Each statement seeks `progress_session_live_source` and
`progress_session_live_version` by route, owner and exact ID. Each existence probe stops at the
first match and can skip at most the one excluded session key. Price both seeks even when empty
and at most four candidate rows per statement. The optional `checkHistory=VERSION` on the
[session page](#session-page) adds one such statement in the same snapshot and returns only
`hasVersionHistory` alongside the unchanged direct page. For 1,000 distinct unversioned imports,
the page, start, complete and journal guards add 4,000 statements and 8,000 seeks before retries.
Guarded journal edits include the owner lock and the session point lock and read. Charge the extra
partial index on session mutations and include [per-attempt preparation, authorization, shelf
admission, nested triggers and command costs](cost-personal.md#execution-derivation) on every retry.

[Mounted start cases](../../test/library/profile-session-command.test.ts) cover competing starts, redirects
and replay with changed scopes. [Activity growth](../../test/library/session-shelf-activity.test.ts)
measures ordinary starts, records, completions, rereads and abandonment at 64, 512 and 4,096 unrelated
same-owner sessions, heads and history rows.

## Session record

The exclusive `{revision, clear: true}` record intent clears amount, locator, position and sparse units in the
existing owner-authorized, locked CAS transaction, appending `{clear:true}` to history. It retains the session,
pin, captured total, lifecycle dates/state and other personal facts; it needs no current profile or source.
Clearing a finished session preserves its lifecycle. Sparse clearing deletes only this exact session's keys,
bounded by the native 20000-key cap, with no history scan; this adds one indexed DELETE to the record body.

- Touches: Trusted preparation reads one owned session/pin in an owner snapshot, releases it, resolves the original
  immutable release and observes current subject/profile admission at the attempt's T. The body point-reads the
  immutable subject, ensures its head before the typed `(route, session_id)` `FOR UPDATE`, then rereads/CASes the
  session. It validates only incoming values against both original meaning and current admission. Stored total,
  start, units and history are never reinterpreted or repinned. Optional unit remove/add statements each name at most 100 exact keys combined. Every accepted intent,
  including equal scalar/sparse no-net values, increments revision and appends one exact change row. Head/entry
  activity follows the successful write/history in the same transaction. Errors roll it all back; replay skips it.
- Bound: Scalar/cursor body `S` 8, `R` `O(1)`, `B` `O(L(N))`, plus preparation, authorization, envelope and one
  `fact_source_head` upsert per changed session/entry. Unit writes add at most two statements, `R` `O(u)` and
  `B` `O(u L(N))` for `u <= 100`. Neither sparse cardinality nor history is scanned. The 20000-key cap remains.
- Growth check: the native journey above measures all actual statements at 64/512/4096 background rows, with
  constant rows/statements and logarithmic indexed blocks.

Each `progress_session.start` and `progress_session.record` attempt also pays for [History](../command/docs/history.md).
The owner is the authenticated actor. Access can also identify one distinct principal.
For `k` distinct accounts, replay holds `k` local account seals. A fresh attempt checks those seals again
before shelf initialization and writes two locator statements for `2k` role rows. This adds `2k + 2`
direct statements, constant rows and logarithmic index work. The [catalog](adapters/progress-statements.ts)
reserves four [seal and locator terms](../history/core/operational-work-budget.ts) per attempt, including
nested triggers. The [plan](core/progress-operations.ts) also charges four guard SQL texts, each within
512 bytes, and serialization of the full session result and one ID-only event. Archive recovery and list
imports pay the same costs for each start and record command, including an interrupted command's replay.

After deletion, History pays separately for the [selected receipt](retention-inventory.md#progress-record-receipts).
One indexed receipt, event slot and write basis supply at most one original response (1,024 stored bytes and 2,048 UTF-8
JSON bytes) and one digest comparison. Event release rechecks the receiving proof and exact effects position. No session, profile or change-history read is needed.

## Independent scalar measures

`POST /v1/progressSessions` retains its existing `mode`, `unit` and optional `total` primary fields and accepts up to
seven `additionalMeasures` only for `scalar_amount`. Each extra unit is admitted by the same subject's current
released profile, pinned with the session's accepting release/type, and checked for native structure `none` and
identity `none`. No unit conversion or alternate profile store is involved.

`GET /v1/progressSessions/:sessionId` projects the primary value and, for multi-measure sessions, a `measures` array
with separate `unit`, nullable decimal-string `amount` and `total` fields. The row's bounded `additional_measures`
JSON array is limited to seven entries; the primary continues to use the existing scalar columns. `presentation=FULL`
uses the accepted release for each label and current profile for each recording hint. It retains unknown/unavailable
meaning when required release evidence cannot be read.

The existing `:record` operation accepts `{revision,measureId,amount}` for an addressed unit. The same parent row CAS
serializes all measure edits; every accepted write appends one change intent and replays through the original command
receipt. `{revision,measureId,clear:true}` clears only that amount and retains its total and sibling values. The
existing `{revision,clear:true}` clears every recorded value and retains all totals and lifecycle facts. Unknown
measure IDs are invalid input; unsupported active profile meanings return `unsupported_library_profile`; stale parent
revisions return `conflict`.

Because every measure remains on its existing private session row, owner authorization, keyset pages, source-fence
triggers and terminal deletion remain on the current session path. The eight-value cap
bounds each returned projection. `test/library/progress-http.test.ts` covers create/read, independent correction,
clear, private isolation, stale revision and replay. No separate measure-store growth result is claimed.

## Independent scalar measure composition

Independent scalar measures retain their existing producer in `sessions.ts`, with exact historical presentation in
`progress-presentation.ts`. [Measure correction and recovery](../../../../docs/capabilities/library/progress-measures.md)
owns the composed journey and inclusive source cost. `list-import-progress-adoption.ts` sequences selected measures
on the returned shared revision; last-write `transactionId` is not immutable occurrence identity. New effects pass
the reviewed profile binding to the native writer. Pending acknowledgements dispatch the original key/operands to
that writer before current readback and retain each admitted receipt independently. Current owner authority still
precedes receipt disclosure. Retired sessions retain values/pins internally and remain concealed on ordinary reads.
Use `test/library/progress-measures.test.ts` for the focused cases and check inclusive growth independently.

## Session complete

- Touches: One subject point read, head ensure, typed session lock, reread and CAS, then head touch and existing
  entry raise. Completion alone sets `completed_at` and completion evidence. No new profile value is supplied,
  so current profile absence does not prevent this lifecycle operation. No unit or history write occurs.
- Bound: Body `S` 7, `R` `O(1)`, `B` `O(L(N))`, plus authorization, envelope and the changed session/entry's
  fixed owner-head trigger upserts. Stored profile pin and user entry identity/revision/timestamps remain unchanged.
- Growth check: the same actual native three-scale journey includes completion, with every trigger charged.

## Canonical episode completion

[Canonical episode progress](../../../../docs/capabilities/library/episode-progress.md) owns the exact native checklist contract,
limits, lifecycle and Web integration. canonical episode completions are a separate per-session fact set,
independent of scalar/manual progress; exact canonical IDs and direct `schema:isPartOf` membership admit additions,
while correction and clear survive catalogue removal. `episode-progress.ts` and `episode-source.ts` mount through
`progress-routes.ts`. They use persisted Semantic Subjects, current selected/disclosed relationships and released
profiles; the Semantic producer interface is requested and the current adapter uses `readSubject`.

`progress_episode` retains only owner-session/episode identity and completion time; `episode_completed_count` is
an internal bounded counter, never generic progress or catalogue size. Both stay in the owner's native session
transaction. Existing scalar, cursor, manual sparse units, generic history and published snapshots retain their
meaning. Canonical IDs are exposed only by the bounded owner reader under current source disclosure. The existing
100-child session erasure page now shares its budget between manual and canonical children, and session deletion
checks both. The focused mounted journey is `test/library/episode-progress.test.ts`.

Canonical episode owner admission follows generic session scope, current-account and terminal fences; catalogue disclosure independently uses native Subject Access, without installing an account ACL.

Canonical facts follow native occurrence lifecycle: reopening preserves them; retirement conceals both owner read modes and refuses fresh mutations, while admitted exact receipts remain replayable.

The installed checklist composition pages the actual inverse `schema:isPartOf` work-parts stream, then inspects its
exact `links[].subject` IDs through the generated `episodes.get` method. Missing/currently concealed Subjects remain
redacted with `completed:null`; temporary Semantic failure remains `503 semantic_not_ready`. The existing session
response presents `state:"retired"` separately from original meaning and current `presentation.recording.state`,
while retired Episode reads and fresh writes remain 404. No new client declaration, catalogue, or background worker
is introduced.

## Session abandon

- Touches: The same ordered point/head/lock/reread/CAS and activity work as completion, without adding completion
  evidence. It preserves immutable session meaning and needs no current profile. No unit or history write occurs.
- Bound: Body `S` 7, `R` `O(1)`, `B` `O(L(N))`, plus authorization, envelope and changed-row owner-head triggers.
- Growth check: the same actual native three-scale journey includes abandonment, with every trigger charged.

## Session read

- Touches: A repeatable-read snapshot, one account admit, and one session primary key. A missing or foreign session is not found.
- Bound: `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus the admit and begin and commit.
- Growth check: `test/library/growth-personal-reads.test.ts`: `Session read has constant rows and statements as sessions grow`. Whole-read rows and statements stay constant and blocks stay logarithmic at scales 1, 4 and 16 as the reading account's sessions, other accounts' sessions in its partition and another partition, Access accounts, receipts, outbox and write-basis rows grow by 500 rows per population times scale.

The private per-session journal is stored on that same owner row. Its exact read uses the session primary key; an
effective edit locks that row and compare-and-swaps `journal_revision`, without touching progress revision, activity,
units or progress-change history. Receipt replay retains only the session ID, resulting journal revision and changed
flag; private fields are read through the owner-only journal GET. See
[Private progress-session journal](../../../../docs/capabilities/library/occurrence-reflections.md) for the source-derived fixed-cost
terms. Measure inclusive growth separately.

The owner detail additionally accepts `presentation=FULL`, independently of summary `view=FULL`. The
[profile consumer contract](../../../../docs/capabilities/library/profile-consumers.md#owner-session-display-and-current-recording)
owns the exact display/advisory DTO and preservation rules. `progress-presentation.ts` uses the stored pin's exact
immutable release, resolved by digest through Library's composed identity-disclosure capability, for historic
labels and count forms. Session discovery, owner detail, ordered shelves and FULL Continue all use
`Accept-Language` with the same historical fallback. FULL Continue presents the single value on its
session from the existing eligibility observation. Only detail consults the current source/profile and native
validators for recording hints. It
never relabels from the active head, exposes pins, or changes old values.
Missing original release means unavailable; unknown old pair means raw unknown; only actual readable current
profile/pair absence or incompatible meaning proves unsupported. Source uncertainty remains unavailable.

Opt-in cost: two owner snapshots with exact session/pin, partition epoch and native owner Access; one exact release
lookup, one current source/profile lookup, and fixed original/terminal identity/type/component checks before/final.
An explicit version adds independent fixed source disclosure checks. FULL summary work retains its independent
existing authorization and bounded projection. All homes are released between reads under one fixed deadline.
There is no history walk, unit scan, structure resolution or GET write. Statements/rows are fixed and indexed block
work is logarithmic, plus bounded immutable release bytes and existing Access/summary costs. For FULL, check
privacy and inclusive growth separately. See `test/library/progress-presentation.test.ts` and
`test/library/profile-session-command.test.ts`.

## Cross-subject private diary

The [diary contract](../../../../docs/capabilities/library/consumption-diary.md) owns exact HTTP/client methods and recovery.
`diary-reads.ts` mounts through `diary-routes.ts` and reads native occurrences using
`progress_session_diary_seek (route,account_id,started_at DESC,session_id DESC)`, preserving exact microseconds.
Two bounded page observations fence revision/retirement races around one batched current Semantic summary read.
Each fetch returns at most 26 compact rows. There are no per-occurrence session/profile reads or subject scans.
Native summary authorization controls labels; private stored subject IDs do not disclose catalogue fields.
Audit dates are explicit. Installed historical dates and private assessment retain their independent journal revision
and meaning. Each observation probes nine optional column keys; incomplete date installation yields unavailable dates,
and unsupported assessment installation/meaning omits the field instead of fabricating a clear. Native progress and
accepted historical profile presentation remain readable independently. Reflection stays on addressed journal detail.

Reported-year summary and filtered diary share the existing all-time source generation. Even reflection/assessment
correction invalidates a filtered continuation while leaving year membership unchanged; original command receipt replay
changes neither. Missing schema/coverage is unavailable. Request abort checks fence both observations, slot creation
and final serialization. [Inclusive composed cost](../../../../docs/capabilities/library/consumption-statistics.md#composed-occurrence-continuity-cost)
charges all native pools, repeated authority, indexed counters, receipts/retries, nine-key catalog probes, serialization,
locks and lifecycle/cleanup work separately from population-dependent index blocks and background campaigns.

`diary_navigation` retains at most eight keys per owner, with absolute 15-minute expiry, native caller and partition
binding, indexed cancellation and reuse of expired slots. Keys retain no facts or permission result. The account
lock serializes allocation with terminal fencing. The existing erasure graph appends an indexed navigation phase
without shifting durable phase numbers; its native probe includes the new store. Expired metadata remains bounded
and is reclaimed in place or by cancellation/terminal cleanup. Shared erasure closure remains with its owners.
See `test/library/diary.test.ts` and `test/library/diary-continuity.test.ts` for focused scenarios.
Verify native three-scale behavior and the mounted journey independently.

## Private reading reports

[`GET /v1/libraryReadingReport`](reading-report-routes.ts) requires the signed owner, `reading_progress`
and `progress_session:list`. Planned and owned pages also require `personal_library` with
`library_entry:list` and `copy:list` respectively. Score comparison adds `personal_library` and
`rating:vote`. [Each page](reading-report.ts) repeats admission, account lock, lifecycle, authentication
epoch, active partition and [owner generation](reading-report-generation.sql) checks in two repeatable-read
transactions around independent enrichment. Completed reads also verify reported-year coverage.
The sealed 15-minute cursor binds caller, scopes, options, home epoch, generation and last examined key.
Restart on stale data. The generation covers Library writes. Catalogue and rating observations are current
per read and may change across pages.

Use the smallest applicable page limit `k`. Catalogue allows 2 rows, shelf or score comparison 16, titles
32 and other reads 64. Seek `k + 1` source rows before filtering. Stop before the fifth version selection
or edition caption candidate and resume after the last examined tuple. For a stable population of `n`
source rows each nonterminal step examines at least `min(4, k)` rows. Continue to a null cursor,
including after a page with no eligible books.

- [Completed](reading-report-read.sql) seeks `progress_session_reported_year_diary` by reported finish year,
  then exact start timestamp and session. Check up to eight pinned measures per candidate. Optional repeat
  classification probes `reading_report_certain` and `reading_report_possible` for another completion of the
  same stored Subject across years. Overlapping dates can leave the result unknown.
- [Abandoned](reading-report-abandoned.sql) seeks `reading_report_abandoned` by session across all years.
- [Planned](reading-report-planned.sql) seeks `entry_pkey` by Subject and resolves the accepted state role.
- [Owned](reading-report-owned.sql) seeks `copy_live_raw_source` by Subject and copy. Verify the accepted
  status and carry the last counted Subject across pages. For each distinct candidate use the Copy
  [purchase plan](copy-operation-bounds.ts) and its two index probes on `copy_account_subject_purchase`.
  Each checks all live owned copies for the same Subject independent of the report page.

With matching indexes, charge `O((k + 1) L(N))` owner blocks plus up to `k` distinct shelf release reads.
[Feedback](reading-report-feedback.sql) batches at most `k` owner keys, including unshared feedback.
Optional titles batch up to `k` authorized summaries. At most four edition candidates use a single
[Copy/work disclosure](../semantic/docs/releases.md#copy-and-release-work-disclosure-cost) batch.
Only a single direct current Global statement matching that authorized observation can join a Book.
[Catalogue](reading-report-catalogue.ts) reads up to two holders per catalogue row or one holder per
edition caption or version on lighter pages. Each uses Global Subject disclosure, up to six 13-key
relation probes, 74 summary keys and closing checks. A thirteenth relation withholds that field. Configured
[publication evidence](../semantic/book-lifecycle.md) can add eight public Subject reads per Work.
[Scores](reading-report-scores.ts) pair at most 16 direct counted Work votes with ready Global figures
and recheck both sources.

The private, no-store response is capped at 128 KiB and may contain selected Subject keys, catalogue IDs
and captions, assessments and feedback codes. It omits journal reflections. No report, navigation row or
public log is written. The [client](../../../../packages/client/src/reading-report.ts) accumulates groups
and distinct finish days in memory. Ownership comparisons retain selected keys and optional title review
retains per-occurrence contributions until the walk is discarded.

## Reading days

[GET /v1/libraryReadingDays](reading-day-routes.ts) reuses both [owner snapshots](reading-observation.ts)
and checks the current reading gate and list scope. Seek up to 129 raw candidates and consume at most
128 per response. [Check-ins](reading-day-page.sql) seek the calendar date in `reading_day_pkey`.
[Journal dates](reading-day-journal.sql) seek the session ID in `progress_session_live_owner` before
interpreting the pinned profile and exact dates. Each candidate yields zero to two dates.
The 32 KiB response contains at most 256 date rows and one cursor bound to the generation, owner,
caller, scopes, source and partition epoch. Each source costs `max(1, ceil(n / 128))` pages.
The [SDK](../../../../packages/client/src/reading-days.ts) retains one entry per distinct date in
the visit and sorts these dates after both sources drain. A changed generation invalidates the walk.

[PUT](reading-day-commands.ts) requires `progress_session:update`. One own-account command checks
today in the specified time zone against authoritative command time. Insert, move or delete performs
one indexed mutation. A move and deletion require the exact current revision. A successful change
advances the owner generation and emits an empty private event. Replays return the original receipt.
Private export uses the check-in seek. Account [erasure](erasure-owned-reading-day.sql) deletes at most
100 dates per step, then drains any recreated source fence. See the [guide](../../../../docs/capabilities/library/reading-days.md)
for date semantics, corrections, archive review and agent usage.

## Session page

For `presentation=FULL`, the same snapshot also reads the owner discovery generation and retains the
already selected pins for shown sessions. After release, each successive batch of up to 50 sessions
loads its distinct release digests once and prices presentation for the session and up to eight measures.
The default page needs at most one release query. The maximum needs at most two. The independent
`view=FULL` still caps the page at 99 to bound Subject and version disclosure. After assembly, one
authenticated snapshot checks the generation and partition epoch again under the original deadline.
The growth result below covers the ordinary page without this additional work.

- Touches: A snapshot, an admit, a partition-epoch read, and one live keyset on `progress_session_live_page` `(route, account_id, subject_id, started_at, session_id)`. Mutually exclusive first/timestamp/tie `LIMIT` branches fetch at most twice `min(100, s + 1)` candidate rows before the bounded merge. When `s` is 100 and the page is non-empty, a second limit-1 probe runs, because the first fetch is capped at 100. The cursor binds the operation, the account and the subject.
- Bound: `R` `O(s+1)`, or `O(s+2)` when the extra probe runs. `B` `O(L(N)+s)`. `S` is 1 or 2, plus the admit and the partition read.
- Growth check: `test/library/growth-personal-reads.test.ts`: `Session page at a fixed limit has constant rows and statements as sessions grow`. Whole-read rows and statements stay constant and blocks stay logarithmic at scales 1, 4 and 16 as the reading account's sessions, other accounts' sessions in its partition and another partition, Access accounts, receipts, outbox and write-basis rows grow by 500 rows per population times scale. The first session page keeps its limit of 20 and its first 21 neighbours fixed.

## Unit page

- Touches: The same snapshot, admit and session primary key, a partition read, and one `progress_unit` keyset on `(route, session_id, unit_id)`. The first fetch is `min(100, s + 1)`. A non-empty page at `s` = 100 issues a second limit-1 probe.
- Bound: The page is `R` `O(s+1)`, `B` `O(L(N)+s)`, `S` 1 or 2, plus the session read, the admit and the partition read.
- Growth check: `test/library/progress-store.test.ts`: `unit add, unit page and change page touch the same rows and statements at three scales` pages units at limit 1 at scales 1, 4 and 16 with 500 x scale seeded rows per relation (500, 2,000 and 8,000), with no planner setting: one statement, constant rows, logarithmic blocks and no sequential scan. `test/library/sessions.test.ts`: `statement counts stay equal at three scales of unrelated sessions and units` lists units at limit 1 and compares statements at 1, 8 and 64. `test/library/page-growth.test.ts` measures the production unit page with native owner authorization at a fixed limit while same-owner and other-owner histories grow independently.

## Change page

For a later check of one session, pass its previously observed revision as `afterRevision` to
`progress_session.changes`. Keep that lower bound with the cursor for subsequent pages. A fresh
request can instead seek past the last processed revision after an interruption. Read
`progress_session.read` to establish the upper bound and stop there even if newer rows arrive.
Both reads check the current owner. A completion or abandonment can advance the head without a
recorded intent. A missing revision calls for review of the session. Journal edits are independent.
The [mounted case](../../test/library/progress-http.test.ts) resumes after adding units to see a removal.
The seek uses the same index and a strict lower bound even when the first recorded intent is far behind.

- Touches: The same session load and snapshot as the unit page, then one `progress_change` keyset on `(route, session_id, change_no)`. The first fetch is `min(100, s + 1)`, with the same extra probe when `s` is 100 and the page is non-empty. A cursor seeks to `change_no`. It does not walk from change 1.
- Bound: The page is `R` `O(s+1)`, `B` `O(L(N)+s)`, `S` 1 or 2, plus the session read, the admit and the partition read.
- Growth check: `test/library/progress-store.test.ts`: `unit add, unit page and change page touch the same rows and statements at three scales` pages changes at limit 1 at scales 1, 4 and 16 with 500 x scale seeded rows per relation (500, 2,000 and 8,000), with no planner setting: one statement, constant rows, logarithmic blocks and no sequential scan. `test/library/sessions.test.ts`: `statement counts stay equal at three scales of unrelated sessions and units` lists changes at limit 1 and compares statements.

## Publish

- Touches: Own-account `published_log:create`. The body reads the owner's session primary key and inserts one immutable `published_log` in the owner partition. The event subject is the account id. Nothing is written on the subject partition.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 2, plus authorization and the envelope.
- Growth check: `test/library/growth-published-logs.test.ts`: `Publish has constant rows and statements as published logs grow`. Whole-operation rows and statements stay constant and blocks stay logarithmic at scales 64, 512 and 4096 as the account's own and other accounts' published logs, progress sessions, receipts, outbox, write-basis and Access account rows grow by scale rows per population in the owner and other partitions.

## Retract

- Touches: Own-account `published_log:delete` and one primary-key delete matched to the owner account. The event subject is the account id. The session is left in place.
- Bound: Library body `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus authorization and the envelope.
- Growth check: `test/library/growth-published-logs.test.ts`: `Retract has constant rows and statements as published logs grow`. Whole-operation rows and statements stay constant and blocks stay logarithmic at scales 64, 512 and 4096 as the account's own and other accounts' published logs, progress sessions, receipts, outbox, write-basis and Access account rows grow by scale rows per population in the owner and other partitions. Each run, including warm-up, retracts a fresh snapshot.

## Published log read

- Touches: A repeatable-read transaction and one `published_log` primary key. The read is public, including anonymous. There is no account admit. A missing row is not found. A live FULL presentation then runs original and terminal Source gates, Follow subject-summary observation and the public-account read inside the original request deadline.
- Bound: `R` `O(1)`, `B` `O(L(N))`, `S` 1, plus begin and commit. No authorization read. Nested Source/Semantic units are declared on `published-log-bounds.ts` point and page operations.
- Growth check: `test/library/growth-published-logs.test.ts`: `Published log read has constant rows and statements as published logs grow`. Whole-operation rows and statements stay constant and blocks stay logarithmic at scales 64, 512 and 4096 as the account's own and other accounts' published logs, progress sessions, receipts, outbox, write-basis and Access account rows grow by scale rows per population in the owner and other partitions.

## Published log page

- Touches: A repeatable-read transaction, one partition-epoch read, and one keyset on `published_log_account_page` `(route, account_id, published_at, log_id)`. Two `LIMIT` branches fetch `s + 1` rows, `s` at most 100. There is no second probe. The cursor is bound to the account. The page is public.
- Bound: `R` `O(s+1)`, `B` `O(L(N)+s)`, `S` 1 for the page, plus the partition read and begin and commit.
- Growth check: `test/library/growth-published-logs.test.ts`: `Published log page at a fixed limit has constant rows and statements as published logs grow`. Whole-operation rows and statements stay constant and blocks stay logarithmic at scales 64, 512 and 4096 as the account's own and other accounts' published logs, progress sessions, receipts, outbox, write-basis and Access account rows grow by scale rows per population in the owner and other partitions. The first page has a fixed limit of 20.
