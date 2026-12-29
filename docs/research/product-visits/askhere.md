# Ask about the edition after reading the results

[Current contract](../../capabilities/community/realm-classification.md#ask-from-a-populated-selection)

A reader wants to know whether the Japanese paperback should have a foldout map.
In Readers Across Languages they choose **Bugs**, **Opening links to Japanese
paperback**, **Questions only** and **No visible replies**. Page two contains a
question about a repeated glossary entry. The reader has found the right edition
and still has a question.

In the local Web example, **Start a new thread** opened an ordinary discussion
with an optional link to the edition. The [empty search](realmquestion.md)
already offered to make the edition the primary Subject of a question. Requiring
the reader to find a phrase with zero hits to get that choice rewards a worse
search. Seeing a result tells us little about whether it answers the next question.

## Two ways to begin a topic in Discourse

The public [Feature category](https://meta.discourse.org/c/contribute/feature/2)
shows existing proposals together with their tags, activity and replies. The
following account behavior comes from the [prefilled composer guide](https://meta.discourse.org/t/creating-a-link-to-start-a-new-topic-with-pre-filled-information/28074)
and [Discourse 0251c030a](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/README.md#copyright--license)
(GPL 2.0 or later). A site can customize the controls.

- From a list, [discovery navigation](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/components/discovery/navigation.gjs#L42-L58)
  considers the user's ability to create a topic and the site's display policy.
  The [list action](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/controllers/discovery/list.js#L208-L216)
  supplies the destination category and real tag names. Neither step requires
  an empty category.
- A purpose-built link can go further. The [new topic route](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/routes/new-topic.js#L13-L88)
  asks a guest to sign in. With a resolved category it switches to that category
  before opening the composer for an eligible writer. The link can also supply a
  title and body. The [composer](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/services/composer.js#L1827-L1851)
  handles read-only categories separately and filters the suggested tags.
  [Guardian](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/lib/guardian/topic_guardian.rb#L46-L61)
  checks creation rights for the destination category.

Prefilling a report makes sense when a maintainer wrote a template and offered it
for that purpose. A reader's search for “glossary” might be the last report they
ruled out. Making it their title, a tag or a claim of duplication would be wrong.

## What travels with the question

Read the matches, then choose **Ask about Japanese paperback** below them. Keep
the Realm name and address with that action, especially on a phone where the
header has scrolled away. The [list](../../../apps/web/src/community/realm-community/managed-start.tsx)
uses the disclosed opening filter. A field named after the edition, a row that
mentions it or an incomplete result cannot stand in for that selection.

The [question editor](../../../apps/web/src/routes/subjects/$id_.publish.$placeId.$kind.tsx)
checks the destination again. If the reader has lost permission, return to
the search. If **Bugs** has been retired, review the current sections before
continuing. Keep the submitted search and page in the [return to discussion filters](../../../apps/web/src/threads/publication-return.ts).
A change of account requires a fresh page for that reader. In either case the
writer decides what to say and whether to publish.

If the reader actually has another example of the same glossary problem, open
that discussion first. A reply there can help the original reporter. The list
offers a choice and performs no duplicate check. The REZICS examples use local
sample data. No account on another forum or live publication was involved.
