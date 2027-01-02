# Books by work and Read next

A reader finished a Japanese hardback twice, started a third reading and planned an English translation.
[Books by work](../../products/personal/library.md#compare-editions-and-choose-what-to-read-next) shows both
completions, the active reading and the translation plan together. The translation stays planned until
the reader changes that exact record.

## Identity and coverage

Open **My Library → Books by work** for one page from [Everything](collections.md#built-in-membership).
Open **View all editions** or **My editions and reading history** on a book for its comparison.
A page can have no visible books and still have a continuation. Page through the comparison to see
other editions, including ones with no personal status. The selected Subject and a readable work
remain in view. The first page alone cannot establish how many translations exist.

- Library keeps the exact Subject on each [record](records.md), [copy](copies.md) and
  [progress session](progress-measures.md). Compare by a confirmed Global Book ID. An Edition
  needs one current, public `schema:exampleOfWork` assertion and the same unique, caught-up
  outgoing relation. Recheck every incoming Edition against its outgoing assertion. Keep an
  ambiguous edition separate, even when its title, ISBN and language match.
- Show each session once on its recorded Subject, including its version if disclosed.
  A session on a work with a version reference remains a reading on the work.
  Two readings of one edition are distinct sessions. Neither two copies nor a Completed
  status turn one session into two completions.
- **Plan to read** creates a private Planned entry only where none exists. **Keep planned**
  makes no write. **Clear this plan** takes explicit confirmation of the exact edition,
  revision and incarnation. The [entry clear](entry-state-history.md) compares the current
  state with `planned` under lock. A conflicting change needs another review. Clearing affects
  neither another translation nor a placement in Read next.

## Read next

Use the [private curated Collection](../../../services/kernel/src/library/collections.md#read-next)
for this account. Creation is lazy. An interrupted first addition can leave an empty queue.
Retry the original command with its original operands and key, including revision zero for
that first addition. Confirmed appends create separate [occurrences](collections.md). An
occurrence can move across a page boundary. When titles coincide, compare the full edition
IDs. The separate occurrence reference distinguishes repeated placements of the same edition.
Remove only the reviewed occurrence and its note.
The next read starts at the first page after a change. Recheck a stale queue before editing.
Collection membership neither requires nor creates a reading status.

For a [personal recipe](../../../examples/agents/rules.md), `readNextMembership` checks one exact
Subject anywhere in this queue at the returned revision. The preview skips an existing placement.
Review the finished volume, series, position and proposed book before granting one append.
Repeating a recommendation after a lost reply cannot establish who added the book.

## Caller and continuation

Use one authorized Kernel client per reader. Keep private results, opaque cursors and retry
keys within that reader's session. The [typed SDK](../../../packages/client/src/reading-shelf.ts)
exports `readBookShelf`, `readBookCandidates` and `readSelectedBooks` from
`@rezics/client/reading-shelf`. [Queue commands](../../../packages/client/src/read-next.ts) use
`@rezics/client/read-next`. The [Library agent guide](../../../apps/web/public/agents/skills/rezics-library/SKILL.md)
describes host grants, confirmation and recovery.

- A candidate page admits exact books with a Planned entry or an owned copy. A selected page
  admits up to six explicit book IDs without requiring either fact, preserving order and repeats.
  Match results by ID. Report `unavailable` and follow `next` even on sparse candidate pages.
  A denied or failed source page is an error. Never widen it to a public or unfiltered read.
- Language comes from `schema:inLanguage` on that exact Subject. Character count requires a single
  exact, nonnegative integer `rezics:characterCount`. Missing facts stay null. Never substitute
  another edition's count, a word count or the locale of a title.
- An absent entry is known only on an admitted read. Use `entryKnown` before interpreting
  `planned: false`. Null holdings or sessions indicate unknown data. Positive `started` means
  an active, paused, completed or dropped status, or a retained reading session, including a
  newly opened one. Positive `read` needs a completed status or session. A negative result
  requires a known status or known absence and exhausted retained history on this Subject.
  Edition checks also ask for [history naming this version](import-goodreads.md). A positive
  answer by itself leaves the verdict unknown. A visible session on the single verified parent
  work can establish a start or a completion when it names this exact edition. Keep that session
  on the work. Another translation cannot supply evidence. An older page can supply positive
  evidence. These fields say nothing about erased history.
- Each holding includes its revision and the owner's [purchase answer](copies.md#how-you-got-a-copy).
  `BookCandidate.purchased` uses the private summary across all owned copies of the exact Subject.
  An unanswered or unavailable result stays null unless a purchase is confirmed. Require both
  `purchased === true` and `started === false` to identify a purchased, untouched edition.
  Use `changeCopyPurchase` only after the owner reviews the specific copy and answer.
- For additional copies or sessions use `readBookHoldings` or `readBookSessions` with the
  same exact Subject and its own cursor. Never pass the parent cursor into either list.
  The Web counts show a plus sign when a continuation exists and open the filtered record list.
  [Native cost bounds](../../../services/kernel/src/library/cost-entries.md#book-shelf-pages)
  include the independent reads.

## Review the journey

Use the [mounted fixtures](../../../apps/web/src/stories/library/reading/reading-shelf.stories.tsx)
at desktop and phone widths. Check the Japanese reread, both dated completions, two owned
copies and a planned translation. Cancel clear with Escape and return to its trigger. Clear a
single plan and check its neighbors. In Read next, move the first occurrence after the Korean
translation on the second page and remove a different occurrence. In Retry, the open list refreshes automatically after an interrupted save.
Keep other writes disabled until the person retries the original command or dismisses the retry.
Even a matching plan or queue cannot prove that the command succeeded. Compare the
[curator fixture](../../../apps/web/src/stories/lists/collections/library-collection.stories.tsx)
with a regular private list. Only the ordinary list offers sharing or whole-list deletion.
