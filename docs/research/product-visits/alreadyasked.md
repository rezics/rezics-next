# Has someone asked about this edition in another section?

[Current contract](../../../apps/web/src/threads/authoring.md#look-for-an-earlier-question)

A reader starts a question about disappearing footnotes in a Japanese paperback.
They arrived through **Bugs** and **No visible replies**. Another reader has already
described the problem under **Comparing editions**. Several people have replied.
Even a perfect phrase match inside the original filters will miss that conversation
for two independent reasons.

The [forum comparison](../communities/forum-replacement.md#check-before-posting)
describes searching the current selection and comparing recent public openings
locally. The [question entry](askhere.md) fixes the edition and destination while
keeping the filtered list for the return. Those filters are useful for returning
to the reader's work. The search for an earlier answer needs its own scope.

## When to suggest an existing topic

The [Discourse composer guide](https://meta.discourse.org/t/composer-popup-messages-guide/317734)
describes a similarity notice with site thresholds. In
[Discourse 0251c030a](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/README.md#copyright--license)
(GPL 2.0 or later), the [composer message handler](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/frontend/discourse/app/components/composer-messages.gjs#L439-L490)
checks for a new topic, skips categories with form templates and waits for a
long enough title. It requests matches using the title and up to 200 characters
from the beginning of the body. It skips an unchanged comparison. The
[controller](https://github.com/discourse/discourse/blob/0251c030af58829c98771eb4434427f2b7f71fde/app/controllers/similar_topics_controller.rb#L15-L27)
checks title length and topic count and asks for matches for the current user.

This helps someone who would never think to search. It also uses words the writer
has yet to share. A reader might be quoting a private note or an unpublished
translation. They can choose to look for “footnotes” without sending that text.

[Stack Overflow's asking guide](https://stackoverflow.com/help/how-to-ask)
encourages looking for prior answers and explaining why an existing answer falls
short. Its [duplicate guidance](https://stackoverflow.com/help/duplicates)
explains how differently worded questions can lead to the same answer. That
judgment requires reading the discussion. An author can find a related title
and still have a different question about a later printing.

## Keep the draft in the original tab

In the local Readers Across Languages example, write the question in **Bugs**.
Choose **Find questions about Japanese paperback**. Check the Realm name and
either browse the questions or enter a phrase. Only the [fixed Subject and
publication Realm](../../../apps/web/src/threads/new-thread-related.tsx) define
the question selection. Optional Subjects and a return from another community
cannot redirect it. It includes questions with replies across the Realm's sections.

Searching for `footnotes` in this example produces an empty first page with
**Next page**. Continue to see the earlier question and replies. Open the thread
to check its section and the advice already given. Close that tab, then choose
**Continue writing**. The title, body, primary Subject, destination and filing
stay with the original editor. No account save or replacement submission is needed.

If the reader is gathering unanswered reports specifically for the Bugs team,
use the original selection search instead. Widening that search automatically
would mix in reports the team has already handled.

## Limits

The [public search](../../../services/kernel/src/content/managed-search.md#search-replies-privately)
checks one bounded window for a literal phrase at a time. A discussion without
the edition linked in its opening may never qualify. A different phrase, another
language, a missing page or incomplete coverage can hide an earlier answer.
Loss of access ends the lookup. A protected Realm or Global has no public
Realm lookup here. This visit used local sample discussions and the public
manuals and source above. It involved no external sign-in or publication.
