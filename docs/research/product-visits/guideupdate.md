# Which question follows the second reading next month?

[Current contract](../../capabilities/library/guide-adaptation.md#review-a-revised-guide)

Keep the seminar plan as a private list. When the curator changes the
guide, compare the readings you chose and make a new plan from the ones
you still want. Keep using the live guide if the teacher's latest order
is compulsory.

## What survives a copy?

**Playlist forks.** The [ListenBrainz API](https://listenbrainz.readthedocs.io/en/latest/users/api/playlist.html)
takes a playlist identifier for a copy. In the
[handler at 5448896](https://github.com/metabrainz/listenbrainz-server/blob/544889695a116b290d3044d711457faf0bebe801/listenbrainz/webserver/views/playlist_api.py)
the caller must be able to see that playlist and gets a new identifier.
The [database function](https://github.com/metabrainz/listenbrainz-server/blob/544889695a116b290d3044d711457faf0bebe801/listenbrainz/db/playlist.py)
sets the new creator, records the source playlist and clears the collaborators
([GPL v2 license file](https://github.com/metabrainz/listenbrainz-server/blob/544889695a116b290d3044d711457faf0bebe801/LICENSE)).
Keep that ownership boundary. A playlist pointer alone cannot tell which
of two identical recordings a listener meant when one disappears.

**Editable templates.** [Notion's public duplication instructions](https://www.notion.com/help/duplicate-public-pages)
lead from Duplicate through workspace choice to an editable page in Private.
They describe nested pages and blocks the recipient may lack access to.
Keep the direct path into private work. A list of references needs a
fresh access decision for each item. Cloning a hierarchy would imply a
right to copy the books or discussions it points to.

## What does a repeat mean?

A [Goodreads moderator's example](https://help.goodreads.com/s/question/0D58V00007N6W3XSAV/if-you-reread-a-book-can-you-add-it-to-your-reading-challenge)
uses separate finish dates to count rereads in an annual challenge.
[StoryGraph's challenge instructions](https://thestorygraph.freshdesk.com/support/solutions/articles/79000142013-getting-started-with-storygraph)
let a reader assign a book to several prompts, then use an in-range
finish to mark a prompt complete. The useful distinction here is the
prompt. Two questions about one chapter can be due on the same day
before either has been answered. A date or a progress event cannot
identify the question.

[StoryGraph's group reading guide](https://thestorygraph.freshdesk.com/support/solutions/articles/79000141943-buddy-reads-and-readalongs-on-the-storygraph)
distinguishes comments at a point in a buddy read from host-defined
forums at readalong checkpoints. Those are useful when other readers
should see a response. A student's revised question belongs to their
plan. Keep it out of source requests and group discussions.

These are public documentation, a moderator answer and inspected
source. The choices for Lists are design conclusions. No signed-in
competitor action was exercised.

## Try to disprove the pairing

Start with the [adapted guide](guidecopy.md). The first reading asks
about a hat, the second a box, the third a journey. The reader adds a
question about a classmate's sketch to the second. A month later the
curator puts the box first, changes its question, removes the journey
and inserts another reading of the same book. The total is still three.

A position match puts the sketch under the hat's replacement. A book
match has three plausible answers. Compare the surviving occurrences
in current order and retain the reader's latest question only on the
box. Leave the new choice blank. If the old plan covered only part of
the guide, the extra reading may have been there all along.

**When to decline a match.** Remove the box too and recreate its prompt
word for word as a new occurrence. Even exact text now gives the wrong
answer. Keep the student's question in their earlier plan and let them
decide whether to reuse it. Someone who needs the withdrawn question
verbatim or an audit of every intervening edit needs a versioned
syllabus. A comparison of two selections cannot supply that history.

## Repeat the visit in Lists

In the [Web example](../../../apps/web/src/stories/lists/collections/guide-adaptation.stories.tsx)
open **One month later** and review the guide from the private plan.
Choose the hat first, then the box and the other drawing. The preview
restores the box, drawing and hat in guide order. Write a question
about the drawing and cancel the preview. Reopen it, give the new list
a title and create it. Check each question in the result. This is a
local session fixture with recorded books and simulated changes.

**Later reading** requires another page even though there is no extra
choice on the first one. **Revision during confirmation** removes the
box after preview. Recover the draft and remove that selection before
continuing. **Guide now private** leaves the reader's work accessible
without a reference to the guide. These outcomes rely on the
[bounded owner read](../../../services/kernel/src/library/cost-mutations.md)
and a separate confirmation. They require no background polling or
per-reader work when the curator edits the guide.
