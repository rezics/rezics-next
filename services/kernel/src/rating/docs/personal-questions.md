# Personal rating questions

[Kernel Rating](../README.md) · [Reader journey](../../../../../docs/capabilities/catalogue/scores.md) · [Native commands](../personal-questions.ts) · [Transport](../routes.ts)

A reader can score a book 8.5 overall and give it 6 for characterization. The first answers the
standard work question. The second answers that reader’s own question. Each has its own revision
and clear. A private audience on a shared question still participates in eligible populations.
A personal question has no population or publication action.

## Identity and ownership

Use the same `rating.question` and `rating.vote` identities as [shared ratings](votes.md). A personal
question has a reader-home ID, `personal = true`, that reader as owner and no Realm. Keep its label,
meaning, work grain, revision 1 and literal 0–10 integer scale fixed. Two labels can be identical.
Reuse a definition by ID after reading its meaning. Create another definition to change the criterion.
A score stays on the exact original Subject. A redirect never silently moves it onto another book.
New scores and per-book directory pages require the requested ID to be its own live
[work target](votes.md#target-types). A shared page layout or an absent standard vote establishes
no eligibility. The [book dialog](../../../../../apps/web/src/features/pages/cover-rating.tsx) opens
**My questions** only for its bound `schema:Book`.

The [database](../../../db/rating/migrations/20261225185306_rating_baseline.sql) pairs votes with the
question’s personal flag, checks the owner, forces a private audience and forbids a counted target.
Only shared IDs are foreign keys for population and question-management rows. Shared discovery,
point reads, the [shared vote inventory](my-ratings.md), public profiles, review selection, recount, rekey and
identity-repair inputs exclude personal rows. A Realm definition also records its creating account, so an owner ID
alone cannot establish that a definition is personal.

## Reader operations

All six operations require the current authenticated account with `rating:vote` and the
`personal_library` exposure gate. Bind controls to their [operation markers](../../../../../packages/operations/src/protocol.ts)
from `GET /v1/platform/exposure`. A client allowed to browse a Library may lack the rating
scope. The caller supplies no owner. Use private, no-store responses.
The account command runner checks lifecycle, authentication epoch and scope before receipt replay.
Reading or changing an answer also checks Subject access. Answer commands lock the exact owned definition
before replay and check the live terminal on a fresh write. Keep the same idempotency key and same
body on uncertain retries. A fresh edit takes a fresh key.

| Request | Input and result | Work after ordinary account and access checks |
| --- | --- | --- |
| POST `/v1/me/rating-questions:directory` | Required `state`, optional literal `prefix` and `cursor`. Returns the owner’s definitions independently of any book. | One [name range](../personal-directory.sql) reads up to 21 definitions. |
| POST `/v1/me/rating-questions:answers` | Required `questionId` and optional `cursor`. Returns that owned definition, admitted current scores with original keys, `canClear` and continuation. | One [ordered score range](../personal-answers-page.sql), at most 20 [exact rechecks](../personal-answers-current.sql) and the disclosure work below. |
| POST `/v1/me/rating-questions` | Nonblank label (1–200 code points) and meaning (1–2,000). Returns 201 and the assigned ID. | One immutable definition, one receipt and one account event. No scan by name. |
| GET `/v1/me/rating-questions` | Required `targetId`. List by `state` (default `active`) and optional `cursor`, or read exactly one `questionId` in either state. Returns definitions and current answers for that Subject. | [One owner keyset](../personal-question-page.sql) reads at most 21 definitions and 21 indexed answer probes including misses. Return 20 and bind the continuation to the last returned ID, account, credential scope, Subject, state and partition epoch. An exact ID reads at most one. |
| PUT `/v1/me/rating-questions/{questionId}/lifecycle` | Required destination `state` and `expectedLifecycleRevision`. Returns the question ID and lifecycle. | One [conditional definition update](../personal-question-transition.sql), one receipt and one account event. A miss does one exact owner check for 404 or 409. No answer scans or population jobs. |
| PUT `/v1/me/rating-questions/{questionId}/answers/{targetId}` | Required `units`, `expectedRevision` and `expectedLifecycleRevision`. Returns the committed revision. | One question lock, an exact revision probe when supplied, one [conditional upsert](../personal-answer-set.sql), owner and foreign-key checks, one receipt and one account event. No Realm enumeration. |

For the book dialog, check the live target again on every page, including continuations and retired questions. If it
redirects or changes to an unsupported grain, return 404 before scanning the directory. An exact
`questionId` read can still return the owner's recorded answer on the original Subject, including
a cleared revision. Set `targetChanged: true` on that result and offer only a confirmed clear of
the existing score. An unanswered pair returns 404. Both reads and clears still require current
account and Subject access. All applicable results carry `targetChanged: false`.

Absent answers use `answer: null` and take `expectedRevision: null` on first save. Zero is an
answer. To clear, send null units with the observed revision of an existing score.
Retain that tombstone and require its revision on re-answer. A new clear of a tombstone,
a competing edit, stale lifecycle or a new score on a retired question gives 409. Repeating
the original clear with its key returns its receipt. A different body under that key gives 422. The [book dialog](../../../../../apps/web/src/features/pages/personal-questions.tsx)
retains an uncertain command only for its mounted reader, credential and book. It uses the returned
session progress for one exact readback. A successful write with unavailable readback offers a read.
The private change event contains only the voter ID. Receipts return the new question ID, lifecycle result or answer revision. Neither copies the reader’s wording, score or target into an event or response receipt.

## Find an original answer

[My questions](../../../../../apps/web/src/ratings/personal-questions/README.md) starts with the
[owner inventory](../personal-inventory.ts), even if a book has disappeared from the reader’s shelf.
Both POST operations are reads with private request bodies. Only the current account supplies the
owner. A missing, shared or foreign definition gives 404. A retired definition can still be selected.

The directory accepts a literal prefix up to 64 code points before and after NFKC normalization.
Percent and underscore have no wildcard meaning. The database compares the first 64 normalized
lowercase characters in C order and breaks ties by definition ID. An empty prefix browses the entire
selected state in that order. Preserve the exact wording and ID when choosing. This searches names,
without indexing answers or sending private criteria to Search.

The comparison orders current scores by `(units DESC, target_id DESC)`. A new score or edit can
move across the cursor. Restart from the first page to compare the latest order. Neither list
promises a stable snapshot. Encrypted [list cursors](../../tokens/list-cursor.ts) bind operation,
account, client, delegator, authentication epoch, effective scopes, home epoch, order and exact
state/prefix or question. Expired or mismatched cursors give 400. Keep the last consumed raw key
inside the encrypted cursor even when access suppresses that answer.

Resolve each original through current identity and Access. Reuse [My ratings](my-ratings.md)
summary disclosure and its final source witness. Keep separate original keys for a many-to-one
merge. `subject` names only the currently disclosed terminal. `targetState` distinguishes
`merged`, `retyped` and `current`. Never infer a former title. Withhold inaccessible or pending
answers, including their original references. Retry a failed dependency or changed observation
at the same frontier. A closed write gate sets `canClear` false. The writer checks its own authority
and uses the exact original target even for a merged answer. Unlike a shared vote, this command can
clear that original independently. Read its null units and successor revision to confirm the clear.

### Cost of one visit

The first failure case is a reader with more than twenty private definitions or answers and no
remaining book entry point. Looking up every book would miss redirected keys and cost one request
per guessed target. Instead, each movement reads one owner partition prefix, takes 20 keys plus one
lookahead and returns at most 20 entries. The directory seeks the name index. The comparison seeks
the personal, non-null score index. Each adds one local index entry per qualifying row. Creation,
retirement and score changes maintain those indexes without rewriting a reader’s other answers.
The all-state and tombstone-inclusive erasure indexes remain independent.

A nonempty comparison takes two account-home snapshots with account, partition and exact definition
checks. It performs the four identity and Access batches and two release checks described in the
[shared inventory cost](my-ratings.md), one summary observation with currentness witness, at most
20 original-to-terminal admission probes, one exact score batch and one Library gate lookup.
Summary, media and authority work retain their native bounds. A raw empty window stops before those
foreign reads. The lookahead enters no disclosure work. No refill, per-row HTTP, shelf join, total,
mean, Realm or population read occurs. Only the returned page supports a displayed count.
[Inventory cases](../../../test/rating/own-votes-page.test.ts) include a fully withheld first page
and an independent zero on a merged source. They exercise behavior, without establishing a physical
query-plan or throughput measurement.

## Retire and restore

A misspelling in a criterion can change its meaning. Create the corrected question, inspect the
original wording, then retire the unwanted one. Retirement removes that ID from the active list
across all books. The owner can undo immediately or open **Retired questions** and restore it later.
A retired question still shows the original answer for each book and permits a confirmed clear.

The personal definition owns one mutable lifecycle beside its immutable fields. It starts active at
lifecycle revision 1. Each transition requires the opposite state and the observed revision and
increments it by one. The answer command holds the same definition for share and checks that revision
on every fresh change, including clears. Retiring and restoring between a read and a save invalidates
the old draft. Exact receipt replay can acknowledge an earlier transition, so show current state
from the exact readback. A lifecycle change never rewrites answers, changes meaning, or advances
Realm lifecycle generations. The per-book directory seeks `(owner_id, personal_state, id)` so even a long
retired history adds no rows to active page work.

## Erasure

The [account tombstone job](../segment-job.ts) drains shared removal events first. Each subsequent
command removes at most 100 [personal answer rows](../erasure-delete-personal-votes.sql), including
clears. Only after that queue is empty can it delete up to 100 [owned personal definitions](../erasure-delete-personal-questions.sql),
including unanswered and retired ones, using the all-state owner index. The reverse question index bounds the foreign-key check. The job then
deletes at most 100 voter memberships. A full page stops that command and gives its successor a
receipt key using the completed command’s transaction ID, even when the shared vote cursor is unchanged.
No private answer generates a population removal. The [status query](../erasure-status-read.sql)
requires empty account prefixes, final ineligibility, a terminal witness and every shared removal
acknowledgement. A suspension retains the reader’s data. Realm definitions survive their creator’s deletion.

See [HTTP and privacy outcomes](../../../test/rating/personal-questions.test.ts),
[paged erasure](../../../test/rating/erasure-status.test.ts) and the
[PersonalCriterion story](../../../../../apps/web/src/stories/book/works/ratings-and-reviews.stories.tsx).
