# Find a discussion within a Realm selection

In the [managed list](../../../../apps/web/src/community/realm-community/managed-discussions.tsx),
submit a phrase such as `42%_fix` after choosing a section, a set of labels or an opening Subject.
The submitted phrase joins the other conditions with AND, including when the labels use ANY.
Changing or clearing the phrase starts at the first page and retains the other conditions and order.
The [address](../../../../apps/web/src/community/realm-community/managed-address.ts) includes the
submitted text. A Thread return keeps the page position. Copying the selection omits that position.
The single-choice watch control disappears while text narrows the selection.

## What matches

Both classification list routes accept one optional `query` of up to 256 UTF-16 code units.
Blank values, control characters, malformed strings and repetitions are invalid. Field, label and
single-Thread reads do not accept a search. The [reader](classification-reader.ts) collapses whitespace
and trims the phrase and disclosed title. [Content](commands.ts) does the same to each original
revision's [visible text](../../../../packages/document/src/snapshot.ts) at append. Spoiler marks
and concealed images contribute no text. Paragraph boundaries and gaps around spoilers can become
one space. The stored document, digest, translations and manuscript counts keep their own semantics.

The [source check](classification-source.sql) applies PostgreSQL `lower` to both operands and looks
for one literal substring using `strpos`. Either the retained title or the current opening must
contain the whole phrase. Punctuation, `%` and `_` are literal. Matching follows database case
rules and preserves accents and Unicode width. [Board](match-thread-text-batch.sql) and
[author](author-contribution-text.sql) searches use the same visible projection with their own
token predicates.

## Boundaries

The [candidate window](classification-page.sql) retains its ordering and lookahead. At most twelve
candidate openings reach the existing retained source check. It skips prose for an unfiltered list
or a title match, returns a boolean and never fetches a document to retry a miss. Each projection
comes from one [bounded revision](document-limits.ts). The original request deadline and the actual
reader's disclosure checks cover the whole operation, including signed-in public browsing.
The [cursor](../tokens/list-cursor.ts) binds the SHA-256 digest of the whitespace-normalized,
case-preserving phrase alongside the existing audience, filters and source revisions. A sparse page
can have a continuation. An empty page describes only that window.

[Reply search](../../../../apps/web/src/threads/discussion-reply-search.tsx) is a separate action.
After an empty page, **Choose discussions** removes the opening phrase and position and offers the
phrase once to the same reader on the resulting first page. The reader selects up to four displayed
discussions and submits explicitly. Each selected Thread gets one [current reading window](../../../../apps/web/src/threads/reply-search-read.ts)
of at most twenty replies per step. This search uses its own [visible runs and NFKC normalization](../../../../apps/web/src/threads/reply-search-projection.ts).
It sends the reply phrase by private POST. No reply scan runs during a directory read.

See the [route stories](../../../../apps/web/src/stories/realms/readers-across-languages/managed-classification.stories.tsx)
and [public read cases](../../test/content/public-discussions-http.test.ts).
