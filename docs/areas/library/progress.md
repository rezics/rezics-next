# Verify progress, diary and reading statistics

[Library acceptance](../library.capabilities.md) · [Recording rules](../../capabilities/library/progress-measures.md)
· [Consumption history](../../capabilities/library/consumption-history.md)

Choose a work with two reading sessions and one recorded completion. Reopen a prior occurrence,
change its reported date and compare the private diary, totals and Continue. The original
Subject, occurrence identity, recorded time and accepted meaning must remain distinguishable.

## Personal agent

Exercise the [Library guide](../../../apps/web/public/agents/skills/rezics-library/SKILL.md)
through the [same dispatcher as CLI and MCP](../../../packages/client/src/agent/library.ts).
The [agent regressions](../../../packages/client/tests/agent-library.test.ts) use a synthetic
viewer and inspect the native requests. Use an explicitly selected private Library connection.
Reach the same session from Continue and the diary. Retain a separate revision for each journal,
checkpoint and Copy. Confirm that paired discovery and dispatch respect the chosen operation,
including the extra permissions for a new reading or an optional journal change.

- Retry a lost measure update after a second device has edited the same reading. Compare the
  original receipt with current progress. Inspect `library_progress_changes` after a known
  revision. Preserve its lower bound across pages and reject a change from another session.
- Follow a saved publication from metadata to its exact chapter. Revoke access, change the
  target kind, digest or language and remove the selected block separately. Each must withhold
  the passage. After a clear, replay a committed save and check that the checkpoint stays empty.
  Restore only by reviewing the retained address and saving with the newly read empty revision.
- Count two completions on the same Subject in their reported period. Return to the chosen
  occurrence and release its diary visit. Preserve a score of zero. If the journal read after a
  successful patch fails, recover by reading that journal again.
- Page through an empty inventory window, move just one holding and recover an interrupted
  deletion with the original key. Use the deletion receipt to restore that same Copy. Check
  [Copy status and retention](../../capabilities/library/copies.md) and
  [loan rules](../../capabilities/library/loans.md).

Each new list tool reads one native page of at most 20 rows. Text reads admit one native
chapter of at most 2 MiB per call and return at most 64 visible blocks and 8,192 UTF-16 units.
A command that verifies its receipt adds one point read. The existing
[finish workflow](../../../packages/client/src/reading-finish.ts) can take seven requests for a
new reading with a journal. Each mutation has its own receipt. No agent operation needs an
owner-wide export to establish one reading.

## Record and correct progress

1. Exercise each admitted progress mode on a released profile. Use one mode per intent.
   Keep backward cursor movement, sparse completed-unit changes, a stale revision and a reread
   separate. Check the active session and actual next destination against the
   [Continue contract](../../capabilities/library/continue.md).
2. In one scalar session, record chapters and volumes. Update one measure and correct the other
   concurrently. Preserve siblings, journal and history. Replay the original key and revision after
   lost acknowledgement. Establish the result through current readback without duplicate history
   or effects.
3. Replace or retire the accepting profile before reconciliation. The original receipt remains
   authoritative for the admitted write. A fresh effect must check current profile and unit inside
   the writer. Keep prior labels and values where supported. Distinguish missing release,
   incompatible or unknown unit, removed pair and retired occurrence.
4. Repeat with a selected [provider occurrence](portability.md#mal-and-anilist-scalar-progress-adoption).
   Require the exact confirmed measure. A scalar count cannot establish individual Episode
   identities or a completion date.
5. For [Hosted Reading](../../../services/kernel/src/library/hosted-reading.md#checkpoint-save-resume-and-export),
   save Books whose Subjects live on different homes. Page by descending activity and then
   Subject UUID. Bind each opaque cursor to owner account, caller, limit and owner partition
   epoch. Check current disclosure and metadata-only responses. From a later page open the exact
   saved chapter. [Resume a translation after a correction](../content/books.md#resume-a-translated-chapter)
   and check the saved address again after withdrawal. From two devices observing an empty position,
   save and clear on one, then deliver the other's pending save. It must conflict. Replay the committed
   save with its original key and recover its receipt while the position remains empty. A new save using
   the observed clear revision must succeed.

```sh
bun run --cwd services/kernel check test/library/progress-http.test.ts \
  test/library/progress-measures.test.ts test/library/progress-correction.test.ts \
  test/library/progress-presentation.test.ts
bun run --cwd services/kernel check test/library/hosted-reading-list.test.ts \
  test/library/hosted-reading-document.test.ts test/library/growth-hosted-reading.test.ts
```

## Canonical episode completion

[Episode rules](../../capabilities/library/episode-progress.md) · [Native journey](../../../services/kernel/test/library/episode-progress.test.ts)

Using `progress_session.episodes` and `progress_session.record_episodes`, mark episodes 1 and 3
while leaving 2 unmarked. Include specials and a reread. Use persisted Episode Subjects and
disclosed direct parent relationships. Combine actual inverse pages with bounded exact-ID inspection.

Check correction, clear, isolation from another owner, lost acknowledgement and stale revision.
Withdraw a catalogue relationship and change visibility. Generic progress retains its original
meaning. Session retirement and current profile support must remain distinguishable.

| Condition                       | Expected response                                                                     |
| ------------------------------- | ------------------------------------------------------------------------------------- |
| Concealed or missing Episode    | Redacted result with `completed:null`                                                 |
| Unavailable Semantic dependency | 503 `semantic_not_ready`                                                              |
| Unsupported profile addition    | 422 `unsupported_library_profile`                                                     |
| Retired session                 | 404 `not_found` on read or fresh write. Exact previously admitted receipts can replay |

## Private cross-subject diary

Use [the diary](../../capabilities/library/consumption-diary.md) through `GET /v1/libraryDiary` and
`POST /v1/libraryDiary:cancel`. Reopen the exact Session and journal. Include a repeated Subject,
an incomplete session, no shelf Entry and unknown historical dates. Preserve descending recording
start and UUID order independently of reported dates. No publication is necessary.

- For each existing occurrence, write a partial start or finish date, private reflection and
  integer assessment from 0 to 20, displayed in half units. The [journal](../../capabilities/library/occurrence-reflections.md)
  has its own revision. Preserve assessment meaning separately from public questions and progress.
  Correct and clear through the journal owner.
- Recheck current owner and Subject authority. Exercise caller-bound absolute expiry, the eight
  navigation slots, cancellation with original operands, account fencing and terminal cleanup.
- If optional journal columns are missing on an unfiltered read, report dates unavailable and omit
  unsupported assessment. Preserve the underlying session and its historic profile display.

### Reported-year occurrence navigation

Open an owner-only [reported-year summary](../../capabilities/library/reported-year-summary.md) through
`GET /v1/libraryReportedYearSummary?year=…` and the typed `libraryReportedYearSummary.get`
operation. Check calendar precision and independent bucket grouping. Select a year, month and
`unallocated`. The [filtered diary](../../capabilities/library/consumption-diary.md#opening-a-reported-year-count)
must return the actual completed occurrence IDs, including repeat completions.

- Seek the requested buckets through journal indexes. Compare summary and diary revisions against
  the same installed all-time source generation. A reflection or assessment correction can change
  currentness even when membership stays the same.
- Move a reported date across buckets, retire a record and try an old continuation. Refuse stale
  navigation. Keep null, zero and unavailable distinct. Original-key replay preserves currentness
  and the addressed occurrence.
- Reopen the exact session from a continued page. Replace the viewer and the source independently.
  Clear private results, cancel old requests and require fresh admission on retry. Check the
  [whole continuity cost](../../capabilities/library/consumption-statistics.md#composed-occurrence-continuity-cost).

## Count occurrences and explain the result

Use the owner's `GET /v1/libraryConsumptionSummary` and `libraryConsumptionSummary.get()`.
Compare [completed occurrences, distinct Subjects and repeats](../../capabilities/library/consumption-statistics.md).
An Entry state cannot establish completion. Check explicit completion, correction, clear, replay,
removal, unknown historical profiles, another account, terminal fencing, bounded reads,
cancellation and unavailability. Require the observed completeness of each result.

In [reading insights](../../capabilities/library/reading-insights.md) group by the full immutable accepting pin,
including release and Type. Pins above 1,024 encoded bytes belong in historical-unavailable coverage.
Do not infer historical units from today's profile. Keep assessment frequencies and half-point
values within their own meaning revision. Retain non-retired active sessions, remove retired ones
and read them again on restoration. Unknown historical presence is distinct from zero.
Follow the existing diary destination from the overview and verify the same allocation.

```sh
bun run --cwd services/kernel check test/library/progress-journal.test.ts test/library/diary.test.ts \
  test/library/diary-continuity.test.ts test/library/reported-year-summary.test.ts \
  test/library/consumption-statistics.test.ts
bun run --cwd services/kernel check test/library/reading-insights-overview.test.ts \
  test/library/reading-insights-profiles.test.ts test/library/reading-insights-current-progress.test.ts \
  test/library/reading-insights-assessments.test.ts
```

Use the complete [acceptance register](../library.capabilities.md#native-acceptance-register)
and measured 64, 512 and 4,096 populations where required. Focused native results,
three-scale work and a rendered private visit answer different questions.
