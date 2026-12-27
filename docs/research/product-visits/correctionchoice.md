# Which copy does a reply describe?

[Current contract](../../products/knowledge/wiki.md#follow-up-on-a-helpful-reply)

**Let a reader inspect one linked edition before opening a correction.** A
reply pointing to page 421 presents two separate questions. Could the reader
have that printing, and does the cited page support the proposed change?

## A real title with incompatible page counts

The publicly indexed Open Library records for Jane Austen’s *Emma* give the
same work ID, OL66513W. The [1996 Penguin](https://openlibrary.org/books/OL760895M/Emma)
record lists 416 pages and ISBN 0140434151. The
[1963 Oxford](https://openlibrary.org/books/OL17777353M/Emma) record lists
432 pages and no ISBN in its edition identifiers. Their source records also
differ. One lists Library of Congress MARC, the other Oregon Libraries MARC.
These are catalogue observations. The interactive work page requested human
verification. I did not inspect the physical books or confirm their pagination.

In this example I would check Oxford first for a reference to numbered page
421. Making ISBN mandatory would exclude the better lead. Choosing by title or
by the first available ISBN would send the reader into the wrong editor.
Neither catalogue record proves the claim on page 421.

## What to carry out of a conversation

[Wikidata’s book sourcing instructions](https://www.wikidata.org/wiki/Help:Sources#Books)
direct an editor to use the particular edition in a statement reference.
A locator such as [page number](https://www.wikidata.org/wiki/Property:P304)
then has a meaningful scope. The edition being *corrected* and the source
*supporting* the correction can still differ. A publisher’s notice can explain
a mistake in a printing.

[Discourse’s wiki guide](https://meta.discourse.org/t/editing-and-creating-wiki-posts/30801)
describes an editing action in post history for permitted members. In
[Discourse v3.4.0](https://github.com/discourse/discourse/blob/v3.4.0/app/controllers/posts_controller.rb#L469-L498)
the requested revision and the latest revision have separate lookups.
Both check access to hidden history. This is an observation from
[GPL-2.0-or-later source](https://github.com/discourse/discourse/tree/v3.4.0)
and documentation. No live edits were made.

Keep the path from a specific version to action. In REZICS the destination
has its own record, permissions and review. Opening the latest reply instead
could switch from a hardback to a paperback before the reader notices.

## Try to disprove the choice

In a synthetic discussion, the accepted version names ISBN 9784991000027.
The later reply describes a paperback. Expand **Edition details** for one
printing, follow **Sources** to inspect its public statements, then return to
the picker. Check another page for 9784991000034. Choosing the second entry
must change the target while keeping the same reply version. Starting again
from the later reply must change the citation address. Neither step should
fill a field. The [reader](../../../apps/web/src/threads/reading.md#cite-a-reply-in-a-wiki-proposal)
limits how many records this needs. An eligible list can span 32 pages.

Reverse the recommendation if two printings share every displayed fact and
only an imprint scan distinguishes them. Stop at Sources and check the
physical copy. If even that fails, ask which printing the contributor saw.
A narrower label, an accepted mark or a different internal ID cannot
establish that fact. For repeated comparisons across dozens of such records,
a catalogue comparison with independently sourced imprint details would be
more useful than opening every row here.
