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

## Search replies privately

[Search replies](../../../../apps/web/src/threads/selection-search.tsx) starts at the beginning of
the selection, even on a later or empty list page. A submitted opening query still narrows that
selection. With **No visible replies**, the directory keeps the opening search and hides both
reply actions. Otherwise, after an empty page, **Search replies instead** removes the opening
query and list position, retains the other filters and offers the text once to the same reader.
Both paths wait for explicit submission. The reply phrase, excerpts and search positions stay
out of addresses, history, bookmarks and watches. Closing the search or leaving the visit
discards its state.

The [read-only POSTs](routes.ts) under `/v1/realms/{realmId}` accept `selection`, `phrase`, an
optional `cursor` and optional `includeOpenings`. Choose `publicDiscussionSearch` for the public
directory or `discussionSearch` for the admitted directory. [Both](managed-search.ts) use the
corresponding list reader with the actual visitor's credential and filters, including reply status.
The search cursor binds the original sort. Scan by publication, oldest first for that explicit
choice and newest first otherwise. A change to a raw activity rank cannot move an unread Thread
past that publication boundary. The return keeps the selected list order. A directory cursor,
a field-only request or a single Thread cannot substitute for selection criteria.
[Composer discovery](../../../../apps/web/src/threads/authoring.md) also matches titles and
opening Posts when the writer submits the editable search phrase. Both title searches use the
complete title from the retained opening. A result label shows at most 512 Unicode code points.
The matched excerpt can show text beyond that label.

A [`title` result](selection-search-schema.ts) identifies the current Thread and carries its
title label and excerpt. It omits Post and revision IDs because [Post revisions](insert-revision.sql)
omit the Thread title. When both title and opening body match, return one `opening`
result with the body excerpt. Both `opening` and `reply` results identify the exact Post revision.

The [executor](selection-search.ts) checks the current Post chain before reading canonical bytes.
It matches a single literal run after NFKC normalization, whitespace collapse and lowercasing.
Spoilers, atomic nodes and paragraph boundaries separate [runs](../../../../packages/document/src/snapshot.ts).
A match can be a direct or nested reply. All excerpts require both the reading-list disclosure
and an exact Post read. A title match also checks the current title on that opening. The executor
checks the selected window and matching heads again before returning links.

Each step reads one directory window, examines at most 24 raw Post keys and returns at most 12
matches. After 2 MiB of input the step stops before starting another document. The final document
can add at most another 2 MiB. The request deadline can shorten a step. A Thread's last key on
entry bounds ongoing appends. An opaque cursor binds the visitor, source, selection, search mode
and normalized phrase to the next directory or raw Post position. While scanning within a window,
the source reader [renews its verified start](selection-search-start.ts) with the same binding,
epoch and complete position. Each step still checks the ordinary expiry. If the window changes
while resuming inside it, restart. Continue past empty windows with a next cursor. Incomplete coverage
persists through continuation and cannot establish absence. Restart to refresh the selection.

See the [route stories](../../../../apps/web/src/stories/realms/readers-across-languages/managed-classification.stories.tsx)
and [public read cases](../../test/content/public-discussions-http.test.ts).
