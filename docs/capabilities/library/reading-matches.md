# Find a reading partner

On a public Book, open **Find a reading partner**. Read who can see you before choosing
**Show me to these readers**. This shares your profile, handle and display name with people
who make the same choice for this exact book. A [public reading status](visibility.md#public-statuses-on-a-work),
a Follow, [club reading](collections.md#reading-club-schedules), progress or Realm membership
never opts you in. The list includes no progress, dates, ratings or private questions.

Open a reader’s profile in another tab. The profile offers [messaging](../../../services/kernel/src/messaging/README.md)
when available. Sending, responding to an invitation, following someone and joining a club are separate actions.
Return to the book to continue looking. Choose **Stop looking** to leave the list.

**Lists → My reading partner requests** shows your active choices, including any you can no longer
open. Choose a title to return to the book or stop looking on that row. Hiding Collections, losing
a public handle or losing public access to a book suppresses matching. If eligibility returns, an
active request can appear again. Withdraw it to keep it off the list.

## Personal agent operations

Discover the [mounted operations](../../../services/kernel/src/library/reading-match-routes.ts)
with the same credential as the [typed Web caller](../../../apps/web/src/features/pages/reading-match-actions.ts).
All three use the personal Library gate, own-account authority and private, uncached responses.

| Operation | Typed call | Authority and result |
| --- | --- | --- |
| `reading_match.list` | `client.readingMatches.get({ query: { subjectId, cursor } })` | `library_entry:list`, `collection:read` and the Collections gate. Returns your `seeking`, decimal-string `revision`, `eligible`, `records` and `next`. An eligible reader who opts in can see other eligible volunteers. |
| `reading_match.mine` | `client.readingMatchChoices.get({ query: { cursor } })` | `library_entry:list`. Each choice has your original Subject ID, revision and current title when readable. A missing title still permits withdrawal. |
| `reading_match.put` | `client.readingMatches.put({ subjectId, seeking, expectedRevision }, { headers })` | `library_entry:update`. Starting also requires the Collections gate, `collection:read` and current eligibility. Withdrawal needs only owner authority and the reviewed revision. Returns the choice and new revision. |

Omit the cursor on first read. Ask the reader before sharing their profile for the reviewed Book.
Use the revision read for that Book, including `"0"` on a first choice. Set `seeking` to `true` to
start and `false` to withdraw. Supply a fresh structured `Idempotency-Key` with each new decision.
After a lost reply, replay the same body and key or read again. A receipt confirms an earlier change.
Reopen the current choice before relying on it. A conflicting revision requires fresh review.
Continue through empty pages with `next` until it is null. Restart without a stale cursor.

## Disclosure and cost

The [Library reader](../../../services/kernel/src/library/reading-matches.ts) checks the exact
`schema:Book` for the viewer and a guest. An edition, redirect or Realm roster supplies no matches.
Accounts checks active human identity, a current handle claim and the Collections profile switch.
The viewer’s own choice and profile, candidate choices, switches and Book disclosure are checked again
across identity hydration. Changing the viewer or permissions retires the Web visit.

The first twenty volunteers can all hide their Collections while the twenty-first remains visible.
Seek up to 21 active rows in the Book index before checking eligibility, return at most 20 people and
leave a continuation even for a hidden window. The cursor carries a random listing UUID so a hidden
boundary cannot identify an account. It binds the Book, caller, home epoch and viewer’s consent revision.
No count or progress scan is needed. Each read takes two bounded observations and hydrates at most
21 profiles including the viewer. The private directory seeks 21 active choices by owner and Subject,
resolving at most 20 titles. Writes change one account row and two active indexes. A withdrawal retains
the revision to reject delayed opt-ins. Terminal cleanup removes active and withdrawn rows in
[pages of 100](../../../services/kernel/src/library/erasure-owned-reading-match.sql).

The [Book story](../../../apps/web/src/stories/book/components/reading-matches.stories.tsx)
crosses a page boundary and withdraws from the directory. The
[mounted scenario](../../../services/kernel/test/library/full-views.test.ts) exercises reciprocal consent,
profile withdrawal and an old opt-in receipt.
